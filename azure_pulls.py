"""Read one Azure DevOps pull request through the player's own signed-in ``az``.

Every request is ``az rest --method get`` via :mod:`azure_cli`. Titles,
descriptions, reviewer names, check names, paths and links come from strangers
and agents, so they travel as plain text and links are restricted to verified
Azure DevOps addresses.
"""

from __future__ import annotations

import re
import threading
from collections.abc import Iterator, Mapping
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from typing import Any
from urllib.parse import parse_qs, quote, unquote, urlsplit

if __package__:
    from . import azure_activity, azure_cli
    from .azure_cli import Denied, Missing
    from .identity import AZURE, HostError, identify
else:
    import azure_activity
    import azure_cli
    from azure_cli import Denied, Missing
    from identity import AZURE, HostError, identify

PAGE = 100
MAX_NAMED = 20
MAX_BODY = 8000
MAX_REVIEWERS = 30

_POLICY_API = "7.1-preview.1"
_BUILD_POLICY_TYPE = "0609b952-1397-4640-95ec-e00a01b2c241"
_SHA = re.compile(r"[0-9a-fA-F]{40}")
_LEGACY_HOST = re.compile(r"[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.visualstudio\.com")
_UNSAFE_URL = re.compile(r'[\s\x00-\x1f\x7f-\x9f"\'<>`\\]')

_STATES = {
    "active": "open",
    "completed": "merged",
    "abandoned": "closed",
}
_MERGEABLE = {
    "succeeded": "yes",
    "conflicts": "no",
}
# Azure DevOps IdentityRefWithVote.vote values.
_VOTES: dict[int, tuple[str, str]] = {
    10: ("approved", "Approved"),
    5: ("suggestions", "Approved with suggestions"),
    0: ("none", "No vote"),
    -5: ("waiting", "Waiting for author"),
    -10: ("rejected", "Rejected"),
}
_VOTE_ORDER = {
    ("rejected", True): 0,
    ("rejected", False): 0,
    ("waiting", True): 1,
    ("waiting", False): 1,
    ("none", True): 2,
    ("suggestions", True): 3,
    ("suggestions", False): 3,
    ("approved", True): 4,
    ("approved", False): 4,
    ("none", False): 5,
}


class _Page(list):
    """One page of changed files plus Azure DevOps pagination and commit hints."""

    def __init__(
        self,
        items: list[dict[str, Any]],
        *,
        has_more: bool = False,
        commits: Mapping[str, str] | None = None,
    ) -> None:
        super().__init__(items)
        self.has_more = has_more
        self.commits = dict(commits or {})


class _ScopeCache:
    """Share repository and iteration lookups within one review desk read.

    Cleared as soon as the enclosing read finishes so manual retries and tests
    always see fresh Azure DevOps responses.
    """

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._repos: dict[str, dict[str, azure_activity.Repository]] = {}
        self._repos_wait: dict[str, threading.Event] = {}
        self._iterations: dict[tuple[str, int], dict[str, Any] | None] = {}
        self._iter_wait: dict[tuple[str, int], threading.Event] = {}

    def repositories(self, org: str) -> dict[str, azure_activity.Repository]:
        while True:
            with self._lock:
                if org in self._repos:
                    return self._repos[org]
                wait = self._repos_wait.get(org)
                if wait is None:
                    wait = threading.Event()
                    self._repos_wait[org] = wait
                    owner = True
                else:
                    owner = False
            if not owner:
                wait.wait()
                continue
            try:
                found = azure_activity._repositories(org)
            finally:
                with self._lock:
                    self._repos_wait.pop(org, None)
                    wait.set()
            with self._lock:
                self._repos[org] = found
            return found

    def latest_iteration(
        self, repo: azure_activity.Repository, number: int
    ) -> dict[str, Any] | None:
        key = (repo.key, number)
        while True:
            with self._lock:
                if key in self._iterations:
                    return self._iterations[key]
                wait = self._iter_wait.get(key)
                if wait is None:
                    wait = threading.Event()
                    self._iter_wait[key] = wait
                    owner = True
                else:
                    owner = False
            if not owner:
                wait.wait()
                continue
            try:
                found = _fetch_latest_iteration(repo, number)
            finally:
                with self._lock:
                    self._iter_wait.pop(key, None)
                    wait.set()
            with self._lock:
                self._iterations[key] = found
            return found


