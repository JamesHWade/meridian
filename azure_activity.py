"""The player's completed Azure DevOps pull requests, and the tickets they finish."""

from __future__ import annotations

import datetime as dt
import threading
from collections.abc import Callable, Iterable, Iterator, Mapping
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote, unquote

if __package__:
    from . import azure_cli, azure_work_items, github_tickets
    from .azure_cli import Denied, Missing, Unavailable
    from .identity import HostError
else:
    import azure_cli
    import azure_work_items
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
    area: str  # The id of the Azure DevOps project it belongs to.
    id: str
    area_name: str = ""

    @property
    def path(self) -> str:
        """Where it is read, by ids alone."""
        return f"{self.area}/_apis/git/repositories/{self.id}"


class TooMany(HostError):
    """There are more completed pull requests than Meridian reads at once."""


class _Round:
    """One check's requests, what they couldn't read, and why."""

    def __init__(self, pool: ThreadPoolExecutor) -> None:
        self.pool = pool
        self.reach()
        self.unread: set[str] = set()
        self.troubles: dict[str, list[str]] = {}  # What went wrong, and where.

    def reach(self) -> None:
        """Start on another organization, which may answer if the last didn't."""
        self.down = threading.Event()  # Nothing else there will be answered.
        self.outage = ""

    def ask(self, read: Callable[..., Any], *args: Any) -> Future:
        def run():
            if self.down.is_set():
                return None
            try:
                return read(*args)
            except Unavailable:
                self.down.set()
                raise

        return self.pool.submit(run)

    def answer(self, job: Future, keys: Iterable[str]) -> Any:
        """What a request found, or None once the keys it was for are noted."""
        try:
            found = job.result()
        except Unavailable as exc:
            self.outage, found = str(exc), None
        except HostError as exc:
            self.trouble(keys, str(exc))
            return None
        if found is None:
            self.unread.update(keys)
        return found

    def trouble(self, keys: Iterable[str], problem: str) -> None:
        for key in keys:
            self.unread.add(key)
            names = self.troubles.setdefault(problem, [])
            if _name(key) not in names:
                names.append(_name(key))


