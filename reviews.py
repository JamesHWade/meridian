"""Read what one agent brought back, so the player can judge it.

Everything here only reads: one pull request through its code host,
or one local branch through the survey's hook-free Git. Nothing is fetched,
checked out or run. Titles, paths and diffs come from strangers and agents, so
they travel as plain text and are cut to a size a person can look through.
"""

from __future__ import annotations

import os
import re
import stat
import subprocess
import threading
from collections.abc import Mapping
from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext
from pathlib import Path, PurePosixPath
from typing import Any

if __package__:
    from . import github_issues, hosts, notes, survey
    from .gitread import git_command, git_env
    from .identity import HostError, identify
    from .t3_projects import checkout
else:
    import github_issues
    import hosts
    import notes
    import survey
    from gitread import git_command, git_env
    from identity import HostError, identify
    from t3_projects import checkout

TIMEOUT = 20
PAGE = 100
MAX_FILES = 300
MAX_BATCH_PRS = 15
MAX_BATCH_RAW_FILES = 600
MAX_LINES = 400
MAX_WIDTH = 400
MAX_PATCH = 64 * 1024
MAX_TOTAL = 400 * 1024


class ReviewError(Exception):
    """A change that could not be read this time, in words for the player."""


def read(
    body: Mapping[str, Any],
    projects: list[dict],
    root: Path,
    sessions: Any,
    *,
    vault_roots: Mapping[str, Path] | None = None,
) -> dict[str, Any]:
    """Describe the work behind one listed session.

    The browser names a project and a session. T3 says which pull request or
    branch that session made, and the checkout says which repositories are its
    own, so a page can never point this at anything else.
    """

    project_id, thread_id = body.get("project"), body.get("thread")

    def ask(action: str) -> dict[str, Any]:
        req = {"action": action, "project": project_id, "thread": thread_id}
        if vault_roots is not None:
            return sessions.request(req, projects, vault_roots=vault_roots)
        return sessions.request(req, projects)

    row = next((t for t in ask("list")["threads"] if t["id"] == thread_id), None)
    if row is None:
        raise ValueError("This session is no longer listed for this project.")
    if isinstance(project_id, str) and project_id.startswith("athenaeum:"):
        if notes.vault_for_estate(project_id, vault_roots) is None:
            raise ValueError("This Obsidian vault is not connected.")
        return {
            "source": "notes",
            "note": "Read-only vault session. Your notes were not modified.",
            "files": [],
            "notes": [],
        }
    path = checkout(root, projects, project_id)
    if row.get("pull"):
        project = next(p for p in projects if p["id"] == project_id)
        return pull_request(row["pull"], own_repos(path, project), checkout=path)
    try:
        # Only a full reading of the session names its branch.
        return local_change(path, ask("show")["thread"].get("branch") or "")
    except (ReviewError, survey.SurveyError) as exc:
        return {"source": "none", "note": str(exc), "files": [], "notes": []}


def own_repos(path: Path, project: Mapping[str, Any]) -> set[str]:
    """The hosted repositories this checkout is connected to, by identity."""

    found = {hosts.key_of(project)}
    try:
        for line in survey._git(path, "config", "--list", "-z").split("\0"):
            key, _, value = line.partition("\n")
            if re.fullmatch(r"remote\..+\.url", key, re.IGNORECASE):
                remote = identify(value)
                found.add(remote.key if remote else "")
    except survey.SurveyError:
        pass
    return found - {""}


# --------------------------------------------------------- pull requests


def pull_request(
    pull: Mapping[str, Any],
    repos: set[str],
    *,
    checkout: Path | None = None,
) -> dict[str, Any]:
    """Read a pull request. Whatever part fails says so and leaves the rest."""

    number = pull["number"]
    host, found = hosts.find_pull(pull["url"])
    result: dict[str, Any] = {
        "source": "pull",
        "pull": {"number": number, "url": pull["url"] if found else ""},
        "files": [],
        "notes": [],
        "problems": {},
    }
    if host:
        result["host"] = {"kind": host.kind, "name": host.name}
    if not host or not found or found.key not in repos or found.number != number:
        problem = "This pull request is in a repository this checkout doesn’t use, so Meridian did not read it."
        return {**result, "problems": {"checks": problem, "files": problem}}

    commits: dict[str, str] = {}
    with _host_scope(host):
        with ThreadPoolExecutor(2) as pool:
            facts = pool.submit(host.checks, found)
            first = pool.submit(host.changes, found, 1)
        try:
            raw_about, raw_checks = facts.result()
            about = dict(raw_about)
            commits.update(about.pop("_commits", None) or {})
            if isinstance(raw_checks, Mapping) and raw_checks.get("error"):
                pr_checks = dict(raw_checks)
                result["problems"]["checks"] = str(pr_checks.pop("error"))
                result["checks"] = pr_checks
            else:
                result["checks"] = raw_checks
            result["pull"].update(about)
        except HostError as exc:
            result["problems"]["checks"] = str(exc)
        try:
            last_page = first.result()
            page_commits = getattr(last_page, "commits", None)
            if isinstance(page_commits, Mapping):
                commits.update(page_commits)
            files = list(last_page)
            max_pages = MAX_FILES // max(1, host.page)
            for page in range(2, max_pages + 1):
                if not _has_more(last_page, host.page):
                    break
                last_page = host.changes(found, page)
                files += list(last_page)
            more_unfetched = _has_more(last_page, host.page)
            if checkout is not None and any(f.get("diffUnavailable") for f in files):
                matched = _fill_local_diffs(checkout, files, commits)
                if matched:
                    if "added" not in result["pull"]:
                        result["pull"]["added"] = sum(_int(f.get("added")) for f in files)
                    if "deleted" not in result["pull"]:
                        result["pull"]["deleted"] = sum(_int(f.get("deleted")) for f in files)
            result["files"], notes = trim(rank(files))
            result["notes"] += notes
            total = result["pull"].get("changed") or len(files)
            if total > len(files):
                result["notes"].append(
                    f"This lists the first {len(files)} of {total} files. See the rest on {host.name}."
                )
            elif more_unfetched:
                result["notes"].append(
                    f"This lists the first {len(files)} files. See the rest on {host.name}."
                )
            if any(f.get("shown") == "unavailable" for f in result["files"]):
                result["notes"].append(
                    f"Inline diffs appear once these commits are fetched locally, or open any file on {host.name}."
                )
        except HostError as exc:
            result["problems"]["files"] = str(exc)
    return result


# ------------------------------------------------------------ merged batches


