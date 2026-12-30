"""Match verified GitHub activity to the local project's actual remote."""

from __future__ import annotations

import datetime as dt
import json
import subprocess

if __package__:
    from .github_issues import _run_gh, _validated_projects
else:
    from github_issues import _run_gh, _validated_projects

_PR = "mergedAt isDraft author { login } mergedBy { login }"
_ISSUE = (
    """
closedAt
timelineItems(last: 1, itemTypes: [CLOSED_EVENT]) {
  nodes {
    ... on ClosedEvent {
      actor { login }
      closer { ... on PullRequest { """
    + _PR
    + """ } }
    }
  }
}
"""
)


def _queries(repos, since):
    # Multiple plain repo: qualifiers are a union in GitHub issue search.
    # Keep each search short and batch all initial pages in one GraphQL call.
    pending = {}
    for kind, prefix in (
        ("pr", "is:pr is:merged merged:"),
        ("issue", "is:issue is:closed closed:"),
    ):
        base = f"{prefix}>={since}"
        query = base
        n = 0
        for repo in repos:
            clause = " repo:" + repo
            if len(query + clause) > 240 and query != base:
                pending[f"{kind}{n}"] = (query, None)
                n += 1
                query = base
            query += clause
        pending[f"{kind}{n}"] = (query, None)
    return pending


def _request(pending):
    definitions, selections, variables = [], ["viewer {login}"], {}
    for alias, (query, cursor) in pending.items():
        q, c = "q_" + alias, "c_" + alias
        definitions.extend([f"${q}: String!", f"${c}: String"])
        variables[q], variables[c] = query, cursor
        name, fields = (
            ("PullRequest", _PR) if alias.startswith("pr") else ("Issue", _ISSUE)
        )
        selections.append(f"""
          {alias}: search(type: ISSUE, query: ${q}, first: 100, after: ${c}) {{
            nodes {{ ... on {name} {{
              number title url repository {{ nameWithOwner }} {fields}
            }} }}
            pageInfo {{ hasNextPage endCursor }}
          }}""")
    return "query(" + ", ".join(definitions) + ") {" + " ".join(
        selections
    ) + "}", variables


def _personal_pr(pr, who):
    return bool(
        pr.get("mergedAt")
        and not pr.get("isDraft")
        and any(
            (pr.get(field) or {}).get("login", "").lower() == who
            for field in ("author", "mergedBy")
        )
    )


def _event(item, kind, who, bindings, since):
    repo = (item.get("repository") or {}).get("nameWithOwner", "").lower()
    number = item.get("number")
    at = item.get("mergedAt" if kind == "pr" else "closedAt")
    if repo not in bindings or type(number) is not int or number < 1 or not at:
        return None
    if dt.datetime.fromisoformat(at) < since:
        return None
    if kind == "pr":
        if not item.get("mergedAt") or item.get("isDraft"):
            return None
        personal = _personal_pr(item, who)
    else:
        closures = (item.get("timelineItems") or {}).get("nodes") or []
        closure = (closures[-1] or {}) if closures else {}
        personal = (closure.get("actor") or {}).get(
            "login", ""
        ).lower() == who or _personal_pr(closure.get("closer") or {}, who)
    project, remote = bindings[repo]
    path = "pull" if kind == "pr" else "issues"
    return dict(
        kind=kind,
        project=project,
        repo=remote,
        number=number,
        title=item.get("title") or "",
        url=f"https://github.com/{remote}/{path}/{number}",
        at=at,
        personal=personal,
    )


def fetch(projects: list[dict], since: str) -> dict:
    entries, invalid = _validated_projects(projects)
    bindings = {repo.lower(): (pid, repo) for pid, repo in entries}
    errors = list(invalid.values())
    result = {"viewer": "", "events": [], "teammates": [], "errors": errors}
    if not bindings:
        return result
    try:
        start = dt.datetime.fromisoformat(since)
        if start.tzinfo is None:
            raise ValueError
    except (ValueError, TypeError):
        errors.append("Invalid activity start time")
        return result
    pending = _queries([r for _, r in entries], since)
    events = {}
    teammates = {}
    for _ in range(10):
        try:
            completed = _run_gh(*_request(pending))
            payload = json.loads(completed.stdout)
        except (subprocess.TimeoutExpired, OSError, ValueError):
            errors.append("GitHub is unavailable. Check your connection and gh login.")
            break
        if completed.returncode or payload.get("errors"):
            errors.append(
                "GitHub returned partial results. Missing activity will be retried."
            )
        data = payload.get("data") or {}
        viewer = (data.get("viewer") or {}).get("login")
        if not viewer or result["viewer"] and result["viewer"] != viewer:
            errors.append("Could not verify the same GitHub account for each page.")
            break
        result["viewer"] = viewer
        more = {}
        for alias, (query, _) in pending.items():
            page = data.get(alias) or {}
            if not isinstance(page.get("nodes"), list) or not page.get("pageInfo"):
                errors.append("Incomplete activity page. Retrying on the next check.")
                continue
            kind = "pr" if alias.startswith("pr") else "issue"
            for node in page["nodes"]:
                event = _event(node or {}, kind, viewer.lower(), bindings, start)
                if not event:
                    continue
                if kind == "pr" and not event["personal"]:
                    teammates[(event["repo"], event["number"])] = event
                else:
                    events[(event["repo"], event["number"])] = event
            if page["pageInfo"].get("hasNextPage"):
                cursor = page["pageInfo"].get("endCursor")
                if cursor:
                    more[alias] = (query, cursor)
                else:
                    errors.append("Incomplete pagination. Retrying on the next check.")
        if not more:
            break
        pending = more
    else:
        errors.append(
            "GitHub search reached its page limit. Activity may be incomplete."
        )
    result["events"] = sorted(
        events.values(), key=lambda event: event["at"], reverse=True
    )
    result["teammates"] = sorted(
        teammates.values(), key=lambda event: event["at"], reverse=True
    )
    return result
