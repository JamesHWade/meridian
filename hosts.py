"""What Meridian reads from the places projects are hosted.

:class:`CodeHost` is everything a host has to answer. To add one, write a class
with the same methods and list it in ``HOSTS``. A host that can only answer
:class:`MergeHost` so far belongs in ``FOLLOWED``, and everything else about its
projects is reported as unread. Every method only reads.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, Protocol

if __package__:
    from . import (
        azure_activity,
        azure_pulls,
        azure_work_items,
        github_activity,
        github_issues,
        github_pulls,
        github_signals,
        github_tickets,
        mentions,
    )
    from .identity import AZURE, GITHUB, on_github
else:
    import azure_activity
    import azure_pulls
    import azure_work_items
    import github_activity
    import github_issues
    import github_pulls
    import github_signals
    import github_tickets
    import mentions
    from identity import AZURE, GITHUB, on_github


@dataclass(frozen=True)
class Pull:
    key: str  # The repository's identity, host included.
    number: int


class MergeHost(Protocol):
    """Enough for merged work to grow a city."""

    kind: str
    name: str

    def owns(self, project: Mapping[str, Any]) -> bool:
        """Whether this host can be asked about a project."""

    def merged(self, projects: list[dict], since: str) -> dict[str, Any]:
        """Work that merged or closed since a time, and who is signed in.

        A host that can say which repositories it couldn't read in full names
        their keys in ``unread``. Each keeps its own place, and its project
        carries it as ``since`` next time. Without that list, any error holds
        the whole host's place.

        Raise ``HostError`` when nothing could be read, in words for the player.
        """

    def finished_tickets(
        self, projects: list[dict], tasks: list[dict], merges: list[dict]
    ) -> tuple[list[dict], list[str]]:
        """Local tickets those merges finished."""


class ReviewHost(Protocol):
    """Enough to show a pull request's checks and changes on the review desk."""

    kind: str
    name: str
    page: int  # How many changed files one page holds.

    def owns(self, project: Mapping[str, Any]) -> bool:
        """Whether this host can be asked about a project."""

    def pull(self, url: str) -> Pull | None:
        """The pull request an address on this host names."""

    def checks(self, pull: Pull) -> tuple[dict[str, Any], dict[str, Any]]:
        """What a pull request says about itself, and what its checks say."""

    def changes(self, pull: Pull, page: int) -> list[dict[str, Any]]:
        """One page of the files a pull request changes."""


class CodeHost(MergeHost, ReviewHost, Protocol):
    def open_work(self, projects: list[dict]) -> dict[str, Any]:
        """Open issues or work items, as tasks."""

    def health(
        self,
        projects: list[dict],
        *,
        previous: Mapping[str, Any] | None = None,
        now: float | None = None,
    ) -> tuple[dict[str, dict[str, Any]], list[str]]:
        """How each project is doing, by id, and what went wrong.

        Leave out a project that could not be read. A part that could not be
        read is ``None``, or keeps its last answer and is named in ``unread``.
        Missing data must never look like good news.
        """


class GitHub:
    kind = GITHUB
    name = "GitHub"
    page = github_pulls.PAGE

    def owns(self, project: Mapping[str, Any]) -> bool:
        return on_github(project)

    def pull(self, url: str) -> Pull | None:
        match = re.fullmatch(r"https://github\.com/([^/]+/[^/]+)/pull/(\d+)", url)
        if not match or not github_issues._REPO_PATTERN.fullmatch(match[1]):
            return None
        return Pull(f"github.com/{match[1].lower()}", int(match[2]))

    def merged(self, projects: list[dict], since: str) -> dict[str, Any]:
        return github_activity.fetch(projects, since)

    def finished_tickets(
        self, projects: list[dict], tasks: list[dict], merges: list[dict]
    ) -> tuple[list[dict], list[str]]:
        return github_tickets.fetch(projects, tasks, merges)

    def open_work(self, projects: list[dict]) -> dict[str, Any]:
        return mentions.add(github_issues.fetch(projects))

    def health(
        self,
        projects: list[dict],
        *,
        previous: Mapping[str, Any] | None = None,
        now: float | None = None,
    ) -> tuple[dict[str, dict[str, Any]], list[str]]:
        return github_signals.fetch_github_signals(
            projects, previous=previous, now=now
        )

    def checks(self, pull: Pull) -> tuple[dict[str, Any], dict[str, Any]]:
        return github_pulls.facts(self._repo(pull), pull.number)

    def changes(self, pull: Pull, page: int) -> list[dict[str, Any]]:
        return github_pulls.files_page(self._repo(pull), pull.number, page)

    @staticmethod
    def _repo(pull: Pull) -> str:
        return pull.key.partition("/")[2]


