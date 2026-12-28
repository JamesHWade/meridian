"""Read-only GitHub issue ingestion through the user's authenticated ``gh`` CLI."""

from __future__ import annotations

import json
import os
import re
import subprocess
from collections.abc import Mapping
from typing import Any

if __package__:
    from . import inventory
    from .identity import on_github
else:
    import inventory
    from identity import on_github


_GH_TIMEOUT_SECONDS = 20
_MAX_NOTES_LENGTH = 280
_MAX_CHECKS = 20
_MAX_CHECK_LENGTH = 400
_FINISH_HEADINGS = (
    "acceptance",
    "checklist",
    "done when",
    "definition of done",
    "success criteria",
)
_BULLET_RE = re.compile(r"^ ?(?:[-*+]|\d+[.)])\s+(?P<text>\S.*)$")
_TRIAGE_ROLES = frozenset(
    {
        "needs-triage",
        "needs-info",
        "ready-for-agent",
        "ready-for-human",
        "wontfix",
    }
)
_BLOCKED_LABELS = frozenset({"blocked", "needs-info", "wontfix"})

# GitHub repository names are deliberately narrower than a generic path.  In
# particular, do not let a URL, an extra path component, or an option-like
# value reach ``gh``.  An owner never has a dot, so an address on another host,
# such as ``dev.azure.com/team``, is not a repository name either.
_REPO_PATTERN = re.compile(
    r"[A-Za-z0-9](?:[A-Za-z0-9_-]*[A-Za-z0-9])?/[A-Za-z0-9](?:[A-Za-z0-9_.-]*[A-Za-z0-9])?"
)
_PART_OF_RE = re.compile(
    r"^\W*part of\s+(?P<repo>[\w.-]+/[\w.-]+)?#(?P<number>\d+)", re.I | re.M
)
_TOKEN_PATTERN = re.compile(
    r"(?:gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+)", re.IGNORECASE
)


def fetch(projects: list[dict]) -> dict:
    """Fetch open GitHub issues for selected projects without writing to GitHub.

    ``projects`` is a list of dictionaries containing a non-empty ``id`` and a
    repository in strict ``owner/name`` form.  All valid repositories are read
    in one GraphQL request; a failure for one repository does not discard the
    other repositories' issues.
    """

    valid, validation_errors = _validated_projects(projects)
    result: dict[str, Any] = {
        "tasks": [],
        "efforts": [],
        "errors": dict(validation_errors),
        "fetched": [],
        "truncated": [],
    }
    if not valid:
        return result

    query, variables, aliases = _graphql_request(valid)
    try:
        completed = _run_gh(query, variables)
    except subprocess.TimeoutExpired:
        message = "GitHub CLI request timed out"
        result["errors"].update({project_id: message for project_id, _ in valid})
        return result
    except FileNotFoundError:
        message = "GitHub CLI (gh) is not installed"
        result["errors"].update({project_id: message for project_id, _ in valid})
        return result
    except OSError as error:
        message = f"could not run GitHub CLI: {_safe_message(error)}"
        result["errors"].update({project_id: message for project_id, _ in valid})
        return result

    # gh also returns a nonzero status for a valid partial GraphQL result.
    if completed.returncode != 0 and not completed.stdout.strip():
        detail = _safe_message(completed.stderr)
        message = "GitHub CLI request failed"
        if detail:
            message = f"{message}: {detail}"
        result["errors"].update({project_id: message for project_id, _ in valid})
        return result

    try:
        payload = json.loads(completed.stdout)
    except (TypeError, ValueError):
        message = "GitHub CLI returned invalid JSON"
        result["errors"].update({project_id: message for project_id, _ in valid})
        return result

    data, graphql_errors = _graphql_data(payload, aliases)
    if data is None:
        message = graphql_errors or "GitHub returned no repository data"
        result["errors"].update({project_id: message for project_id, _ in valid})
        return result

    # A GraphQL error without a repository path means the whole query is not
    # trustworthy.  Path-specific errors are handled per repository below.
    global_error = graphql_errors if isinstance(graphql_errors, str) else ""
    for project_id, repo in valid:
        alias = aliases[project_id]
        repo_data = data.get(alias)
        if global_error:
            result["errors"][project_id] = global_error
            continue
        if repo_data is None:
            result["errors"][project_id] = "repository not found or inaccessible"
            continue
        try:
            tasks, efforts, is_truncated = _repository_tasks(
                project_id, repo, repo_data
            )
        except ValueError as error:
            result["errors"][project_id] = _safe_message(error)
            continue
        result["tasks"].extend(tasks)
        result["efforts"].extend(efforts)
        result["fetched"].append(project_id)
        if is_truncated:
            result["truncated"].append(project_id)

    # An issue is an effort when others belong to it.
    parents = {task["parent"] for task in result["tasks"]}
    result["efforts"] = [
        effort
        for effort in result["efforts"]
        if effort["finished"] or effort["id"] in parents
    ]
    return result


