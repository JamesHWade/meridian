"""Read-only Obsidian / Markdown vault provider for Meridian's Knowledge Land.

Strictly read-only: never writes, modifies, or follows symlinks escaping the
configured vault root. Enforces file-size and note-count caps so large vaults
stay fast and responsive.
"""

from __future__ import annotations

import hashlib
import os
import re
import time
from pathlib import Path
from typing import Any, Mapping, Sequence
from urllib.parse import quote

MAX_NOTE_BYTES = 256 * 1024
MAX_NOTES_PER_VAULT = 2000
COOLING_DRAFT_DAYS = 21
FOLLOWUP_DAYS = 14
INBOX_DAYS = 7
DAY = 86400

_DEFAULT_IGNORE = frozenset({".obsidian", ".trash", ".git", "node_modules"})
_CHECKBOX_RE = re.compile(r"^\s*(?:[-*+]\s+)\[(?P<mark>[ xX])\]\s+(?P<text>.+?)\s*$")
_WIKILINK_RE = re.compile(r"\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]")
_INLINE_TAG_RE = re.compile(r"(?<!\w)#([A-Za-z][A-Za-z0-9/_-]*)")
_EMOJI_DUE_RE = re.compile(r"📅\s*(\d{4}-\d{2}-\d{2})")
_DATAVIEW_DUE_RE = re.compile(r"\bdue::\s*(\d{4}-\d{2}-\d{2})\b", re.IGNORECASE)
_FENCE_OPEN_RE = re.compile(r"^\s{0,3}(`{3,}|~{3,})(.*)$")
_H1_RE = re.compile(r"^\s*#\s+(.+?)\s*#*\s*$")
_FRONTMATTER_KV_RE = re.compile(r"^([A-Za-z0-9_-]+)\s*:\s*(.*)$")


def _parse_frontmatter(text: str) -> tuple[dict[str, Any], str]:
    """Parse simple YAML frontmatter without third-party dependencies."""
    if not text.startswith("---"):
        return {}, text
    lines = text.splitlines()
    if not lines or lines[0].strip() != "---":
        return {}, text
    end = -1
    for idx in range(1, min(len(lines), 120)):
        if lines[idx].strip() in ("---", "..."):
            end = idx
            break
    if end < 0:
        return {}, text

    meta: dict[str, Any] = {}
    current_list_key = ""
    for line in lines[1:end]:
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        if stripped.startswith("- ") and current_list_key:
            val = stripped[2:].strip().strip("\"'")
            if val:
                meta.setdefault(current_list_key, []).append(val)
            continue
        current_list_key = ""
        match = _FRONTMATTER_KV_RE.match(stripped)
        if not match:
            continue
        key = match.group(1).strip().lower()
        val = match.group(2).strip()
        if not val:
            current_list_key = key
            meta.setdefault(key, [])
        elif val.startswith("[") and val.endswith("]"):
            items = [
                part.strip().strip("\"'")
                for part in val[1:-1].split(",")
                if part.strip().strip("\"'")
            ]
            meta[key] = items
        else:
            meta[key] = val.strip("\"'")
    body = "\n".join(lines[end + 1 :])
    return meta, body


def _as_list(value: Any) -> list[str]:
    if isinstance(value, list):
        return [str(v).strip() for v in value if str(v).strip()]
    if isinstance(value, str) and value.strip():
        return [value.strip()]
    return []


def _note_title(path: Path, meta: Mapping[str, Any], body: str) -> str:
    if isinstance(meta.get("title"), str) and meta["title"].strip():
        return meta["title"].strip()[:140]
    for line in body.splitlines():
        m = _H1_RE.match(line)
        if m:
            return m.group(1).strip()[:140]
    return path.stem.replace("-", " ").replace("_", " ").strip() or path.stem


def _task_id(vault_id: str, rel: str, text: str, index: int) -> str:
    digest = hashlib.sha256(f"{rel}\0{text}\0{index}".encode("utf-8")).hexdigest()[:8]
    return f"note:{vault_id}/{rel}#{digest}"


