"""Read-only GitHub watch. The journal survives closed tabs and is independent of the game save."""

from __future__ import annotations

import datetime as dt
import json
import threading
from pathlib import Path

if __package__:
    from . import hosts
else:
    import hosts


def stamp(when: dt.datetime) -> str:
    return when.isoformat(timespec="seconds").replace("+00:00", "Z")


class Watch:
    def __init__(
        self, state, fetch=None, tickets=None, host: hosts.CodeHost = hosts.HOSTS[0]
    ):
        # One journal follows one account, so each watch reads one host.
        self.host = host
        self.state = state
        self.path = Path(state.data) / "activity.json"
        self.fetch = fetch or host.merged
        self.tickets = tickets or host.finished_tickets
        self.lock = threading.Lock()
        self.wake = threading.Event()
        self.running = False
        self.enabled = False
        self.errors = []
        try:
            self.data = json.loads(self.path.read_text(encoding="utf-8"))
            if (
                not isinstance(self.data, dict)
                or not isinstance(self.data.get("events"), list)
                or not isinstance(self.data.get("since"), str)
                or not isinstance(self.data.get("viewer"), str)
                or not isinstance(self.data.get("paused"), bool)
                or not isinstance(self.data.get("tickets", []), list)
            ):
                raise ValueError("invalid journal")
        except FileNotFoundError:
            self.data = {
                "events": [],
                "tickets": [],
                "viewer": "",
                "checked": None,
                "since": stamp(dt.datetime.now(dt.UTC) - dt.timedelta(days=1)),
                "paused": False,
            }
        except (OSError, ValueError, TypeError):
            # Never overwrite a damaged journal. The task manager still works.
            self.data = {"events": [], "paused": True}
            self.errors = [
                "Activity journal unreadable. Check the local activity.json file."
            ]

    def start(self):
        if self.errors:
            return
        self.enabled = True
        threading.Thread(target=self._loop, name="meridian-watch", daemon=True).start()

    def _loop(self):
        while True:
            self.wake.clear()
            self.check()
            self.wake.wait(300)

    def status(self):
        with self.lock:
            return {
                **self.data,
                "errors": self.errors,
                "enabled": self.enabled,
                "running": self.running,
                "interval": 300,
            }

    def configure(self, action):
        if action not in ("pause", "resume", "check") or not self.enabled:
            raise ValueError("activity action unavailable")
        with self.lock:
            if action != "check":
                self._store(paused=action == "pause")
            if not self.data["paused"] and not self.running:
                self.wake.set()
        return self.status()

    def _store(self, **fields):
        data = {**self.data, **fields}
        self.state._write_json_atomic(self.path, data)
        self.data = data

    def check(self):
        with self.lock:
            if self.running or self.data["paused"]:
                return
            self.running = True
            since = self.data["since"]
        began = dt.datetime.now(dt.UTC)
        try:
            portfolio = self.state.inventory_response()
            projects = [p for p in portfolio["projects"] if self.host.owns(p)]
            seen_repos = {p["repo"].lower() for p in projects}
            for wp in (portfolio.get("portfolio") or {}).get("watchports") or []:
                repo = str(wp.get("repo") or "").strip().lower()
                if not repo or repo in seen_repos:
                    continue
                seen_repos.add(repo)
                projects.append(
                    {
                        "id": f"watchport:{repo}",
                        "name": str(wp.get("name") or repo.split("/")[-1]),
                        "repo": repo,
                        "watchport": True,
                    }
                )
            if not projects:
                with self.lock:
                    self.errors = [
                        "No GitHub repositories found. Rescan projects in Settings."
                    ]
                return
            # Do not keep strangers' activity from upstream checkouts. We only
            # need their issue closures for tasks already in this portfolio.
            game = self.state.load_save()["game"] or {}
            tasks = {
                # A fetch can close a ticket here before its merge is noticed.
                **{t["id"]: t for t in portfolio.get("closed", [])},
                **game.get("copies", {}),
                **{t["id"]: t for t in portfolio["tasks"]},
            }
            watched = {task_id.lower() for task_id in tasks}
            result = self.fetch(projects, since)
            # Even if a ticket lookup fails, keep advancing search independently.
            # Retry unseen PRs from the journal even after the search window moves.
            inspected = set(self.data.get("inspected", []))
            candidates = {key(e): e for e in self.data["events"] + result["events"]}
            pending = [
                e
                for k, e in candidates.items()
                if e["kind"] == "pr" and e["personal"] and k not in inspected
            ]
            snapshots, issues = [], []
            if (
                pending
                and result.get("viewer")
                and (
                    not self.data["viewer"]
                    or self.data["viewer"].lower() == result["viewer"].lower()
                )
            ):
                snapshots, issues = self.tickets(
                    projects,
                    list(tasks.values()),
                    pending,
                )
            with self.lock:
                if self.data["paused"]:
                    return
                if not result.get("viewer"):
                    self.errors = [
                        "GitHub unavailable. Check gh authentication and network access."
                    ]
                    return
                if (
                    self.data["viewer"]
                    and self.data["viewer"].lower() != result["viewer"].lower()
                ):
                    self.errors = [
                        "GitHub account changed. Sign in as "
                        + self.data["viewer"]
                        + " to resume."
                    ]
                    return
                log = {key(e): e for e in self.data["events"]}
                for e in result["events"]:
                    k = key(e)
                    if not e["personal"] and k not in watched:
                        continue
                    # A later re-closure may confirm credit, never erase it.
                    if k not in log or (e["personal"] and not log[k]["personal"]):
                        log[k] = e
                tickets = {t["id"]: t for t in self.data.get("tickets", [])}
                for t in snapshots:
                    if t["id"] not in tickets or t["at"] >= tickets[t["id"]]["at"]:
                        tickets[t["id"]] = t
                if not issues:
                    inspected.update(key(e) for e in pending)
                self.errors = result["errors"] + issues
                # Retry partial windows whole. Successful polls overlap to
                # tolerate GitHub's search index delay and clock skew.
                cursor = max(since, stamp(began - dt.timedelta(minutes=30)))
                self._store(
                    tickets=list(tickets.values()),
                    inspected=sorted(inspected),
                    events=sorted(log.values(), key=lambda e: e["at"]),
                    viewer=result["viewer"],
                    checked=stamp(began),
                    lastSuccess=self.data.get("lastSuccess") if self.errors else stamp(began),
                    since=since if result["errors"] else cursor,
                )
        except Exception:
            with self.lock:
                self.errors = [
                    "Activity check failed. Retrying automatically with the previous journal."
                ]
        finally:
            with self.lock:
                self.running = False


def key(event):
    return f"gh:{event['repo'].lower()}#{event['number']}"