def _validated_projects(
    projects: list[dict],
) -> tuple[list[tuple[str, str]], dict[str, str]]:
    if not isinstance(projects, list):
        raise TypeError("projects must be a list of dictionaries")

    valid: list[tuple[str, str]] = []
    errors: dict[str, str] = {}
    seen_ids: set[str] = set()
    for index, project in enumerate(projects):
        if not isinstance(project, dict):
            raise TypeError(f"project at index {index} must be a dictionary")
        project_id = project.get("id")
        if (
            not isinstance(project_id, str)
            or not project_id
            or project_id != project_id.strip()
            or any(character.isspace() for character in project_id)
        ):
            raise ValueError(f"project at index {index} has an invalid id")
        if project_id in seen_ids:
            raise ValueError(f"duplicate project id: {project_id}")
        seen_ids.add(project_id)

        repo = project.get("repo")
        # Never name a project from another host to GitHub.
        if repo and not on_github(project):
            errors[project_id] = "this project is not on GitHub"
            continue
        if not isinstance(repo, str) or _REPO_PATTERN.fullmatch(repo) is None:
            errors[project_id] = "invalid repository; expected owner/name"
            continue
        valid.append((project_id, repo))
    return valid, errors


def _graphql_request(
    projects: list[tuple[str, str]],
) -> tuple[str, dict[str, str], dict[str, str]]:
    definitions: list[str] = []
    selections: list[str] = []
    variables: dict[str, str] = {}
    aliases: dict[str, str] = {}
    for index, (project_id, repo) in enumerate(projects):
        alias = f"repo{index}"
        owner, name = repo.split("/", 1)
        owner_variable = f"owner{index}"
        name_variable = f"name{index}"
        definitions.extend(
            (f"${owner_variable}: String!", f"${name_variable}: String!")
        )
        variables[owner_variable] = owner
        variables[name_variable] = name
        aliases[project_id] = alias
        selections.append(
            f"""{alias}: repository(owner: ${owner_variable}, name: ${name_variable}) {{
    issues(first: 100, states: OPEN, orderBy: {{field: CREATED_AT, direction: DESC}}) {{
      nodes {{
        number
        title
        body
        url
        createdAt
        labels(first: 50) {{ nodes {{ name }} }}
        parent {{ number repository {{ nameWithOwner }} }}
        subIssuesSummary {{ total completed }}
        closedByPullRequestsReferences(first: 10, includeClosedPrs: false) {{
          nodes {{ number state repository {{ nameWithOwner }} }}
        }}
        blockedBy(first: 20) {{
          nodes {{ number state repository {{ nameWithOwner }} }}
        }}
        subIssues(first: 50) {{
          nodes {{
            number title state stateReason closedAt repository {{ nameWithOwner }}
          }}
        }}
      }}
      pageInfo {{ hasNextPage }}
    }}
  }}"""
        )
    query = "query(" + ", ".join(definitions) + ") {\n" + "\n".join(selections) + "\n}"
    return query, variables, aliases


def _run_gh(query: str, variables: dict[str, str]) -> subprocess.CompletedProcess[str]:
    request = json.dumps(
        {"query": query, "variables": variables}, separators=(",", ":")
    )
    environment = os.environ.copy()
    environment.update({"GH_PROMPT_DISABLED": "1", "GH_NO_UPDATE_NOTIFIER": "1"})
    return subprocess.run(
        ["gh", "api", "graphql", "--method", "POST", "--input", "-"],
        input=request,
        encoding="utf-8",
        errors="replace",
        capture_output=True,
        check=False,
        shell=False,
        timeout=_GH_TIMEOUT_SECONDS,
        env=environment,
    )