_scope_lock = threading.Lock()
_scope_depth = 0
_scope_cache: _ScopeCache | None = None


@contextmanager
def scope() -> Iterator[None]:
    """Reuse repository and iteration metadata across parallel calls in one read."""

    global _scope_depth, _scope_cache
    with _scope_lock:
        if _scope_depth == 0:
            _scope_cache = _ScopeCache()
        _scope_depth += 1
    try:
        yield
    finally:
        with _scope_lock:
            _scope_depth -= 1
            if _scope_depth == 0:
                _scope_cache = None


def _current_cache() -> _ScopeCache | None:
    with _scope_lock:
        return _scope_cache


def parse_pull_url(url: str) -> tuple[str, int] | None:
    """Return ``(repo_key, number)`` for a verified Azure DevOps PR address."""

    if not isinstance(url, str) or not url or len(url) > 600 or _UNSAFE_URL.search(url):
        return None
    try:
        parsed = urlsplit(url)
        port = parsed.port
        host = (parsed.hostname or "").lower()
    except ValueError:
        return None
    if (
        parsed.scheme != "https"
        or parsed.username
        or parsed.password
        or port is not None
        or parsed.netloc.lower() != host
        or parsed.query
        or parsed.fragment
    ):
        return None
    if host != "dev.azure.com" and not _LEGACY_HOST.fullmatch(host):
        return None
    parts = [part for part in parsed.path.split("/") if part]
    if len(parts) < 4 or any(part in (".", "..") for part in parts):
        return None
    if parts[-2].lower() != "pullrequest" or not (
        parts[-1].isascii() and parts[-1].isdigit()
    ):
        return None
    number = int(parts[-1])
    if number < 1:
        return None
    repo_url = f"https://{host}/" + "/".join(parts[:-2])
    found = identify(repo_url)
    if found is None or found.kind != AZURE:
        return None
    org = _org(found.key)
    if not azure_cli._ORG.fullmatch(org):
        return None
    return found.key, number


def azure_url(value: Any) -> str:
    """A link on Azure DevOps the page may open, or nothing."""

    text = _text(value)
    if not text or len(text) > 600 or _UNSAFE_URL.search(text):
        return ""
    try:
        parsed = urlsplit(text)
        port = parsed.port
        host = (parsed.hostname or "").lower()
    except ValueError:
        return ""
    if (
        parsed.scheme != "https"
        or parsed.username
        or parsed.password
        or port is not None
        or parsed.netloc.lower() != host
        or not parsed.path
        or not parsed.path.startswith("/")
    ):
        return ""
    if host == "dev.azure.com" or _LEGACY_HOST.fullmatch(host):
        return text
    return ""


def build_url(key: str, build_id: Any) -> str:
    """Direct link to an Azure Pipelines build run, or nothing."""

    if type(build_id) is not int or build_id < 1:
        return ""
    parts = key.split("/")
    if len(parts) != 4:
        return ""
    _, org, area, _ = parts
    return azure_url(f"https://dev.azure.com/{org}/{area}/_build/results?buildId={build_id}")


def file_url(key: str, number: int, path: str) -> str:
    """Direct link to one file on the pull request's Files tab in Azure DevOps."""

    parts = key.split("/")
    if len(parts) != 4 or number < 1 or not path:
        return ""
    _, org, area, repo = parts
    encoded = quote("/" + path.lstrip("/"), safe="/")
    return azure_url(
        f"https://dev.azure.com/{org}/{area}/_git/{repo}/pullrequest/{number}?_a=files&path={encoded}"
    )


