"""Read-only evidence from personal merged PRs for local ``.scratch`` tickets."""

from __future__ import annotations

import json
import re
import subprocess
from collections.abc import Mapping
from datetime import datetime, timezone
from typing import Any

if __package__:
    from . import github_issues, inventory
else:  # pragma: no cover
    import github_issues
    import inventory


_run_gh = github_issues._run_gh
_PATH = re.compile(r"^\.scratch/[^/]+/issues/[^/]+\.md$")
_DONE = frozenset({"complete", "completed", "closed", "done", "resolved"})
_MAX_FILE_PAGES = 100


def fetch(
    projects: list[dict], tasks: list[dict], events: list[dict]
) -> tuple[list[dict], list[str]]:
    """Return checked local-ticket evidence from verified personal merged PRs."""

    errors: list[str] = []
    repos = dict(github_issues._validated_projects(projects)[0])
    if not isinstance(tasks, list):
        return [], ["tasks must be a list"]
    local = local_tickets(tasks, repos)
    pending = personal_merges(events, local, repos, errors)
    if not pending:
        return [], errors
    changed = _changed_files(pending, errors)
    return _read_tickets(changed, local, errors), errors


def local_tickets(tasks: list[dict], repos: Mapping[str, str]) -> dict[str, list[dict]]:
    """Tickets a merge could finish, by project."""

    local: dict[str, list[dict]] = {}
    for task in tasks:
        if not isinstance(task, Mapping) or task.get("source") != "local":
            continue
        project, ref = task.get("project"), task.get("ref")
        if (
            not isinstance(project, str)
            or project not in repos
            or not isinstance(ref, str)
            or _PATH.fullmatch(ref) is None
            or not all(isinstance(task.get(key), str) for key in ("id", "title"))
        ):
            continue
        local.setdefault(project, []).append(task)
    return local


def personal_merges(events, local, repos, errors):
    if not isinstance(events, list):
        _add(errors, "events must be a list")
        return []

    selected: dict[tuple[str, str, int], dict[str, Any]] = {}
    for event in events:
        if (
            not isinstance(event, Mapping)
            or event.get("kind") != "pr"
            or event.get("personal") is not True
        ):
            continue
        project, repo, number = (
            event.get("project"),
            event.get("repo"),
            event.get("number"),
        )
        if (
            not isinstance(project, str)
            or project not in local
            or not isinstance(repo, str)
            or repo.casefold() != repos[project].casefold()
            or isinstance(number, bool)
            or not isinstance(number, int)
            or number < 1
        ):
            continue
        at = _time(event.get("at"))
        if at is None:
            _add(errors, f"ignored PR {repo}#{number}: invalid UTC timestamp")
            continue
        key = (project, repo.casefold(), number)
        if key not in selected or at > selected[key]["at"]:
            selected[key] = {"project": project, "at": at}

    grouped: dict[tuple[str, int], dict[str, Any]] = {}
    for (project, repo, number), event in selected.items():
        grouped.setdefault(
            (repo, number), {"repo": repos[project], "number": number, "events": []}
        )["events"].append(event)
    return [
        dict(spec, alias=f"pr{i}", cursor=None)
        for i, spec in enumerate(grouped.values())
    ]