def read_batch(
    body: Mapping[str, Any],
    projects: list[dict],
    root: Path,
    watch: Any,
    *,
    watchports: list[Mapping[str, Any]] | None = None,
) -> dict[str, Any]:
    """Read one merged batch verified against the server's activity journal.

    The browser names a project and pull request numbers. The server checks its
    own activity journal and project identity so a page can never read outside
    the player's portfolio.
    """

    project_id = body.get("project")
    raw_pulls = body.get("pulls")
    if not isinstance(project_id, str) or not project_id:
        raise ValueError("project must be a non-empty string")
    if (
        not isinstance(raw_pulls, list)
        or not raw_pulls
        or any(
            isinstance(n, bool) or not isinstance(n, int) or n < 1
            for n in raw_pulls
        )
    ):
        raise ValueError("pulls must be a non-empty array of pull request numbers")

    wanted: list[int] = []
    wanted_set: set[int] = set()
    for number in raw_pulls:
        if number not in wanted_set:
            wanted_set.add(number)
            wanted.append(number)

    all_projects = list(projects)
    seen_ids = {p.get("id") for p in all_projects}
    for wp in watchports or []:
        repo = str(wp.get("repo") or "").strip().lower()
        wp_id = f"watchport:{repo}"
        if repo and wp_id not in seen_ids:
            all_projects.append(
                {
                    "id": wp_id,
                    "name": str(wp.get("name") or repo.split("/")[-1]),
                    "repo": repo,
                    "watchport": True,
                }
            )
            seen_ids.add(wp_id)

    project = next((p for p in all_projects if p.get("id") == project_id), None)
    if project is None:
        raise ValueError("This project is not in your portfolio.")

    host = hosts.reviewer(project)
    if host is None:
        host_info = project.get("host") if isinstance(project.get("host"), Mapping) else None
        host_name = str(host_info.get("name") or "This host") if host_info else "This project"
        problem = f"{host_name} pull requests can’t be read yet."
        return {
            "source": "batch",
            "host": dict(host_info) if host_info else None,
            "pulls": [{"number": n, "url": "", "title": "", "read": False} for n in wanted],
            "linked": [],
            "files": [],
            "notes": [],
            "checks": {"state": "unknown", "failed": [], "running": [], "counts": {"failed": 0, "running": 0, "passed": 0, "skipped": 0}, "unreadPrs": wanted},
            "problems": {"checks": problem, "files": problem},
        }

    checkout_path: Path | None = None
    if project.get("path"):
        checkout_path = checkout(root, all_projects, project_id)
        repos = own_repos(checkout_path, project)
    else:
        repos = {hosts.key_of(project)} - {""}

    status = watch.status() if watch else {}
    events = list(status.get("events") or [])
    if body.get("includeTeammates", True) is not False:
        events.extend(status.get("teammates") or [])
    matched: dict[int, Mapping[str, Any]] = {}
    for event in events:
        if (
            not isinstance(event, Mapping)
            or event.get("kind") != "pr"
            or event.get("project") != project_id
            or (event.get("host") or "github") != host.kind
        ):
            continue
        number = event.get("number")
        if number in wanted_set and number not in matched:
            matched[number] = event

    found_events = sorted(
        matched.values(),
        key=lambda e: (str(e.get("at") or ""), int(e["number"])),
    )
    missing = [n for n in wanted if n not in matched]
    return batch(
        found_events,
        repos,
        missing=missing,
        host_fallback=host,
        checkout=checkout_path,
    )