def facts(key: str, number: int) -> tuple[dict[str, Any], dict[str, Any]]:
    """Read one pull request's description, reviewers, and build/policy checks."""

    repo = _resolve(key)
    pr = azure_cli.get(repo.org, f"{repo.path}/pullrequests/{number}")
    if pr.get("pullRequestId") != number:
        raise HostError("Azure DevOps sent an incomplete answer.")

    reviewers = _reviewers(pr.get("reviewers"))
    about: dict[str, Any] = {
        "title": _text(pr.get("title"))[:400],
        "body": _text(pr.get("description"))[:MAX_BODY],
        "state": _STATES.get(_text(pr.get("status")).lower(), ""),
        "draft": pr.get("isDraft") is True,
        "mergeable": _MERGEABLE.get(_text(pr.get("mergeStatus")).lower(), ""),
        "decision": _decision(reviewers),
        "base": _ref_name(pr.get("targetRefName")),
        "branch": _ref_name(pr.get("sourceRefName")),
    }
    if reviewers:
        about["reviewers"] = reviewers
    commits = _pr_commits(pr)
    if commits:
        about["_commits"] = commits

    code_review_id = pr.get("codeReviewId")
    artifact_pr = (
        code_review_id
        if type(code_review_id) is int and code_review_id > 0
        else number
    )
    artifact = f"vstfs:///CodeReview/CodeReviewId/{repo.area}/{artifact_pr}"

    with ThreadPoolExecutor(2) as pool:
        policy_fut = pool.submit(
            azure_cli.get,
            repo.org,
            f"{repo.area}/_apis/policy/evaluations",
            _POLICY_API,
            artifactId=artifact,
        )
        status_fut = pool.submit(
            azure_cli.get,
            repo.org,
            f"{repo.path}/pullRequests/{number}/statuses",
        )

    policies: list[Mapping[str, Any]] | None = None
    statuses: list[Mapping[str, Any]] | None = None
    errors: list[str] = []

    try:
        policies = azure_cli.rows(policy_fut.result())
    except HostError as exc:
        errors.append(str(exc))

    try:
        statuses = azure_cli.rows(status_fut.result())
    except HostError as exc:
        errors.append(str(exc))

    current_iteration: int | None = None
    if statuses is not None and any(
        (_iteration_id(row) or 0) > 0 for row in statuses if isinstance(row, Mapping)
    ):
        cache = _current_cache()
        try:
            latest = (
                cache.latest_iteration(repo, number)
                if cache is not None
                else _fetch_latest_iteration(repo, number)
            )
            current_iteration = latest["id"] if latest is not None else 0
        except HostError as exc:
            errors.append(str(exc))
            # Never trust iteration-scoped statuses when the current iteration is unknown.
            current_iteration = 0

    if errors:
        error_text = " ".join(dict.fromkeys(errors))
        if policies is not None or statuses is not None:
            partial = checks(
                policies or [],
                statuses or [],
                key=key,
                current_iteration=current_iteration,
            )
            if partial["state"] == "failed":
                return about, {**partial, "error": error_text}
        return about, {"state": "unknown", "error": error_text}

    return about, checks(
        policies or [],
        statuses or [],
        key=key,
        current_iteration=current_iteration,
    )