def _graphql_data(
    payload: Any, aliases: Mapping[str, str]
) -> tuple[Mapping[str, Any] | None, str]:
    if not isinstance(payload, Mapping):
        return None, "GitHub returned an unexpected response"

    errors_by_alias: dict[str, list[str]] = {}
    global_errors: list[str] = []
    raw_errors = payload.get("errors", [])
    if isinstance(raw_errors, list):
        for error in raw_errors:
            if not isinstance(error, Mapping):
                continue
            message = _safe_message(error.get("message")) or "GraphQL request failed"
            path = error.get("path")
            alias = (
                path[0]
                if isinstance(path, list) and path and isinstance(path[0], str)
                else None
            )
            if alias in aliases.values():
                errors_by_alias.setdefault(alias, []).append(message)
            else:
                global_errors.append(message)

    data = payload.get("data")
    if not isinstance(data, Mapping):
        return None, "; ".join(global_errors) or "GitHub returned no repository data"

    # Keep path-specific failures available to the caller by making the
    # corresponding repository null.  A global error is returned as a single
    # message and causes all repositories to be treated as failed.
    if global_errors:
        return data, "; ".join(global_errors)
    for alias, messages in errors_by_alias.items():
        # A repository with a field-level error cannot be considered fetched.
        # The sentinel is private and only used by ``fetch`` below.
        if isinstance(data, dict):
            data[alias] = {"__meridian_error__": "; ".join(messages)}
    return data, ""


def _repository_tasks(
    project_id: str, repo: str, repository: Any
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], bool]:
    if not isinstance(repository, Mapping):
        raise ValueError("GitHub returned invalid repository data")
    if "__meridian_error__" in repository:
        raise ValueError(str(repository["__meridian_error__"]))
    issues = repository.get("issues")
    if not isinstance(issues, Mapping):
        raise ValueError("GitHub returned invalid issue data")
    nodes = issues.get("nodes", [])
    if not isinstance(nodes, list):
        raise ValueError("GitHub returned invalid issue list")

    tasks: list[dict[str, Any]] = []
    efforts: list[dict[str, Any]] = []
    for issue in nodes:
        if not isinstance(issue, Mapping) or _is_pull_request(issue):
            continue
        state = issue.get("state")
        if state is not None and str(state).upper() != "OPEN":
            continue
        number = issue.get("number")
        if isinstance(number, bool) or not isinstance(number, int) or number < 1:
            continue
        labels = _label_names(issue.get("labels"))
        issue_url = issue.get("url")
        if not isinstance(issue_url, str) or not issue_url:
            issue_url = f"https://github.com/{repo}/issues/{number}"
        body = issue.get("body")
        pulls = []
        for pr in _nodes(issue.get("closedByPullRequestsReferences")):
            target = pr.get("repository")
            name = target.get("nameWithOwner") if isinstance(target, Mapping) else None
            if (
                pr.get("state") == "OPEN"
                and isinstance(name, str)
                and _REPO_PATTERN.fullmatch(name)
            ):
                pulls.append({"repo": name, "number": pr["number"]})
        # The child list below can be truncated or belong to another project.
        summary = issue.get("subIssuesSummary")
        has_children = (
            isinstance(summary, Mapping)
            and isinstance(summary.get("total"), int)
            and isinstance(summary.get("completed"), int)
            and summary["total"] > summary["completed"]
        )
        blockers = [
            _issue_id(blocker, repo)
            for blocker in _nodes(issue.get("blockedBy"))
            if blocker.get("state") == "OPEN"
        ]
        efforts.append(
            {
                "id": f"gh:{repo}#{number}",
                "project": project_id,
                "began": _text(issue.get("createdAt")),
                "goal": inventory.purpose(body),
                "finished": [
                    _finished_child(child, repo)
                    for child in _nodes(issue.get("subIssues"))
                    if child.get("state") == "CLOSED"
                ],
            }
        )
        tasks.append(
            {
                "id": f"gh:{repo}#{number}",
                "project": project_id,
                "title": _text(issue.get("title")),
                "notes": _excerpt(body),
                "source": "github",
                "ref": f"#{number}",
                "url": issue_url,
                "role": _triage_role(labels),
                "parent": _parent_id(issue, repo),
                **({"openPulls": pulls} if pulls else {}),
                **({"hasOpenChildren": True} if has_children else {}),
                "blockedBy": blockers,
                "requires": "",
                "status": "blocked" if blockers or _is_blocked(labels) else "todo",
                "sourceBlocked": _is_blocked(labels),
                "checklist": _finish_line(body),
            }
        )
    page_info = issues.get("pageInfo")
    truncated = isinstance(page_info, Mapping) and bool(page_info.get("hasNextPage"))
    return tasks, efforts, truncated


