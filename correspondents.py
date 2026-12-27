"""Provider-agnostic read-only Correspondent Feed interface and local cache.

External knowledge and communication sources (Obsidian/Markdown vaults today;
future adapters such as Microsoft Teams later) implement the ``CorrespondentProvider``
protocol and emit one normalized payload:

    {
        "estates":   [{"id", "name", "source", "folder", "noteCount", "lastTouched", ...}],
        "tasks":     [{"id", "estate", "title", "status", "due", "tags", "links", "ref", "source", ...}],
        "inquiries": [{"id", "estate", "project", "title", "kind", "status", "ref", "updatedAt", "links", "source", ...}],
        "signals":   [{"id", "estate", "kind", "title", "ref", "days", "source", ...}],
        "activity":  [{"id", "estate", "kind", "at", "title", "source"}],
    }

Privacy guarantee:
- Cached locally in ``.private/correspondents.json`` (gitignored).
- Raw note or message bodies are never stored in ``save.json`` or ``activity.json``.
"""

from __future__ import annotations

import json
import os
import tempfile
import threading
import time
from pathlib import Path
from typing import Any, Mapping, Protocol, Sequence

CORRESPONDENTS_CACHE = "correspondents.json"
CORRESPONDENTS_TTL = 60


class CorrespondentProvider(Protocol):
    name: str

    def collect(
        self,
        *,
        projects: Sequence[Mapping[str, Any]],
        leagues: Sequence[Mapping[str, Any]],
        now: float,
    ) -> Mapping[str, Any]:
        """Return a normalized feed fragment without mutating any external store."""
        ...


def empty_feed(now: float | None = None) -> dict[str, Any]:
    return {
        "checkedAt": int(time.time() if now is None else now),
        "providers": [],
        "estates": [],
        "tasks": [],
        "inquiries": [],
        "signals": [],
        "activity": [],
        "errors": [],
    }


def merge_feeds(
    fragments: Sequence[Mapping[str, Any]],
    *,
    scratch_inquiries: Sequence[Mapping[str, Any]] = (),
    now: float | None = None,
) -> dict[str, Any]:
    """Merge provider fragments and read-only ``.scratch`` inquiries into one feed."""
    merged = empty_feed(now)
    seen_estates: set[str] = set()
    seen_tasks: set[str] = set()
    seen_inquiries: set[str] = set()
    seen_signals: set[str] = set()

    for frag in fragments:
        if not isinstance(frag, Mapping):
            continue
        pname = str(frag.get("provider") or "").strip()
        if pname and pname not in merged["providers"]:
            merged["providers"].append(pname)
        for err in frag.get("errors") or ():
            if isinstance(err, str) and err.strip():
                merged["errors"].append(err.strip())
        for estate in frag.get("estates") or ():
            if not isinstance(estate, Mapping):
                continue
            eid = str(estate.get("id") or "")
            if not eid or eid in seen_estates:
                continue
            seen_estates.add(eid)
            merged["estates"].append(dict(estate))
        for task in frag.get("tasks") or ():
            if not isinstance(task, Mapping):
                continue
            tid = str(task.get("id") or "")
            if not tid or tid in seen_tasks:
                continue
            seen_tasks.add(tid)
            merged["tasks"].append(dict(task))
        for inq in frag.get("inquiries") or ():
            if not isinstance(inq, Mapping):
                continue
            iid = str(inq.get("id") or "")
            if not iid or iid in seen_inquiries:
                continue
            seen_inquiries.add(iid)
            merged["inquiries"].append(dict(inq))
        for sig in frag.get("signals") or ():
            if not isinstance(sig, Mapping):
                continue
            sid = str(sig.get("id") or "")
            if not sid or sid in seen_signals:
                continue
            seen_signals.add(sid)
            merged["signals"].append(dict(sig))
        for act in frag.get("activity") or ():
            if isinstance(act, Mapping):
                merged["activity"].append(dict(act))

    for inq in scratch_inquiries:
        if not isinstance(inq, Mapping):
            continue
        iid = str(inq.get("id") or "")
        if not iid or iid in seen_inquiries:
            continue
        seen_inquiries.add(iid)
        merged["inquiries"].append(dict(inq))

    merged["estates"].sort(key=lambda e: str(e.get("name") or e.get("id") or "").lower())
    merged["activity"].sort(key=lambda a: int(a.get("at") or 0), reverse=True)
    merged["activity"] = merged["activity"][:200]
    return merged