def _clean_task_text(raw: str) -> tuple[str, str, list[str]]:
    due = ""
    m = _EMOJI_DUE_RE.search(raw) or _DATAVIEW_DUE_RE.search(raw)
    if m:
        due = m.group(1)
    tags = list(dict.fromkeys(_INLINE_TAG_RE.findall(raw)))
    cleaned = _EMOJI_DUE_RE.sub("", raw)
    cleaned = _DATAVIEW_DUE_RE.sub("", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned[:200], due, tags


def _obsidian_uri(vault_name: str, rel: str) -> str:
    return f"obsidian://open?vault={quote(vault_name)}&file={quote(rel)}"


def vault_roots(portfolio: Mapping[str, Any] | None) -> dict[str, Path]:
    """Resolve configured vault IDs to verified local directories.

    Strictly server-side: paths come only from ``portfolio.json`` and never
    from browser requests. Symlinks and non-directories are skipped.
    """
    notes_cfg = portfolio.get("notes") if isinstance(portfolio, Mapping) else None
    raw_vaults = notes_cfg.get("vaults") if isinstance(notes_cfg, Mapping) else ()
    roots: dict[str, Path] = {}
    for vault in raw_vaults or ():
        if not isinstance(vault, Mapping):
            continue
        vault_id = str(vault.get("id") or "notes").strip()
        raw_path = str(vault.get("path") or "").strip()
        if not vault_id or not raw_path or "/" in vault_id or "\x00" in vault_id:
            continue
        candidate = Path(raw_path).expanduser()
        try:
            if candidate.is_symlink() or candidate.is_junction():
                continue
            resolved = candidate.resolve(strict=True)
            if not resolved.is_dir():
                continue
        except (OSError, RuntimeError):
            continue
        roots[vault_id] = resolved
    return roots


def vault_for_estate(estate_id: str, roots: Mapping[str, Path] | None) -> Path | None:
    """Return the verified vault root for an ``athenaeum:<vault>/<estate>`` ID."""
    if not isinstance(estate_id, str) or not estate_id.startswith("athenaeum:") or not roots:
        return None
    rest = estate_id[len("athenaeum:") :]
    vault_id, sep, _ = rest.partition("/")
    if not sep or not vault_id:
        return None
    return roots.get(vault_id)


def _resolve_links(
    meta: Mapping[str, Any],
    wikilinks: Sequence[str],
    project_lookup: Mapping[str, str],
    league_lookup: Mapping[str, str],
) -> tuple[list[str], list[str]]:
    linked_projects: list[str] = []
    linked_leagues: list[str] = []

    def add_project(token: str) -> None:
        key = token.strip().lower()
        pid = project_lookup.get(key)
        if pid and pid not in linked_projects:
            linked_projects.append(pid)

    def add_league(token: str) -> None:
        key = token.strip().lower()
        lid = league_lookup.get(key)
        if lid and lid not in linked_leagues:
            linked_leagues.append(lid)

    for token in _as_list(meta.get("project")) + _as_list(meta.get("projects")):
        add_project(token)
    for token in _as_list(meta.get("league")) + _as_list(meta.get("leagues")):
        add_league(token)
    for link in wikilinks:
        target = link.strip().split("/")[-1]
        add_project(target)
        add_league(target)
    return linked_projects, linked_leagues


class ObsidianVaultProvider:
    """Read-only CorrespondentProvider scanning configured Obsidian/Markdown vaults."""

    name = "obsidian"

    def __init__(self, notes_config: Mapping[str, Any] | None) -> None:
        raw_vaults = (
            notes_config.get("vaults") if isinstance(notes_config, Mapping) else ()
        )
        self.vaults = tuple(v for v in (raw_vaults or ()) if isinstance(v, Mapping))

    def collect(
        self,
        *,
        projects: Sequence[Mapping[str, Any]],
        leagues: Sequence[Mapping[str, Any]],
        now: float,
    ) -> dict[str, Any]:
        project_lookup: dict[str, str] = {}
        for p in projects:
            pid = str(p.get("id") or "")
            if not pid:
                continue
            project_lookup[pid.lower()] = pid
            name = str(p.get("name") or "").strip().lower()
            if name:
                project_lookup.setdefault(name, pid)
        league_lookup: dict[str, str] = {}
        for lg in leagues:
            lid = str(lg.get("id") or "")
            if not lid:
                continue
            league_lookup[lid.lower()] = lid
            name = str(lg.get("name") or "").strip().lower()
            if name:
                league_lookup.setdefault(name, lid)

        estates: list[dict[str, Any]] = []
        tasks: list[dict[str, Any]] = []
        inquiries: list[dict[str, Any]] = []
        signals: list[dict[str, Any]] = []
        activity: list[dict[str, Any]] = []
        errors: list[str] = []

        for vault in self.vaults:
            vault_id = str(vault.get("id") or "notes")
            raw_path = str(vault.get("path") or "")
            try:
                root = Path(raw_path).expanduser().resolve(strict=True)
            except (OSError, RuntimeError):
                errors.append(f"Vault '{vault_id}' path could not be opened")
                continue
            if not root.is_dir():
                errors.append(f"Vault '{vault_id}' is not a directory")
                continue

            vault_name = root.name
            ignore = _DEFAULT_IGNORE | {str(x) for x in vault.get("ignore") or ()}
            inbox_folder = str(vault.get("inbox") or "").strip("/")
            configured_estates = list(vault.get("estates") or ())
            estate_map: dict[str, dict[str, Any]] = {}

            def ensure_estate(
                eid: str, ename: str, folder: str, *, configured: bool = False
            ) -> dict[str, Any]:
                if eid not in estate_map:
                    estate_map[eid] = {
                        "id": eid,
                        "name": ename,
                        "source": "obsidian",
                        "vault": vault_id,
                        "folder": folder,
                        "configured": configured,
                        "noteCount": 0,
                        "lastTouched": 0,
                    }
                elif configured:
                    estate_map[eid]["configured"] = True
                return estate_map[eid]

            for cfg in configured_estates:
                eid = f"athenaeum:{vault_id}/{cfg['id']}"
                ensure_estate(
                    eid, str(cfg["name"]), str(cfg["folder"]).strip("/"), configured=True
                )

            def estate_for_rel(rel: str) -> dict[str, Any]:
                for cfg in configured_estates:
                    folder = str(cfg["folder"]).strip("/")
                    if rel == folder or rel.startswith(folder + "/"):
                        return ensure_estate(
                            f"athenaeum:{vault_id}/{cfg['id']}",
                            str(cfg["name"]),
                            folder,
                            configured=True,
                        )
                folder_key = rel.split("/", 1)[0] if "/" in rel else ""
                top = folder_key or vault_name
                slug = re.sub(r"[^a-z0-9._-]+", "-", top.lower()).strip("-")
                digest = hashlib.sha256(folder_key.encode("utf-8")).hexdigest()[:8]
                auto_id = f"~{slug}-{digest}" if slug else f"~{digest}"
                return ensure_estate(
                    f"athenaeum:{vault_id}/{auto_id}", top, folder_key, configured=False
                )

            note_count = 0
            vault_capped = False
            unreadable_notes = 0
            unreadable_dirs = 0

            def on_walk_error(_err: OSError) -> None:
                nonlocal unreadable_dirs
                unreadable_dirs += 1

            for dirpath, dirnames, filenames in os.walk(
                root, followlinks=False, onerror=on_walk_error
            ):
                dirnames[:] = sorted(
                    d
                    for d in dirnames
                    if d not in ignore
                    and not d.startswith(".")
                    and not (Path(dirpath) / d).is_symlink()
                    and not (Path(dirpath) / d).is_junction()
                )
                for fname in sorted(filenames):
                    if not fname.lower().endswith((".md", ".markdown")):
                        continue
                    if note_count >= MAX_NOTES_PER_VAULT:
                        vault_capped = True
                        break
                    fpath = Path(dirpath) / fname
                    if fpath.is_symlink():
                        continue
                    try:
                        real = fpath.resolve(strict=True)
                        if not real.is_relative_to(root):
                            continue
                        st = real.stat()
                        rel = real.relative_to(root).as_posix()
                        if st.st_size > MAX_NOTE_BYTES:
                            estate_for_rel(rel).setdefault("skippedRefs", []).append(
                                rel
                            )
                            continue
                        text = real.read_text(encoding="utf-8", errors="replace")
                    except (OSError, RuntimeError):
                        unreadable_notes += 1
                        continue

                    note_count += 1
                    mtime = int(st.st_mtime)
                    age_days = max(0, int((now - mtime) / DAY))
                    meta, body = _parse_frontmatter(text)
                    title = _note_title(real, meta, body)
                    estate = estate_for_rel(rel)
                    estate["noteCount"] += 1
                    estate["lastTouched"] = max(estate["lastTouched"], mtime)

                    wikilinks = _WIKILINK_RE.findall(body)
                    linked_projects, linked_leagues = _resolve_links(
                        meta, wikilinks, project_lookup, league_lookup
                    )
                    note_tags = list(dict.fromkeys(_as_list(meta.get("tags"))))
                    status = str(meta.get("status") or "").strip().lower()
                    note_type = str(meta.get("type") or "").strip().lower()
                    uri = _obsidian_uri(vault_name, rel)

                    # Extract Markdown checklist tasks outside fenced code blocks
                    # (matching closing fences to the opening delimiter & length).
                    fence_char = ""
                    fence_len = 0
                    seen_text: dict[str, int] = {}
                    open_in_note = 0
                    done_in_note = 0
                    for line in body.splitlines():
                        fm = _FENCE_OPEN_RE.match(line)
                        if fence_char:
                            if (
                                fm
                                and fm.group(1)[0] == fence_char
                                and len(fm.group(1)) >= fence_len
                                and not fm.group(2).strip()
                            ):
                                fence_char = ""
                                fence_len = 0
                            continue
                        if fm:
                            delim, info = fm.group(1), fm.group(2)
                            # CommonMark: backtick info strings cannot contain backticks.
                            if delim[0] == "~" or "`" not in info:
                                fence_char = delim[0]
                                fence_len = len(delim)
                                continue
                        cm = _CHECKBOX_RE.match(line)
                        if not cm:
                            continue
                        done = cm.group("mark").lower() == "x"
                        task_text, due, inline_tags = _clean_task_text(cm.group("text"))
                        if not task_text:
                            continue
                        occ = seen_text.get(task_text, 0)
                        seen_text[task_text] = occ + 1
                        tid = _task_id(vault_id, rel, task_text, occ)
                        all_tags = list(dict.fromkeys(note_tags + inline_tags))
                        tasks.append(
                            {
                                "id": tid,
                                "estate": estate["id"],
                                "vault": vault_id,
                                "title": task_text,
                                "status": "done" if done else "todo",
                                "due": due or str(meta.get("due") or ""),
                                "tags": all_tags,
                                "links": linked_projects,
                                "leagues": linked_leagues,
                                "ref": rel,
                                "noteTitle": title,
                                "uri": uri,
                                "updatedAt": mtime,
                                "source": "obsidian",
                            }
                        )
                        if done:
                            done_in_note += 1
                        else:
                            open_in_note += 1

                    # Record recent note activity (without storing raw prose).
                    if age_days <= 30 or done_in_note > 0:
                        activity.append(
                            {
                                "id": f"note-act:{vault_id}/{rel}@{mtime}",
                                "estate": estate["id"],
                                "kind": "checkbox" if done_in_note else "edit",
                                "at": mtime * 1000,
                                "title": title,
                                "source": "obsidian",
                            }
                        )

                    # Surface drafts, research notes, or linked notes as Athenaeum Inquiries.
                    if status in ("draft", "open", "waiting") or note_type in (
                        "research",
                        "inquiry",
                        "question",
                        "rfc",
                        "strategy",
                    ) or linked_projects or linked_leagues:
                        inquiries.append(
                            {
                                "id": f"inquiry:{vault_id}/{rel}",
                                "estate": estate["id"],
                                "vault": vault_id,
                                "project": linked_projects[0] if linked_projects else "",
                                "projects": linked_projects,
                                "leagues": linked_leagues,
                                "title": title,
                                "kind": note_type or (status or "note"),
                                "status": status or "open",
                                "ref": rel,
                                "uri": uri,
                                "updatedAt": mtime,
                                "links": linked_projects,
                                "source": "obsidian",
                            }
                        )

                    # Knowledge-native upkeep signals.
                    if status == "draft" and age_days >= COOLING_DRAFT_DAYS:
                        signals.append(
                            {
                                "id": f"cooling_draft:{vault_id}/{rel}",
                                "estate": estate["id"],
                                "vault": vault_id,
                                "kind": "cooling_draft",
                                "title": title,
                                "ref": rel,
                                "uri": uri,
                                "days": age_days,
                                "source": "obsidian",
                            }
                        )
                    if open_in_note > 0 and age_days >= FOLLOWUP_DAYS:
                        signals.append(
                            {
                                "id": f"open_followups:{vault_id}/{rel}",
                                "estate": estate["id"],
                                "vault": vault_id,
                                "kind": "open_followups",
                                "title": title,
                                "count": open_in_note,
                                "ref": rel,
                                "uri": uri,
                                "days": age_days,
                                "source": "obsidian",
                            }
                        )
                    if inbox_folder and (
                        rel == inbox_folder or rel.startswith(inbox_folder + "/")
                    ):
                        estate.setdefault("inboxRefs", []).append(rel)
                        if age_days >= INBOX_DAYS:
                            signals.append(
                                {
                                    "id": f"loose_inbox:{vault_id}/{rel}",
                                    "estate": estate["id"],
                                    "vault": vault_id,
                                    "kind": "loose_inbox",
                                    "title": title,
                                    "ref": rel,
                                    "uri": uri,
                                    "days": age_days,
                                    "source": "obsidian",
                                }
                            )

            if vault_capped:
                for est in estate_map.values():
                    est["capped"] = True
            if unreadable_dirs:
                errors.append(
                    f"Vault '{vault_id}' could not read {unreadable_dirs} folder(s)"
                )
            if unreadable_notes:
                errors.append(
                    f"Vault '{vault_id}' could not read {unreadable_notes} note(s)"
                )
            estates.extend(estate_map.values())

        return {
            "provider": self.name,
            "estates": estates,
            "tasks": tasks,
            "inquiries": inquiries,
            "signals": signals,
            "activity": activity,
            "errors": errors,
        }
