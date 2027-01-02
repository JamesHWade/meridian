"""Which merged pull requests mention each open task.

A mention says that work was done near a task, not that the task is done. It is
enough to tell a fresh task from one that somebody has already been at.
"""

from __future__ import annotations

import datetime as dt
import json
import subprocess
from collections.abc import Iterable, Mapping
from concurrent.futures import ThreadPoolExecutor
from typing import Any

if __package__:
    from . import github_issues
else:
    import github_issues

# Each issue brings its timeline with it, so a long list goes out in parts.
REPOS_AT_ONCE = 8
WORKERS = 3
LATEST = 50
NAMED = 10


def merged(pulls: Iterable[Mapping[str, Any]], *, more: bool = False) -> dict[str, Any] | None:
    """What a task keeps: how many, the newest few and when this was read.

    ``more`` says that the host left some out. Then finding none says nothing.
    """
    newest = sorted(pulls, key=lambda pull: pull["at"], reverse=True)
    if more and not newest:
        return None
    return {
        "count": len(newest),
        "pulls": [dict(pull) for pull in newest[:NAMED]],
        "at": dt.datetime.now(dt.UTC).isoformat(timespec="seconds").replace("+00:00", "Z"),
        **({"more": True} if more else {}),
    }


def latest(last: dict[str, Any] | None, now: dict[str, Any] | None) -> dict[str, Any] | None:
    """What is known after another reading.

    Merged work stays merged, so a reading that failed or left some out can add
    to the last one but never take away from it.
    """
    if not last or not now or not now.get("more"):
        return now or last
    named = {pull["url"] for pull in last["pulls"]}
    new = [pull for pull in now["pulls"] if pull["url"] not in named]
    if last["count"] > len(named):
        # It may have counted any that aren't newer than these, without naming them.
        oldest = last["pulls"][-1]["at"]
        new = [pull for pull in new if pull["at"] > oldest]
    pulls = sorted([*new, *last["pulls"]], key=lambda pull: pull["at"], reverse=True)
    return {
        **now,
        "count": max(now["count"], last["count"] + len(new)),
        "pulls": pulls[:NAMED],
    }


def add(result: dict[str, Any]) -> dict[str, Any]:
    """Add ``merged`` to each GitHub task in ``result``.

    A task whose mentions can't be read goes without. That is not the same as
    having none.
    """
    wanted: dict[str, list[tuple[int, dict[str, Any]]]] = {}
    for task in result["tasks"]:
        repo, _, number = task["id"].removeprefix("gh:").rpartition("#")
        wanted.setdefault(repo, []).append((int(number), task))
    repos = sorted(wanted)
    parts = [repos[n : n + REPOS_AT_ONCE] for n in range(0, len(repos), REPOS_AT_ONCE)]
    found: dict[str, dict[int, dict[str, Any] | None]] = {}
    if parts:
        with ThreadPoolExecutor(WORKERS) as pool:
            for answer in pool.map(_read, parts):
                found.update(answer)
    for repo, tasks in wanted.items():
        for number, task in tasks:
            if about := found.get(repo, {}).get(number):
                task["merged"] = about
    return result


def _read(repos: list[str]) -> dict[str, dict[int, dict[str, Any] | None]]:
    """The mentions of each open issue, for the repositories that answered."""
    names, parts, variables = [], [], {}
    for index, repo in enumerate(repos):
        owner, name = repo.split("/", 1)
        names += [f"$owner{index}: String!", f"$name{index}: String!"]
        variables |= {f"owner{index}": owner, f"name{index}": name}
        parts.append(
            f"""repo{index}: repository(owner: $owner{index}, name: $name{index}) {{
    issues(first: 100, states: OPEN, orderBy: {{field: CREATED_AT, direction: DESC}}) {{
      nodes {{
        number
        timelineItems(last: {LATEST}, itemTypes: [CROSS_REFERENCED_EVENT]) {{
          pageInfo {{ hasPreviousPage }}
          nodes {{ ... on CrossReferencedEvent {{ source {{ ... on PullRequest {{
            number title state mergedAt repository {{ nameWithOwner }}
          }} }} }} }}
        }}
      }}
    }}
  }}"""
        )
    query = "query(" + ", ".join(names) + ") {\n" + "\n".join(parts) + "\n}"
    try:
        answer = json.loads(github_issues._run_gh(query, variables).stdout)
        data, problems = answer.get("data"), answer.get("errors") or []
        broken = {str((problem.get("path") or [""])[0]) for problem in problems}
    except (OSError, subprocess.SubprocessError, ValueError, TypeError, AttributeError, IndexError):
        return {}
    # An error that names no repository could be about any of them.
    if not isinstance(data, Mapping) or "" in broken:
        return {}
    found = {}
    for index, repo in enumerate(repos):
        listed = data.get(f"repo{index}")
        issues = listed.get("issues") if isinstance(listed, Mapping) else None
        if f"repo{index}" in broken or not isinstance(issues, Mapping):
            continue
        found[repo] = {
            issue["number"]: _merged(issue, repo) for issue in github_issues._nodes(issues)
        }
    return found


def _merged(issue: Mapping[str, Any], home: str) -> dict[str, Any] | None:
    owner = home.partition("/")[0].casefold()
    timeline = issue.get("timelineItems")
    events = timeline.get("nodes") if isinstance(timeline, Mapping) else None
    found: dict[tuple[str, int], dict[str, Any]] = {}
    for event in events if isinstance(events, list) else []:
        pull = event.get("source") if isinstance(event, Mapping) else None
        if not isinstance(pull, Mapping) or pull.get("state") != "MERGED":
            continue
        number, where = pull.get("number"), pull.get("repository")
        repo = where.get("nameWithOwner") if isinstance(where, Mapping) else None
        # Anyone can mention a public issue from a repository of their own.
        if (
            type(number) is not int
            or not isinstance(repo, str)
            or not github_issues._REPO_PATTERN.fullmatch(repo)
            or repo.partition("/")[0].casefold() != owner
        ):
            continue
        found[repo.casefold(), number] = {
            "repo": repo,
            "number": number,
            "title": " ".join(github_issues._text(pull.get("title")).split())[:300],
            "url": f"https://github.com/{repo}/pull/{number}",
            "at": github_issues._text(pull.get("mergedAt")),
        }
    page = timeline.get("pageInfo") if isinstance(timeline, Mapping) else None
    # Without an answer, some may be missing.
    whole = isinstance(page, Mapping) and page.get("hasPreviousPage") is False
    return merged(found.values(), more=not whole)
