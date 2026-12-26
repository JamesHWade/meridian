"""A disconnected Meridian v1 agent. Exercises start, reply and report rendering."""

import json
import sys
from pathlib import Path

turn = json.loads(sys.stdin.readline())
if turn["version"] != 1:
    raise ValueError("Expected a Meridian v1 turn")
number = int(turn["session"] or 0) + 1
report = (
    f"Turn {number} in {Path.cwd().name}. Received {len(turn['message'])} characters "
    f"for {turn['mode']}. No files changed and no model was contacted."
)
if turn["mode"] == "scout":
    report += "\n\nFinish line\n- [ ] Check the project and message length."
print(json.dumps({"type": "message", "text": report}))
print(json.dumps({"type": "done", "session": str(number)}))
