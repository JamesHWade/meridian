"""Small local HTTP server for the Meridian project game.

The server intentionally has no third-party dependencies.  It keeps the
inventory in memory, stores the successful GitHub responses in ``data``, and
keeps optional GitHub activity checks separate from game saves.
"""

from __future__ import annotations

import argparse
import datetime as _datetime
import errno
import json
import mimetypes
import os
import sys
import tempfile
import threading
from collections.abc import Sequence
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable, Mapping
from urllib.parse import unquote, urlsplit


if __package__:
    from . import (
        activity,
        advisor,
        bearing,
        cloudflare,
        connections,
        correspondents,
        daily_agent,
        drafter,
        hosts,
        inventory,
        mentions,
        notes,
        reviews,
        sessions,
        signals,
        story_packs,
        survey,
        tailnet,
        task_drafts,
        themes,
        usage,
    )
    from .desktop_inbox import desktop_claim
    from .starts import refuse_second
else:
    import activity
    import advisor
    import bearing
    import cloudflare
    import connections
    import correspondents
    import daily_agent
    import drafter
    import hosts
    import inventory
    import mentions
    import notes
    import reviews
    import sessions
    import signals
    import story_packs
    import survey
    import tailnet
    import task_drafts
    import themes
    import usage
    from desktop_inbox import desktop_claim
    from starts import refuse_second

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 7842
DEFAULT_ROOT = Path.home() / "Projects"
DEFAULT_DATA = Path(__file__).resolve().parent / ".private"
MAX_JSON_BYTES = 4 * 1024 * 1024
SAVE_NAME = "save.json"
SAVE_BACKUP_NAME = "save.json.bak"
GITHUB_CACHE_NAME = "github.json"
AZURE_CACHE_NAME = "azure.json"
PROJECTS_NAME = "projects.json"

# Browsers enforce the MIME type of modules and stylesheets. Local file
# associations (particularly the Windows registry) can override these.
WEB_TYPES = {
    ".html": "text/html; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".webp": "image/webp",
    ".png": "image/png",
    ".webmanifest": "application/manifest+json",
    ".svg": "image/svg+xml",
    ".ttf": "font/ttf",
    ".mp3": "audio/mpeg",
}


def _now() -> str:
    return (
        _datetime.datetime.now(_datetime.timezone.utc)
        .isoformat()
        .replace("+00:00", "Z")
    )