def checks(
    policies: list[Mapping[str, Any]],
    statuses: list[Mapping[str, Any]],
    *,
    key: str = "",
    current_iteration: int | None = None,
) -> dict[str, Any]:
    """Combine policy evaluations and PR statuses using GitHub's exact states and words."""

    latest_statuses = _latest_statuses(statuses, current_iteration=current_iteration)
    status_by_ctx: dict[tuple[str, str], Mapping[str, Any]] = {}
    for row in latest_statuses:
        ctx = _status_context_key(row)
        if ctx is not None:
            status_by_ctx[ctx] = row

    failed: list[dict[str, Any]] = []
    running: list[dict[str, Any]] = []
    passed = 0
    skipped = 0
    seen_builds: set[int] = set()
    seen_status_ctx: set[tuple[str, str]] = set()

    for row in policies:
        if not isinstance(row, Mapping):
            continue
        config = _mapping(row.get("configuration"))
        if config.get("isEnabled") is False or config.get("isDeleted") is True:
            continue
        settings = _mapping(config.get("settings"))
        ptype = _mapping(config.get("type"))
        context = _mapping(row.get("context"))

        # Track build policies and status policies so matching PR statuses aren't double-counted.
        build_id = context.get("buildId")
        has_build = type(build_id) is int and build_id > 0
        if has_build:
            seen_builds.add(build_id)

        status_name = _text(settings.get("statusName")).strip()
        status_genre = _text(settings.get("statusGenre")).strip()
        matched_status: Mapping[str, Any] | None = None
        if status_name:
            ctx_key = (status_genre.lower(), status_name.lower())
            seen_status_ctx.add(ctx_key)
            matched_status = status_by_ctx.get(ctx_key)

        label = _policy_name(settings, ptype)
        url = (
            build_url(key, build_id)
            if has_build
            else azure_url(matched_status.get("targetUrl"))
            if matched_status
            else ""
        )
        item = {"name": label[:200] or "Unnamed check", "url": url}
        raw_status = _text(row.get("status")).strip().lower()
        is_build = has_build or _is_build_policy(ptype, settings)

        if raw_status == "approved":
            passed += 1
        elif raw_status == "notapplicable":
            skipped += 1
        elif raw_status in ("rejected", "broken"):
            word = _policy_fail_word(raw_status, context)
            failed.append({**item, "word": word})
        elif raw_status == "running":
            running.append({**item, "word": "Running"})
        elif raw_status == "queued":
            # A queued build is running; a queued gate (reviewers, comments, manual build) is waiting.
            manual = settings.get("manualEvaluation") is True and not has_build
            word = "Running" if is_build and not manual else "Waiting"
            running.append({**item, "word": word})
        else:
            running.append({**item, "word": "Running"})

    for row in latest_statuses:
        ctx_key = _status_context_key(row)
        if ctx_key is not None and ctx_key in seen_status_ctx:
            continue
        url = azure_url(row.get("targetUrl"))
        linked_build = _build_id_from_url(url)
        if linked_build is not None and linked_build in seen_builds:
            continue
        label = _status_name(row)
        item = {"name": label[:200] or "Unnamed check", "url": url}
        raw_state = _text(row.get("state")).strip().lower()
        if raw_state == "succeeded":
            passed += 1
        elif raw_state == "notapplicable":
            skipped += 1
        elif raw_state in ("failed", "error", "partiallysucceeded"):
            failed.append({**item, "word": "Failed"})
        elif raw_state == "pending":
            running.append({**item, "word": "Running"})
        elif raw_state == "notset":
            running.append({**item, "word": "Waiting"})
        else:
            running.append({**item, "word": "Running"})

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
        "more": False,
    }


def files_page(key: str, number: int, page: int) -> list[dict[str, Any]]:
    """Read one page of changed files from the pull request's latest iteration."""

    repo = _resolve(key)
    cache = _current_cache()
    latest = (
        cache.latest_iteration(repo, number)
        if cache is not None
        else _fetch_latest_iteration(repo, number)
    )
    if latest is None:
        return _Page([], has_more=False)
    iteration_id = latest["id"]
    iter_commits = _iteration_commits(latest)
    skip = max(0, (page - 1) * PAGE)
    answer = azure_cli.get(
        repo.org,
        f"{repo.path}/pullRequests/{number}/iterations/{iteration_id}/changes",
        **{"$top": str(PAGE), "$skip": str(skip)},
    )
    entries = azure_cli.rows(answer, "changeEntries")
    files: list[dict[str, Any]] = []
    for entry in entries:
        item = _mapping(entry.get("item"))
        if item.get("isFolder") is True or _text(item.get("gitObjectType")).lower() == "tree":
            continue
        tokens = {
            part.strip().lower()
            for part in _text(entry.get("changeType")).split(",")
            if part.strip()
        }
        # Azure DevOps pairs renames with a shadow ``delete, sourceRename`` row for the old path.
        if "sourcerename" in tokens and "rename" not in tokens:
            continue
        path = _text(item.get("path")).lstrip("/")
        if not path:
            continue
        was = (
            _text(entry.get("sourceServerItem")) or _text(item.get("originalPath"))
        ).lstrip("/")
        if was == path:
            was = ""
        if "rename" in tokens:
            kind = "renamed"
        elif "add" in tokens:
            kind = "added"
        elif "delete" in tokens:
            kind = "deleted"
        else:
            kind = "changed"
        pure_rename = kind == "renamed" and "edit" not in tokens
        files.append(
            {
                "path": path,
                "was": was,
                "kind": kind,
                "added": 0,
                "deleted": 0,
                "patch": "",
                "binary": False,
                "anchor": "",
                "url": file_url(key, number, path),
                **({} if pure_rename else {"diffUnavailable": True}),
            }
        )
    following = answer.get("nextSkip")
    has_more = type(following) is int and following > skip
    return _Page(files, has_more=has_more, commits=iter_commits)


