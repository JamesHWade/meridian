"""Open every screen of the game in three made-up saves, at every size, and look.

    uvx --with playwright==1.66.1 python screens/look.py

It saves a picture of each screen and a page that shows them side by side, then
lists what a script can notice: text that is cut off, things that overlap or spill
out, controls that are too small, unnamed or show no focus. A script misses most of
what makes a screen look wrong, so open the pictures too.

This is a development tool. The game itself needs none of it. The browser gets the
game's own files, and this script answers every request the game makes, so nothing
reads a project, touches a save or starts an agent.
"""

from __future__ import annotations

import argparse
import atexit
import html
import json
import os
import re
import subprocess
import sys
import tempfile
import threading
import time
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
from contextlib import suppress
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from multiprocessing import get_context
from pathlib import Path

from playwright.sync_api import Error, sync_playwright

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parent / "public"

# Name: width, height and how far the page is zoomed. Zooming to 200% halves the
# room a page has and doubles the size of each dot, so that is what it does here.
SIZES = {
    "320": (320, 640, 1),
    "390": (390, 844, 1),
    "820": (820, 1180, 1),
    "1024": (1024, 768, 1),
    "1280": (1280, 800, 1),
    "1440": (1440, 900, 1),
    "1920": (1920, 1080, 1),
    "short": (1280, 560, 1),
    "zoom": (640, 400, 2),
}

LONG = "the-very-long-lighthouse-keepers-almanac-and-tide-tables"

FINISH = ("toggle", {"week": "gh:player/tidepool#14", "late": f"gh:player/{LONG}#90"})

