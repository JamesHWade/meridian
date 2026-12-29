"""The player's completed Azure DevOps pull requests, and the tickets they finish."""

from __future__ import annotations

import datetime as dt
import threading
from collections.abc import Mapping
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote, unquote

if __package__:
    from . import azure_cli, github_tickets
    from .azure_cli import Denied, Missing, Unavailable
    from .identity import HostError
else:
    import azure_cli
    import github_tickets
    from azure_cli import Denied, Missing, Unavailable
    from identity import HostError

PAGE = 100
MAX_PAGES = 10
FILES = 2000  # The most changed files Azure DevOps puts on one page.
WORKERS = 4  # Each request starts the tool afresh.


@dataclass(frozen=True)
class Repository:
    key: str
    org: str
    path: str  # Where it is read, by ids alone.


def fetch(projects: list[dict], since: str) -> dict[str, Any]:
    """Completed pull requests the player wrote or completed since a time.

    A project may carry its own ``since``. Repositories that couldn't be read in
    full come back in ``unread``.
    """

    viewer = azure_cli.account()
    events: dict[tuple[str, int], dict] = {}
    errors: list[str] = []
    missing: list[str] = []
    troubles: dict[str, list[str]] = {}  # What went wrong, and where.
    unread: set[str] = set()
    outage = ""
    down = threading.Event()  # Nothing else will be answered this time.

    def read(repository: Repository, start: dt.datetime, me: str):
        if down.is_set():
            return None
        try:
            return _completed(repository, start, me)
        except Unavailable:
            down.set()
            raise

    wanted = _by_org(projects)
    with ThreadPoolExecutor(WORKERS) as pool:
        for org, mine in wanted.items():
            keys = [p["host"]["key"] for p in mine]
            if outage:
                unread.update(keys)
                continue
            try:
                me = _me(org)
                found = _repositories(org)
            except Unavailable:
                raise
            except HostError as exc:
                errors.append(_about(org, exc))
                unread.update(keys)
                continue
            jobs = {}
            for project in mine:
                key = project["host"]["key"]
                if repository := found.get(key):
                    start = dt.datetime.fromisoformat(project.get("since", since))
                    jobs[key] = pool.submit(read, repository, start, me)
                else:
                    unread.add(key)
                    missing.append(_name(key))
            by_key = {p["host"]["key"]: p["id"] for p in mine}
            for key, job in jobs.items():
                try:
                    answer = job.result()
                except Unavailable as exc:
                    outage, answer = str(exc), None
                if answer is None:
                    unread.add(key)
                    continue
                pulls, problem = answer
                if problem:
                    unread.add(key)
                    troubles.setdefault(problem, []).append(_name(key))
                for number, pull in pulls.items():
                    events[key, number] = _event(pull, number, key, by_key[key])
    # Each thing that went wrong is said once, however many places it touched.
    if missing:
        errors.append(_missing(missing, viewer))
    errors.extend(f"{_listed(names)}: {problem}" for problem, names in troubles.items())
    return {
        "viewer": viewer,
        "events": sorted(events.values(), key=lambda e: e["at"], reverse=True),
        "errors": [outage, *errors] if outage else errors,
        "unread": sorted(unread),
    }


def tickets(
    projects: list[dict], tasks: list[dict], merges: list[dict]
) -> tuple[list[dict], list[str]]:
    """Local tickets those pull requests changed, as the default branch has them."""

    errors: list[str] = []
    repos = {p["id"]: p["host"]["key"] for p in projects}
    local = github_tickets.local_tickets(tasks, repos)
    pending = github_tickets.personal_merges(merges, local, repos, errors)
    found: dict[str, dict[str, Repository]] = {}
    changed = {}
    for pull in pending:
        key, number = pull["repo"], pull["number"]
        org = _org(key)
        try:
            if org not in found:
                found[org] = _repositories(org)
            if key not in found[org]:
                raise Missing("Azure DevOps could not find this.")
            paths = _changed(found[org][key], number)
        except Unavailable as exc:
            # The merges are already known, so they mustn't be lost with this.
            return [], [*errors, str(exc)]
        except HostError as exc:
            errors.append(f"Changed files in {_name(key)} pull request {number}: {exc}")
            continue
        changed[key, number] = {**pull, "paths": paths}
    candidates = github_tickets.candidates(changed, local)
    texts = {}
    for (key, path), item in candidates.items():
        if not azure_cli.passable(path):
            continue  # Left for the player to finish, on every system alike.
        try:
            answer = azure_cli.get(
                _org(key),
                found[_org(key)][item["repo"]].path + "/items",
                **{"path": "/" + path, "includeContent": "true", "$format": "json"},
            )
            if not isinstance(answer.get("content"), str):
                raise HostError("Azure DevOps sent an incomplete answer.")
            texts[key, path] = answer["content"]
        except Missing:
            continue  # The ticket has since been moved or deleted.
        except Unavailable as exc:
            # The merges are already known, so they mustn't be lost with this.
            return [], [*errors, str(exc)]
        except HostError as exc:
            errors.append(f"Ticket {path} in {_name(key)}: {exc}")
    return github_tickets.snapshots(candidates, texts), errors


def _me(org: str) -> str:
    """The player's id in this organization, which its pull requests use."""

    # This address has only ever had a preview version.
    answer = azure_cli.get(org, "_apis/connectionData", "7.1-preview.1")
    user = answer.get("authenticatedUser")
    who = user.get("id") if isinstance(user, Mapping) else None
    if not azure_cli.is_id(who):
        raise Denied("Azure DevOps did not say who is signed in.")
    return who.lower()