# ------------------------------------------------------------------ helpers


def _resolve(key: str) -> azure_activity.Repository:
    org = _org(key)
    cache = _current_cache()
    try:
        found = (
            cache.repositories(org)
            if cache is not None
            else azure_activity._repositories(org)
        )
    except (Denied, Missing) as exc:
        raise HostError(azure_activity._about(org, exc)) from exc
    if key not in found:
        name = _name(key)
        raise Missing(
            f"{name} isn’t among the repositories your Azure sign-in can open on Azure DevOps. "
            "Check its address and your access."
        )
    return found[key]


def _fetch_latest_iteration(
    repo: azure_activity.Repository, number: int
) -> dict[str, Any] | None:
    answer = azure_cli.get(repo.org, f"{repo.path}/pullRequests/{number}/iterations")
    rows = [
        dict(row)
        for row in azure_cli.rows(answer)
        if type(row.get("id")) is int and row["id"] >= 1
    ]
    return max(rows, key=lambda row: row["id"], default=None)


def _reviewers(raw: Any) -> list[dict[str, Any]]:
    if not isinstance(raw, list):
        return []
    found: list[dict[str, Any]] = []
    for row in raw:
        if not isinstance(row, Mapping):
            continue
        display = (
            _text(row.get("displayName")).strip()
            or _text(row.get("uniqueName")).strip()
        )
        if not display:
            continue
        vote_key, vote_word = _vote(row.get("vote"))
        found.append(
            {
                "name": display[:200],
                "vote": vote_key,
                "word": vote_word,
                "required": row.get("isRequired") is True,
            }
        )
    found.sort(
        key=lambda r: (
            _VOTE_ORDER.get((r["vote"], r["required"]), 9),
            r["name"].lower(),
        )
    )
    return found[:MAX_REVIEWERS]


def _vote(value: Any) -> tuple[str, str]:
    if type(value) is not int:
        return "none", "No vote"
    if value in _VOTES:
        return _VOTES[value]
    if value > 5:
        return "approved", "Approved"
    if value > 0:
        return "suggestions", "Approved with suggestions"
    if value <= -10:
        return "rejected", "Rejected"
    if value < 0:
        return "waiting", "Waiting for author"
    return "none", "No vote"


def _decision(reviewers: list[dict[str, Any]]) -> str:
    if any(r["vote"] in ("rejected", "waiting") for r in reviewers):
        return "changes"
    if any(r["vote"] in ("approved", "suggestions") for r in reviewers) and not any(
        r["required"] and r["vote"] == "none" for r in reviewers
    ):
        return "approved"
    return ""


def _policy_name(settings: Mapping[str, Any], ptype: Mapping[str, Any]) -> str:
    display = _text(settings.get("displayName")).strip()
    if display:
        return display
    status_name = _text(settings.get("statusName")).strip()
    status_genre = _text(settings.get("statusGenre")).strip()
    if status_name:
        return f"{status_genre} / {status_name}" if status_genre else status_name
    return _text(ptype.get("displayName")).strip() or "Unnamed check"


def _is_build_policy(ptype: Mapping[str, Any], settings: Mapping[str, Any]) -> bool:
    if _text(ptype.get("id")).strip().lower() == _BUILD_POLICY_TYPE:
        return True
    if _text(ptype.get("displayName")).strip().lower() == "build":
        return True
    return type(settings.get("buildDefinitionId")) is int


def _policy_fail_word(raw_status: str, context: Mapping[str, Any]) -> str:
    if raw_status == "broken":
        return "Failed"
    result = _text(context.get("buildResult")).strip().lower()
    if result in ("canceled", "cancelled"):
        return "Cancelled"
    if context.get("isExpired") is True:
        return "Never finished"
    return "Failed"


def _iteration_id(row: Mapping[str, Any]) -> int | None:
    """An iteration-scoped status's iteration, ``None`` for PR-wide, or ``-1`` if malformed."""

    value = row.get("iterationId")
    if value is None or (type(value) is int and value == 0):
        return None
    if type(value) is int and value >= 1:
        return value
    return -1


