"""Read one GitHub pull request through the player's own ``gh``.

Titles, paths and diffs come from strangers and agents, so they travel as plain
text. Every request here only reads.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
from collections.abc import Mapping
from typing import Any

if __package__:
    from . import github_issues, inventory
    from .identity import HostError
else:
    import github_issues
    import inventory
    from identity import HostError

TIMEOUT = 20
PAGE = 100
MAX_NAMED = 20
MAX_BODY = 8000

_QUERY = """query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    title body state isDraft mergeable reviewDecision
    additions deletions changedFiles baseRefName headRefName
    closingIssuesReferences(first: 20) {
      nodes {
        number title url body state
        repository { nameWithOwner }
      }
    }
    commits(last: 1) { nodes { commit { statusCheckRollup {
      contexts(first: 100) {
        nodes {
          __typename
          ... on CheckRun {
            name status conclusion detailsUrl
            checkSuite { workflowRun { workflow { name } } }
          }
          ... on StatusContext { context state targetUrl }
        }
        pageInfo { hasNextPage }
      }
    } } } }
  } }
}"""


def facts(repo: str, number: int) -> tuple[dict[str, Any], dict[str, Any]]:
    owner, name = repo.split("/")
    payload = _gh(
        lambda: github_issues._run_gh(
            _QUERY, {"owner": owner, "name": name, "number": number}
        )
    )
    data = _at(payload, "data", "repository", "pullRequest")
    if not isinstance(data, Mapping):
        raise HostError(
            "GitHub did not return this pull request. Check your gh login."
        )
    # A token can be allowed to read the pull request and not its checks.
    commit = (_at(data, "commits", "nodes") or [None])[-1]
    errors = [e for e in (payload.get("errors") or []) if isinstance(e, Mapping)]
    refused = any("statusCheckRollup" in (e.get("path") or []) for e in errors)
    linked_refused = any(
        "closingIssuesReferences" in (e.get("path") or []) for e in errors
    )
    linked = _linked_issues(data.get("closingIssuesReferences"), repo)
    about: dict[str, Any] = {
        "title": _text(data.get("title"))[:400],
        "body": _text(data.get("body"))[:MAX_BODY],
        "state": _text(data.get("state")).lower(),
        "draft": data.get("isDraft") is True,
        "mergeable": {"MERGEABLE": "yes", "CONFLICTING": "no"}.get(
            _text(data.get("mergeable")), ""
        ),
        "decision": {"APPROVED": "approved", "CHANGES_REQUESTED": "changes"}.get(
            _text(data.get("reviewDecision")), ""
        ),
        "base": _text(data.get("baseRefName")),
        "branch": _text(data.get("headRefName")),
        "added": _number(data.get("additions")),
        "deleted": _number(data.get("deletions")),
        "changed": _number(data.get("changedFiles")),
    }
    if linked:
        about["linked"] = linked
    if linked_refused:
        about["linkedUnread"] = True
    return about, (
        {"state": "unknown"}
        if refused
        else checks(_at(commit, "commit", "statusCheckRollup", "contexts"))
    )


def _linked_issues(connection: Any, repo: str) -> list[dict[str, Any]]:
    """Issues closed by a pull request, with their finish lines."""

    nodes = _at(connection, "nodes")
    linked: list[dict[str, Any]] = []
    seen: set[str] = set()
    for node in nodes if isinstance(nodes, list) else []:
        if not isinstance(node, Mapping):
            continue
        number = node.get("number")
        if isinstance(number, bool) or not isinstance(number, int) or number < 1:
            continue
        target = _text(_at(node, "repository", "nameWithOwner"))
        if target and not github_issues._REPO_PATTERN.fullmatch(target):
            target = ""
        owner_repo = target or repo
        issue_id = github_issues._issue_id(node, repo)
        key = issue_id.lower()
        if key in seen:
            continue
        seen.add(key)
        ref = f"#{number}" if owner_repo.casefold() == repo.casefold() else f"{owner_repo}#{number}"
        url = (
            github_url(node.get("url"))
            or f"https://github.com/{owner_repo}/issues/{number}"
        )
        body = _text(node.get("body"))[:MAX_BODY]
        linked.append(
            {
                "id": issue_id,
                "ref": ref,
                "title": _text(node.get("title"))[:400],
                "url": url,
                "state": _text(node.get("state")).lower(),
                "checklist": inventory.finish_line(body),
                "notes": github_issues._excerpt(body),
            }
        )
    return linked


# What GitHub calls it, and what it means for someone about to merge.
_FAILED = {
    "FAILURE": "Failed",
    "ERROR": "Failed",
    "STARTUP_FAILURE": "Could not start",
    "TIMED_OUT": "Timed out",
    "CANCELLED": "Cancelled",
    "STALE": "Never finished",
}
_WAITING = {"ACTION_REQUIRED": "Needs your approval on GitHub", "WAITING": "Waiting"}


def checks(contexts: Any) -> dict[str, Any]:
    """Sum up checks. Only a check that finished well counts as passed."""

    failed, running, passed, skipped = [], [], 0, 0
    nodes = _at(contexts, "nodes")
    for node in nodes if isinstance(nodes, list) else []:
        if not isinstance(node, Mapping):
            continue
        if node.get("__typename") == "StatusContext":
            name, url = node.get("context"), node.get("targetUrl")
            outcome = _text(node.get("state"))
        else:
            name, url = node.get("name"), node.get("detailsUrl")
            workflow = _text(_at(node, "checkSuite", "workflowRun", "workflow", "name"))
            if workflow:
                name = re.sub(r"\.ya?ml$", "", workflow) + " / " + _text(name)
            done = node.get("status") == "COMPLETED"
            outcome = _text(node.get("conclusion" if done else "status"))
        item = {"name": _text(name)[:200] or "Unnamed check", "url": github_url(url)}
        if outcome in _FAILED:
            failed.append({**item, "word": _FAILED[outcome]})
        elif outcome == "SUCCESS":
            passed += 1
        elif outcome in ("SKIPPED", "NEUTRAL"):
            skipped += 1
        else:
            running.append({**item, "word": _WAITING.get(outcome, "Running")})
    state = (
        "failed" if failed else "running" if running else "passed" if passed else "none"
    )
    return {
        "state": state,
        "failed": failed[:MAX_NAMED],
        "running": running[:MAX_NAMED],
        "counts": {
            "failed": len(failed),
            "running": len(running),
            "passed": passed,
            "skipped": skipped,
        },
        "more": _at(contexts, "pageInfo", "hasNextPage") is True,
    }


# Git's name for a file with nothing in it.
_EMPTY = "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391"
_KINDS = {
    "added": "added",
    "copied": "added",
    "removed": "deleted",
    "renamed": "renamed",
}


def files_page(repo: str, number: int, page: int) -> list[dict[str, Any]]:
    rows = _gh(
        lambda: _get(f"repos/{repo}/pulls/{number}/files?per_page={PAGE}&page={page}")
    )
    if not isinstance(rows, list):
        raise HostError("GitHub did not return the changed files.")
    files = []
    for row in rows:
        name = _text(row.get("filename")) if isinstance(row, Mapping) else ""
        if not name:
            continue
        added, deleted = _number(row.get("additions")), _number(row.get("deletions"))
        patch = _text(row.get("patch"))
        files.append(
            {
                "path": name,
                "was": _text(row.get("previous_filename")),
                "kind": _KINDS.get(_text(row.get("status")), "changed"),
                "added": added,
                "deleted": deleted,
                "patch": patch,
                # Where this file sits on the pull request's own page.
                "anchor": hashlib.sha256(name.encode()).hexdigest(),
                # GitHub sends no diff for a binary or for one it finds too large.
                # Only the binary comes with no line counts either.
                "binary": not patch
                and not added + deleted
                and row.get("status") not in ("renamed", "copied")
                and row.get("sha") != _EMPTY,
            }
        )
    return files


def _get(path: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["gh", "api", "--method", "GET", "--hostname", "github.com", path],
        encoding="utf-8",
        errors="replace",
        capture_output=True,
        check=False,
        shell=False,
        timeout=TIMEOUT,
        env={
            **os.environ,
            "GH_PROMPT_DISABLED": "1",
            "GH_NO_UPDATE_NOTIFIER": "1",
        },
    )


def _gh(run: Any) -> Any:
    try:
        done = run()
    except subprocess.TimeoutExpired as exc:
        raise HostError("GitHub took too long to answer.") from exc
    except FileNotFoundError as exc:
        raise HostError("The GitHub CLI (gh) is not installed.") from exc
    except OSError as exc:
        raise HostError("Could not run the GitHub CLI.") from exc
    try:
        payload = json.loads(done.stdout)
    except (TypeError, ValueError):
        payload = None
    # gh also fails on a useful partial answer, so look at what came back first.
    if done.returncode and not _at(payload, "data"):
        detail = _text(done.stderr)
        if "HTTP 404" in detail:
            raise HostError("GitHub could not find it. Check your gh login.")
        if "rate limit" in detail.lower():
            raise HostError(
                "GitHub is limiting requests. Try again in a few minutes."
            )
        if "auth" in detail.lower() or "HTTP 401" in detail:
            raise HostError("Sign in with gh auth login, then try again.")
        raise HostError("GitHub did not answer. Check your connection and gh login.")
    if payload is None:
        raise HostError("GitHub sent an answer Meridian could not read.")
    return payload


def github_url(value: Any) -> str:
    """A link the page may open, or nothing."""

    text = _text(value)
    return (
        text
        if re.fullmatch(r"https://github\.com/[A-Za-z0-9_./?=&%#:-]{1,600}", text)
        else ""
    )


def _at(value: Any, *keys: str) -> Any:
    for key in keys:
        if not isinstance(value, Mapping):
            return None
        value = value.get(key)
    return value


def _text(value: Any) -> str:
    # JSON can carry half a character, which no reply could be written with.
    return value.encode("utf-8", "replace").decode() if isinstance(value, str) else ""


def _number(value: Any) -> int:
    return value if type(value) is int and value >= 0 else 0
