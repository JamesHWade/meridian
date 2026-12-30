"""Reference Meridian v1 wrapper for an in-house coding CLI.

Demonstrates how to connect an internal tool via ~/.config/meridian/agents.json:
- Reads one Meridian v1 JSON turn from stdin (never passes briefs in argv).
- Enforces read-only mode on scouts/reviews, or refuses honestly if unsupported.
- Checks auth and executable availability up front with plain-language errors.
- Carries a non-secret session ID across follow-up replies.
- Keeps raw diagnostics on stderr so secrets and local paths never reach the UI.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from uuid import uuid4

_SAFE_SESSION = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")
_AUTH_HINTS = (
    "not authenticated",
    "not logged in",
    "unauthorized",
    "401",
    "token expired",
    "sign in",
)


def emit(event_type: str, **fields: object) -> None:
    print(json.dumps({"type": event_type, **fields}), flush=True)


def fail(message: str, *, code: int = 1, detail: str = "") -> None:
    if detail:
        print(detail, file=sys.stderr, flush=True)
    emit("error", message=" ".join(message.split())[:300])
    raise SystemExit(code)


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Bridge Meridian v1 turns to an in-house coding CLI."
    )
    parser.add_argument(
        "--command",
        default="",
        help="Path or command name of the internal coding CLI to wrap.",
    )
    parser.add_argument(
        "--arg",
        action="append",
        default=[],
        help="Extra fixed argument forwarded to --command (repeatable).",
    )
    parser.add_argument(
        "--read-only-flag",
        default="--read-only",
        help="CLI flag that enforces read-only mode on the internal tool.",
    )
    parser.add_argument(
        "--no-read-only-support",
        action="store_true",
        help="Refuse scout/review turns instead of pretending the tool is read-only.",
    )
    parser.add_argument(
        "--auth-env",
        default="",
        help="Environment variable required to consider the tool signed in.",
    )
    parser.add_argument(
        "--login-command",
        default="inhouse-code login",
        help="Sign-in command shown to the player when authentication is missing.",
    )
    parser.add_argument(
        "--offline-demo",
        action="store_true",
        help="Simulate an in-house tool locally without spawning an external binary.",
    )
    return parser.parse_args(argv)


def run_offline_demo(mode: str, message: str, session: str) -> tuple[str, str]:
    prior_turns = 0
    if session and session.startswith("demo-"):
        tail = session.rsplit("-", 1)[-1]
        if tail.isdigit():
            prior_turns = int(tail)
    turn_number = prior_turns + 1
    next_session = f"demo-{Path.cwd().name[:24] or 'repo'}-{turn_number}"
    next_session = re.sub(r"[^A-Za-z0-9._:-]+", "-", next_session)
    access = "read-only" if mode in ("scout", "review") else "build"
    reply = (
        f"In-house demo ({access}, turn {turn_number}) in {Path.cwd().name}. "
        f"Received {len(message)} characters; no files changed."
    )
    if mode == "scout":
        reply += (
            "\n\nFinish line\n"
            "- [ ] Confirm the affected modules and tests before building.\n"
            "- [ ] Verify changes pass both test suites."
        )
    return reply, next_session


def run_wrapped_cli(
    args: argparse.Namespace, mode: str, message: str, session: str
) -> tuple[str, str]:
    resolved = (
        args.command
        if Path(args.command).is_absolute()
        else (shutil.which(args.command) or "")
    )
    if not resolved or not Path(resolved).is_file() or not os.access(resolved, os.X_OK):
        fail(
            f"Could not find {args.command}. Install it or update ~/.config/meridian/agents.json, then try again."
        )

    read_only = mode in ("scout", "review")
    cmd = [resolved, *args.arg, "--mode", mode]
    if read_only and args.read_only_flag:
        cmd.append(args.read_only_flag)
    if session:
        cmd.extend(["--session", session])

    try:
        completed = subprocess.run(
            cmd,
            cwd=Path.cwd(),
            input=message,
            text=True,
            capture_output=True,
            check=False,
        )
    except OSError as exc:
        fail(
            f"Could not start {args.command}. Check its permissions and try again.",
            detail=str(exc),
        )

    if completed.returncode != 0:
        err_lower = (completed.stderr or "").lower()
        if any(hint in err_lower for hint in _AUTH_HINTS):
            fail(
                f"Your in-house agent is not signed in. Run {args.login_command} in a terminal, then try again.",
                detail=completed.stderr,
            )
        fail(
            f"The in-house agent stopped with exit code {completed.returncode}. Check its login and logs, then edit your draft to retry.",
            detail=completed.stderr,
        )

    raw_out = (completed.stdout or "").strip()
    if not raw_out:
        fail("The in-house agent finished without returning a report.")

    next_session = session or f"inhouse-{uuid4().hex[:12]}"
    reply = raw_out
    try:
        parsed = json.loads(raw_out)
        if isinstance(parsed, dict) and isinstance(parsed.get("reply"), str):
            reply = parsed["reply"]
            candidate = parsed.get("session")
            if isinstance(candidate, str) and _SAFE_SESSION.fullmatch(candidate):
                next_session = candidate
            elif candidate is None:
                next_session = ""
    except ValueError:
        pass
    return reply, next_session


def main(argv: list[str] | None = None) -> None:
    args = parse_args(sys.argv[1:] if argv is None else argv)
    try:
        turn = json.loads(sys.stdin.readline())
    except (ValueError, UnicodeError) as exc:
        fail("Could not read the Meridian turn payload.", detail=str(exc))

    if not isinstance(turn, dict) or turn.get("version") != 1:
        fail("Expected a Meridian v1 turn payload.")

    mode = str(turn.get("mode") or "build")
    message = turn.get("message")
    session = turn.get("session") or ""
    if mode not in ("build", "scout", "review"):
        fail(f"Unsupported session mode: {mode}.")
    if not isinstance(message, str) or not message.strip():
        fail("Cannot send an empty brief.")
    if session and (not isinstance(session, str) or not _SAFE_SESSION.fullmatch(session)):
        fail("Invalid session ID.")

    # Never pretend a run is read-only if the wrapped tool cannot enforce it.
    if mode in ("scout", "review") and args.no_read_only_support:
        fail(
            "This in-house agent does not enforce read-only mode. Use Copy brief for scouts and second opinions.",
            code=2,
        )

    if args.auth_env and not os.environ.get(args.auth_env, "").strip():
        fail(
            f"Not signed in. Run {args.login_command} (or set {args.auth_env}) and try again."
        )

    if args.offline_demo:
        reply, next_session = run_offline_demo(mode, message, session)
    elif args.command:
        reply, next_session = run_wrapped_cli(args, mode, message, session)
    else:
        fail(
            "Configure --command or pass --offline-demo in ~/.config/meridian/agents.json."
        )

    emit("message", text=reply)
    done_fields = {"session": next_session} if next_session else {}
    emit("done", **done_fields)


if __name__ == "__main__":
    main()
