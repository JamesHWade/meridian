"""Read-only watch over merged work. The journal survives closed tabs and is independent of the game save."""

from __future__ import annotations

import datetime as dt
import json
import threading
from pathlib import Path

if __package__:
    from . import hosts
    from .identity import AZURE, GITHUB, HostError
else:
    import hosts
    from identity import AZURE, GITHUB, HostError


def stamp(when: dt.datetime) -> str:
    return when.isoformat(timespec="seconds").replace("+00:00", "Z")


def _account() -> dict:
    """Where reading one host has got to, and whose account it follows."""
    since = dt.datetime.now(dt.UTC) - dt.timedelta(days=1)
    return {"viewer": "", "checked": None, "since": stamp(since)}


def _is_account(value) -> bool:
    return (
        isinstance(value, dict)
        and isinstance(value.get("since"), str)
        and isinstance(value.get("viewer"), str)
        and isinstance(value.get("held", {}), dict)
        and all(isinstance(v, str) for v in value.get("held", {}).values())
    )


def _from(project: dict, held: dict) -> dict:
    """A project whose place was held back is read from there."""
    place = held.get(hosts.key_of(project))
    return {**project, "since": place} if place else project


class Watch:
    """Follow the player's merged work on every host that can be read.

    Each host has its own sign-in, so each keeps its own account and place in
    the journal, and one that fails never holds up another. GitHub's are at the
    top of the file, where journals written before there were others have them.
    """

    def __init__(self, state, readers=None):
        self.state = state
        self.hosts = tuple(hosts.FOLLOWED if readers is None else readers)
        self.path = Path(state.data) / "activity.json"
        self.lock = threading.Lock()
        self.wake = threading.Event()
        self.running = False
        self.enabled = False
        self.damaged = False
        self.fresh = _account()  # Fixed now, so a host that starts late misses nothing.
        self.errors = {}  # What went wrong, by host.
        try:
            self.data = json.loads(self.path.read_text(encoding="utf-8"))
            if (
                not _is_account(self.data)
                or not isinstance(self.data.get("events"), list)
                or not isinstance(self.data.get("paused"), bool)
                or not isinstance(self.data.get("tickets", []), list)
                or not isinstance(self.data.get("accounts", {}), dict)
                or not all(map(_is_account, self.data.get("accounts", {}).values()))
            ):
                raise ValueError("invalid journal")
        except FileNotFoundError:
            self.data = {"events": [], "tickets": [], **self.fresh, "paused": False}
        except (OSError, ValueError, TypeError):
            # Never overwrite a damaged journal. The task manager still works.
            self.damaged = True
            self.data = {"events": [], "paused": True}
            self.errors[""] = [
                "Activity journal unreadable. Check the local activity.json file."
            ]

    def start(self):
        if self.damaged:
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
            accounts = [(host, self._account(host)) for host in self.hosts]
            return {
                **self.data,
                # The browser looks for new work whenever this changes.
                "checked": max(
                    (a["checked"] for _, a in accounts if a.get("checked")),
                    default=None,
                ),
                "hosts": [
                    {
                        "name": host.name,
                        "viewer": account["viewer"],
                        "lastSuccess": account.get("lastSuccess"),
                        "failing": bool(self.errors.get(host.kind)),
                        # GitHub's keep the one line the page already shows.
                        **(
                            {}
                            if host.kind == GITHUB
                            else {"problems": list(self.errors.get(host.kind, []))}
                        ),
                    }
                    for host, account in accounts
                    if account["viewer"] or self.errors.get(host.kind)
                ],
                "errors": [e for found in self.errors.values() for e in found],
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

    def _account(self, host):
        if host.kind != GITHUB:
            return self.data.get("accounts", {}).get(host.kind, self.fresh)
        return self.data if "viewer" in self.data else self.fresh

    def _keep(self, host, events, tickets, **account):
        """Write a host's new work and its place together, or neither."""
        if host.kind != GITHUB:
            old = self.data.get("accounts", {})
            account = {"accounts": {**old, host.kind: {**self._account(host), **account}}}
        self._store(events=events, tickets=tickets, **account)

    def check(self):
        with self.lock:
            if self.running or self.data["paused"]:
                return
            self.running = True
        try:
            projects, tasks = self._realm()
            mine = [(h, [p for p in projects if h.owns(p)]) for h in self.hosts]
            if not any(own for _, own in mine):
                names = " or ".join(host.name for host in self.hosts)
                with self.lock:
                    self.errors = {
                        "": [
                            f"No {names} repositories found. Rescan projects in Settings."
                        ]
                    }
                return
            with self.lock:
                # Forget problems with a host that has no projects left.
                asked = {host.kind for host, own in mine if own}
                self.errors = {k: v for k, v in self.errors.items() if k in asked}
            for host, own in mine:
                if own:
                    self._check_host(host, own, tasks)
        except Exception:
            with self.lock:
                self.errors = {"": [_FAILED]}
        finally:
            with self.lock:
                self.running = False

    def _realm(self):
        """Every project to follow, and every task its work could finish."""
        portfolio = self.state.inventory_response()
        projects = list(portfolio["projects"])
        seen_repos = {p["repo"].lower() for p in projects if p.get("repo")}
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
        game = self.state.load_save()["game"] or {}
        tasks = {
            # A fetch can close a ticket here before its merge is noticed.
            **{t["id"]: t for t in portfolio.get("closed", [])},
            **game.get("copies", {}),
            **{t["id"]: t for t in portfolio["tasks"]},
        }
        azure_cfg = game.get("azure") if isinstance(game.get("azure"), dict) else {}
        azure_cities = (
            azure_cfg.get("cities") if isinstance(azure_cfg.get("cities"), dict) else {}
        )
        azure_watched: dict[str, set[int]] = {}
        campaign = game.get("campaign") if isinstance(game.get("campaign"), dict) else {}
        campaign_stops = (
            campaign.get("stops") if isinstance(campaign.get("stops"), list) else []
        )
        stop_ids = [
            s["id"]
            for s in campaign_stops
            if isinstance(s, dict) and isinstance(s.get("id"), str) and s["id"]
        ]
        for tid in [*tasks, *stop_ids]:
            low = tid.lower()
            if low.startswith("ado:") and "#" in low:
                org_part, num_part = low[4:].split("#", 1)
                if org_part and num_part.isdigit() and int(num_part) > 0:
                    azure_watched.setdefault(org_part, set()).add(int(num_part))
        for i, p in enumerate(projects):
            host_info = p.get("host")
            if not (isinstance(host_info, dict) and host_info.get("kind") == AZURE):
                continue
            parts = str(host_info.get("key") or "").lower().split("/")
            org_part = parts[1] if len(parts) >= 2 else ""
            watched_nums = sorted(azure_watched.get(org_part, ()))
            extra = {}
            if azure_cities:
                extra["azureCities"] = azure_cities
            if watched_nums:
                extra["azureWatched"] = watched_nums
            if extra:
                projects[i] = {**p, **extra}
        return projects, tasks

    def _check_host(self, host, projects, tasks):
        try:
            errors = self._read(host, projects, tasks)
        except HostError as exc:
            errors = [str(exc)]
        except Exception:
            errors = [_FAILED]
        with self.lock:
            self.errors[host.kind] = errors

    def _read(self, host, projects, tasks):
        """Bring one host's journal up to date, and say what went wrong."""
        with self.lock:
            if self.data["paused"]:
                return self.errors.get(host.kind, [])
            account = dict(self._account(host))
            known = [e for e in self.data["events"] if _host_of(e) == host.kind]
        since, viewer = account["since"], account["viewer"]
        held = account.get("held", {})
        began = dt.datetime.now(dt.UTC)
        result = host.merged([_from(p, held) for p in projects], since)
        who = result.get("viewer")
        found = result["events"]
        if host.kind != GITHUB:
            found = [{**e, "host": host.kind} for e in found]
        same = not viewer or bool(who) and viewer.lower() == who.lower()
        # Even if a ticket lookup fails, keep advancing search independently.
        # Retry unseen PRs from the journal even after the search window moves.
        inspected = set(account.get("inspected", []))
        candidates = {key(e): e for e in known + found}
        pending = [
            e
            for k, e in candidates.items()
            if e["kind"] == "pr" and e["personal"] and k not in inspected
        ]
        snapshots, issues = [], []
        if pending and who and same:
            snapshots, issues = host.finished_tickets(
                projects, list(tasks.values()), pending
            )
        with self.lock:
            if self.data["paused"]:
                return self.errors.get(host.kind, [])
            if not who:
                return [
                    f"{host.name} unavailable. Check your sign-in and network access."
                ]
            if not same:
                return [
                    f"{host.name} account changed. Sign in as {viewer} to resume."
                ]
            # Do not keep strangers' activity from upstream checkouts. We only
            # need their issue closures for tasks already in this portfolio.
            watched = {task_id.lower() for task_id in tasks}
            for p in projects:
                host_info = p.get("host")
                if isinstance(host_info, dict) and host_info.get("kind") == AZURE:
                    parts = str(host_info.get("key") or "").lower().split("/")
                    org_part = parts[1] if len(parts) >= 2 else ""
                    for num in p.get("azureWatched") or []:
                        if type(num) is int and num > 0 and org_part:
                            watched.add(f"ado:{org_part}#{num}")
            log = {key(e): e for e in self.data["events"]}
            for e in found:
                k = key(e)
                if not e["personal"] and k not in watched:
                    continue
                # A later re-closure may confirm credit, never erase it.
                if k not in log or (e["personal"] and not log[k]["personal"]):
                    if k in log and log[k].get("linkedPrs"):
                        merged_prs = sorted(
                            {*(log[k].get("linkedPrs") or []), *(e.get("linkedPrs") or [])}
                        )
                        e = {**e, "linkedPrs": merged_prs}
                    log[k] = e
                elif e.get("linkedPrs"):
                    merged_prs = sorted(
                        {*(log[k].get("linkedPrs") or []), *e["linkedPrs"]}
                    )
                    if merged_prs != log[k].get("linkedPrs"):
                        log[k] = {**log[k], "linkedPrs": merged_prs}
            tickets = {t["id"]: t for t in self.data.get("tickets", [])}
            for t in snapshots:
                if host.kind != GITHUB:
                    t = {**t, "host": host.kind}
                if t["id"] not in tickets or t["at"] >= tickets[t["id"]]["at"]:
                    tickets[t["id"]] = t
            if not issues:
                inspected.update(key(e) for e in pending)
            errors = list(dict.fromkeys(result["errors"] + issues))
            # Successful polls overlap to tolerate a search index's delay and
            # clock skew.
            cursor = max(since, stamp(began - dt.timedelta(minutes=30)))
            places = {}
            unread = result.get("unread")
            if unread is None:
                # Retry partial windows whole.
                if result["errors"]:
                    cursor = since
            else:
                # A host that names what it couldn't read holds only those
                # places, and the rest move on.
                asked = {hosts.key_of(p) for p in projects}
                places["held"] = {
                    **{k: v for k, v in held.items() if k not in asked},
                    **{k: held.get(k, since) for k in unread},
                }
                if not viewer and not found and asked <= set(unread):
                    # An account that could open nothing hasn't earned the
                    # journal. The player may sign in with the right one next.
                    who = ""
            self._keep(
                host,
                sorted(log.values(), key=lambda e: e["at"]),
                list(tickets.values()),
                inspected=sorted(inspected),
                viewer=who,
                checked=stamp(began),
                lastSuccess=account.get("lastSuccess") if errors else stamp(began),
                since=cursor,
                **places,
            )
            return errors


_FAILED = "Activity check failed. Retrying automatically with the previous journal."


def _host_of(event):
    # Only GitHub's events are unmarked, as they were before other hosts.
    return event.get("host") or GITHUB


def key(event):
    host = _host_of(event)
    if host == AZURE and event.get("kind") == "workitem":
        parts = event["repo"].lower().split("/")
        org = parts[1] if len(parts) >= 2 else event["repo"].lower()
        return f"ado:{org}#{event['number']}"
    prefix = "gh" if host == GITHUB else host
    return f"{prefix}:{event['repo'].lower()}#{event['number']}"