def _write_json_atomic(path: Path, payload: Mapping[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(
        prefix=f".{path.name}.", suffix=".tmp", dir=path.parent
    )
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            json.dump(payload, stream, ensure_ascii=False, separators=(",", ":"))
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, path)
    except BaseException:
        try:
            os.unlink(temporary)
        except FileNotFoundError:
            pass
        raise


class CorrespondentHub:
    """Thread-safe cache and refresh runner for read-only Correspondent providers."""

    def __init__(
        self,
        data_dir: Path,
        provider_factory,
        *,
        ttl: float = CORRESPONDENTS_TTL,
    ) -> None:
        self.data_dir = Path(data_dir)
        self._provider_factory = provider_factory
        self._ttl = max(0.0, float(ttl))
        self._lock = threading.Lock()
        self._cache: dict[str, Any] | None = None
        self._cache_key: Any = None
        # Persisted cache is warmed for resilience, but must revalidate on startup.
        self._hydrated = False
        cache_path = self.data_dir / CORRESPONDENTS_CACHE
        try:
            stored = json.loads(cache_path.read_text(encoding="utf-8"))
            if isinstance(stored, dict) and isinstance(stored.get("estates"), list):
                self._cache = stored
        except (OSError, ValueError):
            pass

    def _input_key(
        self,
        projects: Sequence[Mapping[str, Any]],
        leagues: Sequence[Mapping[str, Any]],
        scratch_inquiries: Sequence[Mapping[str, Any]],
    ) -> tuple[Any, ...]:
        portfolio_path = self.data_dir / "portfolio.json"
        try:
            st = portfolio_path.stat()
            portfolio_sig = (st.st_mtime_ns, st.st_size)
        except OSError:
            portfolio_sig = (0, 0)
        proj_sig = tuple(
            (str(p.get("id") or ""), str(p.get("name") or ""), str(p.get("repo") or ""))
            for p in projects
        )
        league_sig = tuple(
            (
                str(l.get("id") or ""),
                str(l.get("name") or ""),
                tuple(str(m) for m in (l.get("members") or ())),
            )
            for l in leagues
        )
        scratch_sig = tuple(
            (
                str(i.get("id") or ""),
                int(i.get("updatedAt") or 0),
                str(i.get("status") or ""),
            )
            for i in scratch_inquiries
        )
        return (portfolio_sig, proj_sig, league_sig, scratch_sig)

    def read(
        self,
        *,
        projects: Sequence[Mapping[str, Any]],
        leagues: Sequence[Mapping[str, Any]],
        scratch_inquiries: Sequence[Mapping[str, Any]] = (),
        force: bool = False,
        now: float | None = None,
    ) -> dict[str, Any]:
        ts = time.time() if now is None else now
        key = self._input_key(projects, leagues, scratch_inquiries)
        with self._lock:
            if (
                not force
                and self._hydrated
                and self._cache is not None
                and self._cache_key == key
            ):
                age = ts - float(self._cache.get("checkedAt") or 0)
                if 0 <= age < self._ttl:
                    return dict(self._cache)
        providers = list(self._provider_factory())
        fragments: list[Mapping[str, Any]] = []
        for provider in providers:
            try:
                fragments.append(
                    provider.collect(projects=projects, leagues=leagues, now=ts)
                )
            except Exception as exc:
                fragments.append(
                    {
                        "provider": getattr(provider, "name", "unknown"),
                        "errors": [str(exc) or "Correspondent scan failed"],
                    }
                )
        merged = merge_feeds(fragments, scratch_inquiries=scratch_inquiries, now=ts)
        with self._lock:
            if merged["providers"]:
                previous = (self._cache or {}).get("lastSuccess")
                merged["lastSuccess"] = previous if merged["errors"] else merged["checkedAt"]
            self._cache = merged
            self._cache_key = key
            self._hydrated = True
            try:
                _write_json_atomic(self.data_dir / CORRESPONDENTS_CACHE, merged)
            except OSError:
                pass
            return dict(merged)
