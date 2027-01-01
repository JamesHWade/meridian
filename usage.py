"""Optional local usage log. Never pass a game, request headers or errors here."""

import json
import os
import re
import stat
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


FIELDS = {"at", "event", "visit", "device", "page", "what", "ms"}


class Usage:
    def __init__(self, folder: Path):
        self.folder = folder
        self.zone = ZoneInfo("America/Detroit")
        # The client and receiver agree on literal codes. A plausible looking
        # slug could still be a private project name.
        codes = json.loads((Path(__file__).parent / "public/usage.json").read_bytes())
        self.pages = set(codes["pages"].values())
        actions = codes["actions"]
        self.allowed = {
            "open": {None}, "view": {None}, "close": {None},
            "lead": {actions[key] for key in codes["leads"]},
            "tap": set(actions.values()) | {"lead:" + key for key in codes["leads"]},
            "failed": set(codes["failures"]),
        }

    def valid(self, item):
        if not isinstance(item, dict) or item.keys() - FIELDS:
            return False
        if any(not isinstance(item[k], str) for k in item.keys() - {"ms"}):
            return False
        return (
            re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z", item.get("at", ""))
            and item.get("what") in self.allowed.get(item.get("event"), ())
            and ("visit" not in item or re.fullmatch("[0-9a-f]{8}", item["visit"]))
            and ("device" not in item or item["device"] in ("computer", "phone", "watch"))
            and ("page" not in item or item["page"] in self.pages)
            and ("ms" not in item or type(item["ms"]) is int and 0 <= item["ms"] <= 86_400_000)
        )

    def record(self, body):
        """Reject the whole batch before opening a file. Never hold the save lock."""
        events = body.get("events")
        if body.keys() != {"events"} or not isinstance(events, list) or not 1 <= len(events) <= 50:
            return False
        months = {}
        for item in events:
            if not self.valid(item):
                return False
            try:
                month = datetime.fromisoformat(item["at"]).astimezone(self.zone).isoformat()[:7]
            except (ValueError, OverflowError):
                return False
            line = json.dumps({"app": "meridian", **item}, separators=(",", ":")) + "\n"
            months.setdefault(month, []).append(line)
        try:
            self.folder.mkdir(mode=0o700, parents=True, exist_ok=True)
            # Never change permissions on an existing directory chosen by mistake.
            if self.folder.is_symlink() or self.folder.stat().st_mode & 0o077:
                return True
            for month, lines in months.items():
                path = self.folder / f"meridian-{month}.jsonl"
                flags = os.O_WRONLY | os.O_APPEND | os.O_CREAT | os.O_NOFOLLOW | os.O_NONBLOCK
                fd = os.open(path, flags, 0o600)
                try:
                    info = os.fstat(fd)
                    if stat.S_ISREG(info.st_mode) and not info.st_mode & 0o077 and info.st_nlink == 1:
                        os.write(fd, "".join(lines).encode())
                finally:
                    os.close(fd)
        except OSError:
            pass  # A failed write loses just this batch. Never retry on a game request.
        return True


def configured(folder, public):
    if not folder or os.name != "posix":
        return None
    try:
        path = Path(folder).expanduser()
        if path.is_absolute() and not path.resolve().is_relative_to(public):
            return Usage(path)
    except (OSError, ValueError, RuntimeError, ZoneInfoNotFoundError):
        pass
    return None