def batch(
    pulls: list[Mapping[str, Any]],
    repos: set[str],
    *,
    missing: list[int] | None = None,
    host_fallback: hosts.ReviewHost | None = None,
    checkout: Path | None = None,
) -> dict[str, Any]:
    """Read a batch of merged pull requests through their code host.

    Very large batches fetch page 1 of each read pull request before deeper
    pages, rank all fetched files so the riskiest come first, trim diffs in
    reading order, and say what was left out. Unread or missing pull requests
    never count as good news.
    """

    missing_nums = list(missing or [])
    verified: list[tuple[Mapping[str, Any], hosts.ReviewHost, hosts.Pull]] = []
    rejected: list[tuple[Mapping[str, Any], str]] = []
    host_used: hosts.ReviewHost | None = host_fallback

    for item in pulls:
        number = item.get("number")
        url = str(item.get("url") or "")
        host, found = hosts.find_pull(url)
        if not host or not found or found.key not in repos or found.number != number:
            rejected.append(
                (
                    item,
                    "This pull request is in a repository this checkout doesn’t use, so Meridian did not read it.",
                )
            )
            continue
        if host_used is None:
            host_used = host
        elif host.kind != host_used.kind:
            rejected.append(
                (item, "This pull request is on a different host from the rest of the batch.")
            )
            continue
        verified.append((item, host, found))

    host_name = host_used.name if host_used else "the host"
    host_meta = {"kind": host_used.kind, "name": host_used.name} if host_used else None

    if not verified:
        pr_rows = [
            {
                "number": item.get("number"),
                "url": "",
                "title": str(item.get("title") or "")[:400],
                "at": str(item.get("at") or ""),
                "read": False,
            }
            for item, _ in rejected
        ] + [
            {"number": n, "url": "", "title": "", "at": "", "read": False, "missing": True}
            for n in missing_nums
        ]
        problem = (
            rejected[0][1]
            if rejected
            else "Meridian could not find these pull requests in the activity journal."
        )
        return {
            "source": "batch",
            **({"host": host_meta} if host_meta else {}),
            "pulls": pr_rows,
            "linked": [],
            "files": [],
            "notes": [],
            "checks": {
                "state": "unknown",
                "failed": [],
                "running": [],
                "counts": {"failed": 0, "running": 0, "passed": 0, "skipped": 0},
                "unreadPrs": [r["number"] for r in pr_rows if isinstance(r.get("number"), int)],
            },
            "problems": {"checks": problem, "files": problem},
        }

    # For a very large batch, read the newest MAX_BATCH_PRS pull requests and
    # leave older ones listed with links so nothing silently disappears.
    omitted_verified = verified[:-MAX_BATCH_PRS] if len(verified) > MAX_BATCH_PRS else []
    to_read = verified[-MAX_BATCH_PRS:] if len(verified) > MAX_BATCH_PRS else verified

    facts_results: dict[int, tuple[dict[str, Any], dict[str, Any]]] = {}
    facts_errors: dict[int, str] = {}
    files_by_pr: dict[int, list[dict[str, Any]]] = {}
    files_errors: dict[int, str] = {}
    page_commits_by_pr: dict[int, dict[str, str]] = {}
    has_more_by_pr: dict[int, bool] = {}

    workers = min(6, max(2, len(to_read) * 2))
    with _host_scope(host_used):
        with ThreadPoolExecutor(workers) as pool:
            facts_futs = {
                found.number: pool.submit(host.checks, found)
                for _, host, found in to_read
            }
            files_futs = {
                found.number: pool.submit(host.changes, found, 1)
                for _, host, found in to_read
            }
            for _, host, found in to_read:
                try:
                    facts_results[found.number] = facts_futs[found.number].result()
                except HostError as exc:
                    facts_errors[found.number] = str(exc)
                try:
                    first_rows = files_futs[found.number].result()
                    files_by_pr[found.number] = list(first_rows)
                    has_more_by_pr[found.number] = _has_more(first_rows, host.page)
                    page_commits = getattr(first_rows, "commits", None)
                    if isinstance(page_commits, Mapping):
                        page_commits_by_pr[found.number] = dict(page_commits)
                except HostError as exc:
                    files_errors[found.number] = str(exc)

        # Round-robin deeper file pages across PRs so one giant PR can't starve others.
        raw_total = sum(len(rows) for rows in files_by_pr.values())
        more_pages = [
            (host, found, 2)
            for _, host, found in to_read
            if found.number in files_by_pr and has_more_by_pr.get(found.number)
        ]
        while more_pages and raw_total < MAX_BATCH_RAW_FILES:
            next_round: list[tuple[hosts.ReviewHost, hosts.Pull, int]] = []
            for host, found, page in more_pages:
                if raw_total >= MAX_BATCH_RAW_FILES or page > MAX_FILES // max(1, host.page):
                    break
                try:
                    rows = host.changes(found, page)
                except HostError as exc:
                    files_errors[found.number] = str(exc)
                    has_more_by_pr[found.number] = False
                    continue
                files_by_pr[found.number].extend(rows)
                raw_total += len(rows)
                still_more = _has_more(rows, host.page)
                has_more_by_pr[found.number] = still_more
                if still_more:
                    next_round.append((host, found, page + 1))
            more_pages = next_round

    has_unfetched_unknown = any(has_more_by_pr.values())

    multi = len(verified) + len(rejected) + len(missing_nums) > 1
    pull_rows: list[dict[str, Any]] = []
    check_entries: list[dict[str, Any]] = []
    per_pr_files: list[tuple[dict[str, Any], list[dict[str, Any]]]] = []
    linked_map: dict[str, dict[str, Any]] = {}
    linked_unread = False
    unfetched_files = 0
    total_added = 0
    total_deleted = 0

    for item, _, found in omitted_verified:
        number = found.number
        url = str(item.get("url") or "")
        pull_rows.append(
            {
                "number": number,
                "url": url,
                "title": str(item.get("title") or "")[:400],
                "at": str(item.get("at") or ""),
                "read": False,
                "omitted": True,
            }
        )
        check_entries.append({"number": number, "url": url, "omitted": True})

    for item, _, found in to_read:
        number = found.number
        url = str(item.get("url") or "")
        raw_about, pr_checks = facts_results.get(number, ({}, None))
        about = dict(raw_about)
        commits = {
            **(about.pop("_commits", None) or {}),
            **page_commits_by_pr.get(number, {}),
        }
        check_err = facts_errors.get(number, "")
        file_err = files_errors.get(number, "")
        pr_files = files_by_pr.get(number)
        if (
            checkout is not None
            and pr_files is not None
            and any(f.get("diffUnavailable") for f in pr_files)
        ):
            _fill_local_diffs(checkout, pr_files, commits)

        added = (
            about["added"]
            if type(about.get("added")) is int and about["added"] >= 0
            else (sum(_int(f.get("added")) for f in pr_files if isinstance(f, Mapping)) if pr_files else 0)
        )
        deleted = (
            about["deleted"]
            if type(about.get("deleted")) is int and about["deleted"] >= 0
            else (sum(_int(f.get("deleted")) for f in pr_files if isinstance(f, Mapping)) if pr_files else 0)
        )
        changed = (
            about["changed"]
            if type(about.get("changed")) is int and about["changed"] >= 0
            else (len(pr_files) if pr_files is not None else 0)
        )
        total_added += added
        total_deleted += deleted
        if pr_files is not None and changed > len(pr_files):
            unfetched_files += changed - len(pr_files)

        pr_problems = {}
        if check_err:
            pr_problems["checks"] = check_err
        if file_err:
            pr_problems["files"] = file_err

        row: dict[str, Any] = {
            "number": number,
            "url": url,
            "title": str(about.get("title") or item.get("title") or "")[:400],
            "body": str(about.get("body") or ""),
            "state": str(about.get("state") or "merged"),
            "base": str(about.get("base") or ""),
            "branch": str(about.get("branch") or ""),
            "added": added,
            "deleted": deleted,
            "changed": changed,
            "at": str(item.get("at") or ""),
            "read": not (check_err and file_err),
            **({"decision": str(about["decision"])} if about.get("decision") else {}),
            **({"reviewers": list(about["reviewers"])} if about.get("reviewers") else {}),
            **({"problems": pr_problems} if pr_problems else {}),
        }
        pull_rows.append(row)
        check_entries.append(
            {
                "number": number,
                "url": url,
                "checks": pr_checks,
                "checks_error": check_err,
                "omitted": False,
            }
        )
        if pr_files is not None:
            per_pr_files.append((row, pr_files))
        if about.get("linkedUnread"):
            linked_unread = True
        for link in about.get("linked") or []:
            if not isinstance(link, Mapping):
                continue
            key = str(link.get("id") or link.get("url") or link.get("ref") or "").lower()
            if not key:
                continue
            if key not in linked_map:
                linked_map[key] = {
                    "id": str(link.get("id") or ""),
                    "ref": str(link.get("ref") or ""),
                    "title": str(link.get("title") or "")[:400],
                    "url": str(link.get("url") or ""),
                    "state": str(link.get("state") or ""),
                    "checklist": list(link.get("checklist") or []),
                    "notes": str(link.get("notes") or ""),
                    "prs": [number],
                }
            elif number not in linked_map[key]["prs"]:
                linked_map[key]["prs"].append(number)

    for item, reason in rejected:
        number = item.get("number")
        pull_rows.append(
            {
                "number": number,
                "url": "",
                "title": str(item.get("title") or "")[:400],
                "at": str(item.get("at") or ""),
                "read": False,
                "problems": {"checks": reason, "files": reason},
            }
        )
        if isinstance(number, int):
            check_entries.append({"number": number, "url": "", "checks_error": reason, "omitted": False})

    for number in missing_nums:
        reason = f"PR #{number} is no longer in the activity journal, so Meridian could not read it."
        pull_rows.append(
            {
                "number": number,
                "url": "",
                "title": "",
                "at": "",
                "read": False,
                "missing": True,
                "problems": {"checks": reason, "files": reason},
            }
        )
        check_entries.append({"number": number, "url": "", "checks_error": reason, "omitted": False})

    combined_checks, checks_problem = _combine_checks(check_entries, host_name, multi)
    combined_files = _combine_files(per_pr_files)
    ranked_files = rank(combined_files)
    omitted_files = max(0, len(ranked_files) - MAX_FILES)
    kept_files = ranked_files[:MAX_FILES]
    shown_files, trim_notes = trim(kept_files)

    notes: list[str] = []
    if omitted_verified:
        omitted_n = len(omitted_verified)
        notes.append(
            f"Read the {len(to_read)} newest of {len(verified)} pull requests; "
            f"{omitted_n} older {'pull request was' if omitted_n == 1 else 'pull requests were'} "
            f"left out for size. See them on {host_name}."
        )
    if unfetched_files:
        notes.append(
            f"{unfetched_files:,} more {'file was' if unfetched_files == 1 else 'files were'} "
            f"not fetched from {host_name}. See the rest on {host_name}."
        )
    elif has_unfetched_unknown:
        notes.append(
            f"More files were not fetched from {host_name}. See the rest on {host_name}."
        )
    if omitted_files:
        notes.append(
            f"Showing the {len(kept_files)} highest-priority files of {len(ranked_files):,} fetched; "
            f"{omitted_files:,} lower-priority {'file was' if omitted_files == 1 else 'files were'} left out."
        )
    notes.extend(trim_notes)
    if any(f.get("shown") == "unavailable" for f in shown_files):
        notes.append(
            f"Inline diffs appear once these commits are fetched locally, or open any file on {host_name}."
        )

    problems: dict[str, str] = {}
    if checks_problem:
        problems["checks"] = checks_problem
    file_problems: list[str] = []
    if files_errors:
        unique_errors = list(dict.fromkeys(files_errors.values()))
        if len(files_errors) == len(to_read) and len(unique_errors) == 1:
            file_problems.append(unique_errors[0])
        else:
            for number, err in files_errors.items():
                file_problems.append(f"PR #{number}: {err}" if multi else err)
    if rejected:
        file_problems.append(rejected[0][1])
    if missing_nums:
        refs = ", ".join(f"#{n}" for n in missing_nums[:5])
        more = f" and {len(missing_nums) - 5} more" if len(missing_nums) > 5 else ""
        file_problems.append(
            f"{'Pull request' if len(missing_nums) == 1 else 'Pull requests'} {refs}{more} "
            "could not be found in the activity journal."
        )
    if file_problems:
        problems["files"] = " ".join(file_problems)
    if linked_unread:
        problems["linked"] = f"Linked issues could not be read from {host_name}."

    return {
        "source": "batch",
        **({"host": host_meta} if host_meta else {}),
        "pulls": pull_rows,
        "linked": list(linked_map.values()),
        "checks": combined_checks,
        "files": shown_files,
        "added": total_added,
        "deleted": total_deleted,
        "changed": len(ranked_files) + unfetched_files,
        "notes": notes,
        "problems": problems,
    }


