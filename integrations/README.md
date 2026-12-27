# Connect another coding agent

Meridian looks for Claude Code and Codex on the server's PATH and in
`~/.local/bin`. Sign in with the CLI in a terminal first. T3 Code has its
own provider settings. No agent is required to use the map or copy a brief.

## Add a command

On the machine running Meridian, create `~/.config/meridian/agents.json`
and restart the server. Give each entry a unique lowercase ID. Use an
absolute path to an executable you trust.

```json
{
  "my-agent": {
    "name": "My coding agent",
    "executable": "/opt/bin/my-agent",
    "args": ["run"]
  },
  "practice": {
    "name": "Practice courier",
    "executable": "/usr/bin/python3",
    "args": ["/absolute/path/to/meridian/integrations/example_agent.py"],
    "protocol": "meridian-v1"
  }
}
```

The first example uses the default `text` protocol. The command runs once in
the surveyed checkout, reads the brief from standard input until EOF and
writes a UTF-8 report to standard output. Exit zero for success. There is no
shell interpolation. Command paths and arguments come only from this file.
An entry runs with your account's access, including inherited environment
variables. Inspect it first. A custom program must enforce its own permissions
and honor read-only instructions.

## Support conversations

For `meridian-v1`, each turn launches the command with one JSON line on stdin.

```json
{"version":1,"message":"Check the test suite","mode":"scout","session":null}
```

Mode is `build`, `scout` or `review`. Write UTF-8 JSON lines on stdout. Flush
each message for live updates. End with a done event and exit zero.

```json
{"type":"message","text":"I found two failing tests."}
{"type":"done","session":"local-42"}
```

Return a stable session ID (1–128 letters, digits or `._:-`) to receive
follow-ups. Omit it to disable replies. The next turn includes that ID in
`session`. Use a non-secret ID. Keep any needed conversation state in your
own program. The [practice courier](example_agent.py) demonstrates both turns
without sending anything to a model.

Keep stdout events (or a plain report) within 1 MiB each. Send diagnostics to
stderr. Meridian discards stderr and keeps the latest 20 messages in memory,
up to 64,000 characters each. A failed process, invalid output or missing
completion marks the session as stopped early. The server permits one active
direct turn per checkout, up to eight at a time, for up to an hour each.
Closing the game tab leaves the agent running. Stopping the server normally
ends running direct agents. Any edits they made stay in place.

Meridian stores routing metadata, timestamps, a brief fingerprint and native
session IDs in `agent-sessions.json` in the private data folder. Restarting
loses the in-memory messages. The CLI may keep its own transcript. Check a
running agent before restarting the server or retrying an interrupted turn.
Changing an extension's ID breaks links to its previous sessions.