# Each screen: the button that opens it, what it opens, and what to press after.
# `see` is something further down the page to scroll to.
# `in` names the saves that have it, and `dusk` whether it shows the map.
# `weigh` is where an agent has got to with today's bearing, and `fill` with
# drafted tasks.
# `unseen` is a finished wonder to unveil, and `until` something to wait for.
# `fail` lists what is asked of a server that has stopped ("save!" only when the
# game is saving), and `broken` what a running server answers with an error.
SCREENS = {
    "map": {"in": "new week late named stages follies", "dusk": True},
    "map-skyreach": {"act": "travel", "id": "1", "in": "late stages follies", "dusk": True},
    "map-azure": {"act": "travel", "id": "2", "in": "late stages", "dusk": True},
    "map-paid": {"act": "travel", "id": "2", "in": "paid"},
    "routes": {"act": "routes", "in": "week late", "dusk": True},
    "route-list": {"act": "routes", "press": ["[data-act=route-list]"], "in": "week late"},
    "map-focus": {"act": "focus", "id": {"week": "gh:player/moth#19", "late": f"gh:player/{LONG}#90"}, "press": ["[data-act=mix-menu]"], "in": "week late"},
    "map-focus-news": {"act": "focus", "id": "gh:player/moth#19", "press": ["[data-act=mix-menu]"], "then": ("plan", "gh:player/moth#19"), "in": "week"},
    "routes-focus": {"act": "routes", "then": ("focus", f"gh:player/{LONG}#90"), "in": "late"},
    "wonder-site": {"act": "site", "id": "3", "in": "week", "wait": 300},
    "folly": {"act": "folly", "id": {"follies": "tree"}, "in": "follies"},
    "folly-footing": {"act": "folly", "id": {"follies": "wheel"}, "in": "follies"},
    "folly-site": {"act": "folly-site", "id": {"week": "sundial", "late": "sundial", "paid": "wheel"}, "in": "week late paid", "wait": 300},
    "folly-move": {"act": "folly-move", "id": {"follies": "tree"}, "in": "follies", "wait": 300},
    "folly-full": {"act": "folly-move", "id": {"follies": "tree"}, "then": ("travel", "0"), "in": "follies", "wait": 300},
    "follies": {"act": "build", "id": "follies", "in": "week late follies paid"},
    "wonder-high": {"unseen": "1", "until": ".proclaim", "in": "week late"},
    "wonder-low": {"unseen": "0", "until": ".proclaim", "in": "week"},
    "wonder-focus": {"unseen": "4", "act": "focus", "id": f"gh:player/{LONG}#90", "then": ("travel", "1"), "until": ".proclaim", "in": "late"},
    "explore": {"act": "explore", "in": "week late charted", "dusk": True},
    "athenaeum": {"act": "athenaeum", "in": "week late stages", "dusk": True},
    "routes-news": {"act": "routes", "then": FINISH, "in": "week late"},
    "explore-news": {"act": "explore", "then": FINISH, "in": "week late"},
    "athenaeum-news": {"act": "athenaeum", "then": FINISH, "in": "week late"},
    "foreign": {"act": "foreign", "in": "week late", "dusk": True},
    "square": {"act": "town", "id": {"new": "tidepool", "week": "tidepool", "late": LONG}},
    "square-ruined": {"act": "town", "id": "kite", "in": "late", "dusk": True},
    "square-board": {"act": "town", "id": {"week": "tidepool", "late": LONG}, "press": ["[data-town=board]"], "in": "week late"},
    "square-news": {"act": "town", "id": {"week": "tidepool", "late": LONG}, "then": FINISH, "in": "week late"},
    "square-board-news": {"act": "town", "id": "tidepool", "press": ["[data-town=board]"], "then": ("toggle", "gh:player/tidepool#14"), "in": "week"},
    "square-craft": {"act": "town", "id": {"week": "tidepool", "late": LONG}, "press": ["[data-town=craft]"], "in": "week late"},
    "square-mood": {"act": "town", "id": {"week": "tidepool", "late": LONG}, "press": ["[data-town=mood]"], "in": "week late"},
    "square-history": {"act": "town", "id": {"week": "tidepool", "late": LONG}, "press": ["[data-town=scrapbook]"], "in": "week late"},
    "square-focus": {"act": "town", "id": {"week": "tidepool", "late": LONG}, "press": ["[data-town=sanctuary]"], "in": "week late"},
    "city": {"act": "city", "id": {"new": "tidepool", "week": "tidepool", "late": LONG, "named": LONG}, "in": "new week late named"},
    "city-districts": {"act": "city", "id": "acorn", "in": "stages"},
    "square-districts": {"act": "town", "id": "acorn", "in": "stages", "dusk": True, "wait": 400},
    "projects": {"act": "projects"},
    "projects-none": {"act": "projects", "type": ("#search", "zzz"), "in": "week"},
    "choose-city": {"act": "choose", "id": "2", "in": "new late"},
    "tasks": {"act": "tasks"},
    "tasks-none": {"act": "tasks", "type": ("#search", "zzz"), "in": "week"},
    "tasks-across": {"act": "tasks", "press": [".portfolio summary"], "in": "late"},
    "pick": {"act": "pick", "in": "week late"},
    "task": {"act": "task", "id": {"new": "gh:player/tidepool#3", "week": "gh:player/tidepool#15", "late": f"gh:player/{LONG}#90"}},
    "task-unsaid": {"act": "task", "id": "gh:player/tidepool#24", "in": "week"},
    "task-left": {"act": "task", "id": "gh:player/moth#19", "in": "week"},
    "task-scouted": {"act": "task", "id": "gh:player/acorn#25", "in": "scouted"},
    # Its scout was detached in Sessions, and the list it brought back is still here.
    "task-detached": {"act": "envoy", "id": "gh:player/tidepool#24", "press": ["[data-session=aside]"], "then": ("task", "gh:player/tidepool#24"), "until": ".leftPanel [data-tick]", "in": "scouted"},
    "errand": {"act": "task", "id": "errand:birdsong/unsent", "in": "week"},
    "siege": {"act": "task", "id": "errand:quartz/cve", "in": "late"},
    "siege-lookout": {"act": "lookout", "id": "errand:quartz/cve", "then": ("city", "quartz"), "in": "late"},
    "task-edit": {"act": "edit", "id": {"week": "gh:player/tidepool#14", "late": f"gh:player/{LONG}#90"}, "in": "week late"},
    "task-new": {"act": "new"},
    "project-new": {"act": "new-project"},
    "campaigns": {"act": "campaigns", "in": "week late"},
    "campaign": {"act": "campaign", "id": "gh:player/foxglove#40", "in": "late"},
    "campaign-story": {"act": "campaign", "id": "gh:player/birdsong#51", "in": "late"},
    "leagues": {"act": "leagues", "in": "week late"},
    "sessions": {"act": "sessions", "wait": 250},
    "envoy": {"act": "envoy", "id": {"week": "gh:player/moth#17", "late": "gh:player/kite#37"}, "in": "week late", "wait": 250},
    "dispatch": {"act": "dispatch", "id": {"week": "gh:player/moth#19", "late": f"gh:player/{LONG}#90"}, "in": "week late", "wait": 250},
    "cleanup": {"act": "cleanup", "id": "tidepool", "in": "week", "wait": 250},
    "roadmap": {"act": "roadmap", "id": "tidepool", "in": "week", "wait": 250},
    "morning": {"act": "morning", "wait": 350},
    "morning-scouted": {"act": "morning", "in": "scouted", "wait": 350},
    "desk": {"act": "desk", "wait": 250},
    "desk-left": {"act": "desk", "id": "gh:player/tidepool#24", "in": "scouted", "wait": 250},
    "desk-nothing": {"act": "desk", "id": "gh:player/saltmarsh#22", "in": "scouted", "wait": 250},
    # The last thing left to the player, and the follow-up when it isn't right.
    "desk-back": {"act": "desk", "id": "gh:player/tidepool#24", "in": "returned", "wait": 250},
    "desk-back-all": {"act": "desk", "id": "gh:player/tidepool#24", "press": ["[data-key='/report']", "[data-desk=file]"], "in": "returned", "wait": 250},
    "desk-back-off": {"act": "desk", "id": "gh:player/tidepool#24", "press": ["[data-desk=back]", "[data-desk=start]", "[data-desk=message]"], "in": "returned", "wait": 250},
    "desk-back-failed": {"act": "desk", "id": "gh:player/moth#19", "in": "returned", "wait": 250},
    "desk-back-errand": {"act": "desk", "id": "errand:birdsong/unsent", "in": "returned", "wait": 250},
    "desk-back-local": {"act": "desk", "id": "gh:player/saltmarsh#22", "in": "returned", "wait": 250},
    "desk-back-stopped": {"act": "desk", "id": "gh:player/foxglove#20", "in": "returned", "wait": 250},
    "desk-back-unread": {"act": "desk", "id": "gh:player/tidepool#24", "fail": ["review", "sessions"], "in": "returned", "wait": 250},
    "desk-check": {"act": "desk", "id": "check:gh:player/tidepool#14", "in": "week", "wait": 250},
    "desk-check-off": {"act": "desk", "id": "check:gh:player/tidepool#14", "press": ["[data-desk=off]"], "in": "week", "wait": 250},
    "desk-check-made": {"act": "desk", "id": "check:gh:player/tidepool#14", "press": ["[data-desk=done]", "[data-desk=verdict-accept]", "[data-desk=verdict-problem]", "[data-desk=save-followup]"], "in": "week", "wait": 250},
    "desk-merged": {"act": "desk", "id": {"week": "batch:github:player/tidepool#2101", "late": f"batch:github:player/{LONG}#3100"}, "in": "week late", "wait": 250},
    "desk-merged-off": {"act": "desk", "id": "batch:github:player/tidepool#2101", "press": ["[data-desk=verdict-problem]"], "in": "week", "wait": 250},
    "desk-third": {"act": "desk", "id": "batch:github:player/tidepool#2101", "press": ["[data-desk=verdict-accept]", "[data-desk=verdict-accept]"], "see": "[data-desk=verdict-accept]", "in": "week", "wait": 250},
    "desk-made": {"act": "desk", "id": "batch:github:player/tidepool#2101", "press": ["[data-desk=verdict-accept]", "[data-desk=verdict-accept]", "[data-desk=verdict-accept]"], "in": "week", "wait": 250},
    "report": {"act": "report", "in": "week late"},
    "council": {"act": "council", "in": "week late"},
    "day": {"act": "day", "in": "week late"},
    "bearing": {"act": "day", "in": "bearing", "dusk": True, "wait": 250},
    "bearing-why": {"act": "day", "press": ["[data-act=bearing-why]", ".whys summary"], "in": "bearing"},
    "map-bearing": {"act": "day", "press": ["[data-act=bearing-plan]"], "then": ("close", ""), "in": "bearing"},
    "bearing-planned": {"act": "day", "press": ["[data-act=bearing-plan]"], "in": "bearing"},
    "bearing-together": {"act": "day", "press": ["[data-act=bearing-why]", "[data-act=bearing-together]"], "in": "agreed"},
    "bearing-new": {"act": "day", "in": "agreed"},
    "bearing-first": {"act": "day", "weigh": "none", "in": "bearing"},
    "bearing-weighing": {"act": "day", "weigh": "weighing", "in": "bearing"},
    "bearing-failed": {"act": "bearing", "weigh": "failed", "in": "bearing late"},
    "bearing-page": {"act": "bearing", "in": "bearing", "wait": 250},
    "weigh": {"act": "weigh", "in": "bearing week", "wait": 150},
    "weigh-list": {"act": "weigh", "press": [".weigh [data-fold=out] > summary", ".weigh .leaveOut summary"], "in": "bearing"},
    "weigh-sent": {"act": "weigh", "press": [".weigh [data-fold=sent] > summary"], "in": "bearing"},
    "weigh-new": {"act": "day", "press": ["[data-act=bearing-new]", ".weigh [data-fold=sent] > summary"], "in": "agreed"},
    "settings-bearing": {"act": "settings", "id": "agents", "press": ["#bearingOptions summary"], "in": "bearing"},
    "city-thin": {"act": "city", "id": "lanternfish", "see": "[data-act=draft-tasks]", "in": "thin"},
    "day-thin": {"act": "day", "see": "#thin p", "in": "thin", "wait": 250},
    "day-drafted": {"act": "day", "see": "#thin p", "fill": "ready", "in": "thin", "wait": 250},
    "fill-ask": {"act": "draft-tasks", "id": {"late": LONG}, "in": "late", "wait": 150},
    "fill-unread": {"act": "draft-tasks", "id": "brook", "in": "late", "wait": 150},
    "fill-start": {"act": "draft-tasks", "id": "lanternfish", "in": "thin", "wait": 150},
    "fill-reading": {"act": "draft-tasks", "id": "lanternfish", "fill": "reading", "in": "thin", "wait": 150},
    "fill-drafts": {"act": "draft-tasks", "id": "lanternfish", "fill": "ready", "in": "thin", "wait": 150},
    "fill-edit": {"act": "draft-tasks", "id": "lanternfish", "fill": "ready", "press": ["[data-act=fill-edit][data-id=d2]"], "in": "thin", "wait": 150},
    "fill-decided": {"act": "draft-tasks", "id": "lanternfish", "fill": "decided", "in": "thin", "wait": 150},
    "fill-question": {"act": "draft-tasks", "id": "lanternfish", "fill": "question", "in": "thin", "wait": 150},
    "fill-nothing": {"act": "draft-tasks", "id": "lanternfish", "fill": "nothing", "in": "thin", "wait": 150},
    "fill-failed": {"act": "draft-tasks", "id": "lanternfish", "fill": "failed", "in": "thin", "wait": 150},
    "task-drafted": {"act": "task", "id": "task:d7", "in": "thin"},
    "finish": {"act": "toggle", "id": "task:d7", "in": "thin"},
    "finish-none": {"act": "toggle", "id": "task:d8", "in": "thin"},
    "finish-many": {"act": "toggle", "id": "task:d9", "press": [".whichPull summary"], "see": ".whichPull summary", "in": "thin"},
    "settings-drafts": {"act": "settings", "id": "agents", "see": "[data-act=fill-forget]", "in": "thin"},
    "review": {"act": "review"},
    "chronicle": {"act": "chronicle"},
    "wonders": {"act": "build"},
    "age": {"act": "age", "in": "late"},
    "breakthroughs": {"act": "breakthroughs"},
    "breakthrough-story": {"act": "breakthrough-story", "id": {"week": "paper", "late": "closed-loop-recycling"}, "in": "week late"},
    "settings": {"act": "settings"},
    "settings-projects": {"act": "settings", "id": "projects", "in": "week late"},
    "settings-checks": {"act": "settings", "id": "refresh", "in": "week late"},
    "settings-agents": {"act": "settings", "id": "agents", "in": "late"},
    "settings-saves": {"act": "settings", "id": "saves", "in": "late"},
    "guide": {"act": "guide"},
    "regions": {"act": "regions", "in": "week late"},
    "layout": {"act": "layout", "in": "late"},
    "pin": {"act": "pin", "id": "driftwood", "in": "late"},
    "edit-plan": {"act": "edit-plan", "in": "week late"},
    "compare": {"act": "compare", "in": "week"},
    "chart": {"act": "chart", "in": "week late"},
    "island": {"act": "island", "id": "1", "in": "week late"},
    "bottle": {"act": "bottle", "in": "week late"},
    "growth": {"act": "growth", "in": "week late"},
    "estate": {"act": "estate", "id": "athenaeum:reading", "in": "late named"},
    "estates": {"act": "estates", "in": "late"},
    "athenaeum-named": {"act": "athenaeum", "in": "named", "dusk": True},
    "vaults": {"act": "connections", "id": "vault", "in": "late", "wait": 150},
    "watchports": {"act": "connections", "id": "watchport", "in": "late", "wait": 150},
    "advisor": {"act": "advisor", "id": "next", "in": "late", "wait": 150},
    "opening": {"hash": "#prologue", "in": "new", "wait": 900},
    "loading": {"hold": True, "in": "new"},
    "start-failed": {"broken": ["inventory", "save"], "in": "new"},
    "introduction": {"act": "toggle", "id": "gh:player/moth#1", "in": "new", "wait": 1200},
    "map-report-read": {"act": "report", "then": ("close", ""), "in": "week late"},
    "map-offline": {"fail": ["activity", "signals", "correspondents", "survey"], "in": "week"},
    "sessions-offline": {"act": "sessions", "fail": ["sessions"], "in": "week", "wait": 250},
    "morning-offline": {"act": "morning", "fail": ["sessions"], "in": "week", "wait": 350},
    "desk-offline": {"act": "desk", "id": "batch:github:player/tidepool#2101", "fail": ["review"], "in": "week", "wait": 250},
    "vaults-offline": {"act": "connections", "id": "vault", "fail": ["connections"], "in": "week", "wait": 150},
    "save-failed": {"act": {"new": "toggle", "week": "plan"}, "id": {"new": "gh:player/moth#1", "week": "gh:player/moth#19"}, "fail": ["save!"], "in": "new week", "wait": 900},
}