_HUNK_RE = re.compile(r"^(@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@)(.*)$", re.MULTILINE)


def _tag_patch(patch: str, number: int) -> str:
    def replace(match: re.Match[str]) -> str:
        tail = match.group(2).strip()
        return f"{match.group(1)} PR #{number} · {tail}" if tail else f"{match.group(1)} PR #{number}"

    return _HUNK_RE.sub(replace, patch)


def _combine_files(
    per_pr: list[tuple[dict[str, Any], list[dict[str, Any]]]]
) -> list[dict[str, Any]]:
    """Combine changed files across pull requests in chronological order."""

    by_path: dict[str, dict[str, Any]] = {}
    for pr_meta, files in per_pr:
        number = pr_meta["number"]
        pr_url = pr_meta["url"]
        for raw in files:
            if not isinstance(raw, Mapping):
                continue
            path = str(raw.get("path") or "")
            if not path:
                continue
            was = str(raw.get("was") or "")
            kind = str(raw.get("kind") or "changed")
            added = _int(raw.get("added"))
            deleted = _int(raw.get("deleted"))
            patch = str(raw.get("patch") or "")
            binary = bool(raw.get("binary"))
            diff_unavailable = bool(raw.get("diffUnavailable"))
            anchor = str(raw.get("anchor") or "")
            file_url = str(raw.get("url") or "")
            pr_ref = {
                "number": number,
                "url": pr_url,
                "anchor": anchor,
                **({"fileUrl": file_url} if file_url else {}),
            }
            patch_entry = (number, patch, binary, added + deleted, diff_unavailable)

            # Follow renames across PRs inside the same batch.
            if was and was in by_path and path != was and path not in by_path:
                carried = by_path.pop(was)
                carried["path"] = path
                if not carried["was"]:
                    carried["was"] = was
                if carried["kind"] != "added":
                    carried["kind"] = "renamed"
                by_path[path] = carried

            if path not in by_path:
                by_path[path] = {
                    "path": path,
                    "was": was,
                    "kind": kind,
                    "added": added,
                    "deleted": deleted,
                    "anchor": anchor,
                    **({"url": file_url} if file_url else {}),
                    "prs": [pr_ref],
                    "_patches": [patch_entry],
                }
                continue

            entry = by_path[path]
            entry["added"] += added
            entry["deleted"] += deleted
            if kind == "deleted":
                entry["kind"] = "deleted"
            elif entry["kind"] != "added" and kind == "renamed":
                entry["kind"] = "renamed"
                if was and not entry["was"]:
                    entry["was"] = was
            if anchor:
                entry["anchor"] = anchor
            if file_url:
                entry["url"] = file_url
            if not any(ref["number"] == number for ref in entry["prs"]):
                entry["prs"].append(pr_ref)
            entry["_patches"].append(patch_entry)

    combined: list[dict[str, Any]] = []
    for entry in by_path.values():
        patches = entry.pop("_patches")
        if len(patches) == 1:
            _, patch, binary, _, unavailable = patches[0]
            partial = False
        else:
            parts = [_tag_patch(p, n) for n, p, _, _, _ in patches if p]
            patch = "\n".join(parts)
            binary = not patch and all(b for _, _, b, _, _ in patches)
            unavailable = not patch and not binary and any(u for _, _, _, _, u in patches)
            partial = bool(parts) and any(
                not p and not b and (sz > 0 or u) for _, p, b, sz, u in patches
            )
        combined.append(
            {
                **entry,
                "patch": patch,
                "binary": binary,
                **({"partial": True} if partial else {}),
                **({"diffUnavailable": True} if unavailable else {}),
            }
        )
    return combined


def _combine_checks(
    entries: list[dict[str, Any]], host_name: str, multi: bool
) -> tuple[dict[str, Any], str]:
    """Combine checks across a batch without ever turning missing data into a pass."""

    failed: list[dict[str, Any]] = []
    running: list[dict[str, Any]] = []
    failed_count = 0
    running_count = 0
    passed = 0
    skipped = 0
    more = False
    unread_prs: list[int] = []
    no_check_prs: list[int] = []
    read_count = 0
    errors: list[tuple[int, str]] = []
    omitted_count = 0

    for entry in entries:
        number = entry["number"]
        url = entry.get("url") or ""
        if entry.get("omitted"):
            omitted_count += 1
            unread_prs.append(number)
            continue
        err = entry.get("checks_error") or ""
        if err:
            unread_prs.append(number)
            errors.append((number, err))
            continue
        checks = entry.get("checks")
        state = checks.get("state") if isinstance(checks, Mapping) else ""
        if state not in ("failed", "running", "passed", "none"):
            unread_prs.append(number)
            reason = (
                str(checks.get("error") or "")
                if isinstance(checks, Mapping)
                else ""
            ) or f"Checks could not be read from {host_name}."
            errors.append((number, reason))
            continue
        if isinstance(checks, Mapping) and checks.get("error"):
            errors.append((number, str(checks["error"])))
        read_count += 1
        counts = checks.get("counts") if isinstance(checks.get("counts"), Mapping) else {}
        pr_failed = checks.get("failed") if isinstance(checks.get("failed"), list) else []
        pr_running = checks.get("running") if isinstance(checks.get("running"), list) else []
        failed_count += max(_int(counts.get("failed")), len(pr_failed))
        running_count += max(_int(counts.get("running")), len(pr_running))
        passed += _int(counts.get("passed"))
        skipped += _int(counts.get("skipped"))
        more = more or bool(checks.get("more"))
        for item in pr_failed:
            if isinstance(item, Mapping):
                failed.append(
                    {**item, **({"pr": number, "pullUrl": url} if multi else {})}
                )
        for item in pr_running:
            if isinstance(item, Mapping):
                running.append(
                    {**item, **({"pr": number, "pullUrl": url} if multi else {})}
                )
        if state == "none":
            no_check_prs.append(number)

    if failed_count > 0:
        state = "failed"
    elif unread_prs or read_count == 0:
        state = "unknown"
    elif running_count > 0:
        state = "running"
    elif passed > 0:
        state = "passed"
    else:
        state = "none"

    parts: list[str] = []
    if errors:
        unique = list(dict.fromkeys(err for _, err in errors))
        if len(errors) == len(entries) and len(unique) == 1:
            parts.append(unique[0])
        else:
            for number, err in errors[:3]:
                parts.append(f"PR #{number}: {err}" if multi else err)
            if len(errors) > 3:
                parts.append(f"and {len(errors) - 3} more could not be read.")
    if omitted_count:
        parts.append(
            f"Checks for {omitted_count} older {'pull request were' if omitted_count == 1 else 'pull requests were'} left out for size."
        )
    result: dict[str, Any] = {
        "state": state,
        "failed": failed[:20],
        "running": running[:20],
        "counts": {
            "failed": failed_count,
            "running": running_count,
            "passed": passed,
            "skipped": skipped,
        },
        "more": more,
    }
    if unread_prs:
        result["unreadPrs"] = unread_prs
    if no_check_prs:
        result["noCheckPrs"] = no_check_prs
    return result, " ".join(parts)