def fetch(projects: list[dict], since: str) -> dict[str, Any]:
    """Completed pull requests the player wrote or completed since a time.

    A project may carry its own ``since``. Repositories that couldn't be read in
    full come back in ``unread``.
    """

    viewer = azure_cli.account()
    events: dict[tuple[str, str, int], dict] = {}
    teammates: dict[tuple[str, int], dict] = {}
    unresolved: dict[str, dict] = {}
    errors: list[str] = []
    missing: list[str] = []
    outages: dict[str, str] = {}  # What stopped each organization's reads.
    answered = False
    saved_cities, _ = azure_work_items._extract_config(projects, None, None)
    watched_by_org: dict[str, set[int]] = {}
    pending_by_org: dict[str, set[int]] = {}
    for project in projects:
        host_info = project.get("host")
        if not isinstance(host_info, Mapping):
            continue
        parts = str(host_info.get("key") or "").lower().split("/")
        org_part = parts[1] if len(parts) >= 2 else ""
        if not org_part:
            continue
        for num in project.get("azureWatched") or []:
            if type(num) is int and num > 0:
                watched_by_org.setdefault(org_part, set()).add(num)
        for num in project.get("azurePending") or []:
            if type(num) is int and num > 0:
                pending_by_org.setdefault(org_part, set()).add(num)
    wanted = _by_org(projects)
    with ThreadPoolExecutor(WORKERS) as pool:
        this = _Round(pool)
        for org, mine in wanted.items():
            this.reach()
            by_key = {p["host"]["key"]: p for p in mine}
            try:
                me = _me(org)
                found = _repositories(org)
            except Unavailable as exc:
                outages[org] = str(exc)
                this.unread.update(by_key)
                continue
            except HostError as exc:
                answered = True
                errors.append(_about(org, exc))
                this.unread.update(by_key)
                continue
            answered = True
            starts = {}
            by_area: dict[str, list[tuple[Repository, dict]]] = {}
            for key, project in by_key.items():
                if key in found:
                    start = dt.datetime.fromisoformat(project.get("since", since))
                    starts[found[key]] = start
                    by_area.setdefault(found[key].area.lower(), []).append(
                        (found[key], project)
                    )
                else:
                    this.unread.add(key)
                    missing.append(_name(key))
            org_watched = sorted(watched_by_org.get(org.lower(), ()))
            org_pending = sorted(pending_by_org.get(org.lower(), ()))
            wi_jobs = [
                (
                    [r.key for r, _ in area_projects],
                    this.ask(
                        azure_work_items.completed_events,
                        org,
                        area_id,
                        area_projects[0][0].area_name
                        or unquote(area_projects[0][0].key.split("/")[2]),
                        area_projects,
                        {r: starts[r] for r, _ in area_projects},
                        me,
                        viewer,
                        saved_cities,
                        org_watched,
                        org_pending,
                    ),
                )
                for area_id, area_projects in by_area.items()
            ]
            for key, number, pull, personal in _mine(
                this, _listed(this, starts), starts, me
            ):
                record = _event(pull, number, key, by_key[key]["id"], personal=personal)
                if personal:
                    events["pr", key, number] = record
                else:
                    teammates[key, number] = record
            for keys, job in wi_jobs:
                if (answer := this.answer(job, keys)) is None:
                    continue
                wi_events, wi_errors, wi_unresolved = answer
                for problem in wi_errors:
                    this.trouble(keys, problem)
                for ev in wi_events:
                    events["workitem", ev["repo"], ev["number"]] = ev
                for item in wi_unresolved:
                    uid = str(item.get("id") or "").lower()
                    if uid:
                        unresolved[uid] = item
            if this.outage:
                outages[org] = this.outage
    if outages and not answered:
        raise Unavailable(next(iter(outages.values())))
    # Each thing that went wrong is said once, however many places it touched.
    if missing:
        errors.append(_missing(missing, viewer))
    errors.extend(
        f"{_several(names)}: {problem}" for problem, names in this.troubles.items()
    )
    # An outage everywhere needs no names.
    stopped = [
        problem if len(outages) == len(wanted) else f"{org}: {problem}"
        for org, problem in outages.items()
    ]
    return {
        "viewer": viewer,
        "events": sorted(events.values(), key=lambda e: e["at"], reverse=True),
        "teammates": sorted(teammates.values(), key=lambda e: e["at"], reverse=True),
        "errors": [*dict.fromkeys(stopped), *errors],
        "unread": sorted(this.unread),
        "unresolved": sorted(unresolved.values(), key=lambda e: e["at"], reverse=True),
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
    down: set[str] = set()  # Organizations that stopped answering.
    for pull in pending:
        key, number = pull["repo"], pull["number"]
        org = _org(key)
        if org in down:
            continue
        try:
            if org not in found:
                found[org] = _repositories(org)
            if key not in found[org]:
                raise Missing("Azure DevOps could not find this.")
            paths = _changed(found[org][key], number)
        except Unavailable as exc:
            # The merges are already known, so they mustn't be lost with this.
            down.add(org)
            errors.append(str(exc))
            continue
        except HostError as exc:
            errors.append(f"Changed files in {_name(key)} pull request {number}: {exc}")
            continue
        changed[key, number] = {**pull, "paths": paths}
    candidates = github_tickets.candidates(changed, local)
    texts = {}
    for (key, path), item in candidates.items():
        org = _org(key)
        if org in down:
            continue
        if not azure_cli.passable(path):
            continue  # Left for the player to finish, on every system alike.
        try:
            answer = azure_cli.get(
                org,
                found[org][item["repo"]].path + "/items",
                **{"path": "/" + path, "includeContent": "true", "$format": "json"},
            )
            if not isinstance(answer.get("content"), str):
                raise HostError("Azure DevOps sent an incomplete answer.")
            texts[key, path] = answer["content"]
        except Missing:
            continue  # The ticket has since been moved or deleted.
        except Unavailable as exc:
            # The merges are already known, so they mustn't be lost with this.
            down.add(org)
            errors.append(str(exc))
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
            found[key] = Repository(key, org, *ids, area_name=names[0].strip())
    return found


def _listed(
    this: _Round, starts: dict[Repository, dt.datetime]
) -> dict[Repository, list[Mapping[str, Any]]]:
    """Each repository's completed pull requests, in as few requests as will do.

    Every request starts the tool afresh, so repositories in one Azure DevOps
    project share a list. One that is too long or refused is read apart.
    """

    groups: dict[tuple[str, dt.datetime], list[Repository]] = {}
    for repository, start in starts.items():
        groups.setdefault((repository.area, start), []).append(repository)
    found: dict[Repository, list[Mapping[str, Any]]] = {}
    apart, shared = [], []
    for (area, start), group in groups.items():
        if len(group) == 1:
            apart += group
        else:
            job = this.ask(_completed, group[0].org, f"{area}/_apis/git", start)
            shared.append((group, job))
    for group, job in shared:
        keys = [r.key for r in group]
        if (answer := this.answer(job, keys)) is None:
            continue
        pulls, problem = answer
        if isinstance(problem, (TooMany, Denied, Missing)):
            apart += group
            continue
        if problem:
            this.trouble(keys, str(problem))
        by_id = {r.id.lower(): r for r in group}
        for pull in pulls:
            where = pull.get("repository")
            where = where.get("id") if isinstance(where, Mapping) else None
            if not azure_cli.is_id(where):
                this.trouble(keys, "a completed pull request came back without its repository. Meridian will try again.")
            elif repository := by_id.get(where.lower()):
                found.setdefault(repository, []).append(pull)
    jobs = [(r, this.ask(_completed, r.org, r.path, starts[r])) for r in apart]
    for repository, job in jobs:
        if (answer := this.answer(job, [repository.key])) is not None:
            found[repository], problem = answer
            if problem:
                this.trouble([repository.key], str(problem))
    return found


def _completed(
    org: str, path: str, start: dt.datetime
) -> tuple[list[Mapping[str, Any]], HostError | None]:
    """A project's or repository's completed pull requests since a time, and
    what kept this from being all of them."""

    pulls: list[Mapping[str, Any]] = []
    try:
        # A page can come back short with more behind it, so only an empty
        # one ends the list. That takes one request past the last full page.
        for page in range(MAX_PAGES + 1):
            answer = azure_cli.get(
                org,
                path + "/pullrequests",
                **{
                    "searchCriteria.status": "completed",
                    "searchCriteria.queryTimeRangeType": "closed",
                    "searchCriteria.minTime": _stamp(start),
                    "$top": str(PAGE),
                    "$skip": str(page * PAGE),
                },
            )
            rows = azure_cli.rows(answer)
            if not rows:
                return pulls, None
            pulls += rows
        return pulls, TooMany("too many completed pull requests to read at once. Some may be missing.")
    except Unavailable:
        raise  # It would be the same for every repository.
    except HostError as exc:
        return pulls, exc


def _mine(
    this: _Round,
    listed: dict[Repository, list[Mapping[str, Any]]],
    starts: dict[Repository, dt.datetime],
    me: str,
) -> Iterator[tuple[str, int, Mapping[str, Any], bool]]:
    """Completed pull requests, marking whether the player wrote or completed each."""

    unsure: dict[tuple[str, int], tuple[str, Future]] = {}
    for repository, pulls in listed.items():
        key = repository.key
        for pull in pulls:
            number, at = pull.get("pullRequestId"), _time(pull.get("closedDate"))
            if pull.get("status") != "completed":
                continue
            if type(number) is not int or number < 1 or at is None:
                this.trouble([key], "a completed pull request came back without its number or time. Meridian will try again.")
                continue
            if at < starts[repository]:
                continue
            wrote, closed = _who(pull, "createdBy"), _who(pull, "closedBy")
            if me in (wrote, closed):
                yield key, number, {**pull, "closedDate": _stamp(at)}, True
            elif closed:
                yield key, number, {**pull, "closedDate": _stamp(at)}, False
            elif (key, number) not in unsure:
                # Lists leave this out. The pull request itself says.
                job = this.ask(
                    azure_cli.get, repository.org, f"{repository.path}/pullrequests/{number}"
                )
                unsure[key, number] = _stamp(at), job
    for (key, number), (at, job) in unsure.items():
        if (pull := this.answer(job, [key])) is None:
            continue
        if me in (_who(pull, "createdBy"), closed := _who(pull, "closedBy")):
            yield key, number, {**pull, "closedDate": at}, True
        elif closed:
            yield key, number, {**pull, "closedDate": at}, False
        else:
            this.trouble([key], f"Azure DevOps did not say who completed pull request {number}. Meridian will try again.")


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


def _event(
    pull: Mapping[str, Any],
    number: int,
    key: str,
    project: str,
    *,
    personal: bool = True,
) -> dict:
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
        "personal": personal,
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


def _several(names: list[str]) -> str:
    """A few names, and how many more."""

    if len(names) > 3:
        names = [*names[:2], f"{len(names) - 2} more"]
    return f"{', '.join(names[:-1])} and {names[-1]}" if len(names) > 1 else names[0]


def _missing(names: list[str], viewer: str) -> str:
    one = len(names) == 1
    return (
        f"{_several(names)} {'isn’t' if one else 'aren’t'} among the repositories {viewer} can open on Azure DevOps. "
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
