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


def merged(pulls: Iterable[Mapping[str, Any]]) -> dict[str, Any]:
    """What a task keeps: how many, the newest few and when this was read."""
    newest = sorted(pulls, key=lambda pull: pull["at"], reverse=True)
    return {
        "count": len(newest),
        "pulls": [dict(pull) for pull in newest[:NAMED]],
        "at": dt.datetime.now(dt.UTC).isoformat(timespec="seconds").replace("+00:00", "Z"),
    }


def add(result: dict[str, Any]) -> dict[str, Any]:
    """Add ``merged`` to each GitHub task in ``result``.

    A project whose mentions can't be read is named in ``mentionsUnread``, and
    its tasks go without. That is not the same as having none.
    """
    wanted: dict[str, list[tuple[int, dict[str, Any]]]] = {}
    places: dict[str, set[str]] = {}
    for task in result["tasks"]:
        repo, _, number = task["id"].removeprefix("gh:").rpartition("#")
        wanted.setdefault(repo, []).append((int(number), task))
        places.setdefault(repo, set()).add(task["project"])
    repos = sorted(wanted)
    parts = [repos[n : n + REPOS_AT_ONCE] for n in range(0, len(repos), REPOS_AT_ONCE)]
    found: dict[str, dict[int, list[dict[str, Any]]]] = {}
    if parts:
        with ThreadPoolExecutor(WORKERS) as pool:
            for answer in pool.map(_read, parts):
                found.update(answer)
    for repo, tasks in wanted.items():
        for number, task in tasks:
            if repo in found and number in found[repo]:
                task["merged"] = merged(found[repo][number])
    result["mentionsUnread"] = sorted(
        {place for repo in repos if repo not in found for place in places[repo]}
    )
    return result


def _read(repos: list[str]) -> dict[str, dict[int, list[dict[str, Any]]]]:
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
            issue["number"]: _pulls(issue, repo) for issue in github_issues._nodes(issues)
        }
    return found


def _pulls(issue: Mapping[str, Any], home: str) -> list[dict[str, Any]]:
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
    return list(found.values())