def _int(value: Any) -> int:
    return value if type(value) is int and value >= 0 else 0


def _host_scope(host: Any):
    scope_fn = getattr(host, "scope", None)
    return scope_fn() if callable(scope_fn) else nullcontext()


def _has_more(rows: list[dict[str, Any]], page_size: int) -> bool:
    if hasattr(rows, "has_more"):
        return bool(rows.has_more)
    return len(rows) >= page_size


_COMMIT_SHA = re.compile(r"[0-9a-f]{40}")


def _has_commit(where: Path, rev: str) -> bool:
    try:
        survey._git(where, "cat-file", "-e", f"{rev}^{{commit}}")
        return True
    except survey.SurveyError:
        return False


def _local_span(where: Path, commits: Mapping[str, str]) -> list[str] | None:
    """Resolve a read-only local commit range matching the pull request, if fetched."""

    def valid(name: str) -> str:
        sha = str(commits.get(name) or "").strip().lower()
        return sha if _COMMIT_SHA.fullmatch(sha) else ""

    common, source, target, merge = (
        valid("common"),
        valid("source"),
        valid("target"),
        valid("merge"),
    )
    if common and source and _has_commit(where, common) and _has_commit(where, source):
        return [common, source]
    if target and source and _has_commit(where, target) and _has_commit(where, source):
        try:
            base = survey._git(where, "merge-base", target, source).strip().lower()
            if _COMMIT_SHA.fullmatch(base):
                return [base, source]
        except survey.SurveyError:
            pass
    if target and merge and _has_commit(where, target) and _has_commit(where, merge):
        try:
            base = survey._git(where, "merge-base", target, merge).strip().lower()
            if base == target:
                return [target, merge]
        except survey.SurveyError:
            pass
    if merge and _has_commit(where, merge) and _has_commit(where, f"{merge}^1"):
        return [f"{merge}^1", merge]
    return None


def _fill_local_diffs(
    where: Path, files: list[dict[str, Any]], commits: Mapping[str, str]
) -> int:
    """Enrich host-listed files with hook-free local Git diffs when commits are local."""

    if not commits or not where.is_dir():
        return 0
    span = _local_span(where, commits)
    if not span:
        return 0
    try:
        local = {entry["path"]: entry for entry in _changed(where, span)}
    except (ReviewError, survey.SurveyError):
        return 0
    matched: list[dict[str, Any]] = []
    for file in files:
        hit = local.get(file["path"])
        if hit is None:
            continue
        file["added"] = hit["added"]
        file["deleted"] = hit["deleted"]
        file["binary"] = hit["binary"]
        if not file.get("was") and hit.get("was"):
            file["was"] = hit["was"]
        file.pop("diffUnavailable", None)
        matched.append(file)
    if matched:
        try:
            order = {f["path"]: idx for idx, f in enumerate(rank(matched))}
            prioritized = sorted(
                matched, key=lambda f: order.get(f["path"], len(order))
            )
            _load_patches(where, span, prioritized)
        except (ReviewError, survey.SurveyError):
            pass
    return len(matched)


# ------------------------------------------------------------ local branches


def local_change(path: Path, branch: str) -> dict[str, Any]:
    """Compare a session's branch with the branch it grew from."""

    branches = survey._branches(path)
    names = {b["name"] for b in branches}
    default = survey._default_branch(path, names)
    current = next((b["name"] for b in branches if _same(b["worktree"], path)), "")
    branch = branch or current
    row = next((b for b in branches if b["name"] == branch), None)
    if row is None:
        raise ReviewError("The session’s branch is no longer in this checkout.")
    # Git keeps this path. The one T3 reports is never followed.
    tree = Path(row["worktree"]) if row["worktree"] else None
    tree = tree if tree and tree.is_dir() else None
    head = f"refs/heads/{branch}"
    base, target = _fork(path, head, branch, default, current)
    where = tree or path
    span = [base] if tree else [base, head]
    files = _changed(where, span)
    loose: set[str] = set()
    if tree:
        loose = {f["path"] for f in _changed(where, ["HEAD"])}
        fresh = _untracked(where)
        loose |= {f["path"] for f in fresh}
        files += fresh
    total, files = len(files), rank(files)[:MAX_FILES]
    size = {side: sum(f[side] for f in files) for side in ("added", "deleted")}
    _load_patches(where, span, files)
    files, notes = trim(rank(files))
    if total > len(files):
        notes.append(f"This lists {len(files)} of {total} files.")
    result = {
        "source": "branch",
        "branch": branch,
        "base": target,
        "files": files,
        "notes": notes,
        **size,
        "changed": total,
        "shared": bool(tree) and _same(str(tree), path),
        "loose": len(loose),
    }
    if not files:
        result["note"] = (
            f"Nothing here differs from {target}."
            if target
            else "There are no changes to show."
        )
    return result


def _fork(
    path: Path, head: str, branch: str, default: str, current: str
) -> tuple[str, str]:
    """The nearest commit this work shares with the branch it will join."""

    refs = [
        (f"refs/remotes/origin/{default}", f"origin/{default}"),
        (f"refs/heads/{default}", default),
    ]
    if current != default:
        refs.append((f"refs/heads/{current}", current))
    best: tuple[int, str, str] | None = None
    for ref, name in refs:
        if name in ("", "origin/", branch):
            continue
        try:
            base = survey._git(path, "merge-base", ref, head).strip()
            ahead = int(survey._git(path, "rev-list", "--count", f"{base}..{head}"))
        except (survey.SurveyError, ValueError):
            continue
        # A branch cut from the work itself says nothing about where it began.
        if name == current != default and not ahead:
            continue
        if best is None or ahead < best[0]:
            best = (ahead, base, name)
    # Nothing to compare with, so only uncommitted work can be told apart.
    return best[1:] if best else (head, "")