def _latest_statuses(
    statuses: list[Mapping[str, Any]],
    *,
    current_iteration: int | None = None,
) -> list[Mapping[str, Any]]:
    """Keep PR-wide statuses and statuses from the current PR iteration only.

    Azure DevOps iteration statuses apply only to the iteration they evaluated,
    so a green result from an older push must never carry forward onto a newer
    iteration.
    """

    target = current_iteration
    if target is None:
        present = [
            iter_id
            for row in statuses
            if isinstance(row, Mapping) and (iter_id := _iteration_id(row)) is not None and iter_id >= 1
        ]
        target = max(present) if present else None

    latest: dict[tuple[str, str], tuple[tuple[int, str, int], Mapping[str, Any]]] = {}
    for index, row in enumerate(statuses):
        if not isinstance(row, Mapping):
            continue
        iter_id = _iteration_id(row)
        if iter_id is not None:
            if iter_id < 1 or target is None or iter_id != target:
                continue
        ctx = _status_context_key(row)
        key = ctx if ctx is not None else ("", f"__anon:{index}")
        iter_num = iter_id or 0
        stamp = _text(row.get("updatedDate")) or _text(row.get("creationDate"))
        row_id = row.get("id")
        num_id = row_id if type(row_id) is int else index
        rank_key = (iter_num, stamp, num_id)
        if key not in latest or rank_key >= latest[key][0]:
            latest[key] = (rank_key, row)
    return [row for _, row in latest.values()]


def _status_context_key(row: Mapping[str, Any]) -> tuple[str, str] | None:
    ctx = _mapping(row.get("context"))
    name = _text(ctx.get("name")).strip()
    genre = _text(ctx.get("genre")).strip()
    if not name and not genre:
        return None
    return (genre.lower(), name.lower())


def _status_name(row: Mapping[str, Any]) -> str:
    ctx = _mapping(row.get("context"))
    name = _text(ctx.get("name")).strip()
    genre = _text(ctx.get("genre")).strip()
    if genre and name:
        return f"{genre} / {name}"
    return name or genre or _text(row.get("description")).strip() or "Unnamed check"


def _build_id_from_url(url: str) -> int | None:
    if not url:
        return None
    try:
        parsed = urlsplit(url)
    except ValueError:
        return None
    if "/_build/results" not in parsed.path.lower():
        return None
    values = parse_qs(parsed.query).get("buildId") or parse_qs(parsed.query).get("buildid")
    if values and values[0].isascii() and values[0].isdigit():
        num = int(values[0])
        return num if num > 0 else None
    return None


def _pr_commits(pr: Mapping[str, Any]) -> dict[str, str]:
    found: dict[str, str] = {}
    for field, name in (
        ("lastMergeSourceCommit", "source"),
        ("lastMergeTargetCommit", "target"),
        ("lastMergeCommit", "merge"),
    ):
        sha = _sha(_mapping(pr.get(field)).get("commitId"))
        if sha:
            found[name] = sha
    return found


def _iteration_commits(iteration: Mapping[str, Any]) -> dict[str, str]:
    found: dict[str, str] = {}
    for field, name in (
        ("commonRefCommit", "common"),
        ("sourceRefCommit", "source"),
        ("targetRefCommit", "target"),
    ):
        sha = _sha(_mapping(iteration.get(field)).get("commitId"))
        if sha:
            found[name] = sha
    return found


def _sha(value: Any) -> str:
    text = _text(value).strip()
    return text.lower() if _SHA.fullmatch(text) else ""


def _ref_name(value: Any) -> str:
    text = _text(value)
    return text.removeprefix("refs/heads/")


def _org(key: str) -> str:
    return unquote(key.split("/")[1])


def _name(key: str) -> str:
    return unquote(key.rsplit("/", 1)[-1])


def _text(value: Any) -> str:
    # JSON can carry half a character, which no reply could be written with.
    return value.encode("utf-8", "replace").decode() if isinstance(value, str) else ""


def _mapping(value: Any) -> Mapping[str, Any]:
    return value if isinstance(value, Mapping) else {}