def _nodes(connection: Any) -> list[Mapping[str, Any]]:
    nodes = connection.get("nodes") if isinstance(connection, Mapping) else None
    return [
        node
        for node in (nodes if isinstance(nodes, list) else [])
        if isinstance(node, Mapping) and isinstance(node.get("number"), int)
    ]


def _issue_id(issue: Mapping[str, Any], home: str) -> str:
    repository = issue.get("repository")
    name = repository.get("nameWithOwner") if isinstance(repository, Mapping) else None
    # The portfolio spells its own repository names, so keep that spelling.
    if not isinstance(name, str) or name.casefold() == home.casefold():
        name = home
    else:
        name = name.casefold()
    return f"gh:{name}#{issue['number']}"


def _finished_child(issue: Mapping[str, Any], repo: str) -> dict[str, Any]:
    child = {
        "id": _issue_id(issue, repo),
        "title": _text(issue.get("title")),
        "at": _text(issue.get("closedAt")),
    }
    if issue.get("stateReason") in ("NOT_PLANNED", "DUPLICATE"):
        child["dropped"] = True
    return child


def _parent_id(issue: Mapping[str, Any], repo: str) -> str:
    """The issue this one belongs to, by GitHub's own link or its first words."""

    parent = issue.get("parent")
    if isinstance(parent, Mapping) and isinstance(parent.get("number"), int):
        return _issue_id(parent, repo)
    named = _PART_OF_RE.search(_text(issue.get("body")))
    if not named:
        return ""
    name = named["repo"].casefold() if named["repo"] else repo
    return f"gh:{name}#{named['number']}"


def _is_pull_request(issue: Mapping[str, Any]) -> bool:
    if issue.get("isPullRequest") is True:
        return True
    pull_request = issue.get("pullRequest")
    return pull_request is not None and pull_request is not False


def _label_names(labels: Any) -> list[str]:
    if isinstance(labels, Mapping):
        labels = labels.get("nodes", [])
    if not isinstance(labels, list):
        return []
    names: list[str] = []
    for label in labels:
        if isinstance(label, Mapping) and isinstance(label.get("name"), str):
            names.append(label["name"].casefold())
    return names


def _triage_role(labels: list[str]) -> str:
    for label in labels:
        if label in _TRIAGE_ROLES:
            return label
    return ""


def _is_blocked(labels: list[str]) -> bool:
    return any(
        label in _BLOCKED_LABELS or label.endswith("/blocked") for label in labels
    )


def _finish_line(body: Any) -> list[dict[str, Any]]:
    """How the issue says it will be done: boxes, bullets or a sentence."""

    if not isinstance(body, str):
        return []
    section = inventory._section_lines(body, _FINISH_HEADINGS)
    checks = inventory._ticket_checklist("\n".join(section) if section else body)
    if section and not checks:
        for line in section:
            bullet = _BULLET_RE.match(line)
            if bullet:
                checks.append({"text": bullet.group("text").strip(), "done": False})
            elif checks and line.strip():
                checks[-1]["text"] += " " + line.strip()
        prose = " ".join(" ".join(section).split())
        if not checks and prose:
            checks = [{"text": prose, "done": False}]
    return [
        {**check, "text": check["text"][:_MAX_CHECK_LENGTH]}
        for check in checks[:_MAX_CHECKS]
    ]


def _excerpt(body: Any) -> str:
    if not isinstance(body, str):
        return ""
    excerpt = " ".join(body.split())
    if len(excerpt) > _MAX_NOTES_LENGTH:
        return excerpt[:_MAX_NOTES_LENGTH].rstrip() + "…"
    return excerpt


def _text(value: Any) -> str:
    return value if isinstance(value, str) else ""


def _safe_message(value: Any) -> str:
    if value is None:
        return ""
    message = str(value).strip().splitlines()[0] if str(value).strip() else ""
    message = _TOKEN_PATTERN.sub("[redacted]", message)
    return message[:300]


__all__ = ["fetch"]
