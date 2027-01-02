"""Read-only discovery of local projects and their Markdown work items.

The module deliberately keeps the boundary small: :func:`scan` reads Git's
local metadata and the ``.scratch`` issue tracker, and returns plain Python
dictionaries.  :mod:`tickets` picks the current version of each ticket with Git
commands that only read.  Nothing here contacts a remote or writes to the
checkout.
"""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
import json
import os
import re
from typing import Any, Iterable, Mapping

if __package__:
    from . import lockfiles, tickets
    from .identity import host_of, identify
else:
    import lockfiles
    import tickets
    from identity import host_of, identify


_TRIAGE_ROLES = {
    "needs-triage",
    "needs-info",
    "ready-for-agent",
    "ready-for-human",
    "wontfix",
}
_SKIP_TYPES = {"research", "prototype", "grilling"}
_CLOSED = {
    "wontfix",
    "resolved",
    "done",
    "complete",
    "completed",
    "closed",
    "cancelled",
    "canceled",
    "duplicate",
    "superseded",
}
_DROPPED = {"wontfix", "cancelled", "canceled", "duplicate", "superseded"}
_WORKERS = 8
_FIELD_RE = re.compile(
    r"^\s*(?:\*\*)?(?P<field>status|blocked\s+by|requires|type)"
    r"(?:\*\*)?\s*:\s*(?P<value>.*?)\s*$",
    re.IGNORECASE,
)
_HEADING_RE = re.compile(r"^\s{0,3}(?P<marks>#{1,6})\s+(?P<text>.*?)\s*#*\s*$")
_CHECK_RE = re.compile(r"^\s*(?:[-*+]\s+)?\[(?P<mark>[ xX])\]\s+(?P<text>.+?)\s*$")
_BULLET_RE = re.compile(r"^ ?(?:[-*+]|\d+[.)])\s+(?P<text>\S.*)$")
_MAX_CHECKS = 20
_MAX_CHECK_LENGTH = 400
_FINISH_HEADINGS = (
    "acceptance",
    "checklist",
    "done when",
    "definition of done",
    "success criteria",
)
_LEFT_HEADING_RE = re.compile(
    r"^\W*(?:what(?:[’']s| is) (?:still )?left(?! behind)|what (?:still )?remains"
    r"|remaining(?! (?:risks?|uncertaint|questions?))|still to do|left to do"
    r"|next (?:steps?|deliverables?|checks?|work|proof))\b",
    re.IGNORECASE,
)
_FINISHED_HEADING_RE = re.compile(r"\b(?:complete|completed|done|finished)\b|✅", re.I)
_NOTHING_RE = re.compile(r"^\W*(?:none|nothing|n/?a)\b(?! but\b)[^a-z]*(?:left|remains|yet)?\W*$", re.I)
# A paragraph that opens by asking for something. Words that are as often a noun
# need an object after them, so “Test coverage is fine” doesn't count.
_ASKS_RE = re.compile(
    r"^\W*(?:"
    r"(?:add|agree|ask|build|check|choose|compare|confirm|create|decide|define|demonstrate|document|draft"
    r"|explain|extend|find|finish|fix|have|implement|improve|investigate|make|migrate|move|prove|publish"
    r"|record|remove|rename|replace|rerun|resolve|run|ship|show|update|use(?! of)|validate|verify|write)\b"
    r"|(?:change|close|cover|design|link|list|measure|open|release|report|review|split|start|test|track)"
    r"\s+(?:(?:the|an?|all|any|each|every|how|whether|what|which|both|one|two|three)\b|[`\[]))",
    re.IGNORECASE,
)
_NUMBERED_FILE_RE = re.compile(r"^(?P<number>\d+)(?:[-_.].*)?$")
_NUMBER_RE = re.compile(r"(?<!\d)(?P<number>\d{1,4})(?!\d)")
_METADATA_RE = re.compile(
    r"^\s*(?:\*\*)?(?:tags?|labels?|ado|priority)(?:\*\*)?\s*:", re.IGNORECASE
)
_GOAL_RE = re.compile(
    r"^(?:\*\*(?:goal|outcome):?\*\*:?|#+\s*(?:the )?(?:goal|destination|outcome)s?\s*$)"
    r"\s*(?P<goal>.+?)(?=\n\s*\n|^#|\Z)",
    re.I | re.M | re.S,
)
_MAX_NOTES_LENGTH = 280
_MAX_PURPOSE_LENGTH = 180

PORTFOLIO = "portfolio.json"
_TOP = "Projects"  # The group of everything directly below the root.
_STACK_ORDER = ("r-package", "python", "javascript")
_PYTHON_MARKERS = {
    "pyproject.toml",
    "setup.py",
    "setup.cfg",
    "Pipfile",
    "poetry.lock",
    "tox.ini",
}
_SOURCE_STACKS = {
    ".py": "python",
    ".pyi": "python",
    ".js": "javascript",
    ".mjs": "javascript",
    ".cjs": "javascript",
    ".jsx": "javascript",
    ".ts": "javascript",
    ".tsx": "javascript",
}
_DESCRIPTION_PACKAGE_RE = re.compile(
    r"^\s*Package\s*:\s*\S+", re.MULTILINE
)
_MAX_STACK_MARKER_BYTES = 64 * 1024
_STANCES = frozenset({"sovereign", "allied", "foreign"})
_LINK_KINDS = frozenset({"dependency", "service", "charter"})
_REPO_SLUG_RE = re.compile(r"^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$")