FILES = [
    ("public/almanac/tide-tables-for-the-whole-coast.mjs", "first", ["Saved data", "Deletes more than it adds"], 48, 12),
    ("public/almanac/moon.mjs", "then", [], 9, 0),
    ("almanac.test.mjs", "test", [], 61, 3),
    ("package-lock.json", "lock", [], 220, 180),
]


class Files(SimpleHTTPRequestHandler):
    """The game's own files, and nothing else. The art may stay in the browser."""

    def log_message(self, *_):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "max-age=600")
        super().end_headers()


class Server(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, *_):
        pass  # A page that closes early hangs up on its pictures.


def answer(save: dict, path: str, body: dict | None, weigh: str = "", fill: str = "") -> tuple[int, dict]:
    """What the server would say, from the made-up save alone."""
    action = (body or {}).get("action", "")
    if path == "save":
        return 200, {"version": 2} if body else {"version": 1, "game": save["game"]}
    if path in {"inventory", "refresh"}:
        return 200, save["inventory"]
    if path in {"survey", "signals", "activity", "correspondents"}:
        return 200, save[path]
    if path == "story-packs":
        return 200, {"packs": [], "problems": [], "folder": ".private/story-packs"}
    if path == "themes":
        return 200, {"opus": False}
    if path == "advisor":
        if action == "backends":
            return 200, {"backends": save["passes"], "lenses": []}
        return 502, {"error": "The advisor didn’t answer."}
    if path == "daily-agent":
        return 200, {"backends": save["passes"]}
    if path == "bearing":
        if action == "agents":
            return 200, {"agents": [{"id": id, "name": id, "alone": id == "opus", "state": "ready", "setup": {}} for id in ("opus", "astra")]}
        kept = save.get("bearing") or {"state": "idle", "day": "", "agent": "", "seconds": 0, "error": "", "automatic": True, "days": []}
        if not weigh:
            return 200, kept
        today = save["today"]
        past = [d for d in kept["days"] if d["day"] != today]
        problem = "Claude Opus took more than 3 minutes, so it was stopped."
        return 200, {**kept, "days": past, **({} if weigh == "none" else {"state": weigh, "day": today, "agent": "opus", "error": problem if weigh == "failed" else ""})}
    if path == "task-drafts":
        return 200, {"runs": [save["fills"][fill]] if fill else []}
    if path == "drafts":
        return 200, {"drafts": [], "left": 5, "backends": save["passes"]}
    if path == "connections":
        vault = (body or {}).get("source") == "vault"
        connected = [{"name": "Notebook", "key": "a", "custom": False}] if vault else [
            {"name": p["name"], "key": p["repo"], "custom": False} for p in save["inventory"]["portfolio"]["watchports"]
        ]
        return 200, {"connected": connected, "choices": [{"key": "b", "name": "Kitchen notes"}] if vault else [], "local": True}
    if path == "review" and (facts := save.get("facts", {}).get((body or {}).get("thread"))):
        return 200, facts
    if path == "review":
        return 200, {
            "source": "batch", "host": {"kind": "github", "name": "GitHub"}, "linked": [],
            "pulls": [
                {"number": n, "url": f"https://github.com/player/almanac/pull/{n}", "title": "Read the tide once an hour", "body": "Closes the gap between readings.",
                 "state": "merged", "added": 12, "deleted": 4, "changed": 2, "at": "2026-03-18T09:20:00Z", "read": True}
                for n in (body or {}).get("pulls", [])
            ],
            "checks": {"state": "failed", "failed": [{"name": "Lint every page of the almanac", "url": "https://github.com/player/almanac/actions"}],
                       "running": [], "counts": {"failed": 1, "running": 0, "passed": 6, "skipped": 1}},
            "files": [
                {"path": p, "group": g, "reasons": r, "added": a, "deleted": d, "anchor": "",
                 "patch": "@@ -1,3 +1,4 @@\n const tide = read()\n-light(tide)\n+const height = tide.at('noon')\n+light(height, { until: 'the very last boat has come home and the harbor is quiet again' })\n"}
                for p, g, r, a, d in FILES
            ],
            "added": sum(f[3] for f in FILES), "deleted": sum(f[4] for f in FILES), "changed": len(FILES),
            "notes": [], "problems": {},
        }
    if path == "sessions":
        threads = save["threads"]
        if action == "backends":
            return 200, {"backends": save["agents"], "warning": ""}
        if action in {"status", "launch"}:
            ids = [p["id"] for p in save["inventory"]["projects"]]
            return 200, {"state": "ready", "linked": ids, "defaults": ids[:2], "models": {"codex": ["made-up-model"], "claudeAgent": ["another-made-up-model"]},
                         "names": {"made-up-model": "Made-up model"}, "efforts": {"codex": {"": ["low", "medium", "high"]}}, "environment": "made-up", "url": "http://127.0.0.1:9"}
        if action == "states":
            return 200, {"threads": {t["id"]: t for t in threads}}
        if action == "list":
            return 200, {"threads": threads}
        if action == "show":
            said = [{"role": "user", "text": "Keep the lamp lit through the storm."}, {"role": "assistant", "text": "The lamp now relights itself. Should it also ring the bell?"}]
            chosen = next((t for t in threads if t["id"] == body.get("thread")), threads[0] if threads else None)
            if report := save.get("reports", {}).get(body.get("thread")):
                said = [{"role": "user", "text": "Find out what is left of this task."}, {"role": "assistant", "text": report}]
            return 200, {"thread": chosen, "threads": threads, "messages": said, "error": save.get("troubles", {}).get(body.get("thread"), "")}
        return 200, {"tasks": [], "groups": [], "skills": [{"name": "keep-it-short", "description": "Write short, plain sentences."}], "starts": []}
    return 404, {"error": "Not found."}