def _diff(where: Path) -> list[str]:
    """A diff command that starts nothing a branch or its settings ask for.

    A branch can pick any filter Git knows about. Git LFS and others write to
    the checkout from there, so files are compared as they are.
    """

    names = survey._git(where, "config", "--list", "--name-only", "-z").split("\0")
    off = ["-c", "core.quotepath=false"]
    for name in {n.rpartition(".")[0] for n in names if n.startswith("filter.")}:
        if "=" in name:  # Git would read this setting as another one.
            raise ReviewError(
                "This checkout has a Git filter that can’t be turned off."
            )
        for setting in ("clean=", "process=", "required=false"):
            off += ["-c", f"{name}.{setting}"]
    return [
        *off,
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--no-color",
        "--find-renames",
        "--submodule=short",
        "--ignore-submodules=dirty",
    ]


def _changed(where: Path, span: list[str]) -> list[dict[str, Any]]:
    command = [*_diff(where), "--raw", "--numstat", "-z", *span, "--"]
    fields = survey._git(where, *command).split("\0")
    files: dict[str, dict[str, Any]] = {}
    at = 0
    while at < len(fields) and fields[at]:
        field = fields[at]
        if field.startswith(":"):
            letter = field.split(" ")[-1][:1]
            moved = letter in "RC"
            was, name = fields[at + 1], fields[at + (2 if moved else 1)]
            at += 3 if moved else 2
            files[name] = {
                "path": name,
                "was": was if moved else "",
                "kind": {"A": "added", "D": "deleted", "R": "renamed"}.get(
                    letter, "added" if letter == "C" else "changed"
                ),
                "added": 0,
                "deleted": 0,
                "patch": "",
                "binary": False,
            }
            continue
        added, deleted, name = field.split("\t", 2)
        if name:
            at += 1
        else:  # A rename lists both paths after the counts.
            name = fields[at + 2]
            at += 3
        if name in files:
            files[name].update(
                added=int(added) if added.isdigit() else 0,
                deleted=int(deleted) if deleted.isdigit() else 0,
                binary=added == "-",
            )
    return list(files.values())


def _untracked(where: Path) -> list[dict[str, Any]]:
    names = survey._git(where, "ls-files", "--others", "--exclude-standard", "-z")
    files = []
    for name in names.split("\0"):
        if (
            not name
            or name.startswith(survey._IGNORED)
            or PurePosixPath(name).name in survey._IGNORED
        ):
            continue
        if len(files) == MAX_FILES:
            break
        text, whole = _peek(where / name)
        lines = text.removesuffix("\n").split("\n") if text else []
        files.append(
            {
                "path": name,
                "was": "",
                "kind": "added",
                "added": len(lines),
                "deleted": 0,
                "patch": f"@@ -0,0 +1,{len(lines)} @@\n"
                + "\n".join("+" + line for line in lines)
                if lines
                else "",
                "binary": "\0" in text,
                "partial": not whole,
            }
        )
        if files[-1]["binary"]:
            files[-1].update(added=0, patch="")
    return files


def _open_untracked(path: Path) -> int:
    if os.name != "nt":
        return os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)

    # Windows has no O_NOFOLLOW. Open the reparse point itself, never its
    # target, even if a link replaces the file between listing and opening.
    import _winapi
    import msvcrt

    handle = _winapi.CreateFile(
        str(path),
        _winapi.GENERIC_READ,
        7,  # FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE
        0,
        _winapi.OPEN_EXISTING,
        0x00200000,  # FILE_FLAG_OPEN_REPARSE_POINT
        0,
    )
    try:
        return msvcrt.open_osfhandle(handle, os.O_RDONLY | os.O_BINARY)
    except OSError:
        _winapi.CloseHandle(handle)
        raise


def _peek(path: Path) -> tuple[str, bool]:
    """The start of an ordinary file. Links and devices are never followed."""

    try:
        if not stat.S_ISREG(path.lstat().st_mode):
            return "", True
        with os.fdopen(_open_untracked(path), "rb") as stream:
            if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
                return "", True
            data = stream.read(MAX_PATCH + 1)
    except OSError:
        return "", True
    text = data[:MAX_PATCH].decode("utf-8", "replace").replace("\r\n", "\n")
    return text, len(data) <= MAX_PATCH


def _load_patches(where: Path, span: list[str], files: list[dict[str, Any]]) -> None:
    """Read diffs one file at a time, so a huge file can't crowd out the rest."""

    command = [*_diff(where), "-p", *span, "--"]

    def load(file: dict[str, Any]) -> None:
        paths = [f":(literal){p}" for p in (file["was"], file["path"]) if p]
        try:
            text, whole = _peek_git(where, *command, *paths)
        except survey.SurveyError:
            return
        start = re.search(r"^@@", text, re.MULTILINE)
        file["patch"] = text[start.start() :] if start else ""
        file["partial"] = not whole

    wanted = [f for f in files if not f["patch"] and not f["binary"]]
    with ThreadPoolExecutor(8) as pool:
        list(pool.map(load, wanted[:PAGE]))


def _peek_git(path: Path, *args: str) -> tuple[str, bool]:
    """Read the start of what Git prints and stop it there."""

    try:
        process = subprocess.Popen(
            git_command(path, *args),
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            env=git_env(path),
        )
    except OSError as exc:
        raise survey.SurveyError("Git did not answer") from exc
    timer = threading.Timer(TIMEOUT, process.kill)
    timer.start()
    try:
        assert process.stdout
        data = process.stdout.read(MAX_PATCH + 1)
        whole = len(data) <= MAX_PATCH
        if not whole:
            process.kill()
        process.stdout.close()
        code = process.wait()
    finally:
        timer.cancel()
    if whole and code:
        raise survey.SurveyError("Git could not read this change")
    return data[:MAX_PATCH].decode("utf-8", "replace").replace("\r\n", "\n"), whole


# ------------------------------------------------------------ what to read first

_SOURCE = frozenset(
    "py r js mjs cjs jsx ts mts tsx go rs java kt swift c h cc cpp hpp cs rb php scala "
    "sh bash zsh fish ps1 sql lua ex exs hs jl vue svelte pl m mm dart stan".split()
)
_DOCS = frozenset("md mdx rst txt rmd qmd adoc rd".split())
_MEDIA = frozenset(
    "png jpg jpeg gif webp svg ico pdf mp3 wav ogg mp4 webm mov ttf otf woff woff2".split()
)
_LOCKS = frozenset(
    "package-lock.json npm-shrinkwrap.json yarn.lock pnpm-lock.yaml bun.lock bun.lockb "
    "uv.lock poetry.lock pipfile.lock pdm.lock cargo.lock gemfile.lock composer.lock "
    "go.sum renv.lock flake.lock mix.lock pubspec.lock podfile.lock package.resolved".split()
)
_MANIFESTS = frozenset(
    "package.json pyproject.toml setup.py setup.cfg pipfile environment.yml description "
    "cargo.toml go.mod gemfile composer.json pubspec.yaml build.gradle pom.xml "
    "package.swift mix.exs flake.nix".split()
)
_SIGN_IN = frozenset(
    "auth oauth oauth2 login logout signin signup password passwords passwd sso saml oidc "
    "jwt authn authenticate authentication authenticator mfa 2fa credential credentials".split()
)
_ALLOWS = frozenset(
    "authz authorize authorization permission permissions acl rbac csrf cors sandbox "
    "codeowners".split()
)
_KEYS = frozenset(
    "secret secrets keychain keyring vault crypto encrypt encryption decrypt cipher".split()
)