def portfolio(data: Path) -> dict[str, Any]:
    """What the player has told us about their own projects, from the save folder.

    ``groups`` are folders of projects inside the root.  ``names`` are what to call
    a project, by folder, where its folder name won't do.  Optional relationship
    keys (``stances``, ``links``, ``leagues``, ``watchports``, ``notes``) are
    validated and included when present.
    """
    try:
        stored = json.loads((Path(data) / PORTFOLIO).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    if not isinstance(stored, dict):
        return {}
    groups, names = stored.get("groups"), stored.get("names")
    result: dict[str, Any] = {
        "groups": tuple(g for g in groups if _is_group(g))
        if isinstance(groups, list)
        else (),
        "names": {
            key.lower(): name.strip()
            for key, name in names.items()
            if isinstance(name, str) and name.strip()
        }
        if isinstance(names, dict)
        else {},
    }
    stances = _parse_stances(stored.get("stances"))
    if stances:
        result["stances"] = stances
    links = _parse_links(stored.get("links"))
    if links:
        result["links"] = links
    leagues = _parse_leagues(stored.get("leagues"))
    if leagues:
        result["leagues"] = leagues
    watchports = _parse_watchports(stored.get("watchports"))
    if watchports:
        result["watchports"] = watchports
    notes = _parse_notes(stored.get("notes"))
    if notes:
        result["notes"] = notes
    return result


def _is_group(name: Any) -> bool:
    """One plain folder below the root, and nowhere else."""
    return (
        isinstance(name, str)
        and name.strip() not in ("", ".", "..", _TOP)
        and not any(c in name for c in "/\\:\x00")
    )


def _clean_slug(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    slug = re.sub(r"[^a-z0-9._-]+", "-", value.strip().lower()).strip("-")
    return slug


def _safe_rel_folder(value: Any) -> str:
    if not isinstance(value, str):
        return ""
    raw = value.strip()
    if not raw or raw.startswith(("/", "\\")) or "\x00" in raw or "\\" in raw:
        return ""
    parts = [part for part in raw.split("/") if part]
    if not parts or any(part in (".", "..") for part in parts):
        return ""
    return "/".join(parts)


def _dedupe_strings(values: Any) -> tuple[str, ...]:
    if not isinstance(values, (list, tuple)):
        return ()
    seen: list[str] = []
    for item in values:
        if not isinstance(item, str):
            continue
        text = item.strip()
        if text and text not in seen:
            seen.append(text)
    return tuple(seen)


def _parse_stances(raw: Any) -> dict[str, str]:
    if not isinstance(raw, Mapping):
        return {}
    result: dict[str, str] = {}
    for key, value in raw.items():
        if not isinstance(key, str) or not isinstance(value, str):
            continue
        target = key.strip().lower()
        stance = value.strip().lower()
        if target and stance in _STANCES:
            result[target] = stance
    return result


def _parse_links(raw: Any) -> tuple[dict[str, str], ...]:
    if not isinstance(raw, list):
        return ()
    links: list[dict[str, str]] = []
    seen: set[tuple[str, str, str]] = set()
    for entry in raw:
        if not isinstance(entry, Mapping):
            continue
        src = entry.get("from")
        dst = entry.get("to")
        kind = entry.get("kind", "dependency")
        if not (isinstance(src, str) and isinstance(dst, str) and isinstance(kind, str)):
            continue
        src_clean = src.strip()
        dst_clean = dst.strip()
        kind_clean = kind.strip().lower() or "dependency"
        if not src_clean or not dst_clean or src_clean == dst_clean:
            continue
        if kind_clean not in _LINK_KINDS:
            continue
        key = (src_clean, dst_clean, kind_clean)
        if key in seen:
            continue
        seen.add(key)
        links.append({"from": src_clean, "to": dst_clean, "kind": kind_clean})
    return tuple(links)


def _parse_leagues(raw: Any) -> tuple[dict[str, Any], ...]:
    if not isinstance(raw, list):
        return ()
    leagues: list[dict[str, Any]] = []
    seen: set[str] = set()
    for entry in raw:
        if not isinstance(entry, Mapping):
            continue
        name = entry.get("name")
        if not isinstance(name, str) or not name.strip():
            continue
        name_clean = name.strip()
        league_id = _clean_slug(entry.get("id") or name_clean)
        members = _dedupe_strings(entry.get("members"))
        if not league_id or not members or league_id in seen:
            continue
        seen.add(league_id)
        leagues.append({"id": league_id, "name": name_clean, "members": members})
    return tuple(leagues)


def merge_leagues(
    configured: Iterable[Mapping[str, Any]] | None = None,
    saved: Iterable[Mapping[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    """Merge portfolio-configured leagues with saved ``game.leagues`` (save wins by id)."""
    by_id: dict[str, dict[str, Any]] = {}
    for source in (configured, saved):
        if not isinstance(source, (list, tuple)):
            continue
        for entry in _parse_leagues(list(source)):
            by_id[entry["id"]] = {
                "id": entry["id"],
                "name": entry["name"],
                "members": list(entry["members"]),
            }
    return sorted(by_id.values(), key=lambda item: item["name"].lower())


def _parse_watchports(raw: Any) -> tuple[dict[str, Any], ...]:
    if not isinstance(raw, list):
        return ()
    ports: list[dict[str, Any]] = []
    seen: set[str] = set()
    for entry in raw:
        if not isinstance(entry, Mapping):
            continue
        repo_raw = entry.get("repo")
        if not isinstance(repo_raw, str):
            continue
        repo = _normalise_repo(repo_raw)
        if not repo or not _REPO_SLUG_RE.fullmatch(repo) or repo in seen:
            continue
        seen.add(repo)
        port: dict[str, Any] = {"repo": repo}
        name = entry.get("name")
        if isinstance(name, str) and name.strip():
            port["name"] = name.strip()
        used_by = _dedupe_strings(entry.get("usedBy"))
        if used_by:
            port["usedBy"] = used_by
        ports.append(port)
    return tuple(ports)


def _parse_notes(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, Mapping):
        return {}
    raw_vaults = raw.get("vaults")
    if not isinstance(raw_vaults, list):
        return {}
    vaults: list[dict[str, Any]] = []
    seen: set[str] = set()
    for entry in raw_vaults:
        if not isinstance(entry, Mapping):
            continue
        path = entry.get("path")
        if not isinstance(path, str) or not path.strip() or "\x00" in path:
            continue
        vault_id = _clean_slug(entry.get("id") or Path(path.strip()).name)
        if not vault_id or vault_id in seen:
            continue
        seen.add(vault_id)
        vault: dict[str, Any] = {"id": vault_id, "path": path.strip()}
        raw_estates = entry.get("estates")
        if isinstance(raw_estates, list):
            estates: list[dict[str, str]] = []
            seen_estates: set[str] = set()
            for item in raw_estates:
                if not isinstance(item, Mapping):
                    continue
                name = item.get("name")
                folder = _safe_rel_folder(item.get("folder"))
                if not isinstance(name, str) or not name.strip() or not folder:
                    continue
                estate_id = _clean_slug(item.get("id") or name)
                if not estate_id or estate_id in seen_estates:
                    continue
                seen_estates.add(estate_id)
                estates.append(
                    {"id": estate_id, "name": name.strip(), "folder": folder}
                )
            if estates:
                vault["estates"] = tuple(estates)
        inbox = _safe_rel_folder(entry.get("inbox"))
        if inbox:
            vault["inbox"] = inbox
        ignore = tuple(
            part
            for part in _dedupe_strings(entry.get("ignore"))
            if part not in (".", "..") and not any(c in part for c in "/\\\x00")
        )
        if ignore:
            vault["ignore"] = ignore
        vaults.append(vault)
    return {"vaults": tuple(vaults)} if vaults else {}


def _public_portfolio(
    stances: Mapping[str, str] | None = None,
    links: Iterable[Mapping[str, str]] = (),
    leagues: Iterable[Mapping[str, Any]] = (),
    watchports: Iterable[Mapping[str, Any]] = (),
) -> dict[str, Any]:
    """Client-safe relationship configuration (never includes local vault paths)."""
    return {
        "stances": dict(stances or {}),
        "links": [dict(item) for item in links],
        "leagues": [
            {
                "id": item["id"],
                "name": item["name"],
                "members": list(item.get("members", ())),
            }
            for item in leagues
        ],
        "watchports": [
            {
                "repo": item["repo"],
                **({"name": item["name"]} if "name" in item else {}),
                **({"usedBy": list(item["usedBy"])} if "usedBy" in item else {}),
            }
            for item in watchports
        ],
    }


def scan(
    root: Path,
    groups: tuple[str, ...] = (),
    names: Mapping[str, str] | None = None,
    stances: Mapping[str, str] | None = None,
    links: Iterable[Mapping[str, str]] = (),
    leagues: Iterable[Mapping[str, Any]] = (),
    watchports: Iterable[Mapping[str, Any]] = (),
    notes: Mapping[str, Any] | None = None,
    known: Mapping[str, Mapping[str, str]] | None = None,
) -> dict[str, Any]:
    """Discover local Git projects and active Markdown tickets below ``root``.

    Only directories directly below ``root`` and directly below its ``groups``
    are considered projects.  Symlinked directories are ignored so a link into
    a checkout cannot make the same project appear twice or lead discovery
    outside the requested tree.
    """

    del notes  # Vault scanning runs server-side in a dedicated reader.
    public_portfolio = _public_portfolio(stances, links, leagues, watchports)
    base = Path(root).expanduser()
    try:
        base = base.resolve(strict=True)
        candidates = _project_candidates(base, groups)
    except (OSError, RuntimeError):
        return {"projects": [], "tasks": [], "portfolio": public_portfolio, "scanUnavailable": True}
    projects = _select_projects(candidates, base, names or {}, known or {})
    with ThreadPoolExecutor(_WORKERS) as pool:
        boards = list(
            pool.map(lambda p: tickets.read(base / p["path"], _finished), projects)
        )
    tasks: list[dict[str, Any]] = []
    ticket_catalog: dict[tuple[str, str, str], dict[str, Any]] = {}
    sources: dict[str, dict[str, Any]] = {}
    for project, board in zip(projects, boards):
        found, records, aside = _tasks_for_project(base, project, board)
        tasks.extend(found)
        ticket_catalog.update(records)
        if records or aside:
            sources[project["id"]] = {
                "tickets": len(found),
                "aside": aside,
                "branch": board.branch,
                "behind": board.behind,
            }
    _resolve_dependencies(tasks, ticket_catalog)
    supply_lines, supply_unread = _supply_lines(base, projects, links, watchports)
    specs = {
        base / project["path"] / name: text
        for project, board in zip(projects, boards)
        for name, text in board.files.items()
        if not tickets.is_ticket(name)
    }
    return {
        "projects": projects,
        "tasks": tasks,
        "efforts": _efforts(ticket_catalog, specs),
        "closed": _closed(ticket_catalog),
        "inquiries": _inquiries(ticket_catalog),
        "sources": sources,
        "supplyLines": supply_lines,
        "supplyUnread": supply_unread,
        "portfolio": public_portfolio,
    }


def _supply_lines(
    base: Path,
    projects: list[dict[str, Any]],
    links: Iterable[Mapping[str, str]],
    watchports: Iterable[Mapping[str, Any]],
) -> tuple[list[dict[str, Any]], list[str]]:
    """Build deduplicated repo-to-repo Supply Lines and track unread manifests."""
    by_pkg: dict[tuple[str, str], tuple[str, dict[str, Any]]] = {}
    by_repo: dict[str, tuple[str, str]] = {}
    watchport_by_name: dict[str, dict[str, Any]] = {}
    watchport_by_repo: dict[str, dict[str, Any]] = {}
    unread: set[str] = set()

    for project in projects:
        root = base / project["path"]
        pkgs, pkg_unread = lockfiles.detect_packages_checked(root)
        if pkg_unread:
            unread.add(project["id"])
        if pkgs:
            project["packages"] = [
                {
                    "ecosystem": p["ecosystem"],
                    "name": p["name"],
                    "version": p.get("version", ""),
                    "manifest": p.get("manifest", ""),
                }
                for p in pkgs
            ]
        for pkg in pkgs:
            key = (
                pkg["ecosystem"],
                lockfiles.normalize_package_name(pkg["ecosystem"], pkg["name"]),
            )
            by_pkg.setdefault(key, (project["id"], pkg))
        repo = project.get("repo", "").lower()
        if repo:
            top_ver = pkgs[0].get("version", "") if pkgs else ""
            by_repo.setdefault(repo, (project["id"], top_ver))

    for wp in watchports:
        repo = wp.get("repo", "").lower()
        if not repo:
            continue
        watchport_by_repo[repo] = dict(wp)
        short = repo.split("/")[-1]
        watchport_by_name.setdefault(short, dict(wp))
        if isinstance(wp.get("name"), str) and wp["name"].strip():
            watchport_by_name.setdefault(wp["name"].strip().lower(), dict(wp))

    edges: list[dict[str, Any]] = []
    by_edge_key: dict[tuple[str, str, str, str], dict[str, Any]] = {}
    pair_seen: set[tuple[str, str, str]] = set()

    def _collect_specs(dep: Mapping[str, Any]) -> list[str]:
        out: list[str] = []
        raw_specs = dep.get("specs")
        if isinstance(raw_specs, list):
            for s in raw_specs:
                if isinstance(s, str) and s.strip() and s.strip() not in out:
                    out.append(s.strip())
        single = dep.get("spec")
        if isinstance(single, str) and single.strip() and single.strip() not in out:
            out.append(single.strip())
        return out

    def add_edge(edge: dict[str, Any]) -> None:
        src, dst = edge["from"], edge["to"]
        if not src or not dst or src == dst:
            return
        kind = edge.get("kind", "dependency")
        pkg = edge.get("package", "").lower()
        key = (src, dst, kind, pkg)
        existing = by_edge_key.get(key)
        if existing is not None:
            specs = existing.setdefault("declaredSpecs", [])
            for s in edge.get("declaredSpecs") or ():
                if isinstance(s, str) and s and s not in specs:
                    specs.append(s)
            if not existing.get("declaredSpec") and edge.get("declaredSpec"):
                existing["declaredSpec"] = edge["declaredSpec"]
            if not existing.get("declaredVersion") and edge.get("declaredVersion"):
                existing["declaredVersion"] = edge["declaredVersion"]
            return
        # If an explicit config link duplicates an already-detected manifest edge
        # for the same pair and kind, keep the richer manifest edge.
        if edge.get("source") == "config" and not pkg and (src, dst, kind) in pair_seen:
            return
        by_edge_key[key] = edge
        pair_seen.add((src, dst, kind))
        edges.append(edge)

    for project in projects:
        deps, dep_unread = lockfiles.detect_manifest_dependencies_checked(
            base / project["path"]
        )
        if dep_unread:
            unread.add(project["id"])
        for dep in deps:
            eco = dep["ecosystem"]
            norm = lockfiles.normalize_package_name(eco, dep["name"])
            matched = by_pkg.get((eco, norm))
            if matched and matched[0] != project["id"]:
                upstream_id, upstream_pkg = matched
                add_edge(
                    {
                        "from": upstream_id,
                        "to": project["id"],
                        "kind": "dependency",
                        "ecosystem": eco,
                        "package": upstream_pkg["name"],
                        "declaredVersion": dep.get("version", ""),
                        "declaredSpec": dep.get("spec", ""),
                        "declaredSpecs": _collect_specs(dep),
                        "upstreamVersion": upstream_pkg.get("version", ""),
                        "manifest": dep.get("manifest", ""),
                        "source": "manifest",
                    }
                )
                continue
            dep_repo = dep.get("repo", "")
            if dep_repo and dep_repo in by_repo and by_repo[dep_repo][0] != project["id"]:
                upstream_id, upstream_ver = by_repo[dep_repo]
                add_edge(
                    {
                        "from": upstream_id,
                        "to": project["id"],
                        "kind": "dependency",
                        "ecosystem": eco,
                        "package": dep["name"] or dep_repo.split("/")[-1],
                        "declaredVersion": dep.get("version", ""),
                        "declaredSpec": dep.get("spec", ""),
                        "declaredSpecs": _collect_specs(dep),
                        "upstreamVersion": upstream_ver,
                        "manifest": dep.get("manifest", ""),
                        "source": "manifest",
                    }
                )
                continue
            wp = (
                watchport_by_repo.get(dep_repo)
                if dep_repo
                else watchport_by_name.get(norm)
                or watchport_by_name.get(dep["name"].lower())
            )
            if wp:
                add_edge(
                    {
                        "from": f"watchport:{wp['repo']}",
                        "to": project["id"],
                        "kind": "dependency",
                        "ecosystem": eco,
                        "package": dep["name"] or wp["repo"].split("/")[-1],
                        "declaredVersion": dep.get("version", ""),
                        "declaredSpec": dep.get("spec", ""),
                        "declaredSpecs": _collect_specs(dep),
                        "upstreamVersion": "",
                        "manifest": dep.get("manifest", ""),
                        "repo": wp["repo"],
                        "source": "manifest",
                    }
                )

    for wp in watchports:
        repo = wp.get("repo", "").lower()
        if not repo:
            continue
        for consumer in wp.get("usedBy", ()):
            add_edge(
                {
                    "from": f"watchport:{repo}",
                    "to": consumer,
                    "kind": "dependency",
                    "package": wp.get("name") or repo.split("/")[-1],
                    "repo": repo,
                    "source": "config",
                }
            )

    for link in links:
        add_edge(
            {
                "from": link["from"],
                "to": link["to"],
                "kind": link.get("kind", "dependency"),
                "source": "config",
            }
        )

    return edges, sorted(unread)


def _project_candidates(base: Path, groups: tuple[str, ...]) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []
    seen_real: set[str] = set()

    for group, parent in ((_TOP, base), *((name, base / name) for name in groups)):
        if parent != base and (
            not parent.exists() or parent.is_symlink() or parent.is_junction()
        ):
            continue
        try:
            entries = sorted(parent.iterdir(), key=lambda item: item.name.casefold())
        except OSError:
            if parent == base:
                raise
            continue
        for entry in entries:
            if entry.name in groups and parent == base:
                # A group's children are handled in their own pass below.
                continue
            if entry.is_symlink() or entry.is_junction() or not entry.is_dir():
                continue
            try:
                real = str(entry.resolve(strict=True))
            except (OSError, RuntimeError):
                continue
            if real in seen_real:
                continue
            if not _has_git_marker(entry):
                continue
            seen_real.add(real)
            metadata = _git_metadata(entry)
            candidates.append(
                {
                    "path": entry,
                    "real": real,
                    "group": group,
                    "identity": metadata["identity"],
                    "branch": metadata["branch"],
                    "updated": metadata["updated"],
                }
            )
    return candidates


def _has_git_marker(project: Path) -> bool:
    marker = project / ".git"
    try:
        # A normal checkout uses a directory; a worktree uses a text file.
        # Reject a symlink marker rather than following an arbitrary path.
        return (
            marker.exists()
            and not marker.is_symlink()
            and not marker.is_junction()
            and (marker.is_dir() or marker.is_file())
        )
    except OSError:
        return False


def _select_projects(
    candidates: list[dict[str, Any]],
    base: Path,
    names: Mapping[str, str],
    known: Mapping[str, Mapping[str, str]],
) -> list[dict[str, Any]]:
    selected: list[dict[str, Any]] = []
    by_remote: dict[str, dict[str, Any]] = {}
    for candidate in candidates:
        remote = candidate["identity"] and candidate["identity"].key
        if remote and remote in by_remote:
            previous = by_remote[remote]
            # A grouped checkout is the canonical copy when a top-level checkout
            # points at the same remote.
            if previous["group"] != _TOP or candidate["group"] == _TOP:
                continue
            selected.remove(previous)
        selected.append(candidate)
        if remote:
            by_remote[remote] = candidate

    selected.sort(key=lambda item: item["path"].relative_to(base).as_posix().casefold())
    _name_projects(selected, base, known)
    projects: list[dict[str, Any]] = []
    for candidate in selected:
        base_id = candidate["path"].name.lower()
        project_id, identity = candidate["id"], candidate["identity"]
        relative = candidate["path"].relative_to(base).as_posix()
        project = {
            "id": project_id,
            "name": names.get(base_id) or _display_name(candidate["path"].name),
            "path": relative,
            "group": candidate["group"],
            # GitHub's owner/name. Older saves and links use it, so it stays
            # empty for every other host.
            "repo": identity.repo if identity else "",
            "host": identity.public() if identity else None,
            "branch": candidate["branch"],
            "updated": candidate["updated"],
        }
        stacks = _project_stacks(candidate["path"])
        if stacks:
            project["stacks"] = stacks
        projects.append(project)
    return projects


def _name_projects(
    selected: list[dict[str, Any]],
    base: Path,
    known: Mapping[str, Mapping[str, str]],
) -> None:
    """Give each checkout an id, and keep the one it had before.

    Progress is saved under the id, which is the folder's name. Two folders can
    share a name, so ``known`` says which project each id already belongs to.
    Without it, a new checkout could sort first and take another one's progress.
    """
    taken: set[str] = set()

    def fits(candidate: Mapping[str, Any], project_id: str) -> bool:
        name = candidate["path"].name.lower() or "project"
        return project_id not in taken and (
            project_id == name
            or re.fullmatch(re.escape(name) + r"-[0-9]+", project_id) is not None
        )

    def key(candidate: Mapping[str, Any]) -> str:
        return candidate["identity"].key if candidate["identity"] else ""

    def same_project(candidate: Mapping[str, Any], was: Mapping[str, str]) -> bool:
        return bool(key(candidate)) and was["key"] == key(candidate)

    def same_place(candidate: Mapping[str, Any], was: Mapping[str, str]) -> bool:
        path = candidate["path"].relative_to(base).as_posix()
        return was["path"] == path and _same_host(was["key"], key(candidate))

    # The same repository wins, then the same folder. A renamed repository or a
    # first push keeps its folder, and so its progress.
    for matches in (same_project, same_place):
        for candidate in selected:
            if "id" in candidate:
                continue
            for project_id, was in known.items():
                if fits(candidate, project_id) and matches(candidate, was):
                    candidate["id"] = project_id
                    taken.add(project_id)
                    break

    for candidate in selected:
        if "id" in candidate:
            continue
        name = candidate["path"].name.lower() or "project"
        project_id, suffix = name, 2
        while project_id in taken or not _same_host(
            known.get(project_id, {}).get("key", ""), key(candidate)
        ):
            project_id = f"{name}-{suffix}"
            suffix += 1
        candidate["id"] = project_id
        taken.add(project_id)


def _same_host(one: str, other: str) -> bool:
    """Whether two identities could be one project. An unknown one could be."""
    return not one or not other or host_of(one) == host_of(other)


def known_projects(stored: Any) -> dict[str, dict[str, str]]:
    """Read which project each id belongs to, leaving out anything malformed."""
    rows = stored.get("projects") if isinstance(stored, Mapping) else None
    return {
        project_id: {"key": row["key"], "path": row["path"]}
        for project_id, row in (rows.items() if isinstance(rows, Mapping) else ())
        if isinstance(row, Mapping)
        and isinstance(row.get("key"), str)
        and isinstance(row.get("path"), str)
    }


def remember(
    known: Mapping[str, Mapping[str, str]], projects: Iterable[Mapping[str, Any]]
) -> dict[str, dict[str, str]]:
    """Add this scan to what each id belongs to. A missing checkout keeps its id."""
    result = {project_id: dict(row) for project_id, row in known.items()}
    for project in projects:
        if not isinstance(project.get("path"), str):
            continue
        key = (project.get("host") or {}).get("key", "")
        was = result.get(project["id"], {})
        # A remote that is missing today says nothing about where it was.
        if not key and was.get("path") == project["path"]:
            key = was["key"]
        # A folder belongs to one id at a time, or a project that has left it
        # could claim it again once the remote is missing.
        for row in result.values():
            if row["path"] == project["path"]:
                row["path"] = ""
        result[project["id"]] = {"key": key, "path": project["path"]}
    return result


def _display_name(name: str) -> str:
    return name.replace("-", " ").replace("_", " ").strip().title()


def _project_stacks(project: Path) -> list[str]:
    stacks: set[str] = set()

    description = _regular_root_file(project / "DESCRIPTION")
    if description is not None and _has_r_package_field(description):
        stacks.add("r-package")

    try:
        entries = project.iterdir()
        for entry in entries:
            try:
                if entry.is_symlink() or not entry.is_file():
                    continue
            except OSError:
                continue
            name = entry.name
            if name in _PYTHON_MARKERS or (
                name.startswith("requirements") and name.endswith(".txt")
            ):
                stacks.add("python")
            if name == "package.json":
                stacks.add("javascript")
            stack = _SOURCE_STACKS.get(entry.suffix.lower())
            if stack is not None:
                stacks.add(stack)
    except OSError:
        pass

    return [stack for stack in _STACK_ORDER if stack in stacks]


def _regular_root_file(path: Path) -> Path | None:
    try:
        if path.is_symlink() or not path.is_file():
            return None
    except OSError:
        return None
    return path


def _has_r_package_field(path: Path) -> bool:
    try:
        with path.open(
            "r", encoding="utf-8", errors="replace"
        ) as handle:
            text = handle.read(_MAX_STACK_MARKER_BYTES)
    except OSError:
        return False
    return _DESCRIPTION_PACKAGE_RE.search(text) is not None


def _git_metadata(project: Path) -> dict[str, Any]:
    git_dir, common_dir = _git_directories(project)
    if git_dir is None:
        return {"identity": None, "branch": "", "updated": ""}

    config = common_dir / "config"
    if not config.is_file():
        config = git_dir / "config"
    branch = _branch(git_dir / "HEAD")
    updated = _reflog_date(git_dir / "logs" / "HEAD")
    if not updated and common_dir != git_dir:
        updated = _reflog_date(common_dir / "logs" / "HEAD")
    return {
        "identity": identify(_origin_url(config)),
        "branch": branch,
        "updated": updated,
    }


def _git_directories(project: Path) -> tuple[Path | None, Path | None]:
    marker = project / ".git"
    try:
        if marker.is_dir() and not marker.is_symlink():
            return marker, marker
        if not marker.is_file() or marker.is_symlink():
            return None, None
        first = marker.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return None, None
    if not first:
        return None, None
    match = re.match(r"\s*gitdir:\s*(.+?)\s*$", first[0], re.IGNORECASE)
    if not match:
        return None, None
    raw = Path(match.group(1))
    if not raw.is_absolute():
        raw = marker.parent / raw
    try:
        git_dir = raw.resolve(strict=True)
    except (OSError, RuntimeError):
        return None, None
    if not git_dir.is_dir():
        return None, None
    common_dir = git_dir
    commondir = git_dir / "commondir"
    if commondir.is_file():
        try:
            raw_common = Path(
                commondir.read_text(encoding="utf-8", errors="replace").strip()
            )
            if not raw_common.is_absolute():
                raw_common = git_dir / raw_common
            common_dir = raw_common.resolve(strict=True)
            if not common_dir.is_dir():
                common_dir = git_dir
        except (OSError, RuntimeError):
            common_dir = git_dir
    return git_dir, common_dir


def _origin_url(config: Path) -> str:
    if not config.is_file():
        return ""
    try:
        lines = config.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return ""
    section = ""
    urls: dict[str, str] = {}
    for raw in lines:
        line = raw.strip()
        if not line or line.startswith(("#", ";")):
            continue
        if line.startswith("[") and line.endswith("]"):
            section = line[1:-1].strip().lower()
            continue
        if "=" not in line:
            continue
        key, value = (part.strip() for part in line.split("=", 1))
        if key.lower() != "url":
            continue
        match = re.match(r'remote\s+["\']?([^"\']+)["\']?$', section, re.IGNORECASE)
        if match:
            urls[match.group(1).lower()] = value
    return urls.get("origin", next(iter(urls.values()), ""))


def _normalise_repo(repo: str) -> str:
    return repo.strip().lower().removesuffix(".git")


def _branch(head: Path) -> str:
    try:
        line = (
            head.read_text(encoding="utf-8", errors="replace").splitlines()[0].strip()
        )
    except (OSError, IndexError):
        return ""
    prefix = "ref: refs/heads/"
    return line[len(prefix) :] if line.startswith(prefix) else ""


def _reflog_date(log: Path) -> str:
    try:
        lines = log.read_text(encoding="utf-8", errors="replace").splitlines()
    except OSError:
        return ""
    for line in reversed(lines):
        matches = re.findall(r"\s(\d{9,})(?:\s[+-]\d{4})(?:\s|$)", line)
        if not matches:
            continue
        try:
            return (
                datetime.fromtimestamp(int(matches[-1]), tz=timezone.utc)
                .date()
                .isoformat()
            )
        except (OverflowError, OSError, ValueError):
            continue
    return ""


def _tasks_for_project(
    base: Path, project: dict[str, Any], board: tickets.Board
) -> tuple[
    list[dict[str, Any]], dict[tuple[str, str, str], dict[str, Any]], dict[str, int]
]:
    """Return open tickets, every known ticket and what was set aside."""

    tasks: list[dict[str, Any]] = []
    catalog: dict[tuple[str, str, str], dict[str, Any]] = {}
    aside = {"questions": 0, "unnumbered": 0}
    for ref in sorted(board.files, key=str.casefold):
        if not tickets.is_ticket(ref):
            continue
        path = base / project["path"] / ref
        text = board.files[ref]
        ticket = _read_ticket(path, text)
        if ticket is None:
            # An index beside the tickets has no status of its own.
            aside["unnumbered"] += bool(_ticket_fields(text).get("status"))
            continue
        aside["questions"] += ticket["state"] == "unknown"
        feature = path.parent.parent.name.lower()
        number = ticket["number"]
        task_id = f"local:{project['id']}/{feature}/{number}"
        catalog[project["id"], feature, number] = {
            "id": task_id,
            "file": path,
            "ref": ref,
            "project": project["id"],
            "feature": feature,
            "number": number,
            "title": ticket["title"],
            "notes": ticket["notes"],
            "type": ticket["type"],
            "state": ticket["state"],
            "dropped": ticket["role"] in _DROPPED,
        }
        if ticket["state"] != "active":
            continue
        task = {
            "id": task_id,
            "project": project["id"],
            "title": ticket["title"],
            "notes": ticket["notes"],
            "source": "local",
            "ref": ref,
            "role": ticket["role"],
            "blockedBy": ticket["blocked_tokens"],
            "requires": ticket["requires"],
            "status": "blocked"
            if ticket["role"] == "needs-info" or ticket["requires"]
            else "todo",
            "checklist": ticket["checklist"],
            **({"remaining": ticket["remaining"]} if ticket["remaining"] else {}),
            "_feature": feature,
            "_number": number,
        }
        if ref in board.shared:
            task["branch"] = board.branch
        if ref in board.awaiting:
            task["awaiting"] = board.awaiting[ref]
        tasks.append(task)
    return tasks, catalog, {key: n for key, n in aside.items() if n}


def _closed(
    catalog: dict[tuple[str, str, str], dict[str, Any]],
) -> list[dict[str, Any]]:
    """Name finished tickets, so a merged pull request can still claim them."""

    return [
        {
            "id": record["id"],
            "project": record["project"],
            "title": record["title"],
            "source": "local",
            "ref": record["ref"],
            "status": "todo",
        }
        for record in catalog.values()
        if record["state"] == "completed" and not record["dropped"]
    ]


def _inquiries(
    catalog: dict[tuple[str, str, str], dict[str, Any]],
) -> list[dict[str, Any]]:
    """Surface read-only `.scratch` research/prototype/grilling tickets for The Athenaeum."""

    return [
        {
            "id": f"scratch:{record['id']}",
            "estate": "athenaeum:inquiries",
            "project": record["project"],
            "projects": [record["project"]],
            "leagues": [],
            "title": record["title"],
            "notes": record.get("notes", ""),
            "kind": record.get("type") or "research",
            "status": "open",
            "ref": record["ref"],
            "links": [record["project"]],
            "source": "scratch",
        }
        for record in catalog.values()
        if record["state"] == "unknown"
    ]


def _efforts(
    catalog: dict[tuple[str, str, str], dict[str, Any]], specs: dict[Path, str]
) -> list[dict[str, Any]]:
    """Name each ticket folder and list what it has finished."""

    folders: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for (project, feature, _), record in catalog.items():
        folders.setdefault((project, feature), []).append(record)
    efforts: list[dict[str, Any]] = []
    for (project, feature), records in folders.items():
        folder = records[0]["file"].parent.parent
        text = next(
            (specs[folder / name] for name in tickets.SPECS if folder / name in specs),
            "",
        )
        efforts.append(
            {
                "id": f"local:{project}/{feature}",
                "project": project,
                "title": _ticket_title(text, feature) if text else "",
                "goal": purpose(text),
                "finished": [
                    {
                        "id": record["id"],
                        "title": record["title"],
                        **({"dropped": True} if record["dropped"] else {}),
                    }
                    for record in records
                    if record["state"] == "completed"
                ],
            }
        )
    return efforts


def purpose(text: Any) -> str:
    """Say what an effort is for, in its own first sentence or two."""

    if not isinstance(text, str):
        return ""
    text = re.sub(r"\[([^]]+)\]\([^)]*\)", r"\1", text.replace("\r\n", "\n"))
    text = re.sub(r"(?m)^\s*\d+[.)]\s.*$", "", text)
    for source in (*(match["goal"] for match in _GOAL_RE.finditer(text)), text):
        # Provenance and links back to a tracker say nothing about the work.
        kept = [
            block
            for block in re.split(r"\n\s*\n", source)
            if not re.search(r"https?://|^\W*(?:part of|state\b|closed on)", block, re.I)
        ]
        said = _ticket_notes("\n\n".join(kept))
        if said:
            return _first_sentences(said)
    return ""


def _first_sentences(text: str) -> str:
    result = ""
    for sentence in re.split(r"(?<=[.!?])\s+(?=[A-Z0-9“\"])", text):
        if result and len(result) + len(sentence) > _MAX_PURPOSE_LENGTH:
            break
        result = f"{result} {sentence}".strip()
    return result


def _finished(text: str) -> bool:
    return _ticket_state(text)[0] == "completed"


def _ticket_state(text: str) -> tuple[str, str]:
    """Return whether a ticket is open, and its triage role or closing status."""

    fields = _ticket_fields(text)
    status = _normalise_role(fields.get("status", ""))
    checklist = _ticket_checklist(text)
    if status in _CLOSED or (checklist and all(item["done"] for item in checklist)):
        return "completed", status
    if fields.get("type", "").strip().strip("\"'").lower() in _SKIP_TYPES:
        return "unknown", status
    # An open ticket in words of its own still counts. It only lacks a triage.
    if status not in _TRIAGE_ROLES:
        status = "needs-info" if status == "blocked" else "needs-triage"
    return "active", status


def _read_ticket(path: Path, text: str) -> dict[str, Any] | None:
    number = _ticket_number(path)
    if number is None:
        return None
    fields = _ticket_fields(text)
    state, role = _ticket_state(text)
    title = _ticket_title(text, path.stem)
    # Boxes come first, because merged tickets are matched by their text.
    checklist = _ticket_checklist(text) or finish_line(text)
    notes = _ticket_notes(text)
    return {
        "number": number,
        "title": title,
        "notes": notes,
        "role": role,
        "type": fields.get("type", "").strip().strip("\"'").lower(),
        "requires": fields.get("requires", ""),
        "blocked_tokens": _dependency_tokens(fields.get("blocked by", "")),
        "checklist": checklist,
        "remaining": remaining(text, checklist),
        "state": state,
    }


def _ticket_number(path: Path) -> str | None:
    match = _NUMBERED_FILE_RE.match(path.stem)
    if match:
        return str(int(match.group("number"))).zfill(2)
    number_match = _NUMBER_RE.search(path.stem)
    if not number_match:
        return None
    return str(int(number_match.group("number"))).zfill(2)


def _ticket_fields(text: str) -> dict[str, str]:
    fields: dict[str, str] = {}
    for line in text.splitlines():
        match = _FIELD_RE.match(line)
        if not match:
            continue
        field = re.sub(r"\s+", " ", match.group("field").lower())
        value = match.group("value").strip()
        # In ``**Status:** ready-for-agent`` the closing emphasis markers are
        # after the colon, so the deliberately permissive field expression
        # leaves them at the start of the captured value.
        if value.startswith("**"):
            value = value[2:].lstrip()
        fields[field] = value
    return fields


def _normalise_role(value: str) -> str:
    return re.sub(r"\s+", "-", value.strip().lower())


def _clean_value(value: str) -> str:
    value = value.strip()
    if value.lower() in {"none", "nil", "null", "-", "n/a"}:
        return ""
    value = re.sub(r"\[([^]]+)\]\([^)]*\)", r"\1", value)
    value = re.sub(r"[*_`]+", "", value)
    return re.sub(r"\s+", " ", value).strip()


def _ticket_title(text: str, fallback: str) -> str:
    for line in text.splitlines():
        match = _HEADING_RE.match(line)
        if not match or len(match.group("marks")) != 1:
            continue
        title = match.group("text").strip()
        title = re.sub(r"^\d+(?:\s*[.)-]\s*|\s+)", "", title)
        if title:
            return title
    return (
        re.sub(r"^\d+[-_.]?", "", fallback)
        .replace("-", " ")
        .replace("_", " ")
        .strip()
        .title()
    )


def _section_lines(text: str, wanted: Iterable[str]) -> list[str]:
    wanted = tuple(wanted)
    lines = text.splitlines()
    in_section = False
    section_depth = 0
    result: list[str] = []
    for line in lines:
        heading = _HEADING_RE.match(line)
        if heading:
            heading_text = heading.group("text").lower()
            depth = len(heading.group("marks"))
            if in_section and depth <= section_depth:
                in_section = False
            if any(word in heading_text for word in wanted):
                in_section = True
                section_depth = depth
                continue
        if in_section:
            result.append(line)
    return result


def finish_line(text: Any) -> list[dict[str, Any]]:
    """How a task says it will be done: boxes, bullets or a sentence."""

    if not isinstance(text, str):
        return []
    section = _section_lines(text, _FINISH_HEADINGS)
    checks = _ticket_checklist("\n".join(section) if section else text)
    if section and not checks:
        checks = [{"text": line, "done": False} for line in _points(section)]
    return [
        {**check, "text": check["text"][:_MAX_CHECK_LENGTH]}
        for check in checks[:_MAX_CHECKS]
    ]


def remaining(text: Any, checklist: Iterable[Mapping[str, Any]] = ()) -> list[str]:
    """What a task says is still to do, or nothing if it doesn't say.

    A finish line says what done looks like. It only says what is left once
    some of it is ticked, so it never counts here by itself.
    """

    if not isinstance(text, str):
        return []
    sections: list[tuple[str, list[str]]] = []
    depth = 0
    fenced = False
    for line in text.splitlines():
        if line.lstrip().startswith(("```", "~~~")):
            fenced = not fenced
        heading = None if fenced else _HEADING_RE.match(line)
        if heading:
            marks = len(heading["marks"])
            if depth and marks <= depth:
                depth = 0
            if not depth and _LEFT_HEADING_RE.match(heading["text"]) and not (
                _FINISHED_HEADING_RE.search(heading["text"])
            ):
                depth = marks
                sections.append((heading["text"], []))
                continue
        if depth:
            sections[-1][1].append(line)
    # The last one is the newest, because people add to the end.
    prose: list[str] = []
    for title, section in reversed(sections):
        boxes = _boxes(section)
        listed = [box["text"] for box in boxes if not box["done"]] or _bullets(section)
        said = listed or _paragraphs(section)
        if (boxes and all(box["done"] for box in boxes)) or (
            said and _NOTHING_RE.match(said[0])
        ):
            return prose  # Nothing was left by then, whatever an older one says.
        if listed:
            return [line[:_MAX_CHECK_LENGTH] for line in listed[:_MAX_CHECKS]]
        if said and not prose:
            # An older list says more than a paragraph, which may only describe
            # how things stand.
            asked = next((text for text in said if _ASKS_RE.match(text)), "")
            prose = [asked[:_MAX_CHECK_LENGTH] or f"See “{_plain_title(title)}”"]
    if prose:
        return prose
    if any(check.get("done") for check in checklist):
        return []  # The ticks on the finish line already show it.
    boxes = _boxes(_before_comments(text))
    if any(box["done"] for box in boxes):
        return [
            box["text"][:_MAX_CHECK_LENGTH] for box in boxes if not box["done"]
        ][:_MAX_CHECKS]
    return []


def _points(lines: list[str]) -> list[str]:
    """The bullets in a section, or its first paragraph as one line."""

    return _bullets(lines) or _paragraphs(lines)[:1]


def _bullets(lines: list[str]) -> list[str]:
    points: list[str] = []
    going = False
    for line in lines:
        bullet = _BULLET_RE.match(line)
        if bullet:
            points.append(bullet["text"].strip())
            going = True
        elif not line.strip() or _HEADING_RE.match(line):
            going = False
        elif points and (going or line[0].isspace()):
            points[-1] += " " + line.strip()
    return points


def _paragraphs(lines: list[str]) -> list[str]:
    paragraphs: list[list[str]] = [[]]
    for line in lines:
        if not line.strip() or _HEADING_RE.match(line):
            paragraphs.append([])
        else:
            paragraphs[-1].append(line.strip())
    return [" ".join(paragraph) for paragraph in paragraphs if paragraph]


def _plain_title(text: str) -> str:
    text = re.sub(r"!?\[([^\]]*)\]\([^)\s]*\)", r"\1", text)
    return re.sub(r"[*`]|\s+#+\s*$", "", text).strip()[:80]


def _before_comments(text: str) -> list[str]:
    # Older tickets put their acceptance boxes directly after the opening
    # summary. Keep those boxes, but stop before comments so a checked
    # discussion item cannot make an unfinished ticket disappear.
    lines: list[str] = []
    for line in text.splitlines():
        heading = _HEADING_RE.match(line)
        if heading and any(
            word in heading.group("text").lower()
            for word in ("comment", "origin", "discussion", "history", "notes")
        ):
            break
        lines.append(line)
    return lines


def _ticket_checklist(text: str) -> list[dict[str, Any]]:
    has_section = any(
        any(word in match.group("text").lower() for word in ("acceptance", "checklist"))
        for match in (_HEADING_RE.match(line) for line in text.splitlines())
        if match
    )
    if has_section:
        return _boxes(_section_lines(text, ("acceptance", "checklist")))
    return _boxes(_before_comments(text))


def _boxes(lines: list[str]) -> list[dict[str, Any]]:
    checklist: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    for line in lines:
        match = _CHECK_RE.match(line)
        if match:
            if current is not None:
                checklist.append(current)
            current = {
                "text": match.group("text").strip(),
                "done": match.group("mark").lower() == "x",
            }
            continue
        if not line.strip():
            if current is not None:
                checklist.append(current)
                current = None
            continue
        if _HEADING_RE.match(line):
            if current is not None:
                checklist.append(current)
                current = None
            continue
        if current is not None:
            current["text"] = f"{current['text']} {line.strip()}"
    if current is not None:
        checklist.append(current)
    for item in checklist:
        item["text"] = re.sub(r"\s+", " ", item["text"]).strip()
    return checklist


def _ticket_notes(text: str) -> str:
    lines = text.splitlines()
    blocks: list[list[str]] = []
    current: list[str] = []
    stop = False
    for line in lines:
        heading = _HEADING_RE.match(line)
        if heading:
            heading_text = heading.group("text").lower()
            if any(
                word in heading_text for word in ("acceptance", "origin", "comments")
            ):
                stop = True
            if current:
                blocks.append(current)
                current = []
            continue
        if stop:
            continue
        if not line.strip():
            if current:
                blocks.append(current)
                current = []
            continue
        if (
            _FIELD_RE.match(line)
            or _METADATA_RE.match(line)
            or _CHECK_RE.match(line)
            or line.lstrip().startswith(("- ", "* "))
        ):
            continue
        current.append(line.strip())
    if current:
        blocks.append(current)
    for block in blocks:
        value = " ".join(part for part in block if part)
        if not value or value.startswith("#"):
            continue
        value = re.sub(r"\[([^]]+)\]\([^)]*\)", r"\1", value)
        value = re.sub(r"[*_`]+", "", value)
        value = re.sub(r"\s+", " ", value).strip()
        if len(value) > _MAX_NOTES_LENGTH:
            return value[: _MAX_NOTES_LENGTH - 1].rstrip() + "…"
        return value
    return ""


def _dependency_tokens(value: str) -> list[str]:
    clean = value.strip()
    if not clean:
        return []
    clean = re.sub(r"\[([^]]+)\]\([^)]*\)", r"\1", clean)
    pieces: list[str] = []
    current: list[str] = []
    quote: str | None = None
    for character in clean:
        if character in {'"', "'"}:
            if quote is None:
                quote = character
            elif quote == character:
                quote = None
            current.append(character)
            continue
        if quote is None and character in {",", ";", "\n"}:
            piece = "".join(current).strip()
            if piece:
                pieces.append(piece)
            current = []
            continue
        current.append(character)
    piece = "".join(current).strip()
    if piece:
        pieces.append(piece)
    return [_clean_dependency_token(piece) for piece in pieces if piece.strip()]


def _clean_dependency_token(value: str) -> str:
    value = value.strip()
    quoted = re.match(r"^[\"'](.*?)[\"'](?P<rest>.*)$", value)
    if quoted:
        value = f"{quoted.group(1)}{quoted.group('rest')}"
    return value.strip().strip("`*_[]\"'").strip()


def _is_no_blocker(value: str) -> bool:
    normalized = re.sub(r"\s+", " ", value.strip().lower())
    return normalized in {"none", "nil", "null", "-", "n/a"} or normalized.startswith(
        "none (can start immediately)"
    )


def _resolve_dependencies(
    tasks: list[dict[str, Any]], catalog: dict[tuple[str, str, str], dict[str, Any]]
) -> None:
    # Only match references against files already scanned. Never open a link.
    files = {record["file"]: record for record in catalog.values()}
    by_id = {record["id"]: record for record in catalog.values()}
    active_ids = {
        record["id"] for record in catalog.values() if record["state"] == "active"
    }
    title_index: dict[str, list[dict[str, Any]]] = {}
    for record in catalog.values():
        if record["state"] not in {"active", "completed", "unknown"}:
            continue
        title_index.setdefault(_normalise_title(record["title"]), []).append(record)
    for task in tasks:
        resolved: list[str] = []
        for token in task["blockedBy"]:
            target = _resolve_dependency(token, task, catalog, title_index, active_ids)
            if target and target not in resolved:
                resolved.append(target)
        base = by_id[task["id"]]["file"].parent
        raw = task["requires"]
        residual = raw
        for match in re.finditer(r"\[[^]]+\]\(([^)]+)\)", raw):
            path = Path(os.path.normpath(base / match.group(1).split("#")[0]))
            linked = files.get(path)
            if not linked or linked["state"] == "unknown":
                continue
            if linked["state"] == "active" and linked["id"] not in resolved:
                resolved.append(linked["id"])
            residual = residual.replace(match[0], "")
        # Leave mixed human/access requirements intact for manual review.
        task["requires"] = _clean_value(raw) if residual.strip(" ,;.") else ""
        task["blockedBy"] = resolved
        if resolved or task["requires"] or task["role"] == "needs-info":
            task["status"] = "blocked"
        else:
            task["status"] = "todo"
        del task["_feature"]
        del task["_number"]


def _resolve_dependency(
    token: str,
    task: dict[str, Any],
    catalog: dict[tuple[str, str, str], dict[str, Any]],
    title_index: dict[str, list[dict[str, Any]]],
    active_ids: set[str],
) -> str | None:
    token = _clean_dependency_token(token)
    if not token or _is_no_blocker(token):
        return None
    if token in active_ids:
        return token

    key = _dependency_key(token, task, catalog)
    if key is not None:
        record = catalog.get(key)
        if record is not None:
            if record["state"] == "completed":
                return None
            if record["state"] == "active":
                return record["id"]
            return token

    title = _dependency_title(token)
    if title:
        candidates = title_index.get(_normalise_title(title), [])
        feature_hint, number_hint = _dependency_hint(token)
        if feature_hint:
            candidates = [
                candidate
                for candidate in candidates
                if candidate["feature"] == feature_hint
            ]
        if number_hint:
            candidates = [
                candidate
                for candidate in candidates
                if candidate["number"] == number_hint
            ]
        active = [
            candidate for candidate in candidates if candidate["state"] == "active"
        ]
        unknown = [
            candidate for candidate in candidates if candidate["state"] == "unknown"
        ]
        if len(active) == 1:
            return active[0]["id"]
        if active:
            current_project = [
                candidate
                for candidate in active
                if candidate["project"] == task["project"]
            ]
            if len(current_project) == 1:
                return current_project[0]["id"]
            return token
        if (
            not unknown
            and candidates
            and all(candidate["state"] == "completed" for candidate in candidates)
        ):
            return None
    return token


def _dependency_key(
    token: str,
    task: dict[str, Any],
    catalog: dict[tuple[str, str, str], dict[str, Any]],
) -> tuple[str, str, str] | None:
    if token in {record["id"] for record in catalog.values()}:
        for key, record in catalog.items():
            if record["id"] == token:
                return key
    path_match = re.search(r"\.scratch/([^/\s,;]+)/issues/(\d+)", token)
    if path_match:
        return (
            task["project"],
            path_match.group(1).lower(),
            str(int(path_match.group(2))).zfill(2),
        )

    parts = [part for part in token.removesuffix(".md").split("/") if part]
    number: str | None = None
    if len(parts) == 1:
        number_match = re.fullmatch(r"\d+", parts[0])
        if number_match:
            number = str(int(parts[0])).zfill(2)
            return (task["project"], task["_feature"], number)
        return None
    if not re.fullmatch(r"\d+", parts[-1]):
        return None
    number = str(int(parts[-1])).zfill(2)
    project_ids = {key[0] for key in catalog}
    if len(parts) >= 3 and parts[0] in project_ids:
        return (parts[0], parts[-2].lower(), number)
    return (task["project"], parts[-2].lower(), number)


def _dependency_title(token: str) -> str:
    path_context = re.search(r"\s+in\s+(?:[A-Za-z0-9_.-]+\s+)?\.scratch/", token)
    if path_context:
        return token[: path_context.start()].strip()
    if ".scratch/" in token:
        prefix = token.split(".scratch/", 1)[0].strip()
        return re.sub(r"\s+in\s*$", "", prefix, flags=re.IGNORECASE)
    if re.search(r"\s", token) and not re.search(r"\d", token):
        return token
    return ""


def _dependency_hint(token: str) -> tuple[str, str]:
    feature = ""
    number = ""
    path_match = re.search(r"\.scratch/([^/\s,;]+)", token)
    if path_match:
        feature = path_match.group(1).lower().rstrip(".)]")
    issue_match = re.search(r"\.scratch/[^/\s,;]+/issues/(\d+)", token)
    if issue_match:
        number = str(int(issue_match.group(1))).zfill(2)
    return feature, number


def _normalise_title(value: str) -> str:
    value = re.sub(r"[*_`]+", "", value)
    value = re.sub(r"\s+", " ", value).strip().strip(".:")
    return value.casefold()