def _changed_files(pending, errors):
    changed: dict[tuple[str, int], dict[str, Any]] = {}
    pages: dict[tuple[str, int], int] = {}
    while pending:
        data, alias_errors = _query(*_pr_query(pending), errors)
        if data is None:
            return {}
        next_pending: list[dict[str, Any]] = []
        for spec in pending:
            key = (spec["repo"].casefold(), spec["number"])
            if spec["alias"] in alias_errors:
                _add(
                    errors,
                    f"GitHub PR files unavailable for {spec['repo']}#{spec['number']}: {alias_errors[spec['alias']]}",
                )
                changed.pop(key, None)
                continue
            repository = data.get(spec["alias"])
            pull = (
                repository.get("pullRequest")
                if isinstance(repository, Mapping)
                else None
            )
            files = pull.get("files") if isinstance(pull, Mapping) else None
            merged = pull.get("mergedAt") if isinstance(pull, Mapping) else None
            if not isinstance(files, Mapping) or (
                key not in changed and _time(merged) is None
            ):
                _add(
                    errors,
                    f"GitHub returned no merged PR files for {spec['repo']}#{spec['number']}",
                )
                changed.pop(key, None)
                continue
            nodes = files.get("nodes")
            if not isinstance(nodes, list):
                _add(
                    errors,
                    f"GitHub returned invalid PR files for {spec['repo']}#{spec['number']}",
                )
                changed.pop(key, None)
                continue
            item = changed.setdefault(
                key,
                {
                    "repo": spec["repo"],
                    "number": spec["number"],
                    "paths": set(),
                    "events": spec["events"],
                },
            )
            item["paths"].update(
                n["path"]
                for n in nodes
                if isinstance(n, Mapping) and isinstance(n.get("path"), str)
            )
            info = files.get("pageInfo")
            if isinstance(info, Mapping) and info.get("hasNextPage") is True:
                cursor, count = info.get("endCursor"), pages.get(key, 0) + 1
                if (
                    not isinstance(cursor, str)
                    or not cursor
                    or count >= _MAX_FILE_PAGES
                ):
                    _add(
                        errors,
                        f"GitHub PR files truncated for {spec['repo']}#{spec['number']}",
                    )
                    changed.pop(key, None)
                    continue
                pages[key] = count
                next_pending.append(dict(spec, cursor=cursor))
        pending = next_pending

    return changed


def candidates(changed, local):
    """Tickets whose own file a pull request changed."""

    found: dict[tuple[str, str], dict[str, Any]] = {}
    for pr in changed.values():
        for event in pr["events"]:
            for task in local.get(event["project"], []):
                if task["ref"] in pr["paths"]:
                    key = (pr["repo"].casefold(), task["ref"])
                    found.setdefault(
                        key, {"repo": pr["repo"], "path": task["ref"], "items": []}
                    )["items"].append((task, pr, event))
    return found


def _read_tickets(changed, local, errors):
    found = candidates(changed, local)
    if not found:
        return []

    specs = [
        {"alias": f"file{i}", "repo": item["repo"], "path": item["path"]}
        for i, item in enumerate(found.values())
    ]
    data, alias_errors = _query(*_object_query(specs), errors)
    if data is None:
        return []
    texts: dict[tuple[str, str], str] = {}
    for spec in specs:
        if spec["alias"] in alias_errors:
            _add(
                errors,
                f"GitHub ticket unavailable at {spec['repo']}:{spec['path']}: {alias_errors[spec['alias']]}",
            )
            continue
        repository = data.get(spec["alias"])
        obj = repository.get("object") if isinstance(repository, Mapping) else None
        if spec["alias"] not in data:
            _add(errors, "Incomplete ticket results. Retrying on the next check.")
        if isinstance(obj, Mapping) and isinstance(obj.get("text"), str):
            texts[(spec["repo"].casefold(), spec["path"])] = obj["text"]

    return snapshots(found, texts)


def snapshots(candidates, texts):
    latest: dict[str, tuple[datetime, int, dict[str, Any]]] = {}
    for key, item in candidates.items():
        body = texts.get(key)
        if body is None:
            continue
        title = inventory._ticket_title(body, item["path"].rsplit("/", 1)[-1][:-3])
        fields, raw_checks = (
            inventory._ticket_fields(body),
            inventory._ticket_checklist(body),
        )
        checks = [
            {"text": check["text"], "done": bool(check["done"])}
            for check in raw_checks
            if isinstance(check, Mapping) and isinstance(check.get("text"), str)
        ]
        status = str(fields.get("status", "")).strip().strip("*_`~").casefold()
        if status == "wontfix":
            continue
        done = status in _DONE or (
            bool(checks) and all(check["done"] for check in checks)
        )
        if not done and not any(check["done"] for check in checks):
            continue
        for task, pr, event in item["items"]:
            if _title(title) != _title(task["title"]):
                continue
            at = event["at"]
            snapshot = {
                "id": task["id"],
                "project": task["project"],
                "repo": item["repo"],
                "ref": item["path"],
                "pr": pr["number"],
                "at": at.isoformat().replace("+00:00", "Z"),
                "checklist": checks,
                "done": done,
            }
            rank = (at, pr["number"])
            if task["id"] not in latest or rank > latest[task["id"]][:2]:
                latest[task["id"]] = (*rank, snapshot)
    return [value[2] for value in sorted(latest.values(), key=lambda value: value[:2])]