def _repositories(org: str) -> dict[str, Repository]:
    """Every repository the player can open there, by the identity Meridian uses."""

    found = {}
    for row in azure_cli.rows(azure_cli.get(org, "_apis/git/repositories")):
        project = row.get("project")
        if not isinstance(project, Mapping):
            continue
        names, ids = (project.get("name"), row.get("name")), (project.get("id"), row.get("id"))
        if all(isinstance(n, str) for n in names) and all(map(azure_cli.is_id, ids)):
            words = [quote(n.strip().lower(), safe="") for n in (org, *names)]
            key = "dev.azure.com/" + "/".join(words)
            found[key] = Repository(
                key, org, f"{ids[0]}/_apis/git/repositories/{ids[1]}"
            )
    return found


def _completed(
    repository: Repository, start: dt.datetime, me: str
) -> tuple[dict[int, Mapping[str, Any]], str]:
    """The player's pull requests, and what kept this from being all of them."""

    mine: dict[int, Mapping[str, Any]] = {}
    problem = ""
    try:
        for page in range(MAX_PAGES):
            answer = azure_cli.get(
                repository.org,
                repository.path + "/pullrequests",
                **{
                    "searchCriteria.status": "completed",
                    "searchCriteria.queryTimeRangeType": "closed",
                    "searchCriteria.minTime": _stamp(start),
                    "$top": str(PAGE),
                    "$skip": str(page * PAGE),
                },
            )
            pulls = azure_cli.rows(answer)
            for pull in pulls:
                number, at = pull.get("pullRequestId"), _time(pull.get("closedDate"))
                if pull.get("status") != "completed":
                    continue
                if type(number) is not int or number < 1 or at is None:
                    problem = "a completed pull request came back without its number or time. Meridian will try again."
                    continue
                if at < start:
                    continue
                wrote, closed = _who(pull, "createdBy"), _who(pull, "closedBy")
                if me != wrote and not closed:
                    # Lists can leave this out. The pull request itself says.
                    pull = azure_cli.get(
                        repository.org, f"{repository.path}/pullrequests/{number}"
                    )
                    wrote, closed = _who(pull, "createdBy"), _who(pull, "closedBy")
                    if me != wrote and not closed:
                        problem = f"Azure DevOps did not say who completed pull request {number}. Meridian will try again."
                        continue
                if me in (wrote, closed):
                    mine[number] = {**pull, "closedDate": _stamp(at)}
            if len(pulls) < PAGE:
                return mine, problem
        return mine, "too many completed pull requests to read at once. Some may be missing."
    except Unavailable:
        raise  # It would be the same for every repository.
    except HostError as exc:
        return mine, str(exc)


def _changed(repository: Repository, number: int) -> set[str]:
    """Every path a pull request changed, from its last push."""

    pull = f"{repository.path}/pullRequests/{number}/iterations"
    pushes = [
        row["id"]
        for row in azure_cli.rows(azure_cli.get(repository.org, pull))
        if type(row.get("id")) is int
    ]
    if not pushes:
        raise HostError("Azure DevOps sent an incomplete answer.")
    paths: set[str] = set()
    skip = 0
    for _ in range(MAX_PAGES):
        answer = azure_cli.get(
            repository.org,
            f"{pull}/{max(pushes)}/changes",
            **{"$top": str(FILES), "$skip": str(skip)},
        )
        for change in azure_cli.rows(answer, "changeEntries"):
            item = change.get("item")
            path = item.get("path") if isinstance(item, Mapping) else None
            if isinstance(path, str):
                paths.add(path.lstrip("/"))
        following = answer.get("nextSkip")
        if type(following) is not int or following <= skip:
            return paths
        skip = following
    raise HostError("This pull request changed too many files to read.")


def _event(pull: Mapping[str, Any], number: int, key: str, project: str) -> dict:
    org, area, name = key.split("/")[1:]
    title = pull.get("title")
    return {
        "kind": "pr",
        "project": project,
        "repo": key,
        "number": number,
        "title": title if isinstance(title, str) else "",
        "url": f"https://dev.azure.com/{org}/{area}/_git/{name}/pullrequest/{number}",
        "at": pull["closedDate"],
        "personal": True,
    }


def _by_org(projects: list[dict]) -> dict[str, list[dict]]:
    found: dict[str, list[dict]] = {}
    for project in projects:
        found.setdefault(_org(project["host"]["key"]), []).append(project)
    return found


def _org(key: str) -> str:
    return unquote(key.split("/")[1])


def _name(key: str) -> str:
    return unquote(key.rsplit("/", 1)[-1])


def _about(org: str, problem: HostError) -> str:
    if isinstance(problem, (Denied, Missing)):
        return f"Your Azure sign-in can’t open the {org} organization. Check your access there, or sign in with the account that has it."
    return f"{org}: {problem}"


def _listed(names: list[str]) -> str:
    """A few names, and how many more."""

    if len(names) > 3:
        names = [*names[:2], f"{len(names) - 2} more"]
    return f"{', '.join(names[:-1])} and {names[-1]}" if len(names) > 1 else names[0]


def _missing(names: list[str], viewer: str) -> str:
    one = len(names) == 1
    return (
        f"{_listed(names)} {'isn’t' if one else 'aren’t'} among the repositories {viewer} can open on Azure DevOps. "
        f"Check {'its address' if one else 'their addresses'} and your access."
    )


def _who(pull: Mapping[str, Any], role: str) -> str:
    person = pull.get(role)
    who = person.get("id") if isinstance(person, Mapping) else None
    return who.lower() if azure_cli.is_id(who) else ""


def _time(value: Any) -> dt.datetime | None:
    try:
        at = dt.datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return None
    return at.astimezone(dt.UTC) if at.tzinfo else None


def _stamp(at: dt.datetime) -> str:
    return at.astimezone(dt.UTC).isoformat(timespec="seconds").replace("+00:00", "Z")