class Visit:
    """One browser window: a save, a size, and daylight or dusk."""

    def __init__(self, name, save, size, options):
        self.name, self.save, self.size, self.options = name, save, size, options
        self.fail, self.broken, self.hold, self.fresh = [], [], False, True
        self.asked, self.unseen, self.weigh, self.fill = 0.0, None, "", ""
        self.noise: list[str] = []
        self.held: list = []  # What a page that is still loading has asked for.
        width, height, zoom = SIZES[size]
        self.context = desk["browser"].new_context(
            viewport={"width": width, "height": height}, device_scale_factor=zoom, timezone_id="UTC", locale="en-US",
            reduced_motion="no-preference" if options.motion else "reduce", has_touch=width < 700,
        )
        self.context.set_default_timeout(8000)
        self.context.add_init_script(
            "if (location.host) { localStorage.setItem('meridian.prologue.1', '1');"
            "localStorage.setItem('meridian.hello.1', '2026-03-18') }"
        )
        self.context.route("**/api/**", self.route)
        self.page = self.context.new_page()
        self.page.clock.set_fixed_time(options.now)
        self.page.on("pageerror", lambda e: self.noise.append((e.stack or str(e)).replace(desk["origin"], "").replace("\n   ", "")[:200]))
        self.page.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and self.noise.append(m.text))

    def route(self, route):
        self.asked = time.monotonic()
        path = route.request.url.split("/api/")[1].split("?")[0]
        if self.hold:
            return self.held.append(route)
        body = route.request.post_data_json if route.request.method == "POST" else None
        if path in self.fail or (body and path + "!" in self.fail):
            return route.abort("connectionrefused")
        if path in self.broken:
            return route.fulfill(status=500, body="Internal Server Error")
        status, reply = answer(self.save, path, body, self.weigh, self.fill)
        if self.unseen and "game" in reply:
            reply["game"] = {**reply["game"], "shown": {self.unseen: 0}}
        route.fulfill(status=status, json=reply)

    def load(self, screen):
        self.fail, self.broken, self.hold = screen.get("fail", []), screen.get("broken", []), screen.get("hold", False)
        self.unseen, self.weigh, self.fill = screen.get("unseen"), screen.get("weigh", ""), screen.get("fill", "")
        # A new address without a new page would keep the last screen's state.
        self.page.goto("about:blank")
        self.page.goto(desk["origin"] + "/" + screen.get("hash", ""), wait_until="commit" if self.hold else "load")
        if not self.hold and "inventory" not in self.broken:
            self.page.wait_for_selector("#hud [data-key], #prologue", state="attached")
        # News and the unveiling of a wonder come up to 200 ms after the map.
        self.rest(screen.get("wait", 320))

    def rest(self, ms):
        """Wait until the page has settled and has had every answer it asked for."""
        # The page's own clock counts, so a busy computer can't cut this short.
        self.page.evaluate("(ms) => new Promise((done) => setTimeout(done, ms))", ms)
        while not self.hold and time.monotonic() - self.asked < 0.12:
            self.page.wait_for_timeout(40)

    def press(self, act, target=""):
        """Press a button by what it does and to which. Either may differ by save."""
        act, target = (v[self.name.split("-")[0]] if isinstance(v, dict) else v for v in (act, target))
        self.page.evaluate(
            """([act, id]) => {
              const b = document.createElement('button')
              b.dataset.act = act; b.dataset.id = id; b.hidden = true
              document.body.append(b); b.click(); b.remove()
            }""",
            [act, target],
        )

    def show(self, key):
        screen = SCREENS[key]
        # Most screens can follow another. Those that change the map or the
        # server's answers get a page of their own, and so does the next one.
        alone = screen.get("dusk") or not {"act", "id", "in", "wait"} >= set(screen)
        if alone or self.fresh:
            self.load(screen)
        else:
            self.press("world")
        self.fresh = alone
        if "act" in screen:
            self.press(screen["act"], screen.get("id", ""))
            self.rest(screen.get("wait", 60))
        if "type" in screen:
            self.page.fill(*screen["type"])
        for selector in screen.get("press", []):
            self.page.click(selector)
        if "then" in screen:
            self.press(*screen["then"])
        if "until" in screen:
            self.page.wait_for_selector(screen["until"])
        if "see" in screen:
            self.page.locator(screen["see"]).first.evaluate("(el) => el.scrollIntoView({ block: 'center' })")
        if self.options.motion:
            self.page.wait_for_timeout(600)  # Let what fades finish fading.
        self.page.evaluate("document.fonts.ready")
        self.page.wait_for_selector(".townLoading", state="detached")
        self.page.wait_for_function("[...document.images].every((i) => i.complete || i.loading === 'lazy')")
        self.page.evaluate("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))")

    def snap(self, key, extra=""):
        file = f"{key}--{self.name}--{self.size}{extra}.jpg"
        self.page.screenshot(path=Path(self.options.out) / file, type="jpeg", quality=82)
        return key, self.name, self.size, file