def _pr_query(specs: list[dict[str, Any]]) -> tuple[str, dict[str, Any]]:
    definitions, selections, variables = [], [], {}
    for i, spec in enumerate(specs):
        owner, name = spec["repo"].split("/", 1)
        owner_var, name_var, number_var = f"owner{i}", f"name{i}", f"number{i}"
        definitions += [
            f"${owner_var}: String!",
            f"${name_var}: String!",
            f"${number_var}: Int!",
        ]
        variables.update({owner_var: owner, name_var: name, number_var: spec["number"]})
        after = ""
        if spec.get("cursor") is not None:
            cursor_var = f"cursor{i}"
            definitions.append(f"${cursor_var}: String!")
            variables[cursor_var] = spec["cursor"]
            after = f", after: ${cursor_var}"
        selections.append(
            f"{spec['alias']}: repository(owner: ${owner_var}, name: ${name_var}) "
            f"{{ pullRequest(number: ${number_var}) {{ mergedAt files(first: 100{after}) "
            "{ nodes { path } pageInfo { hasNextPage endCursor } } } }"
        )
    return "query(" + ", ".join(definitions) + ") {" + " ".join(
        selections
    ) + "}", variables


def _object_query(specs: list[dict[str, str]]) -> tuple[str, dict[str, str]]:
    definitions, selections, variables = [], [], {}
    for i, spec in enumerate(specs):
        owner, name = spec["repo"].split("/", 1)
        owner_var, name_var, expression_var = f"owner{i}", f"name{i}", f"expression{i}"
        definitions += [
            f"${owner_var}: String!",
            f"${name_var}: String!",
            f"${expression_var}: String!",
        ]
        variables.update(
            {owner_var: owner, name_var: name, expression_var: f"HEAD:{spec['path']}"}
        )
        selections.append(
            f"{spec['alias']}: repository(owner: ${owner_var}, name: ${name_var}) "
            f"{{ object(expression: ${expression_var}) {{ ... on Blob {{ text }} }} }}"
        )
    return "query(" + ", ".join(definitions) + ") {" + " ".join(
        selections
    ) + "}", variables


def _query(
    query: str, variables: dict[str, Any], errors: list[str]
) -> tuple[Mapping[str, Any] | None, dict[str, str]]:
    try:
        result = _run_gh(query, variables)
    except subprocess.TimeoutExpired:
        _add(errors, "GitHub CLI request timed out")
        return None, {}
    except FileNotFoundError:
        _add(errors, "GitHub CLI (gh) is not installed")
        return None, {}
    except OSError as error:
        _add(errors, f"could not run GitHub CLI: {str(error).splitlines()[0][:300]}")
        return None, {}
    stdout = getattr(result, "stdout", "")
    if not isinstance(stdout, str) or not stdout.strip():
        _add(errors, "GitHub CLI request failed")
        return None, {}
    try:
        payload = json.loads(stdout)
    except (TypeError, ValueError):
        _add(errors, "GitHub CLI returned invalid JSON")
        return None, {}
    if not isinstance(payload, Mapping):
        _add(errors, "GitHub returned an unexpected response")
        return None, {}
    alias_errors: dict[str, str] = {}
    raw_errors = (
        payload.get("errors") if isinstance(payload.get("errors"), list) else []
    )
    for error in raw_errors:
        if not isinstance(error, Mapping):
            continue
        message = _safe(error.get("message")) or "GraphQL request failed"
        path = error.get("path")
        alias = (
            path[0]
            if isinstance(path, list) and path and isinstance(path[0], str)
            else None
        )
        if alias:
            alias_errors[alias] = message
        else:
            _add(errors, message)
    data = payload.get("data")
    if not isinstance(data, Mapping):
        _add(errors, "Missing ticket results. Retrying on the next check.")
        return None, {}
    return data, alias_errors


def _time(value: Any) -> datetime | None:
    if not isinstance(value, str):
        return None
    try:
        value = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return value.astimezone(timezone.utc) if value.tzinfo else None


def _title(value: str) -> str:
    return " ".join(value.split()).casefold()


def _safe(value: Any) -> str:
    return github_issues._TOKEN_PATTERN.sub("[redacted]", str(value or "").strip())[
        :300
    ]


def _add(errors: list[str], message: str) -> None:
    if message and message not in errors:
        errors.append(message)


__all__ = ["fetch"]
