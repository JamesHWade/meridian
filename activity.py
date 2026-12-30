"""Read-only watch over merged work. The journal survives closed tabs and is independent of the game save."""

from __future__ import annotations

import datetime as dt
import json
import threading
from pathlib import Path

if __package__:
    from . import hosts, survey
    from .identity import AZURE, GITHUB, HostError
else:
    import hosts
    import survey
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

    def __init__(self, state, readers=None, *, surveyor=None):
        self.state = state
        self.hosts = tuple(hosts.FOLLOWED if readers is None else readers)
        self.surveyor = surveyor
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
                or not isinstance(self.data.get("teammates", []), list)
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
                "teammates": list(self.data.get("teammates", [])),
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

    def _keep(self, host, events, tickets, *, teammates=None, **account):
        """Write a host's new work and its place together, or neither."""
        if host.kind != GITHUB:
            old = self.data.get("accounts", {})
            account = {"accounts": {**old, host.kind: {**self._account(host), **account}}}
        extra = {"teammates": teammates} if teammates is not None else {}
        self._store(events=events, tickets=tickets, **extra, **account)

    def check(self):
        with self.lock:
            if self.running or self.data["paused"]:
                return
            self.running = True
        try:
            projects, tasks, stances = self._realm()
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
                    self._check_host(host, own, tasks, projects, stances)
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
        stances = (
            {
                str(k).strip().lower(): str(v).strip().lower()
                for k, v in (game.get("stances") or {}).items()
                if isinstance(k, str) and isinstance(v, str)
            },
            {
                str(k).strip().lower(): str(v).strip().lower()
                for k, v in ((portfolio.get("portfolio") or {}).get("stances") or {}).items()
                if isinstance(k, str) and isinstance(v, str)
            },
        )
        return projects, tasks, stances

    def _azure_save_state(self) -> tuple[dict[str, str], dict[str, str]]:
        try:
            saved = self.state.load_save()
        except Exception:
            return {}, {}
        game = saved.get("game") if isinstance(saved, dict) else None
        if not isinstance(game, dict):
            return {}, {}
        azure_cfg = game.get("azure") if isinstance(game.get("azure"), dict) else {}
        raw_cities = azure_cfg.get("cities") if isinstance(azure_cfg.get("cities"), dict) else {}
        cities = {
            k.lower(): v
            for k, v in raw_cities.items()
            if isinstance(k, str) and isinstance(v, str) and k and v
        }
        paid: dict[str, str] = {}
        for entry in game.get("history") or []:
            if not isinstance(entry, dict) or entry.get("kind") != "complete":
                continue
            proj = entry.get("project") if isinstance(entry.get("project"), str) else ""
            task_id = entry.get("task")
            if isinstance(task_id, str) and task_id.lower().startswith("ado:"):
                paid.setdefault(task_id.lower(), proj)
            for link_id in entry.get("links") or []:
                if isinstance(link_id, str) and link_id.lower().startswith("ado:"):
                    paid.setdefault(link_id.lower(), proj)
        return cities, paid

    def resolve_pending(self) -> bool:
        """Promote unresolved completions and reconcile journaled cities against saved choices."""
        with self.lock:
            if self.damaged:
                return False
            azure_host = next((h for h in self.hosts if h.kind == AZURE), None)
            if not azure_host:
                return False
            account = dict(self._account(azure_host))
            existing = [
                item
                for item in (account.get("pending") or [])
                if isinstance(item, dict) and isinstance(item.get("id"), str)
            ]
            has_wi_events = any(
                _host_of(e) == AZURE and e.get("kind") == "workitem"
                for e in self.data.get("events", [])
            )
            if not existing and not has_wi_events:
                return False
        portfolio = self.state.inventory_response()
        projects_by_id = {p["id"]: p for p in portfolio.get("projects") or []}
        saved_cities, _ = self._azure_save_state()
        if not saved_cities:
            return False
        with self.lock:
            account = dict(self._account(azure_host))
            pending_map = {
                item["id"].lower(): dict(item)
                for item in (account.get("pending") or [])
                if isinstance(item, dict) and isinstance(item.get("id"), str)
            }
            log = {key(e): e for e in self.data["events"]}
            promoted = _promote_pending(pending_map, log, saved_cities, projects_by_id, AZURE)
            reconciled = _reconcile_saved_cities(log, saved_cities, projects_by_id)
            if not promoted and not reconciled:
                return False
            extra = {}
            if pending_map or existing:
                extra["pending"] = sorted(
                    pending_map.values(), key=lambda x: x.get("at", ""), reverse=True
                )
            self._keep(
                azure_host,
                sorted(log.values(), key=lambda e: e["at"]),
                list(self.data.get("tickets", [])),
                checked=stamp(dt.datetime.now(dt.UTC)),
                **extra,
            )
            return True

    def _shared_project_ids(
        self,
        all_projects: list[dict],
        stances: tuple[dict[str, str], ...],
        github_viewer: str,
        candidate_ids: set[str],
        now_ts: float,
    ) -> set[str]:
        """Resolve non-foreign project IDs matching browser stanceOf rules."""
        if not candidate_ids:
            return set()
        owner = _household(all_projects, github_viewer)
        by_id = {p["id"]: p for p in all_projects if isinstance(p.get("id"), str)}
        need_mine: list[dict] = []
        known_shared: set[str] = set()
        for pid in candidate_ids:
            project = by_id.get(pid)
            if not project or project.get("watchport") or project.get("estate"):
                continue
            override = _configured_stance(project, stances)
            if override:
                if override != "foreign":
                    known_shared.add(pid)
                continue
            if _is_owned(project, owner):
                known_shared.add(pid)
                continue
            need_mine.append(project)
        if not need_mine:
            return known_shared

        cities: dict[str, dict] = {}
        if self.surveyor is not None:
            with self.surveyor.lock:
                cities = dict(self.surveyor.cities)
            missing_ids = [
                p["id"]
                for p in need_mine
                if p.get("path") and p["id"] not in cities
            ]
            if missing_ids:
                cities = self.surveyor.survey(all_projects, ids=missing_ids)["cities"]

        for project in need_mine:
            pid = project["id"]
            mine_at = _mine_timestamp(project, cities.get(pid), self.state.root, self.surveyor is None)
            if mine_at and now_ts - mine_at < _ALLIED_WINDOW_SECS:
                known_shared.add(pid)
        return known_shared

    def _check_host(self, host, projects, tasks, all_projects, stances):
        try:
            errors = self._read(host, projects, tasks, all_projects, stances)
        except HostError as exc:
            errors = [str(exc)]
        except Exception:
            errors = [_FAILED]
        with self.lock:
            self.errors[host.kind] = errors

    def _read(self, host, projects, tasks, all_projects, stances):
        """Bring one host's journal up to date, and say what went wrong."""
        with self.lock:
            if self.data["paused"]:
                return self.errors.get(host.kind, [])
            account = dict(self._account(host))
            known = [e for e in self.data["events"] if _host_of(e) == host.kind]
            existing_teammates = list(self.data.get("teammates", []))
            github_viewer = self.data.get("viewer", "")
        since, viewer = account["since"], account["viewer"]
        held = account.get("held", {})
        existing_pending = [
            item
            for item in (account.get("pending") or [])
            if isinstance(item, dict) and isinstance(item.get("id"), str)
        ]
        pending_by_org: dict[str, set[int]] = {}
        for item in existing_pending:
            low = item["id"].lower()
            if low.startswith("ado:") and "#" in low:
                org_part, num_part = low[4:].split("#", 1)
                if org_part and num_part.isdigit() and int(num_part) > 0:
                    pending_by_org.setdefault(org_part, set()).add(int(num_part))
        ask_projects = []
        for p in projects:
            entry = _from(p, held)
            if host.kind == AZURE and pending_by_org:
                parts = hosts.key_of(entry).lower().split("/")
                org_part = parts[1] if len(parts) >= 2 else ""
                p_nums = sorted(pending_by_org.get(org_part, ()))
                if p_nums:
                    entry = {**entry, "azurePending": p_nums}
            ask_projects.append(entry)
        began = dt.datetime.now(dt.UTC)
        result = host.merged(ask_projects, since)
        who = result.get("viewer")
        found = result["events"]
        found_teammates = result.get("teammates") or []
        if host.kind != GITHUB:
            found = [{**e, "host": host.kind} for e in found]
            found_teammates = [{**e, "host": host.kind} for e in found_teammates]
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
        saved_cities, known_paid = (
            self._azure_save_state() if host.kind == AZURE else ({}, {})
        )
        projects_by_id = {p["id"]: p for p in projects}
        team_project_ids = {
            e["project"]
            for e in [*existing_teammates, *found_teammates]
            if _is_teammate_pr(e)
        }
        resolved_github_viewer = who if host.kind == GITHUB and who else github_viewer
        shared_ids = (
            self._shared_project_ids(
                all_projects,
                stances,
                resolved_github_viewer,
                team_project_ids,
                began.timestamp(),
            )
            if team_project_ids and who and same
            else set()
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
                if e.get("linkOnly"):
                    # Linkage updates on previously observed completions never
                    # earn new rewards; only merge linkedPrs into known items.
                    if k in log:
                        if e.get("linkedPrs"):
                            merged_prs = sorted(
                                {*(log[k].get("linkedPrs") or []), *e["linkedPrs"]}
                            )
                            if merged_prs != log[k].get("linkedPrs"):
                                log[k] = {**log[k], "linkedPrs": merged_prs}
                    elif k in known_paid:
                        log[k] = e
                    continue
                if not e["personal"] and k not in watched:
                    continue
                # A later re-closure may confirm credit, never erase it.
                if (
                    k not in log
                    or (e["personal"] and not log[k]["personal"])
                    or log[k].get("linkOnly")
                ):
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
            pending_map = {item["id"].lower(): dict(item) for item in existing_pending}
            for item in result.get("unresolved") or []:
                if not isinstance(item, dict) or not isinstance(item.get("id"), str):
                    continue
                uid = item["id"].lower()
                if item.get("linkOnly"):
                    prs = list(item.get("linkedPrs") or [])
                    if uid in log:
                        if prs:
                            merged_prs = sorted(
                                {*(log[uid].get("linkedPrs") or []), *prs}
                            )
                            if merged_prs != log[uid].get("linkedPrs"):
                                log[uid] = {**log[uid], "linkedPrs": merged_prs}
                    elif uid in pending_map:
                        if prs:
                            merged_prs = sorted(
                                {*(pending_map[uid].get("linkedPrs") or []), *prs}
                            )
                            pending_map[uid] = {
                                **pending_map[uid],
                                "linkedPrs": merged_prs,
                            }
                    elif uid in known_paid and prs:
                        # Already paid in save.json: keep a linkOnly event for PR
                        # deduplication without ever making it payable or prompting.
                        cands = item.get("candidates") or []
                        chosen = (
                            saved_cities.get(uid)
                            or known_paid.get(uid)
                            or (cands[0] if cands else "")
                        )
                        target = projects_by_id.get(chosen) if chosen else None
                        repo_key = hosts.key_of(target) if target else ""
                        if target and repo_key:
                            log[uid] = {
                                "host": host.kind,
                                "kind": "workitem",
                                "project": chosen,
                                "repo": repo_key,
                                "number": item["number"],
                                "title": item["title"],
                                "url": item["url"],
                                "at": item["at"],
                                "personal": False,
                                "linkOnly": True,
                                "linkedPrs": sorted(set(prs)),
                            }
                    continue
                if uid in log and not log[uid].get("linkOnly"):
                    if item.get("linkedPrs"):
                        merged_prs = sorted(
                            {*(log[uid].get("linkedPrs") or []), *item["linkedPrs"]}
                        )
                        if merged_prs != log[uid].get("linkedPrs"):
                            log[uid] = {**log[uid], "linkedPrs": merged_prs}
                    continue
                if uid in pending_map:
                    prev = pending_map[uid]
                    merged_prs = sorted(
                        {*(prev.get("linkedPrs") or []), *(item.get("linkedPrs") or [])}
                    )
                    is_link_only = bool(prev.get("linkOnly") and item.get("linkOnly"))
                    pending_map[uid] = {
                        **prev,
                        **item,
                        "personal": False
                        if is_link_only
                        else bool(prev.get("personal") or item.get("personal")),
                        **({"linkOnly": True} if is_link_only else {}),
                        **({"linkedPrs": merged_prs} if merged_prs else {}),
                    }
                    if not is_link_only:
                        pending_map[uid].pop("linkOnly", None)
                elif item.get("personal") or uid in watched:
                    pending_map[uid] = dict(item)
            if host.kind == AZURE:
                if pending_map:
                    _promote_pending(pending_map, log, saved_cities, projects_by_id, AZURE)
                if saved_cities:
                    _reconcile_saved_cities(log, saved_cities, projects_by_id)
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
                if not viewer and not found and not pending_map and asked <= set(unread):
                    # An account that could open nothing hasn't earned the
                    # journal. The player may sign in with the right one next.
                    who = ""
            if pending_map or existing_pending:
                places["pending"] = sorted(
                    pending_map.values(), key=lambda x: x.get("at", ""), reverse=True
                )
            # Keep bounded recent teammate merged PRs from shared (non-foreign,
            # non-watchport) projects without any author identity so the desk
            # can offer one when none of the player's own work is waiting.
            team_log = {
                key(e): _compact_teammate(e)
                for e in self.data.get("teammates", [])
                if _is_teammate_pr(e)
                and e.get("project") in shared_ids
                and key(e) not in log
            }
            for e in found_teammates:
                if not _is_teammate_pr(e) or e.get("project") not in shared_ids:
                    continue
                k = key(e)
                if k in log:
                    continue
                team_log[k] = _compact_teammate(e)
            teammates = _bound_teammates(team_log.values())
            self._keep(
                host,
                sorted(log.values(), key=lambda e: e["at"]),
                list(tickets.values()),
                teammates=teammates if (teammates or "teammates" in self.data) else None,
                inspected=sorted(inspected),
                viewer=who,
                checked=stamp(began),
                lastSuccess=account.get("lastSuccess") if errors else stamp(began),
                since=cursor,
                **places,
            )
            return errors


_FAILED = "Activity check failed. Retrying automatically with the previous journal."
_ALLIED_WINDOW_SECS = 90 * 86400
_VALID_STANCES = frozenset({"sovereign", "allied", "foreign"})


def _azure_area(repo_key: str) -> str:
    parts = repo_key.lower().split("/")
    return "/".join(parts[:3]) if len(parts) == 4 and parts[0] == "dev.azure.com" else ""


def _reconcile_saved_cities(
    log: dict[str, dict],
    saved_cities: dict[str, str],
    projects_by_id: dict[str, dict],
) -> bool:
    """Keep journaled Azure work item events aligned with player city overrides."""
    changed = False
    for uid, event in list(log.items()):
        if _host_of(event) != AZURE or event.get("kind") != "workitem":
            continue
        chosen = saved_cities.get(uid)
        if not chosen or chosen == event.get("project"):
            continue
        target = projects_by_id.get(chosen)
        if not target:
            continue
        target_host = target.get("host")
        if not (isinstance(target_host, dict) and target_host.get("kind") == AZURE):
            continue
        target_key = hosts.key_of(target)
        area = _azure_area(str(event.get("repo") or ""))
        if not area or _azure_area(target_key) != area:
            continue
        log[uid] = {**event, "project": chosen, "repo": target_key}
        changed = True
    return changed


def _promote_pending(
    pending_map: dict[str, dict],
    log: dict[str, dict],
    saved_cities: dict[str, str],
    projects_by_id: dict[str, dict],
    host_kind: str,
) -> bool:
    changed = False
    for uid in list(pending_map):
        item = pending_map[uid]
        if uid in log and not log[uid].get("linkOnly"):
            if item.get("linkedPrs"):
                merged_prs = sorted(
                    {*(log[uid].get("linkedPrs") or []), *item["linkedPrs"]}
                )
                if merged_prs != log[uid].get("linkedPrs"):
                    log[uid] = {**log[uid], "linkedPrs": merged_prs}
            del pending_map[uid]
            changed = True
            continue
        chosen = saved_cities.get(uid)
        cands = item.get("candidates") or []
        target = projects_by_id.get(chosen) if chosen and chosen in cands else None
        if not target:
            continue
        target_host = target.get("host")
        if not (isinstance(target_host, dict) and target_host.get("kind") == host_kind):
            continue
        repo_key = hosts.key_of(target)
        if not repo_key:
            continue
        merged_prs = sorted(
            {*(item.get("linkedPrs") or []), *(log.get(uid, {}).get("linkedPrs") or [])}
        )
        is_link_only = bool(item.get("linkOnly"))
        log[uid] = {
            "host": host_kind,
            "kind": "workitem",
            "project": chosen,
            "repo": repo_key,
            "number": item["number"],
            "title": item["title"],
            "url": item["url"],
            "at": item["at"],
            "personal": False if is_link_only else bool(item.get("personal")),
            **({"linkOnly": True} if is_link_only else {}),
            **({"linkedPrs": merged_prs} if merged_prs else {}),
        }
        del pending_map[uid]
        changed = True
    return changed


def _host_of(event):
    # Only GitHub's events are unmarked, as they were before other hosts.
    return event.get("host") or GITHUB


def _household(projects: list[dict], viewer: str) -> str:
    if isinstance(viewer, str) and viewer.strip():
        return viewer.strip().lower()
    counts: dict[str, int] = {}
    for p in projects:
        repo = p.get("repo") or ""
        if isinstance(repo, str) and "/" in repo:
            owner = repo.split("/", 1)[0].strip().lower()
            if owner:
                counts[owner] = counts.get(owner, 0) + 1
    return max(counts.items(), key=lambda item: item[1])[0] if counts else ""


def _configured_stance(project: dict, stances: tuple[dict[str, str], ...]) -> str:
    keys = [
        project.get("id"),
        project.get("repo"),
        (project.get("host") or {}).get("key") if isinstance(project.get("host"), dict) else None,
    ]
    for source in stances:
        for k in keys:
            if isinstance(k, str) and k.strip():
                hit = source.get(k.strip().lower())
                if hit in _VALID_STANCES:
                    return hit
    return ""


def _is_owned(project: dict, owner: str) -> bool:
    if project.get("watchport"):
        return False
    repo = project.get("repo") or ""
    if not isinstance(repo, str) or not repo or not owner:
        return True
    return repo.split("/", 1)[0].strip().lower() == owner


def _mine_timestamp(project: dict, city: dict | None, root: Path, inspect_fallback: bool) -> float:
    if isinstance(city, dict) and isinstance(city.get("mine"), (int, float)):
        return float(city["mine"])
    if isinstance(project.get("mine"), (int, float)):
        return float(project["mine"])
    if inspect_fallback and isinstance(project.get("path"), str) and project["path"]:
        checkout = root / project["path"]
        if checkout.is_dir():
            try:
                found = survey.inspect(checkout)
                mine = found.get("mine")
                if isinstance(mine, (int, float)):
                    return float(mine)
            except (survey.SurveyError, OSError, ValueError):
                return 0.0
    return 0.0


def _is_teammate_pr(event) -> bool:
    return (
        isinstance(event, dict)
        and event.get("kind") == "pr"
        and event.get("personal") is False
        and isinstance(event.get("project"), str)
        and bool(event.get("project"))
        and isinstance(event.get("repo"), str)
        and bool(event.get("repo"))
        and type(event.get("number")) is int
        and event["number"] >= 1
        and isinstance(event.get("at"), str)
    )


def _compact_teammate(event: dict) -> dict:
    """Allowlist compact metadata and strip any author identity."""
    clean = {
        "kind": "pr",
        "project": event["project"],
        "repo": event["repo"],
        "number": event["number"],
        "title": str(event.get("title") or "")[:400],
        "url": str(event.get("url") or ""),
        "at": event["at"],
        "personal": False,
    }
    if event.get("host") and event["host"] != GITHUB:
        clean["host"] = str(event["host"])
    return clean


def _bound_teammates(events, *, per_project: int = 5, total: int = 30) -> list[dict]:
    ordered = sorted(events, key=lambda e: e["at"], reverse=True)
    counts: dict[str, int] = {}
    kept: list[dict] = []
    for e in ordered:
        pid = e["project"]
        if counts.get(pid, 0) >= per_project:
            continue
        counts[pid] = counts.get(pid, 0) + 1
        kept.append(e)
        if len(kept) >= total:
            break
    return sorted(kept, key=lambda e: e["at"])


def key(event):
    host = _host_of(event)
    if host == AZURE and event.get("kind") == "workitem":
        parts = event["repo"].lower().split("/")
        org = parts[1] if len(parts) >= 2 else event["repo"].lower()
        return f"ado:{org}#{event['number']}"
    prefix = "gh" if host == GITHUB else host
    return f"{prefix}:{event['repo'].lower()}#{event['number']}"