def _rules(*rows: tuple[int, str, str]) -> list[tuple[int, str, re.Pattern[str]]]:
    return [(w, why, re.compile(pattern, re.IGNORECASE)) for w, why, pattern in rows]


# These hold even inside a test or generated folder.
_ANYWHERE = _rules(
    (
        95,
        "May hold passwords or keys",
        r"(^|/)(\.env(\..+)?|\.npmrc|\.pypirc|\.netrc|id_(rsa|ed25519|ecdsa))$"
        r"|\.(pem|key|p12|pfx|keystore)$",
    ),
    (
        90,
        "Runs in CI",
        r"^\.github/(workflows|actions)/|(^|/)action\.ya?ml$|^\.(circleci|buildkite)/"
        r"|(^|/)(\.gitlab-ci\.yml|\.travis\.yml|\.?appveyor\.yml|jenkinsfile"
        r"|(azure|bitbucket)-pipelines\.yml|cloudbuild\.ya?ml)$",
    ),
    (
        80,
        "Can run on your computer",
        r"^(\.husky|\.githooks|\.devcontainer)/|^\.vscode/(tasks|settings|launch)\.json$"
        r"|(^|/)(\.envrc|\.rprofile|\.pre-commit-config\.yaml|lefthook\.yml"
        r"|\.mcp\.json)$|^\.claude/(settings.*\.json|hooks/)",
    ),
)
_PATHS = _rules(
    (
        75,
        "Changes the database",
        r"(^|/)(migrations?|alembic)/|\.sql$|(^|/)schema\.(prisma|rb)$",
    ),
    (
        70,
        "Instructs coding agents",
        r"(^|/)(agents|claude|gemini)(\.local)?\.md$|(^|/)skill\.md$"
        r"|^\.(claude|cursor|codex|agents)/|^\.github/copilot-instructions\.md$",
    ),
    (
        65,
        "Builds or releases the project",
        r"(^|/)(dockerfile[^/]*|docker-compose[^/]*|makefile|justfile|procfile"
        r"|\.goreleaser[^/]*|(vercel|netlify|fly)\.(json|toml))$|\.tf$"
        r"|(^|/)[^/]*(deploy|release|publish)[^/]*\.(sh|py|js|mjs|ts|rb|ya?ml|command)$",
    ),
    (45, "Can hide files from a diff", r"(^|/)\.gitattributes$"),
    (
        45,
        "Defines what other code can use",
        r"(^|/)(namespace|openapi[^/]*|swagger[^/]*)$|\.(proto|graphql|d\.ts)$",
    ),
)

_SECRET = re.compile(
    github_issues._TOKEN_PATTERN.pattern
    + r"|-----BEGIN [A-Z ]*PRIVATE KEY|AKIA[0-9A-Z]{16}|\bsk-[A-Za-z0-9_-]{20,}"
    r"|\bxox[abprs]-[A-Za-z0-9-]{10,}|\bAIza[0-9A-Za-z_-]{35}"
    r"|(?i:password|passwd|secret|api[_-]?key|token)[\"']?\s*[:=]\s*[\"'][^\"'\s]{12,}[\"']"
)
# Characters that make code read differently from what will run.
_HIDDEN = re.compile(
    "[\u200b\u202a-\u202e\u2060-\u2064\u2066-\u2069\U000e0000-\U000e007f]"
)
_SKIPS = re.compile(
    r"\b(it|test|describe)\.(skip|only|todo)\b|\bpytest\.(mark\.)?(skip|xfail)|\bskip(_on_\w+|_if\w*)?\("
    r"|@(unittest\.skip|Ignore|Disabled)\b|\bt\.Skip\(|#\[ignore\]"
)
_CREDENTIAL = re.compile(
    r"passw(or)?d|secret|api[_-]?key|authoriz|authenticat|bearer|(access|refresh)[_-]?token|private[_-]?key|credential",
    re.IGNORECASE,
)
_LAUNCHES = re.compile(
    r"\bsubprocess\b|\bos\.(system|popen|exec\w+)\(|\bchild_process\b|shell\s*=\s*True"
    r"|\bsystem2?\(|\bprocessx::|\beval\(|\bexec\.Command\(|\bnew Function\("
)
_ERASES = re.compile(
    r"\brm -\w*[rf]|\brmtree\(|\bos\.(remove|unlink|rmdir)\(|\.unlink\(|\bunlink\("
    r"|\bfs\.rm|\bfile\.remove\(|\b(DROP|TRUNCATE) (TABLE|DATABASE|SCHEMA)\b|\bDELETE FROM\b",
    re.IGNORECASE,
)
_PUBLIC = re.compile(
    r"export\s+(default\s+)?(async\s+)?(function|const|let|class|type|interface|enum)\b"
    r"|(async\s+)?(def|class)\s+[A-Za-z]|pub\s+(async\s+)?(fn|struct|enum|trait)\b"
    r"|func\s+(\([^)]*\)\s*)?[A-Z]|public\s|[A-Za-z][\w.]*\s*(<-|=)\s*function\b"
)
_TEST_DIRS = frozenset(
    "test tests __tests__ testthat e2e cypress __snapshots__ _snaps testdata fixtures "
    "_vcr cassettes".split()
)
_TEST_NAME = re.compile(
    r"^(test[_-].+|.+[._-](test|tests|spec)\.[^.]+|.+Tests?\.(java|kt|cs|swift)|conftest\.py|.+\.snap)$"
)
_GENERATED = re.compile(
    r"(^|/)(dist|vendor|node_modules|third_party|__generated__)/|(^|/)man/[^/]+\.rd$"
    r"|\.min\.(js|css)$|\.(js|css)\.map$|[._-](pb2?|generated|gen)\.[a-z.]+$|_pb2(_grpc)?\.py$",
    re.IGNORECASE,
)
FIRST = 40