# What one process keeps between windows: its browser, files and saves.
desk: dict = {}


def begin(public, made):
    server = Server(("127.0.0.1", 0), partial(Files, directory=str(public)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    player = sync_playwright().start()
    atexit.register(player.stop)
    desk.update(origin=f"http://127.0.0.1:{server.server_port}", browser=player.chromium.launch(), saves=json.loads(made), checks=(HERE / "look.js").read_text())


def tab_through(page, most=90):
    """Walk the page with the Tab key and report controls that don't show focus."""
    found = []
    page.wait_for_timeout(300)  # A wonder being unveiled takes the camera first.
    for _ in range(most):
        page.keyboard.press("Tab")
        seen = page.evaluate("lookFocus()")
        if seen == "again":
            break
        if seen:
            found.append(seen)
    return found


def work(save, size, keys, options):
    """Open a few screens in one window. Returns what was found and the pictures."""
    findings, shots = [], []
    visit = Visit(save, desk["saves"][save], size, options)
    width, height, _ = SIZES[size]
    for key in keys:
        visit.noise.clear()
        try:
            visit.show(key)
            visit.page.evaluate(desk["checks"])
            findings += [(key, save, size, *what) for what in visit.page.evaluate("look()")]
            shots.append(visit.snap(key))
            tall = visit.page.evaluate("lookHeight()") if options.long else 0
            if tall:
                visit.page.set_viewport_size({"width": width, "height": min(tall, 5000)})
                shots.append(visit.snap(key, "--long"))
                visit.page.set_viewport_size({"width": width, "height": height})
            if options.focus:
                findings += [(key, save, size, "no focus", what) for what in tab_through(visit.page)]
        except Error as problem:
            findings.append((key, save, size, "did not open", str(problem).splitlines()[0]))
            visit.fresh = True
        if not SCREENS[key].get("broken"):
            findings += [(key, save, size, "error", text) for text in visit.noise]
    for route in visit.held:
        with suppress(Error):
            route.abort()
    visit.context.close()
    return findings, shots


def main(options):
    made = subprocess.run(["node", HERE / "saves.mjs"], check=True, capture_output=True, text=True, env={**os.environ, "TZ": "UTC"}).stdout
    options.now = json.loads(made)["now"] / 1000  # Playwright counts in seconds.
    made = json.dumps(json.loads(made)["saves"])
    Path(options.out).mkdir(parents=True, exist_ok=True)
    jobs = defaultdict(list)
    for key, screen in SCREENS.items():
        if options.only and not any(re.fullmatch(p, key) for p in options.only):
            continue
        for save in screen.get("in", "new week late").split():
            for name in [save, save + "-dusk"] if screen.get("dusk") and save != "new" else [save]:
                if not options.saves or name in options.saves:
                    for size in options.sizes:
                        jobs[(name, size)].append(key)
    # A window opens a dozen screens, so no process is left with a long queue.
    parts = [(*where, keys[n : n + 12]) for where, keys in jobs.items() for n in range(0, len(keys), 12)]
    findings, shots = [], []
    with ProcessPoolExecutor(options.workers, get_context("spawn"), begin, (options.public, made)) as pool:
        for found, taken in pool.map(work, *zip(*sorted(parts, key=lambda p: -len(p[2]))), [options] * len(parts)):
            findings += found
            shots += taken
    report(Path(options.out), findings, shots)
    return findings, shots


def report(out, findings, shots):
    """Group the same finding across sizes, so each is read once."""
    groups = defaultdict(list)
    for key, save, size, kind, what in findings:
        groups[(kind, key, what)].append(f"{save} {size}")
    lines = [f"{kind:12} {key:20} {what}  [{', '.join(where[:6])}{' +' + str(len(where) - 6) if len(where) > 6 else ''}]"
             for (kind, key, what), where in sorted(groups.items())]
    (out / "findings.txt").write_text("\n".join(lines) + "\n")
    rows = defaultdict(list)
    for key, save, size, file in sorted(shots, key=lambda s: (list(SCREENS).index(s[0]), s[1], list(SIZES).index(s[2]), s[3])):
        rows[(key, save)].append((size, file))
    body = "".join(
        f"<h2>{key} · {save}</h2><div>" + "".join(f'<a href="{html.escape(f)}"><img loading="lazy" src="{html.escape(f)}"><br>{size}</a>' for size, f in files) + "</div>"
        for (key, save), files in rows.items()
    )
    (out / "index.html").write_text(
        "<!doctype html><meta charset=utf-8><title>Every screen</title><style>body{background:#101e2a;color:#eee;font:14px system-ui}"
        "div{display:flex;gap:12px;overflow:auto;align-items:end}img{height:360px}a{color:inherit;text-align:center}</style>"
        f"<h1>{len(shots)} pictures, {len(groups)} findings</h1><pre>{html.escape(chr(10).join(lines))}</pre>{body}"
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("only", nargs="*", help="screens to open, as names or patterns. All of them if left out")
    parser.add_argument("--sizes", type=lambda v: v.split(","), default=list(SIZES), help="some of " + ",".join(SIZES))
    parser.add_argument("--saves", type=lambda v: v.split(","), help="new, week, late, named, stages, charted, follies, paid, bearing, agreed, thin. Add -dusk to any but new for the evening")
    parser.add_argument("--out", default=os.path.join(tempfile.gettempdir(), "meridian-screens"))
    parser.add_argument("--long", action="store_true", help="also save each page at its full height")
    parser.add_argument("--focus", action="store_true", help="also walk through each screen with the Tab key")
    parser.add_argument("--motion", action="store_true", help="leave animations on")
    parser.add_argument("--public", default=PUBLIC, help="another copy of public/ to look at, such as an older one")
    parser.add_argument("--workers", type=int, default=max(2, (os.cpu_count() or 4) * 2 // 3), help="browsers to run at once")
    options = parser.parse_args()
    began = time.monotonic()
    found, taken = main(options)
    print((Path(options.out) / "findings.txt").read_text(), end="")
    print(f"{len(taken)} pictures in {options.out}, {time.monotonic() - began:.0f} seconds. Open index.html there.")
    sys.exit(1 if found else 0)