class AzureDevOps:
    kind = AZURE
    name = "Azure DevOps"
    page = azure_pulls.PAGE

    def owns(self, project: Mapping[str, Any]) -> bool:
        host = project.get("host")
        return isinstance(host, Mapping) and host.get("kind") == AZURE

    def pull(self, url: str) -> Pull | None:
        found = azure_pulls.parse_pull_url(url)
        return Pull(*found) if found else None

    def merged(self, projects: list[dict], since: str) -> dict[str, Any]:
        return azure_activity.fetch(projects, since)

    def finished_tickets(
        self, projects: list[dict], tasks: list[dict], merges: list[dict]
    ) -> tuple[list[dict], list[str]]:
        return azure_activity.tickets(projects, tasks, merges)

    def open_work(self, projects: list[dict]) -> dict[str, Any]:
        return azure_work_items.fetch(projects)

    def checks(self, pull: Pull) -> tuple[dict[str, Any], dict[str, Any]]:
        return azure_pulls.facts(pull.key, pull.number)

    def changes(self, pull: Pull, page: int) -> list[dict[str, Any]]:
        return azure_pulls.files_page(pull.key, pull.number, page)

    def scope(self):
        return azure_pulls.scope()


_AZURE = AzureDevOps()
HOSTS: tuple[CodeHost, ...] = (GitHub(),)
FOLLOWED: tuple[MergeHost, ...] = (*HOSTS, _AZURE)
REVIEWED: tuple[ReviewHost, ...] = (_AZURE,)


def _review_hosts() -> tuple[ReviewHost, ...]:
    kinds = {host.kind for host in HOSTS}
    return (*HOSTS, *(host for host in REVIEWED if host.kind not in kinds))


def _work_hosts() -> list[Any]:
    seen: set[str] = set()
    found: list[Any] = []
    for host in (*HOSTS, *FOLLOWED):
        if host.kind in seen:
            continue
        if callable(getattr(host, "open_work", None)):
            seen.add(host.kind)
            found.append(host)
    return found


def reader(project: Mapping[str, Any]) -> CodeHost | None:
    """The host that can be read for this project, if Meridian supports it."""
    return next((host for host in HOSTS if host.owns(project)), None)


def reviewer(project: Mapping[str, Any]) -> ReviewHost | None:
    """The host that can read pull requests for this project on the review desk."""
    return next((host for host in _review_hosts() if host.owns(project)), None)


def reads_work(project: Mapping[str, Any]) -> bool:
    """Whether open issues or work items can be read for this project."""
    return any(host.owns(project) for host in _work_hosts())


def follows(project: Mapping[str, Any]) -> bool:
    """Whether merged work there grows a city, even if nothing else is read."""
    return any(host.owns(project) for host in FOLLOWED)


def key_of(project: Mapping[str, Any]) -> str:
    """A project's identity, or nothing when it only exists on this computer."""
    host = project.get("host")
    if isinstance(host, Mapping):
        return str(host.get("key") or "")
    repo = str(project.get("repo") or "").lower()
    return f"github.com/{repo}" if repo else ""


def find_pull(url: str) -> tuple[ReviewHost | None, Pull | None]:
    for host in _review_hosts():
        if pull := host.pull(url):
            return host, pull
    return None, None


def open_work(projects: list[dict]) -> dict[str, Any]:
    """Ask each host about its own projects, and put the answers together."""
    result: dict[str, Any] = {
        "tasks": [],
        "efforts": [],
        "errors": {},
        "fetched": [],
        "truncated": [],
        "mentionsUnread": [],
    }
    for host in _work_hosts():
        if mine := [p for p in projects if host.owns(p)]:
            answer = host.open_work(mine)
            for name in result.keys() - {"azure"}:
                if name == "errors":
                    result[name].update(answer.get(name, {}))
                else:
                    result[name].extend(answer.get(name, []))
            if isinstance(answer.get("azure"), Mapping):
                azure = result.setdefault(
                    "azure", {"scopes": [], "teams": [], "unassigned": [], "ambiguous": []}
                )
                for field in ("scopes", "teams", "unassigned", "ambiguous"):
                    azure[field].extend(answer["azure"].get(field, []))
    return result


def health(
    projects: list[dict],
    *,
    previous: Mapping[str, Any] | None = None,
    now: float | None = None,
) -> tuple[dict[str, dict[str, Any]], list[str]]:
    """Ask each host how its own projects are doing."""
    found: dict[str, dict[str, Any]] = {}
    errors: list[str] = []
    for host in HOSTS:
        if mine := [p for p in projects if host.owns(p)]:
            answer, problems = host.health(mine, previous=previous, now=now)
            found.update(answer)
            errors.extend(problems)
    return found, errors