def rank(files: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Order files by where a mistake would cost most, and say why.

    These are places to look first. Nothing here claims to have found a fault.
    """

    tested = {_stem(f["path"]) for f in files if _role(f["path"]) == "test"}
    ranked = []
    for file in files:
        role = _role(file["path"])
        found = _hard_signs(file, role)
        if not role:
            found += _soft_signs(file, tested)
        found.sort(key=lambda sign: -sign[0])
        suffix = _suffix(file["path"])
        resting = 5 if suffix in _SOURCE else 0 if suffix in _DOCS else 3
        weight = found[0][0] if found else resting
        group = "first" if weight >= FIRST else role or "then"
        ranked.append(
            {
                **file,
                "group": group,
                "reasons": [reason for _, reason in found[:3]] or [_plain(file, role)],
                "_order": (
                    ("first", "then", "test", "generated", "lock").index(group),
                    -weight - 0.1 * len(found),
                    -(file["added"] + file["deleted"]),
                    file["path"],
                ),
            }
        )
    ranked.sort(key=lambda file: file["_order"])
    for file in ranked:
        del file["_order"]
    return ranked


def _role(path: str) -> str:
    """Files that are read last: tests, machine output and lock files."""

    name = PurePosixPath(path).name
    folders = {part.lower() for part in PurePosixPath(path).parts[:-1]}
    if name.lower() in _LOCKS:
        return "lock"
    if _TEST_NAME.match(name) or folders & _TEST_DIRS:
        return "test"
    return "generated" if _GENERATED.search(path) else ""


def _hard_signs(file: dict[str, Any], role: str) -> list[tuple[float, str]]:
    """Signs that matter wherever they are, so no folder can hide them."""

    added = [line[1:] for line in file["patch"].split("\n") if line.startswith("+")]
    text = "\n".join(added)
    signs: list[tuple[float, str]] = []
    if _SECRET.search(text):
        signs.append((100, "May contain a password or key"))
    if _HIDDEN.search(text) or _HIDDEN.search(file["path"]):
        signs.append((98, "Contains hidden characters"))
    if role != "lock":
        signs += [(w, why) for w, why, seen in _ANYWHERE if seen.search(file["path"])]
    if role == "test":
        lost = file["deleted"] - file["added"]
        if file["kind"] == "deleted":
            signs.append((60, "Deletes a test file"))
        elif lost >= 10:
            signs.append((58, f"Drops {lost:,} lines of tests"))
        if _SKIPS.search(text):
            signs.append((57, "Skips or narrows a test"))
    if file["binary"] and _suffix(file["path"]) in _SOURCE:
        signs.append((70, "Changed, with no diff to read"))
    return signs


def _soft_signs(file: dict[str, Any], tested: set[str]) -> list[tuple[float, str]]:
    path, suffix = file["path"], _suffix(file["path"])
    name = PurePosixPath(path).name.lower()
    signs = [(w, why) for w, why, seen in _PATHS if seen.search(path)]
    if name in _MANIFESTS or re.match(r"requirements.*\.(txt|in)$", name):
        signs.append((60, "Sets dependencies"))
    if suffix in _DOCS:
        return signs
    words = _words(path)
    for wanted, reason in (
        (_SIGN_IN, "Handles sign-in"),
        (_ALLOWS, "Handles permissions"),
        (_KEYS, "Handles secrets"),
    ):
        if words & wanted:
            signs.append((78, reason))
    lines = file["patch"].split("\n")
    added = [line[1:] for line in lines if line.startswith("+")]
    removed = [line[1:] for line in lines if line.startswith("-")]
    source = suffix in _SOURCE
    if source:
        if not any(w == 78 for w, _ in signs) and _CREDENTIAL.search(
            "\n".join(added + removed)
        ):
            signs.append((52, "Mentions passwords or access"))
        if _ERASES.search("\n".join(added)):
            signs.append((50, "Can delete files or data"))
        if _LAUNCHES.search("\n".join(added)):
            signs.append((48, "Can run other code"))
        kept = set(added)
        if any(_PUBLIC.match(line) and line not in kept for line in removed):
            signs.append((41, "Changes something other code may use"))
    elif file["binary"] and suffix not in _MEDIA:
        signs.append((42, "Can’t be read as a diff"))
    size = file["added"] + file["deleted"]
    if file["kind"] == "deleted":
        signs.append((46 if source else 30, "Deletes this file"))
    elif file["deleted"] >= 50 and file["deleted"] > 2 * file["added"]:
        signs.append((47 if source else 30, f"Deletes {file['deleted']:,} lines"))
    elif size >= 300:
        signs.append((43 if source else 25, f"Changes {size:,} lines"))
    if source and file["kind"] != "deleted" and size >= 5:
        if not any(_covers(test, _stem(path)) for test in tested):
            signs.append((20, "No test changed with it"))
    return signs


def _plain(file: dict[str, Any], role: str) -> str:
    size = file["added"] + file["deleted"]
    if role:
        return {"test": "Test", "generated": "Looks generated", "lock": "Lock file"}[
            role
        ]
    if file["binary"]:
        return "Not a text file"
    if file["kind"] == "added":
        return "New file"
    if file.get("diffUnavailable"):
        if file["kind"] == "renamed":
            return "Renamed and changed"
        if _suffix(file["path"]) in _DOCS:
            return "Documentation"
        return "Changed"
    if file["kind"] == "renamed" and not size:
        return "Moved, nothing else"
    if _suffix(file["path"]) in _DOCS:
        return "Documentation"
    return "Small edit" if size < 30 else f"Changes {size:,} lines"


def _suffix(path: str) -> str:
    return PurePosixPath(path).suffix.lower()[1:]


def _words(path: str) -> set[str]:
    split = re.sub(r"([a-z0-9])([A-Z])", r"\1 \2", path)
    return {word.lower() for word in re.split(r"[^A-Za-z0-9]+", split) if word}


def _stem(path: str) -> str:
    """The name a source file and its test have in common."""

    pure = PurePosixPath(path)
    stem = re.sub(r"\.(test|tests|spec)$", "", pure.stem, flags=re.IGNORECASE)
    stem = re.sub(r"^test[_-]|[_-](test|tests|spec)$|Tests?$", "", stem)
    if stem.lower() in ("index", "__init__", "mod", "main") and pure.parent.name:
        stem = pure.parent.name
    return re.sub(r"[^a-z0-9]+", "_", stem.lower()).strip("_")


def _covers(test: str, source: str) -> bool:
    return bool(source) and (test == source or test.startswith(source + "_"))


def trim(files: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], list[str]]:
    """Spend the room for diffs in reading order and say what was left out."""

    left, cut, dropped = MAX_TOTAL, 0, 0
    result = []
    for file in files:
        lines = file["patch"].split("\n") if file["patch"] else []
        kept = [
            line if len(line) <= MAX_WIDTH else line[:MAX_WIDTH] + "…"
            for line in lines[:MAX_LINES]
        ]
        text = "\n".join(kept)
        short = (
            file.get("partial")
            or len(lines) > MAX_LINES
            or any(len(line) > MAX_WIDTH for line in lines)
        )
        shown = ""
        if file["binary"]:
            text, shown = "", "binary"
        elif not text and file.get("diffUnavailable"):
            shown = "unavailable"
        elif not text and file["added"] + file["deleted"]:
            shown = "large"
        elif len(text) > left:
            text, shown = "", "large"
        elif short:
            shown = "cut"
            cut += 1
        dropped += shown == "large"
        left -= len(text)
        result.append(
            {
                **{
                    k: v
                    for k, v in file.items()
                    if k not in ("binary", "partial", "diffUnavailable")
                },
                "patch": text,
                "shown": shown,
            }
        )
    notes = []
    if cut:
        notes.append(
            f"{cut} long {'diff is' if cut == 1 else 'diffs are'} cut short here."
        )
    if dropped:
        notes.append(
            f"{dropped} {'diff is' if dropped == 1 else 'diffs are'} left out here for size."
        )
    return result, notes


# ------------------------------------------------------------------ helpers


def _same(value: str, path: Path) -> bool:
    try:
        return bool(value) and Path(value).resolve() == path.resolve()
    except OSError:
        return False