class MeridianState:
    """Application state shared by all request-handler threads."""

    def __init__(
        self,
        *,
        root: str | os.PathLike[str] = DEFAULT_ROOT,
        data: str | os.PathLike[str] = DEFAULT_DATA,
        scanner: Callable[[Path], Mapping[str, Any]] | Any | None = None,
        fetcher: Callable[[list[Mapping[str, Any]]], Mapping[str, Any]]
        | Any
        | None = None,
    ) -> None:
        self.root = Path(root).expanduser()
        self.data = Path(data).expanduser()
        self.data.mkdir(parents=True, exist_ok=True)
        self._scanner = scanner or (
            lambda root: inventory.scan(
                root, **inventory.portfolio(self.data), known=self._known
            )
        )
        self._fetcher = fetcher or hosts.open_work
        self._lock = threading.Lock()
        self._save_lock = threading.Lock()
        self._inventory: dict[str, Any] | None = None
        self._scanned_at: str | None = None
        self._github: dict[str, dict[str, Any]] = {}
        self._azure: dict[str, dict[str, Any]] = {}
        self._errors: dict[str, str] = {}
        # Which project each id belongs to, so its progress stays its own.
        self._known: dict[str, dict[str, str]] = {}
        self._keep_known = True
        try:
            self._known = inventory.known_projects(
                json.loads((self.data / PROJECTS_NAME).read_text(encoding="utf-8"))
            )
        except FileNotFoundError:
            pass
        except (OSError, ValueError):
            self._keep_known = False  # Leave a damaged file for the player.
        try:
            stored = json.loads(
                (self.data / GITHUB_CACHE_NAME).read_text(encoding="utf-8")
            )
            if isinstance(stored.get("projects"), dict):
                self._github = stored["projects"]
        except (OSError, ValueError, AttributeError):
            pass
        try:
            stored_azure = json.loads(
                (self.data / AZURE_CACHE_NAME).read_text(encoding="utf-8")
            )
            if isinstance(stored_azure.get("scopes"), dict):
                self._azure = stored_azure["scopes"]
        except (OSError, ValueError, AttributeError):
            pass

    def _write_json_atomic(self, path: Path, payload: Mapping[str, Any]) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        fd, temporary = tempfile.mkstemp(
            prefix=f".{path.name}.", suffix=".tmp", dir=path.parent
        )
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as stream:
                if path.name == inventory.PORTFOLIO:
                    json.dump(payload, stream, ensure_ascii=False, indent=2)
                    stream.write("\n")
                else:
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

    def _scan(self) -> None:
        self._inventory = self._scanner(self.root)
        if not self._inventory.get("scanUnavailable"):
            self._scanned_at = _now()
            self._remember(self._inventory["projects"])

    def _remember(self, projects: list[Mapping[str, Any]]) -> None:
        known = inventory.remember(self._known, projects)
        if known == self._known:
            return
        self._known = known
        if self._keep_known:
            try:
                self._write_json_atomic(
                    self.data / PROJECTS_NAME, {"version": 1, "projects": known}
                )
            except OSError:
                pass  # The game still opens. The next change tries again.

    def _azure_prefs(self) -> tuple[dict[str, str], dict[str, list[str]]]:
        try:
            saved = self.load_save()
        except RuntimeError:
            return {}, {}
        game = saved.get("game") if isinstance(saved, Mapping) else None
        azure = game.get("azure") if isinstance(game, Mapping) else None
        if not isinstance(azure, Mapping):
            return {}, {}
        raw_cities = azure.get("cities")
        cities = (
            {
                k: v
                for k, v in raw_cities.items()
                if isinstance(k, str) and isinstance(v, str) and k and v
            }
            if isinstance(raw_cities, Mapping)
            else {}
        )
        raw_teams = azure.get("teams")
        teams = (
            {
                k: [t for t in v if isinstance(t, str) and t]
                for k, v in raw_teams.items()
                if isinstance(k, str) and isinstance(v, list)
            }
            if isinstance(raw_teams, Mapping)
            else {}
        )
        return cities, teams

    def _merged(self) -> dict[str, Any]:
        if self._inventory is None:
            self._scan()
        projects = self._inventory["projects"]
        tasks = list(self._inventory["tasks"])
        efforts = list(self._inventory.get("efforts", []))
        synced, truncated = {}, []
        project_ids = {p["id"] for p in projects}
        has_azure = False
        for project in projects:
            key, repo = project["id"], project["repo"]
            identity = hosts.key_of(project)
            if isinstance(project.get("host"), Mapping) and project["host"].get("kind") == "azure":
                has_azure = True
            cached = self._github.get(key)
            if not hosts.reads_work(project) or not isinstance(cached, dict):
                continue
            # Older caches name only the GitHub repository.
            if cached.get("repo", repo) != repo:
                continue
            if cached.get("key", identity) != identity:
                continue
            tasks.extend(cached["tasks"])
            efforts.extend(cached.get("efforts", []))
            synced[key] = cached["synced"]
            if cached.get("truncated"):
                truncated.append(key)
        payload: dict[str, Any] = {
            "projects": [
                {
                    **p,
                    "host": {
                        **p["host"],
                        "reads": hosts.reader(p) is not None,
                        "merges": hosts.follows(p),
                        "work": hosts.reads_work(p),
                    },
                }
                if p.get("host")
                else p
                for p in projects
            ],
            "tasks": tasks,
            "efforts": efforts,
            "synced": synced,
            "scannedAt": self._scanned_at,
            "scanUnavailable": bool(self._inventory.get("scanUnavailable")),
            "closed": list(self._inventory.get("closed", [])),
            "inquiries": list(self._inventory.get("inquiries", [])),
            "sources": dict(self._inventory.get("sources", {})),
            "supplyLines": list(self._inventory.get("supplyLines", [])),
            "supplyUnread": list(self._inventory.get("supplyUnread", [])),
            "portfolio": dict(self._inventory.get("portfolio", {})),
            "errors": dict(self._errors),
            "truncated": truncated,
        }
        if has_azure:
            teams_out: list[dict[str, Any]] = []
            unassigned_out: list[dict[str, Any]] = []
            ambiguous_out: list[dict[str, Any]] = []
            for scope_data in self._azure.values():
                if not isinstance(scope_data, Mapping):
                    continue
                for team in scope_data.get("teams", []):
                    if not isinstance(team, Mapping):
                        continue
                    active = [pid for pid in team.get("projects", []) if pid in project_ids]
                    if active:
                        teams_out.append({**team, "projects": active})
                for item in scope_data.get("unassigned", []):
                    if not isinstance(item, Mapping):
                        continue
                    proj = item.get("project") or ""
                    cands = [pid for pid in item.get("candidates", []) if pid in project_ids]
                    if proj and proj in project_ids:
                        unassigned_out.append(dict(item))
                    elif cands:
                        unassigned_out.append({**item, "project": "", "candidates": cands})
                for item in scope_data.get("ambiguous", []):
                    if not isinstance(item, Mapping):
                        continue
                    cands = [pid for pid in item.get("candidates", []) if pid in project_ids]
                    if cands:
                        ambiguous_out.append({**item, "candidates": cands})
            seen_ambiguous = {
                str(item.get("id") or "").lower()
                for item in ambiguous_out
                if isinstance(item, Mapping)
            }
            for item in self._pending_azure_completions():
                if item.get("linkOnly"):
                    continue
                uid = str(item.get("id") or "").lower()
                if not uid or uid in seen_ambiguous:
                    continue
                cands = [pid for pid in item.get("candidates", []) if pid in project_ids]
                if cands:
                    seen_ambiguous.add(uid)
                    ambiguous_out.append({**item, "candidates": cands})
            payload["azure"] = {
                "teams": teams_out,
                "unassigned": unassigned_out,
                "ambiguous": ambiguous_out,
            }
        return payload

    def _pending_azure_completions(self) -> list[dict[str, Any]]:
        try:
            raw = json.loads((self.data / "activity.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return []
        if not isinstance(raw, Mapping):
            return []
        accounts = raw.get("accounts")
        azure = accounts.get("azure") if isinstance(accounts, Mapping) else None
        pending = azure.get("pending") if isinstance(azure, Mapping) else None
        return [dict(item) for item in pending if isinstance(item, Mapping)] if isinstance(pending, list) else []

    def inventory_response(self) -> dict[str, Any]:
        with self._lock:
            return self._merged()

    def connections(self, body: Mapping[str, Any], *, local: bool) -> dict:
        # Serialize read-modify-write with scans and other windows. The next
        # inventory read (including the background watch) sees the new sources.
        with self._lock:
            result, updated = connections.edit(self.data, body, local=local)
            if updated is not None:
                self._write_json_atomic(self.data / inventory.PORTFOLIO, updated)
                if body["source"] == "watchport":
                    self._inventory = None
            return result

    def refresh(self, ids: list[str]) -> dict[str, Any]:
        # Serialize imports separately from saves so GitHub can't delay a save.
        with self._lock:
            self._scan()
            requested = set(ids)
            # Expand Azure DevOps selections to sibling repos in the same Azure
            # project so multi-repo ambiguity resolution always sees every city.
            azure_areas = {
                "/".join(hosts.key_of(p).split("/")[:3])
                for p in self._inventory["projects"]
                if p["id"] in requested
                and isinstance(p.get("host"), Mapping)
                and p["host"].get("kind") == "azure"
                and hosts.reads_work(p)
            }
            selected = [
                p
                for p in self._inventory["projects"]
                if hosts.reads_work(p)
                and (
                    p["id"] in requested
                    or (
                        isinstance(p.get("host"), Mapping)
                        and p["host"].get("kind") == "azure"
                        and "/".join(hosts.key_of(p).split("/")[:3]) in azure_areas
                    )
                )
            ]
            if not selected:
                return self._merged()
            azure_cities, azure_teams = self._azure_prefs()
            fetch_targets = [
                {
                    **p,
                    **({"azureCities": azure_cities} if azure_cities else {}),
                    **({"azureTeams": azure_teams} if azure_teams else {}),
                }
                if isinstance(p.get("host"), Mapping) and p["host"].get("kind") == "azure"
                else p
                for p in selected
            ]
            result = self._fetcher(fetch_targets)
            self._errors.update(result["errors"])
            # An item can change lists between readings, so look through them all.
            last = {
                item["id"]: item["merged"]
                for held, lists in (
                    (self._azure, ("unassigned", "ambiguous")),
                    (self._github, ("tasks",)),
                )
                for cached in held.values()
                if isinstance(cached, Mapping)
                for name in lists
                for item in cached.get(name, [])
                if isinstance(item, Mapping) and item.get("merged")
            }

            def kept(items: Any) -> list[dict[str, Any]]:
                return [
                    {**item, "merged": merged}
                    if (merged := mentions.latest(last.get(item["id"]), item.get("merged")))
                    else item
                    for item in items
                ]

            for project in selected:
                key = project["id"]
                if key not in result["fetched"]:
                    continue
                self._errors.pop(key, None)
                self._github[key] = {
                    "repo": project["repo"],
                    "key": hosts.key_of(project),
                    "synced": _now(),
                    "truncated": key in result["truncated"],
                    "tasks": kept(t for t in result["tasks"] if t["project"] == key),
                    "efforts": [
                        e for e in result.get("efforts", []) if e["project"] == key
                    ],
                }
            if result["fetched"]:
                self._write_json_atomic(
                    self.data / GITHUB_CACHE_NAME,
                    {"version": 1, "projects": self._github},
                )
            azure_data = result.get("azure")
            if isinstance(azure_data, Mapping) and azure_data.get("scopes"):
                for scope in azure_data["scopes"]:
                    self._azure[scope] = {
                        "teams": [
                            t for t in azure_data.get("teams", []) if t.get("scope") == scope
                        ],
                        "unassigned": kept(
                            u
                            for u in azure_data.get("unassigned", [])
                            if f"{u.get('org')}/{u.get('areaId')}" == scope
                        ),
                        "ambiguous": kept(
                            a
                            for a in azure_data.get("ambiguous", [])
                            if f"{a.get('org')}/{a.get('areaId')}" == scope
                        ),
                    }
                self._write_json_atomic(
                    self.data / AZURE_CACHE_NAME,
                    {"version": 1, "scopes": self._azure},
                )
            return self._merged()

    def load_save(self) -> dict[str, Any]:
        path = self.data / SAVE_NAME
        try:
            payload = json.loads(path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {"version": 0, "game": None}
        except (OSError, UnicodeError, ValueError, TypeError) as exc:
            raise RuntimeError(f"could not read save: {exc}") from exc
        if (
            not isinstance(payload, Mapping)
            or isinstance(payload.get("version"), bool)
            or not isinstance(payload.get("version"), int)
            or payload["version"] < 0
        ):
            raise RuntimeError("save file is invalid")
        return {
            "version": payload["version"],
            "game": payload.get("game"),
        }

    def save(self, version: Any, game: Any) -> tuple[bool, dict[str, Any]]:
        if isinstance(version, bool) or not isinstance(version, int) or version < 0:
            raise ValueError("version must be a non-negative integer")
        if not isinstance(game, Mapping):
            raise ValueError("game must be an object")
        with self._save_lock:
            current = self.load_save()
            if version != current["version"]:
                return False, current
            next_version = version + 1
            payload = {"version": next_version, "game": dict(game)}
            path = self.data / SAVE_NAME
            if path.exists():
                self._write_json_atomic(self.data / SAVE_BACKUP_NAME, current)
            self._write_json_atomic(path, payload)
            return True, {"version": next_version}


class MeridianServer(ThreadingHTTPServer):
    """HTTP server carrying a :class:`MeridianState` instance."""

    # Windows SO_REUSEADDR can bind a second server to a live game's port.
    allow_reuse_address = os.name != "nt"
    daemon_threads = True

    def __init__(
        self,
        server_address: tuple[str, int],
        handler_class: type[BaseHTTPRequestHandler],
        *,
        root: str | os.PathLike[str] = DEFAULT_ROOT,
        data: str | os.PathLike[str] = DEFAULT_DATA,
        static_root: str | os.PathLike[str] | None = None,
        usage_dir: str | os.PathLike[str] | None = None,
        scanner: Callable[[Path], Mapping[str, Any]] | Any | None = None,
        fetcher: Callable[[list[Mapping[str, Any]]], Mapping[str, Any]]
        | Any
        | None = None,
        gate: Any | None = None,
        gates: Sequence[Any] = (),
    ) -> None:
        self.gate = gate
        self._gates = tuple(g for g in gates if g is not None)
        self.state = MeridianState(
            root=root, data=data, scanner=scanner, fetcher=fetcher
        )
        self.surveyor = survey.Surveyor(self.state.root)
        self.watch = activity.Watch(self.state, surveyor=self.surveyor)
        self.signals = signals.SignalMonitor(self.state)

        def note_providers():
            config = inventory.portfolio(self.state.data).get("notes")
            provider = notes.ObsidianVaultProvider(config)
            return [provider] if provider.vaults else []

        self.correspondents = correspondents.CorrespondentHub(self.state.data, note_providers)
        self.sessions = sessions.AgentHub(self.state.root, self.state.data)
        self.daily_agent_guard = daily_agent.RunGuard()
        self.drafter = drafter.Drafter(self.state.root, self.state.data)
        self.task_drafts = task_drafts.TaskDrafts(self.state.root)
        self.bearings = bearing.Bearings(self.state.data, wanted=self._bearing_wanted)
        configured_static = static_root or Path(__file__).resolve().parent / "public"
        self.static_root = Path(configured_static).resolve()
        self.usage = usage.configured(usage_dir, self.static_root)
        super().__init__(server_address, handler_class)

    def _bearing_wanted(self) -> bool:
        """Whether the save still asks for a bearing each morning."""
        try:
            game = self.state.load_save()["game"]
        except RuntimeError:
            return False
        kept = game.get("bearing") if isinstance(game, Mapping) else None
        return isinstance(kept, Mapping) and kept.get("when") == "morning"

    @property
    def active_gates(self) -> tuple[Any, ...]:
        if self.gate is None:
            return self._gates
        return (self.gate, *self._gates)

    def server_close(self):
        self.sessions.local.close()
        self.drafter.close()
        self.task_drafts.close()
        self.bearings.close()
        super().server_close()


class MeridianRequestHandler(BaseHTTPRequestHandler):
    """Request handler with a deliberately small API surface."""

    protocol_version = "HTTP/1.1"
    server_version = "Meridian/1"

    def log_message(self, format: str, *args: Any) -> None:  # pragma: no cover
        return

    @property
    def app(self) -> MeridianServer:
        return self.server  # type: ignore[return-value]

    def parse_request(self) -> bool:
        self._body_settled = False
        return super().parse_request()

    def _body_length(self) -> int | None:
        """Return the size of the body, or None when it cannot be relied on."""
        sizes = self.headers.get_all("Content-Length", [])
        if "Transfer-Encoding" in self.headers or len(sizes) > 1:
            return None
        size = sizes[0] if sizes else "0"
        if not (size.isascii() and size.isdigit() and len(size) < 12):
            return None
        return int(size) if int(size) <= MAX_JSON_BYTES else None

    def _settle_body(self) -> None:
        """Clear a body nobody read, or it would be taken for the next request.

        A web page or another account could otherwise hide a request in one that
        is refused, and the hidden one would look like a local request.
        """
        if self._body_settled:
            return
        self._body_settled = True
        length = self._body_length()
        if length is None:
            self.send_header("Connection", "close")
        else:
            self.rfile.read(length)

    def _send_bytes(
        self,
        status: int | HTTPStatus,
        body: bytes,
        content_type: str = "application/octet-stream",
        *,
        head_only: bool = False,
    ) -> None:
        self.send_response(status)
        self._settle_body()
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Pragma", "no-cache")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; style-src 'self' 'unsafe-inline'; "
            "frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
        )
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if not head_only:
            self.wfile.write(body)

    def _json(
        self, status: int | HTTPStatus, value: Any, *, head_only: bool = False
    ) -> None:
        body = json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode(
            "utf-8"
        )
        self._send_bytes(
            status, body, "application/json; charset=utf-8", head_only=head_only
        )

    def _error(
        self, status: int | HTTPStatus, message: str, *, head_only: bool = False
    ) -> None:
        self._json(status, {"error": message}, head_only=head_only)

    def _host_parts(self, value: str | None) -> tuple[str, int | None] | None:
        if not value or any(char.isspace() for char in value):
            return None
        try:
            parsed = urlsplit(f"//{value}")
            hostname = parsed.hostname
            port = parsed.port
        except ValueError:
            return None
        if (
            not hostname
            or parsed.username
            or parsed.password
            or parsed.path
            or parsed.query
            or parsed.fragment
        ):
            return None
        return hostname.lower(), port

    def _proxied(self) -> bool:
        """Tell requests carried by a reverse proxy from local requests.

        Tailscale Serve and Cloudflare Tunnel pass on whatever Host the visitor
        sent, even 127.0.0.1. They always set forwarding headers themselves, so
        those decide.
        """
        return any(
            name.lower().startswith(("x-forwarded-", "tailscale-", "forwarded", "cf-"))
            for name in self.headers
        )

    def _admitted(self) -> bool:
        if not self._proxied():
            return True  # The API still checks for a local Host.
        host = self._host_parts(self.headers.get("Host"))
        gates = self.app.active_gates
        if host is None or not gates:
            return False
        hostname, port = host
        for gate in gates:
            if hasattr(gate, "admits_request"):
                if gate.admits_request(hostname, self.headers, port=port):
                    return True
            else:
                logins = self.headers.get_all("Tailscale-User-Login", [])
                if len(logins) == 1 and gate.admits(hostname, logins[0]):
                    return True
        return False

    def _refuse(self, *, head_only: bool = False) -> None:
        gates = self.app.active_gates
        has_cf = any(isinstance(g, cloudflare.Gate) for g in gates)
        has_ts = any(isinstance(g, tailnet.Gate) for g in gates)
        if has_cf and has_ts:
            message = (
                "Meridian opens only for the Tailscale or Cloudflare Access "
                "account authorized for this computer."
            )
        elif has_cf:
            message = (
                "Meridian opens only for the Cloudflare Access account "
                "authorized for this computer."
            )
        else:
            message = (
                "Meridian opens only for the Tailscale account signed in on this "
                "computer."
            )
        self._error(HTTPStatus.FORBIDDEN, message, head_only=head_only)

    def _host_allowed(self) -> bool:
        if self._proxied():
            return self._admitted()
        actual = self._host_parts(self.headers.get("Host"))
        if actual is None:
            return False
        hostname, port = actual
        configured = str(self.app.server_address[0]).lower()
        allowed_names = {"127.0.0.1", "localhost", "::1", configured}
        if hostname not in allowed_names:
            return False
        return port is None or port == self.app.server_address[1]

    def _same_origin(self) -> bool:
        if not self._host_allowed():
            return False
        origin = self.headers.get("Origin")
        if not origin:
            # Local non-browser clients have no Origin. Host is still checked.
            return not self._proxied()
        scheme, default_port = ("https", 443) if self._proxied() else ("http", 80)
        try:
            parsed = urlsplit(origin)
            origin_host = parsed.hostname
            origin_port = parsed.port or (443 if parsed.scheme == "https" else 80)
        except ValueError:
            return False
        host_parts = self._host_parts(self.headers.get("Host"))
        if (
            parsed.scheme != scheme
            or not origin_host
            or parsed.username
            or parsed.password
            or parsed.path not in ("", "/")
            or parsed.query
            or parsed.fragment
            or host_parts is None
        ):
            return False
        host_name, host_port = host_parts
        return origin_host.lower() == host_name and origin_port == (
            host_port or default_port
        )

    def _path(self) -> str | None:
        try:
            path = unquote(urlsplit(self.path).path)
        except (UnicodeError, ValueError):
            return None
        if "\x00" in path:
            return None
        return path

    def _read_json(self) -> Mapping[str, Any] | None:
        length = self._body_length()
        if not length:
            self._error(HTTPStatus.BAD_REQUEST, "invalid JSON body length")
            return None
        content_type = (
            self.headers.get("Content-Type", "").split(";", 1)[0].strip().lower()
        )
        if content_type != "application/json":
            self._error(
                HTTPStatus.UNSUPPORTED_MEDIA_TYPE,
                "Content-Type must be application/json",
            )
            return None
        self._body_settled = True
        try:
            value = json.loads(self.rfile.read(length).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            self._error(HTTPStatus.BAD_REQUEST, "invalid JSON")
            return None
        if not isinstance(value, Mapping):
            self._error(HTTPStatus.BAD_REQUEST, "JSON body must be an object")
            return None
        return value

    def _api_get(self, path: str, *, head_only: bool = False) -> None:
        if not self._host_allowed():
            self._error(HTTPStatus.BAD_REQUEST, "invalid Host", head_only=head_only)
            return
        try:
            if path == "/api/activity":
                self._json(HTTPStatus.OK, self.app.watch.status(), head_only=head_only)
            elif path == "/api/signals":
                self._json(
                    HTTPStatus.OK, self.app.signals.status(), head_only=head_only
                )
            elif path == "/api/correspondents":
                self._json(
                    HTTPStatus.OK, self._correspondents(), head_only=head_only
                )
            elif path == "/api/themes":
                self._json(HTTPStatus.OK, {"opus": themes.available()}, head_only=head_only)
            elif path == "/api/inventory":
                self._json(
                    HTTPStatus.OK,
                    self.app.state.inventory_response(),
                    head_only=head_only,
                )
            elif path == "/api/survey":
                self._json(HTTPStatus.OK, self._survey(), head_only=head_only)
            elif path == "/api/save":
                self._json(
                    HTTPStatus.OK, self.app.state.load_save(), head_only=head_only
                )
            elif path == "/api/story-packs":
                self._json(
                    HTTPStatus.OK,
                    story_packs.load_story_packs(
                        self.app.state.data, static_root=self.app.static_root
                    ),
                    head_only=head_only,
                )
            elif path.startswith("/api/story-packs/"):
                rest = path[len("/api/story-packs/") :]
                pack_id, sep, rel_path = rest.partition("/")
                asset = (
                    story_packs.read_pack_asset(
                        self.app.state.data,
                        pack_id,
                        rel_path,
                        static_root=self.app.static_root,
                    )
                    if sep and pack_id and rel_path
                    else None
                )
                if asset is None:
                    self._error(HTTPStatus.NOT_FOUND, "not found", head_only=head_only)
                else:
                    body, content_type = asset
                    self._send_bytes(
                        HTTPStatus.OK, body, content_type, head_only=head_only
                    )
            else:
                self._error(HTTPStatus.NOT_FOUND, "not found", head_only=head_only)
        except Exception as exc:
            self._error(HTTPStatus.INTERNAL_SERVER_ERROR, str(exc), head_only=head_only)

    def _survey(self, ids: list[str] | None = None) -> dict[str, Any]:
        projects = self.app.state.inventory_response()["projects"]
        return self.app.surveyor.survey(projects, ids)

    def _effective_leagues(self, inv: Mapping[str, Any]) -> list[dict[str, Any]]:
        configured = (inv.get("portfolio") or {}).get("leagues") or ()
        saved_leagues: Any = ()
        try:
            saved = self.app.state.load_save()
            saved_game = saved.get("game") if isinstance(saved, Mapping) else None
            if isinstance(saved_game, Mapping):
                saved_leagues = saved_game.get("leagues") or ()
        except RuntimeError:
            saved_leagues = ()
        return inventory.merge_leagues(configured, saved_leagues)

    def _correspondents(self, *, force: bool = False) -> dict[str, Any]:
        inv = self.app.state.inventory_response()
        return self.app.correspondents.read(
            projects=inv.get("projects") or (),
            leagues=self._effective_leagues(inv),
            scratch_inquiries=inv.get("inquiries") or (),
            force=force,
        )

    def _ids(self, body: Mapping[str, Any]) -> list[str] | None:
        ids = body.get("ids")
        if isinstance(ids, list) and all(isinstance(item, str) for item in ids):
            return ids
        self._error(HTTPStatus.BAD_REQUEST, "ids must be an array of strings")
        return None

    def _session_targets(
        self, inventory_data: Mapping[str, Any]
    ) -> tuple[list[dict[str, Any]], dict[str, Path]]:
        vaults = notes.vault_roots(inventory.portfolio(self.app.state.data))
        targets = list(inventory_data["projects"])
        if vaults:
            feed = self._correspondents()
            for est in feed.get("estates") or ():
                eid = est.get("id")
                vid = est.get("vault")
                if isinstance(eid, str) and isinstance(vid, str) and vid in vaults:
                    targets.append(
                        {
                            "id": eid,
                            "name": est.get("name") or eid,
                            "vault": vid,
                            "estate": True,
                        }
                    )
        return targets, vaults

    def _api_post(self, path: str) -> None:
        if path not in (
            "/api/usage",
            "/api/refresh",
            "/api/save",
            "/api/activity",
            "/api/signals",
            "/api/correspondents",
            "/api/connections",
            "/api/survey",
            "/api/sessions",
            "/api/review",
            "/api/themes",
            "/api/advisor",
            "/api/daily-agent",
            "/api/drafts",
            "/api/task-drafts",
            "/api/bearing",
        ):
            self._error(HTTPStatus.NOT_FOUND, "not found")
            return
        if not self._same_origin() or (
            path == "/api/usage" and not self.headers.get("Origin")
        ) or (
            path == "/api/connections"
            and (not self.headers.get("Origin") or self.headers.get("X-Meridian-Connections") != "1")
        ) or (
            path
            in (
                "/api/sessions",
                "/api/review",
                "/api/themes",
                "/api/advisor",
                "/api/daily-agent",
                "/api/drafts",
                "/api/task-drafts",
                "/api/bearing",
            )
            and (
                not self.headers.get("Origin")
                or self.headers.get("X-Meridian-Sessions") != "1"
            )
        ):
            self._error(HTTPStatus.FORBIDDEN, "request origin is not allowed")
            return
        body = self._read_json()
        if body is None:
            return
        try:
            if path == "/api/usage":
                if self.app.usage is None:
                    self._error(HTTPStatus.NOT_FOUND, "not found")
                elif not self.app.usage.record(body):
                    self._error(HTTPStatus.BAD_REQUEST, "invalid usage events")
                else:
                    self._send_bytes(HTTPStatus.NO_CONTENT, b"")
            elif path == "/api/connections":
                try:
                    result = self.app.state.connections(body, local=not self._proxied())
                except connections.SetupError as exc:
                    self._error(HTTPStatus.BAD_REQUEST, str(exc))
                    return
                except Exception:
                    self._error(HTTPStatus.INTERNAL_SERVER_ERROR, "Could not update the host portfolio.")
                    return
                self._json(HTTPStatus.OK, result)
            elif path == "/api/themes":
                self._json(HTTPStatus.OK, themes.compare(body))
            elif path == "/api/sessions":
                inventory_data = self.app.state.inventory_response()
                if body.get("action") in ("claim", "report") and self._proxied():
                    raise ValueError("Desktop claims require a local connection.")
                if body.get("action") == "claim":
                    body = desktop_claim(
                        body, inventory_data, self.app.state.load_save()
                    )
                elif body.get("task"):
                    refuse_second(body, self.app.state.load_save()["game"])
                targets, vaults = self._session_targets(inventory_data)
                if vaults:
                    result = self.app.sessions.request(
                        body, targets, vault_roots=vaults
                    )
                else:
                    result = self.app.sessions.request(body, targets)
                self._json(HTTPStatus.OK, result)
            elif path == "/api/review":
                inventory_data = self.app.state.inventory_response()
                if body.get("kind") == "batch":
                    watchports = (inventory_data.get("portfolio") or {}).get(
                        "watchports"
                    ) or []
                    result = reviews.read_batch(
                        body,
                        inventory_data["projects"],
                        self.app.state.root,
                        self.app.watch,
                        watchports=watchports,
                    )
                else:
                    targets, vaults = self._session_targets(inventory_data)
                    if vaults:
                        result = reviews.read(
                            body,
                            targets,
                            self.app.state.root,
                            self.app.sessions,
                            vault_roots=vaults,
                        )
                    else:
                        result = reviews.read(
                            body,
                            targets,
                            self.app.state.root,
                            self.app.sessions,
                        )
                self._json(HTTPStatus.OK, result)
            elif path == "/api/advisor":
                inventory_data = self.app.state.inventory_response()
                save_data = self.app.state.load_save()
                corr = (
                    self._correspondents()
                    if body.get("lens") == "connect" and body.get("includeNotes") is True
                    else None
                )
                result = advisor.handle(
                    body,
                    inventory_data=inventory_data,
                    save_data=save_data,
                    root=self.app.state.root,
                    watch=self.app.watch,
                    correspondents=corr,
                )
                self._json(HTTPStatus.OK, result)
            elif path == "/api/daily-agent":
                inventory_data = self.app.state.inventory_response()
                save_data = self.app.state.load_save()
                result = daily_agent.handle(
                    body,
                    inventory_data=inventory_data,
                    save_data=save_data,
                    root=self.app.state.root,
                    watch=self.app.watch,
                    guard=self.app.daily_agent_guard,
                )
                self._json(HTTPStatus.OK, result)
            elif path == "/api/drafts":
                projects = self.app.state.inventory_response()["projects"]
                self._json(HTTPStatus.OK, self.app.drafter.handle(body, projects))
            elif path == "/api/task-drafts":
                projects = self.app.state.inventory_response()["projects"]
                self._json(HTTPStatus.OK, self.app.task_drafts.handle(body, projects))
            elif path == "/api/bearing":
                self._json(HTTPStatus.OK, self.app.bearings.handle(body))
            elif path == "/api/activity":
                self._json(HTTPStatus.OK, self.app.watch.configure(body.get("action")))
            elif path == "/api/signals":
                raw_ids = body.get("ids")
                if raw_ids is not None and not (
                    isinstance(raw_ids, list)
                    and all(isinstance(item, str) for item in raw_ids)
                ):
                    self._error(
                        HTTPStatus.BAD_REQUEST, "ids must be an array of strings"
                    )
                    return
                self._json(
                    HTTPStatus.OK,
                    self.app.signals.configure(body.get("action"), raw_ids),
                )
            elif path == "/api/correspondents":
                self._json(HTTPStatus.OK, self._correspondents(force=True))
            elif path == "/api/refresh":
                if (ids := self._ids(body)) is not None:
                    self._json(HTTPStatus.OK, self.app.state.refresh(ids))
            elif path == "/api/survey":
                if (ids := self._ids(body)) is not None:
                    self._json(HTTPStatus.OK, self._survey(ids))
            elif path == "/api/save":
                if "version" not in body or "game" not in body:
                    self._error(HTTPStatus.BAD_REQUEST, "version and game are required")
                    return
                success, result = self.app.state.save(body["version"], body["game"])
                if success and getattr(self.app, "watch", None):
                    self.app.watch.resolve_pending()
                self._json(HTTPStatus.OK if success else HTTPStatus.CONFLICT, result)
            else:
                self._error(HTTPStatus.NOT_FOUND, "not found")
        except (daily_agent.CadenceError, drafter.DraftLimit, bearing.BearingLimit) as exc:
            self._error(HTTPStatus.CONFLICT, str(exc))
        except (
            sessions.T3Error,
            advisor.AdvisorError,
            daily_agent.DailyAgentError,
            drafter.DraftError,
            bearing.BearingError,
        ) as exc:
            self._error(HTTPStatus.BAD_GATEWAY, str(exc))
        except ValueError as exc:
            self._error(HTTPStatus.BAD_REQUEST, str(exc))
        except Exception as exc:
            message = {
                "/api/sessions": "Could not contact the agent.",
                "/api/review": "Could not read this change.",
                "/api/themes": "Couldn’t compare these tasks.",
                "/api/advisor": "Could not run the advisor pass.",
                "/api/daily-agent": "Could not run the daily agent.",
                "/api/drafts": "Could not draft this brief.",
                "/api/task-drafts": "Could not draft tasks.",
                "/api/bearing": "Could not weigh your tasks.",
            }.get(path) or str(exc)
            self._error(HTTPStatus.INTERNAL_SERVER_ERROR, message)

    def _static(self, path: str, *, head_only: bool = False) -> None:
        if path == "/":
            path = "/index.html"
        try:
            # Reject Windows drive, stream and network paths before resolving.
            if "\\" in path or ":" in path:
                raise ValueError
            relative = Path(path.lstrip("/"))
            if any(part in ("", ".", "..") for part in relative.parts):
                self._error(HTTPStatus.NOT_FOUND, "not found", head_only=head_only)
                return
            target = (self.app.static_root / relative).resolve()
            target.relative_to(self.app.static_root)
        except (OSError, ValueError):
            self._error(HTTPStatus.NOT_FOUND, "not found", head_only=head_only)
            return
        if not target.is_file():
            self._error(HTTPStatus.NOT_FOUND, "not found", head_only=head_only)
            return
        try:
            body = target.read_bytes()
        except OSError:
            self._error(HTTPStatus.NOT_FOUND, "not found", head_only=head_only)
            return
        if self.app.usage and target.name == "index.html":
            body = body.replace(b"<body>", b"<body data-usage>", 1)
        content_type = WEB_TYPES.get(target.suffix.lower())
        if not content_type:
            content_type = (
                mimetypes.guess_type(target.name)[0] or "application/octet-stream"
            )
        self._send_bytes(HTTPStatus.OK, body, content_type, head_only=head_only)

    def do_GET(self) -> None:
        if not self._admitted():
            self._refuse()
            return
        path = self._path()
        if path is None:
            self._error(HTTPStatus.BAD_REQUEST, "invalid path")
        elif path.startswith("/api/"):
            self._api_get(path)
        else:
            self._static(path)

    def do_HEAD(self) -> None:
        if not self._admitted():
            self._refuse(head_only=True)
            return
        path = self._path()
        if path is None:
            self._error(HTTPStatus.BAD_REQUEST, "invalid path", head_only=True)
        elif path.startswith("/api/"):
            self._api_get(path, head_only=True)
        else:
            self._static(path, head_only=True)

    def do_POST(self) -> None:
        if not self._admitted():
            self._refuse()
            return
        path = self._path()
        if path is None:
            self._error(HTTPStatus.BAD_REQUEST, "invalid path")
        elif path.startswith("/api/"):
            self._api_post(path)
        else:
            self._error(HTTPStatus.NOT_FOUND, "not found")

    def do_OPTIONS(self) -> None:
        self._error(HTTPStatus.METHOD_NOT_ALLOWED, "method not allowed")


def create_server(
    *,
    host: str = DEFAULT_HOST,
    port: int = DEFAULT_PORT,
    root: str | os.PathLike[str] = DEFAULT_ROOT,
    data: str | os.PathLike[str] = DEFAULT_DATA,
    static_root: str | os.PathLike[str] | None = None,
    usage_dir: str | os.PathLike[str] | None = None,
    scanner: Callable[[Path], Mapping[str, Any]] | Any | None = None,
    fetcher: Callable[[list[Mapping[str, Any]]], Mapping[str, Any]] | Any | None = None,
    gate: Any | None = None,
    gates: Sequence[Any] = (),
) -> MeridianServer:
    return MeridianServer(
        (host, port),
        MeridianRequestHandler,
        root=root,
        data=data,
        static_root=static_root,
        usage_dir=usage_dir,
        scanner=scanner,
        fetcher=fetcher,
        gate=gate,
        gates=gates,
    )


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Run the local Meridian server")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT)
    parser.add_argument("--root", type=Path, default=DEFAULT_ROOT)
    parser.add_argument(
        "--open",
        action=argparse.BooleanOptionalAction,
        help="Open the game in your browser",
    )
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA)
    parser.add_argument(
        "--watch",
        action=argparse.BooleanOptionalAction,
        help="Check personal GitHub progress every five minutes, and weigh the day early if you chose that",
    )
    parser.add_argument(
        "--tailscale",
        action="store_true",
        help="Let your own Tailscale account in through Tailscale Serve",
    )
    parser.add_argument(
        "--cloudflare",
        action="store_true",
        help="Let authorized Cloudflare Access accounts in through Cloudflare Tunnel",
    )
    parser.add_argument(
        "--cloudflare-host",
        default=None,
        help="Custom hostname served by Cloudflare Tunnel",
    )
    parser.add_argument(
        "--cloudflare-team",
        default=None,
        help="Cloudflare Zero Trust team name or *.cloudflareaccess.com domain",
    )
    parser.add_argument(
        "--cloudflare-aud",
        default=None,
        help="Cloudflare Access application AUD tag",
    )
    parser.add_argument(
        "--cloudflare-email",
        action="append",
        default=None,
        help="Allowed Cloudflare Access email address (repeatable)",
    )
    args = parser.parse_args(argv)
    gates: list[Any] = []
    if args.tailscale:
        gates.append(tailnet.Gate())
    cf_flags = any(
        value is not None
        for value in (
            args.cloudflare_host,
            args.cloudflare_team,
            args.cloudflare_aud,
            args.cloudflare_email,
        )
    )
    if args.cloudflare or cf_flags:
        try:
            cf_config = cloudflare.load_config(
                args.data,
                host=args.cloudflare_host,
                team=args.cloudflare_team,
                aud=args.cloudflare_aud,
                emails=args.cloudflare_email,
            )
        except cloudflare.ConfigError as exc:
            if cf_flags:
                parser.error(str(exc))
            print(f"Cloudflare Access disabled: {exc}", file=sys.stderr, flush=True)
            cf_config = None
        if cf_config is not None:
            gates.append(cloudflare.Gate(cf_config))
    try:
        server = create_server(
            port=args.port,
            root=args.root,
            data=args.data,
            usage_dir=os.environ.get("STUDIO_USAGE_DIR"),
            gates=gates,
        )
    except OSError as exc:
        if exc.errno != errno.EADDRINUSE:
            raise
        parser.exit(
            1,
            f"Port {args.port} is in use. If Meridian is already running, "
            f"open http://127.0.0.1:{args.port}/ in your browser.\n",
        )
    if args.watch:
        server.watch.start()
        server.signals.start()
        server.bearings.start()
    url = f"http://127.0.0.1:{server.server_port}/"
    print(f"Meridian is running at {url}  Press Ctrl+C to stop.", flush=True)
    if args.open:
        import webbrowser

        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:  # pragma: no cover - interactive shutdown.
        pass
    finally:
        server.server_close()


if __name__ == "__main__":  # pragma: no cover - covered by manual invocation.
    main()
