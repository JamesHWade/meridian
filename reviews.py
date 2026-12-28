"""Read what one agent brought back, so the player can judge it.

Everything here only reads: one pull request through the player's own ``gh``,
or one local branch through the survey's hook-free Git. Nothing is fetched,
checked out or run. Titles, paths and diffs come from strangers and agents, so
they travel as plain text and are cut to a size a person can look through.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import stat
import subprocess
import threading
from collections.abc import Mapping
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path, PurePosixPath
from typing import Any

if __package__:
    from . import github_issues, inventory, notes, survey
    from .gitread import git_command, git_env
    from .t3_projects import checkout
else:
    import github_issues
    import inventory
    import notes
    import survey
    from gitread import git_command, git_env
    from t3_projects import checkout

TIMEOUT = 20
PAGE = 100
MAX_FILES = 300
MAX_LINES = 400
MAX_WIDTH = 400
MAX_PATCH = 64 * 1024
MAX_TOTAL = 400 * 1024
MAX_NAMED = 20
MAX_BODY = 8000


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
        return pull_request(row["pull"], own_repos(path, project))
    try:
        # Only a full reading of the session names its branch.
        return local_change(path, ask("show")["thread"].get("branch") or "")
    except (ReviewError, survey.SurveyError) as exc:
        return {"source": "none", "note": str(exc), "files": [], "notes": []}


def own_repos(path: Path, project: Mapping[str, Any]) -> set[str]:
    """The GitHub repositories this checkout is connected to."""

    found = {str(project.get("repo") or "").lower()}
    try:
        for line in survey._git(path, "config", "--list", "-z").split("\0"):
            key, _, value = line.partition("\n")
            if re.fullmatch(r"remote\..+\.url", key, re.IGNORECASE):
                found.add(inventory._repo_from_url(value))
    except survey.SurveyError:
        pass
    return {r for r in found if github_issues._REPO_PATTERN.fullmatch(r)}


# ---------------------------------------------------------------- GitHub

_QUERY = """query($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) { pullRequest(number: $number) {
    title body state isDraft mergeable reviewDecision
    additions deletions changedFiles baseRefName headRefName
    commits(last: 1) { nodes { commit { statusCheckRollup {
      contexts(first: 100) {
        nodes {
          __typename
          ... on CheckRun {
            name status conclusion detailsUrl
            checkSuite { workflowRun { workflow { name } } }
          }
          ... on StatusContext { context state targetUrl }
        }
        pageInfo { hasNextPage }
      }
    } } } }
  } }
}"""


def pull_request(pull: Mapping[str, Any], repos: set[str]) -> dict[str, Any]:
    """Read a pull request. Whatever part fails says so and leaves the rest."""

    number = pull["number"]
    match = re.fullmatch(r"https://github\.com/([^/]+/[^/]+)/pull/(\d+)", pull["url"])
    repo = match.group(1) if match else ""
    result: dict[str, Any] = {
        "source": "pull",
        "pull": {"number": number, "url": pull["url"] if match else ""},
        "files": [],
        "notes": [],
        "problems": {},
    }
    if repo.lower() not in repos or int(match.group(2)) != number:
        problem = "This pull request is in a repository this checkout doesn’t use, so Meridian did not read it."
        return {**result, "problems": {"checks": problem, "files": problem}}

    with ThreadPoolExecutor(2) as pool:
        facts = pool.submit(_facts, repo, number)
        first = pool.submit(_files_page, repo, number, 1)
    try:
        about, result["checks"] = facts.result()
        result["pull"].update(about)
    except ReviewError as exc:
        result["problems"]["checks"] = str(exc)
    try:
        files = first.result()
        for page in range(2, MAX_FILES // PAGE + 1):
            if len(files) < (page - 1) * PAGE:
                break
            files += _files_page(repo, number, page)
        result["files"], notes = trim(rank(files))
        result["notes"] += notes
        total = result["pull"].get("changed") or len(files)
        if total > len(files):
            result["notes"].append(
                f"This lists the first {len(files)} of {total} files. See the rest on GitHub."
            )
    except ReviewError as exc:
        result["problems"]["files"] = str(exc)
    return result


def _facts(repo: str, number: int) -> tuple[dict[str, Any], dict[str, Any]]:
    owner, name = repo.split("/")
    payload = _gh(
        lambda: github_issues._run_gh(
            _QUERY, {"owner": owner, "name": name, "number": number}
        )
    )
    data = _at(payload, "data", "repository", "pullRequest")
    if not isinstance(data, Mapping):
        raise ReviewError(
            "GitHub did not return this pull request. Check your gh login."
        )
    # A token can be allowed to read the pull request and not its checks.
    commit = (_at(data, "commits", "nodes") or [None])[-1]
    refused = any(
        "statusCheckRollup" in (error.get("path") or [])
        for error in payload.get("errors") or []
        if isinstance(error, Mapping)
    )
    return {
        "title": _text(data.get("title"))[:400],
        "body": _text(data.get("body"))[:MAX_BODY],
        "state": _text(data.get("state")).lower(),
        "draft": data.get("isDraft") is True,
        "mergeable": {"MERGEABLE": "yes", "CONFLICTING": "no"}.get(
            _text(data.get("mergeable")), ""
        ),
        "decision": {"APPROVED": "approved", "CHANGES_REQUESTED": "changes"}.get(
            _text(data.get("reviewDecision")), ""
        ),
        "base": _text(data.get("baseRefName")),
        "branch": _text(data.get("headRefName")),
        "added": _number(data.get("additions")),
        "deleted": _number(data.get("deletions")),
        "changed": _number(data.get("changedFiles")),
    }, (
        {"state": "unknown"}
        if refused
        else checks(_at(commit, "commit", "statusCheckRollup", "contexts"))
    )


# What GitHub calls it, and what it means for someone about to merge.
_FAILED = {
    "FAILURE": "Failed",
    "ERROR": "Failed",
    "STARTUP_FAILURE": "Could not start",
    "TIMED_OUT": "Timed out",
    "CANCELLED": "Cancelled",
    "STALE": "Never finished",
}
_WAITING = {"ACTION_REQUIRED": "Needs your approval on GitHub", "WAITING": "Waiting"}


def checks(contexts: Any) -> dict[str, Any]:
    """Sum up checks. Only a check that finished well counts as passed."""

    failed, running, passed, skipped = [], [], 0, 0
    nodes = _at(contexts, "nodes")
    for node in nodes if isinstance(nodes, list) else []:
        if not isinstance(node, Mapping):
            continue
        if node.get("__typename") == "StatusContext":
            name, url = node.get("context"), node.get("targetUrl")
            outcome = _text(node.get("state"))
        else:
            name, url = node.get("name"), node.get("detailsUrl")
            workflow = _text(_at(node, "checkSuite", "workflowRun", "workflow", "name"))
            if workflow:
                name = re.sub(r"\.ya?ml$", "", workflow) + " / " + _text(name)
            done = node.get("status") == "COMPLETED"
            outcome = _text(node.get("conclusion" if done else "status"))
        item = {"name": _text(name)[:200] or "Unnamed check", "url": github_url(url)}
        if outcome in _FAILED:
            failed.append({**item, "word": _FAILED[outcome]})
        elif outcome == "SUCCESS":
            passed += 1
        elif outcome in ("SKIPPED", "NEUTRAL"):
            skipped += 1
        else:
            running.append({**item, "word": _WAITING.get(outcome, "Running")})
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
        "more": _at(contexts, "pageInfo", "hasNextPage") is True,
    }


# Git's name for a file with nothing in it.
_EMPTY = "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391"
_KINDS = {
    "added": "added",
    "copied": "added",
    "removed": "deleted",
    "renamed": "renamed",
}


def _files_page(repo: str, number: int, page: int) -> list[dict[str, Any]]:
    rows = _gh(
        lambda: _get(f"repos/{repo}/pulls/{number}/files?per_page={PAGE}&page={page}")
    )
    if not isinstance(rows, list):
        raise ReviewError("GitHub did not return the changed files.")
    files = []
    for row in rows:
        name = _text(row.get("filename")) if isinstance(row, Mapping) else ""
        if not name:
            continue
        added, deleted = _number(row.get("additions")), _number(row.get("deletions"))
        patch = _text(row.get("patch"))
        files.append(
            {
                "path": name,
                "was": _text(row.get("previous_filename")),
                "kind": _KINDS.get(_text(row.get("status")), "changed"),
                "added": added,
                "deleted": deleted,
                "patch": patch,
                # Where this file sits on the pull request's own page.
                "anchor": hashlib.sha256(name.encode()).hexdigest(),
                # GitHub sends no diff for a binary or for one it finds too large.
                # Only the binary comes with no line counts either.
                "binary": not patch
                and not added + deleted
                and row.get("status") not in ("renamed", "copied")
                and row.get("sha") != _EMPTY,
            }
        )
    return files


def _get(path: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["gh", "api", "--method", "GET", "--hostname", "github.com", path],
        encoding="utf-8",
        errors="replace",
        capture_output=True,
        check=False,
        shell=False,
        timeout=TIMEOUT,
        env={
            **os.environ,
            "GH_PROMPT_DISABLED": "1",
            "GH_NO_UPDATE_NOTIFIER": "1",
        },
    )


def _gh(run: Any) -> Any:
    try:
        done = run()
    except subprocess.TimeoutExpired as exc:
        raise ReviewError("GitHub took too long to answer.") from exc
    except FileNotFoundError as exc:
        raise ReviewError("The GitHub CLI (gh) is not installed.") from exc
    except OSError as exc:
        raise ReviewError("Could not run the GitHub CLI.") from exc
    try:
        payload = json.loads(done.stdout)
    except (TypeError, ValueError):
        payload = None
    # gh also fails on a useful partial answer, so look at what came back first.
    if done.returncode and not _at(payload, "data"):
        detail = _text(done.stderr)
        if "HTTP 404" in detail:
            raise ReviewError("GitHub could not find it. Check your gh login.")
        if "rate limit" in detail.lower():
            raise ReviewError(
                "GitHub is limiting requests. Try again in a few minutes."
            )
        if "auth" in detail.lower() or "HTTP 401" in detail:
            raise ReviewError("Sign in with gh auth login, then try again.")
        raise ReviewError("GitHub did not answer. Check your connection and gh login.")
    if payload is None:
        raise ReviewError("GitHub sent an answer Meridian could not read.")
    return payload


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
                **{k: v for k, v in file.items() if k not in ("binary", "partial")},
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


def github_url(value: Any) -> str:
    """A link the page may open, or nothing."""

    text = _text(value)
    return (
        text
        if re.fullmatch(r"https://github\.com/[A-Za-z0-9_./?=&%#:-]{1,600}", text)
        else ""
    )


def _at(value: Any, *keys: str) -> Any:
    for key in keys:
        if not isinstance(value, Mapping):
            return None
        value = value.get(key)
    return value


def _text(value: Any) -> str:
    # JSON can carry half a character, which no reply could be written with.
    return value.encode("utf-8", "replace").decode() if isinstance(value, str) else ""


def _number(value: Any) -> int:
    return value if type(value) is int and value >= 0 else 0


def _same(value: str, path: Path) -> bool:
    try:
        return bool(value) and Path(value).resolve() == path.resolve()
    except OSError:
        return False
