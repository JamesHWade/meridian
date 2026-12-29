"""Remember each session from the click that starts it until the save has it.

The browser can close or reload while T3 is still answering. T3 has no request
IDs, so this record is what stops a second click from starting a second agent
and what gives a reloaded page the session it missed. It lives in memory and
holds a task, project, thread, mode and times. It keeps no prompts.
"""

from __future__ import annotations

import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field

if __package__:
    from .t3_cli import T3Error, T3Timeout
else:
    from t3_cli import T3Error, T3Timeout


# How long a page load keeps looking for a session that T3 never confirmed.
_DOUBT = 15 * 60
# T3 may still be working on a start that timed out. Give it time to appear.
_PATIENCE = 90
_JOIN = 60

_UNKNOWN = "T3 did not say whether it started."
_EARLY = "T3 may still be starting it. Try again in a minute."
_ABSENT = "T3 shows no session for it yet."

Find = Callable[[float], "str | None"]


def refuse_second(body: dict, game: object) -> None:
    """A task has one session at a time, whichever window asks.

    A window left open since before the task went out still offers to send it,
    so the save has the last word. A build may follow its own scout, and says so
    by naming the scout's session in `replaces`.
    """
    if body.get("action") not in ("start", "dispatch"):
        return
    envoys = game.get("envoys") if isinstance(game, dict) else None
    task = body.get("task")
    envoy = (
        envoys.get(task) if isinstance(envoys, dict) and isinstance(task, str) else None
    )
    if isinstance(envoy, dict) and envoy.get("thread") != body.get("replaces"):
        raise ValueError(
            "This task already has a session. Reload Meridian to open it."
        )


@dataclass
class _Start:
    project: str
    mode: str
    began: float
    find: Find
    backend: str = "t3"
    # When a start last timed out, or 0. It may still be under way in T3.
    slow: float = 0.0
    thread: str = ""
    # T3 never said what happened. Only the player may start this one again.
    unsure: bool = False
    error: str = ""
    ended: float = 0.0
    done: threading.Event = field(default_factory=threading.Event)


def _reply(thread: str, unsure: str = "") -> dict:
    if thread:
        return {"id": thread, "delivery": "started"}
    return {"id": "", "unsure": unsure}


class Starts:
    def __init__(self, clock: Callable[[], float] = time.time) -> None:
        self._clock = clock
        self._lock = threading.Lock()
        self._rows: dict[str, _Start] = {}

    def run(
        self,
        task: object,
        mode: object,
        project: str,
        begin: Callable[[], dict],
        find: Find,
        again: bool = False,
        *,
        backend: str = "t3",
    ) -> dict:
        """Start once. A repeat joins the first start instead of adding another.

        A start with no clear result answers `unsure`. It begins again only when
        `again` says the player asked for that, and never before T3 is searched.
        """
        if not isinstance(task, str) or not task:
            return begin()
        with self._lock:
            row = self._rows.get(task)
            if row and (row.backend != backend or row.project != project):
                if row.thread or row.unsure or not row.done.is_set():
                    raise ValueError(
                        "Check the previous agent before changing destinations."
                    )
                row = None
            joined = bool(row and (row.thread or not row.done.is_set()))
            prior = None if joined else row
            if not joined:
                row = _Start(
                    project,
                    mode if isinstance(mode, str) else "",
                    prior.began if prior else self._clock(),
                    # The brief may have changed since the first try.
                    (lambda since: prior.find(since) or find(since)) if prior else find,
                    backend,
                    prior.slow if prior else 0.0,
                    unsure=bool(prior and prior.unsure),
                )
                self._rows[task] = row
        if joined:
            row.done.wait(_JOIN)
            if row.error and not row.thread:
                raise T3Error(row.error)
            return _reply(row.thread, _UNKNOWN)
        try:
            return self._settle(row, begin, prior is not None, again)
        except T3Error as exc:
            row.error = str(exc)
            raise
        except ValueError:
            # Refused before it reached T3, so there is nothing to look for.
            if prior is None:
                with self._lock:
                    self._rows.pop(task, None)
            raise
        finally:
            row.ended = self._clock()
            row.done.set()

    def _settle(
        self, row: _Start, begin: Callable[[], dict], repeat: bool, again: bool
    ) -> dict:
        doubted = row.unsure
        if repeat:
            try:
                row.thread = row.find(row.began) or ""
            except T3Error:
                # The first try may have worked. If T3 can't say, don't guess.
                row.unsure = True
                return _reply("", _UNKNOWN)
            if row.thread:
                return _reply(row.thread)
            if doubted and not again:
                return _reply("", _UNKNOWN)
            if self._clock() - row.slow < _PATIENCE:
                return _reply("", _EARLY)
        # Nobody knows until T3 answers, not even if this call ends badly.
        row.unsure = True
        try:
            row.thread = begin()["id"]
        except T3Error as exc:
            late = isinstance(exc, T3Timeout)
            row.slow = self._clock() if late else 0.0
            try:
                row.thread = row.find(row.began) or ""
            except T3Error:
                return _reply("", _UNKNOWN)
            if not row.thread and late:
                return _reply("", _UNKNOWN)
            row.unsure = False
            if not row.thread:
                raise
        except ValueError:
            row.unsure = doubted
            raise
        row.unsure = False
        return _reply(row.thread)

    def check(self, task: object, since: object, find: Find) -> dict:
        """Look for a start that nobody confirmed. This never starts anything.

        `since` is the page's own note of the time. It finds the session even
        when Meridian restarted and this record is gone.
        """
        with self._lock:
            row = self._rows.get(task) if isinstance(task, str) else None
        if row and not row.done.is_set():
            return _reply("", _EARLY)
        if row and not row.thread:
            found = row.find(row.began) or find(row.began)
            with self._lock:
                row.thread = row.thread or found or ""
        if row:
            return _reply(row.thread, _ABSENT)
        known = isinstance(since, (int, float)) and since > 0
        return _reply((find(float(since)) or "") if known else "", _ABSENT)

    def pending(self) -> list[str]:
        """Read the board without asking agents to search their conversations."""
        with self._lock:
            return [
                task
                for task, row in self._rows.items()
                if row.thread or row.unsure or not row.done.is_set()
            ]

    def waiting(self) -> list[dict]:
        """Starts the save may not have yet."""
        now = self._clock()
        with self._lock:
            rows = list(self._rows.items())
        result = []
        for task, row in rows:
            settled = row.done.is_set()
            if settled and not row.thread:
                if not row.unsure:
                    continue
                found = None
                if now - row.began < _DOUBT:
                    try:
                        found = row.find(row.began)
                    except (T3Error, ValueError):
                        pass
                with self._lock:
                    # A retry may have replaced this row while T3 was answering.
                    if found and self._rows.get(task) is row:
                        row.thread = found
            result.append(
                {
                    "task": task,
                    "project": row.project,
                    "mode": row.mode,
                    "thread": row.thread,
                    "state": "started"
                    if row.thread
                    else "unsure"
                    if settled
                    else "starting",
                    "age": round(now - row.ended, 1) if settled else 0,
                }
            )
        return result

    def file(self, task: object, thread: object) -> None:
        """The save has this session, so the task may be sent again one day."""
        with self._lock:
            row = self._rows.get(task) if isinstance(task, str) else None
            if row and row.thread and row.thread == thread:
                del self._rows[task]
