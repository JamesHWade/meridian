"""Read-only loader and validator for private Meridian story packs (#99).

Story packs live exclusively inside the player's private data folder
(``.private/story-packs/`` by default, ignored by Git). Packs supply JSON
breakthrough stories, verified HTTPS sources, quiz questions, and local artwork
using existing Meridian unlock IDs only—they can never define rules or execute
code, and a malformed pack never stops the game from loading.
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

SAFE_ID = re.compile(r"^[a-z][a-z0-9-]{1,48}$")
SAFE_UNLOCK_ID = re.compile(r"^[a-z][a-z0-9_]{1,48}$")
SAFE_REL = re.compile(r"^[a-zA-Z0-9._/-]+$")
MAX_PACK_BYTES = 1024 * 1024
MAX_ART_BYTES = 8 * 1024 * 1024
IMAGE_TYPES = {
    ".webp": "image/webp",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
}
FORBIDDEN_KEYS = ("rules", "script", "code")
PACKS_DIRNAME = "story-packs"


def _load_known_unlocks(static_root: Path | None = None) -> set[str]:
    root = static_root or Path(__file__).resolve().parent / "public"
    try:
        raw = json.loads((root / "breakthroughs.json").read_text(encoding="utf-8"))
        return {
            b["unlock"]["id"]
            for b in raw.get("breakthroughs", [])
            if isinstance(b, dict)
            and isinstance(b.get("unlock"), dict)
            and isinstance(b["unlock"].get("id"), str)
        }
    except (OSError, ValueError, TypeError):
        return {
            "fresh_decrees",
            "fourth_plan_slot",
            "extra_dispatch_build",
            "swap_batch",
            "preview_tomorrow_decrees",
            "two_wonders_region",
        }


def _non_empty(value: Any) -> bool:
    return isinstance(value, str) and bool(value.strip())


def _safe_https(value: Any) -> bool:
    if not isinstance(value, str):
        return False
    try:
        parts = urlsplit(value)
        return parts.scheme == "https" and bool(parts.hostname)
    except ValueError:
        return False


def _safe_rel_path(value: Any) -> bool:
    if not isinstance(value, str) or not value:
        return False
    if value.startswith("/") or "\\" in value or ".." in value or ":" in value:
        return False
    return bool(SAFE_REL.match(value))


def _is_valid_image_bytes(path: Path) -> bool:
    suffix = path.suffix.lower()
    if suffix not in IMAGE_TYPES:
        return False
    try:
        head = path.read_bytes()[:16]
    except OSError:
        return False
    if suffix == ".webp":
        return len(head) >= 12 and head[:4] == b"RIFF" and head[8:12] == b"WEBP"
    if suffix == ".png":
        return head.startswith(b"\x89PNG\r\n\x1a\n")
    if suffix in (".jpg", ".jpeg"):
        return head.startswith(b"\xff\xd8\xff")
    return False


def _resolve_contained(base_dir: Path, rel_path: str) -> Path | None:
    if not _safe_rel_path(rel_path):
        return None
    rel = Path(rel_path)
    if any(part in ("", ".", "..") for part in rel.parts):
        return None
    try:
        root = base_dir.resolve(strict=True)
        target = (root / rel).resolve(strict=True)
        target.relative_to(root)
    except (OSError, ValueError):
        return None
    if not target.is_file():
        return None
    try:
        if target.stat().st_size > MAX_ART_BYTES:
            return None
    except OSError:
        return None
    return target


def _validate_entry(
    entry: Any,
    *,
    base_dir: Path,
    known_unlocks: set[str],
) -> list[str]:
    if not isinstance(entry, dict):
        return ["Each breakthrough entry must be a JSON object."]
    errors: list[str] = []
    label = f"Breakthrough {entry.get('id') or '(unknown)'}"
    if any(k in entry for k in FORBIDDEN_KEYS):
        errors.append(f"{label} cannot define rules or executable code.")
    if not isinstance(entry.get("id"), str) or not SAFE_ID.match(entry["id"]):
        errors.append(f"{label} needs a lowercase id using letters, digits, and hyphens.")
    for field in ("title", "era", "place", "hook", "nugget", "story"):
        if not _non_empty(entry.get(field)):
            errors.append(f"{label} is missing {field}.")

    unlock = entry.get("unlock")
    if not isinstance(unlock, dict):
        errors.append(f"{label} needs an unlock object.")
    else:
        uid = unlock.get("id")
        if not isinstance(uid, str) or not SAFE_UNLOCK_ID.match(uid):
            errors.append(f"{label} unlock needs a valid id.")
        elif uid not in known_unlocks:
            errors.append(
                f"{label} references unknown unlock '{uid}'. Story packs can only reuse existing Meridian unlocks."
            )
        if not _non_empty(unlock.get("title")) or not _non_empty(unlock.get("summary")):
            errors.append(f"{label} unlock needs both a title and a summary.")

    spark = entry.get("spark")
    if not isinstance(spark, dict) or not _non_empty(spark.get("kind")) or not _non_empty(spark.get("text")):
        errors.append(f"{label} needs a spark with kind and text.")

    art = entry.get("art")
    if not _safe_rel_path(art):
        errors.append(f"{label} needs a safe relative art path inside the pack folder.")
    else:
        resolved = _resolve_contained(base_dir, art)
        if resolved is None:
            errors.append(f"{label} art file '{art}' was not found inside the pack folder.")
        elif not _is_valid_image_bytes(resolved):
            errors.append(f"{label} art file '{art}' must be a valid WebP, PNG, or JPEG image.")

    question = entry.get("question")
    if not isinstance(question, dict):
        errors.append(f"{label} needs a next-morning question.")
    else:
        if not _non_empty(question.get("prompt")):
            errors.append(f"{label} question needs a prompt.")
        choices = question.get("choices")
        if not isinstance(choices, list) or not (2 <= len(choices) <= 5) or not all(_non_empty(c) for c in choices):
            errors.append(f"{label} question needs 2 to 5 non-empty choices.")
        else:
            ans = question.get("answer")
            if isinstance(ans, bool) or not isinstance(ans, int) or not (0 <= ans < len(choices)):
                errors.append(f"{label} question answer index is out of range.")
        if not _non_empty(question.get("explanation")):
            errors.append(f"{label} question needs an explanation.")

    sources = entry.get("sources")
    if not isinstance(sources, list) or len(sources) < 2:
        errors.append(f"{label} needs at least 2 sources.")
    else:
        has_free = False
        for idx, src in enumerate(sources, 1):
            if not isinstance(src, dict):
                errors.append(f"{label} source {idx} must be an object.")
                continue
            if not _non_empty(src.get("title")):
                errors.append(f"{label} source {idx} needs a title.")
            if not _non_empty(src.get("publisher")):
                errors.append(f"{label} source {idx} needs a publisher.")
            if not _safe_https(src.get("url")):
                errors.append(f"{label} source {idx} must use a safe https:// link.")
            if not isinstance(src.get("free"), bool):
                errors.append(f"{label} source {idx} must state free: true or false.")
            elif src["free"]:
                has_free = True
        if not has_free:
            errors.append(f"{label} needs at least one free-to-read source.")

    return errors


def _sanitize_entry(entry: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": entry["id"],
        "title": entry["title"].strip(),
        "era": entry["era"].strip(),
        "place": entry["place"].strip(),
        "hook": entry["hook"].strip(),
        "nugget": entry["nugget"].strip(),
        "story": entry["story"].strip(),
        "harm": entry["harm"].strip() if _non_empty(entry.get("harm")) else "",
        "unlock": {
            "id": entry["unlock"]["id"],
            "title": entry["unlock"]["title"].strip(),
            "summary": entry["unlock"]["summary"].strip(),
        },
        "spark": {
            "kind": entry["spark"]["kind"].strip(),
            "text": entry["spark"]["text"].strip(),
        },
        "art": entry["art"],
        "question": {
            "prompt": entry["question"]["prompt"].strip(),
            "choices": [c.strip() for c in entry["question"]["choices"]],
            "answer": entry["question"]["answer"],
            "explanation": entry["question"]["explanation"].strip(),
        },
        "sources": [
            {
                "title": s["title"].strip(),
                "publisher": s["publisher"].strip(),
                "url": s["url"].strip(),
                "free": bool(s["free"]),
                **({"note": s["note"].strip()} if _non_empty(s.get("note")) else {}),
            }
            for s in entry["sources"]
        ],
    }


def _discover_pack_files(packs_root: Path) -> list[tuple[str, Path, Path]]:
    """Return ``(display_name, json_path, asset_base_dir)`` for every candidate pack."""
    if not packs_root.is_dir():
        return []
    found: list[tuple[str, Path, Path]] = []
    try:
        children = sorted(packs_root.iterdir(), key=lambda p: p.name.lower())
    except OSError:
        return []
    for child in children:
        if child.name.startswith("."):
            continue
        if child.is_dir():
            manifest = child / "pack.json"
            if manifest.is_file():
                found.append((f"{child.name}/pack.json", manifest, child))
            else:
                # Ignore empty directories without failing unless JSON files exist inside
                jsons = sorted(child.glob("*.json"))
                if jsons:
                    found.append((f"{child.name}/{jsons[0].name}", jsons[0], child))
        elif child.is_file() and child.suffix.lower() == ".json":
            found.append((child.name, child, packs_root))
    return found


def load_story_packs(
    data_dir: Path,
    *,
    static_root: Path | None = None,
) -> dict[str, Any]:
    """Read and validate every private story pack in ``data_dir / 'story-packs'``."""
    packs_root = Path(data_dir) / PACKS_DIRNAME
    known_unlocks = _load_known_unlocks(static_root)
    packs: list[dict[str, Any]] = []
    problems: list[dict[str, Any]] = []
    seen_ids: set[str] = set()

    for label, json_path, base_dir in _discover_pack_files(packs_root):
        try:
            root_resolved = packs_root.resolve(strict=True)
            resolved_json = json_path.resolve(strict=True)
            resolved_json.relative_to(root_resolved)
            if resolved_json.stat().st_size > MAX_PACK_BYTES:
                problems.append(
                    {"file": label, "errors": ["Story pack file is larger than 1 MB."]}
                )
                continue
            raw = json.loads(resolved_json.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            problems.append(
                {"file": label, "errors": [f"Could not read story pack JSON: {exc}"]}
            )
            continue

        errors: list[str] = []
        if not isinstance(raw, dict):
            problems.append(
                {"file": label, "errors": ["Story pack must be a JSON object."]}
            )
            continue
        if any(k in raw for k in FORBIDDEN_KEYS):
            errors.append("Story packs cannot define rules or executable code.")
        pack_id = raw.get("id")
        if not isinstance(pack_id, str) or not SAFE_ID.match(pack_id):
            errors.append(
                "Story pack needs a lowercase id using letters, digits, and hyphens."
            )
        elif pack_id in seen_ids:
            errors.append(f"Duplicate story pack id '{pack_id}'.")
        if not _non_empty(raw.get("title")):
            errors.append("Story pack needs a title.")
        entries = raw.get("breakthroughs")
        if not isinstance(entries, list) or not entries:
            errors.append("Story pack must include at least one breakthrough.")
        else:
            seen_entries: set[str] = set()
            for entry in entries:
                errors.extend(
                    _validate_entry(
                        entry, base_dir=base_dir, known_unlocks=known_unlocks
                    )
                )
                eid = entry.get("id") if isinstance(entry, dict) else None
                if isinstance(eid, str) and eid:
                    if eid in seen_entries:
                        errors.append(f"Duplicate breakthrough id '{eid}' inside pack.")
                    seen_entries.add(eid)

        if errors:
            problems.append({"file": label, "errors": errors})
            continue

        assert isinstance(pack_id, str)
        seen_ids.add(pack_id)
        packs.append(
            {
                "id": pack_id,
                "title": raw["title"].strip(),
                "description": raw["description"].strip()
                if _non_empty(raw.get("description"))
                else "",
                "breakthroughs": [_sanitize_entry(e) for e in entries],
            }
        )

    return {
        "packs": packs,
        "problems": problems,
        "folder": f".private/{PACKS_DIRNAME}",
    }


def read_pack_asset(
    data_dir: Path,
    pack_id: str,
    rel_path: str,
    *,
    static_root: Path | None = None,
) -> tuple[bytes, str] | None:
    """Safely read one validated artwork asset belonging to ``pack_id``."""
    if not SAFE_ID.match(pack_id) or not _safe_rel_path(rel_path):
        return None
    packs_root = Path(data_dir) / PACKS_DIRNAME
    if not packs_root.is_dir():
        return None
    known_unlocks = _load_known_unlocks(static_root)
    for _label, json_path, base_dir in _discover_pack_files(packs_root):
        try:
            root_resolved = packs_root.resolve(strict=True)
            resolved_json = json_path.resolve(strict=True)
            resolved_json.relative_to(root_resolved)
            raw = json.loads(resolved_json.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if not isinstance(raw, dict) or raw.get("id") != pack_id:
            continue
        entries = raw.get("breakthroughs")
        if not isinstance(entries, list):
            return None
        declared_arts = {
            e.get("art")
            for e in entries
            if isinstance(e, dict) and isinstance(e.get("art"), str)
        }
        if rel_path not in declared_arts:
            return None
        # Also ensure the pack itself is valid before serving assets.
        if any(k in raw for k in FORBIDDEN_KEYS):
            return None
        for e in entries:
            if _validate_entry(e, base_dir=base_dir, known_unlocks=known_unlocks):
                return None
        target = _resolve_contained(base_dir, rel_path)
        if target is None or not _is_valid_image_bytes(target):
            return None
        content_type = IMAGE_TYPES.get(target.suffix.lower())
        if not content_type:
            return None
        try:
            return target.read_bytes(), content_type
        except OSError:
            return None
    return None
