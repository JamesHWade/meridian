# Connect another coding agent

Meridian looks for Claude Code, Codex and GitHub Copilot on the server's PATH
and in `~/.local/bin` (plus `/opt/homebrew/bin` and `/usr/local/bin` on macOS,
`/usr/local/bin` on Linux, and `%LOCALAPPDATA%\Microsoft\WinGet\Links` on
Windows). Sign in with the CLI in a terminal first (`claude auth login`,
`codex login`, or `copilot login` / `gh auth login`). T3 Code has its own
provider settings. No agent is required to use the map or copy a brief.

## Add a command

On the machine running Meridian, create `~/.config/meridian/agents.json`
and restart the server. Give each entry a unique lowercase ID. Use an
absolute path to an executable you trust.

On Windows, `~` is your user profile. Use a native `.exe` and forward slashes in JSON paths, for example `"C:/Tools/Python/python.exe"`. For a script, put the interpreter in `executable` and the script path first in `args`. Meridian skips batch launchers to keep shell parsing out of agent commands.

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

To report a plain-language failure (for example, a missing login or a mode
your tool does not support), emit an `error` event and exit non-zero:

```json
{"type":"error","message":"Not signed in. Run inhouse-code login, then try again."}
```

Meridian clips `error` messages to 300 characters on one line and keeps stderr
private, so stack traces, local paths and tokens never reach the browser.
When a run fails, **Edit draft again** puts the player's prompt back into the
composer without losing edits.

Return a stable session ID (1–128 letters, digits or `._:-`) to receive
follow-ups. Omit it to disable replies. The next turn includes that ID in
`session`. Use a non-secret ID. Keep any needed conversation state in your
own program. The [practice courier](example_agent.py) demonstrates both turns
without sending anything to a model.

## Connect an in-house coding tool

Use [inhouse_agent.py](inhouse_agent.py) as a starting point for wrapping a
company-internal CLI with `meridian-v1`. It shows four patterns that real
internal tools need:

- **Read-only vs build handling.** For `scout` and `review` turns, it passes
  your tool's read-only flag (`--read-only` by default). If your internal tool
  cannot genuinely enforce read-only access, pass `--no-read-only-support` so
  the wrapper refuses read-only turns instead of pretending they are safe.
- **Conversation replies.** It passes Meridian's `session` ID to your CLI with
  `--session` and returns the tool's non-secret session ID in `done`, enabling
  multi-turn replies in Sessions.
- **Auth and error reporting.** It checks for a missing binary or missing
  token (`--auth-env`) up front, keeps raw stderr out of the UI, and returns a
  short `error` event with the exact sign-in command.
- **Draft safety.** Prompts travel over stdin (never in command arguments),
  and any failure leaves the prompt recoverable via **Edit draft again** or by
  switching to **Copy brief**.

Add an entry like this to `~/.config/meridian/agents.json` and restart
Meridian:

```json
{
  "inhouse": {
    "name": "In-house agent",
    "executable": "/usr/bin/python3",
    "args": [
      "/absolute/path/to/meridian/integrations/inhouse_agent.py",
      "--command", "/opt/corp/bin/inhouse-code",
      "--read-only-flag=--read-only",
      "--auth-env", "INHOUSE_AGENT_TOKEN",
      "--login-command", "inhouse-code login"
    ],
    "protocol": "meridian-v1"
  }
}
```

Use `--read-only-flag=<flag>` (equals syntax) whenever the flag value starts
with `-`, or omit it to use the default `--read-only`. To try the wrapper
locally without an internal binary, replace `--command ...` with
`--offline-demo`. On Windows, point `executable` to `python.exe` with forward
slashes (for example `"C:/Tools/Python/python.exe"`).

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

## Use Meridian from a desktop app

The optional [MCP server](meridian-mcp.mjs) runs on Node.js 22 or newer
using only built-in modules. It reads the running Meridian server on the
same computer. A browser tab can be closed. The Python game itself still
works without Node.

Start Meridian. From the stable checkout you intend to keep, use the
command for your client. These commands register tools in your personal
configuration. Use a client and account you trust with your portfolio.

On Windows, run one of these commands in PowerShell.

```powershell
claude mcp add --scope user --transport stdio meridian -- (Get-Command node.exe).Source "$PWD/integrations/meridian-mcp.mjs"
codex mcp add meridian -- (Get-Command node.exe).Source "$PWD/integrations/meridian-mcp.mjs"
```

On macOS or Linux, use the corresponding shell command.

```sh
claude mcp add --scope user --transport stdio meridian -- "$(command -v node)" "$PWD/integrations/meridian-mcp.mjs"
```

```sh
codex mcp add meridian -- "$(command -v node)" "$PWD/integrations/meridian-mcp.mjs"
```

For a client that takes JSON, merge the entry into its local MCP settings.
To try Claude Code in just one project, use the JSON below in that project's
`.mcp.json` instead of registering a user-wide server. Keep machine-specific
paths out of Git. Use absolute paths for both files, approve the local
server for that project and open a fresh session. Check the tool list
before sending a prompt. The bridge can still see the whole running game,
even when only one project has the tool installed.

```json
{
  "mcpServers": {
    "meridian": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/meridian/integrations/meridian-mcp.mjs"]
    }
  }
}
```

The default port is 7842. To use another local instance, append
`--port 7843` to the argument list. The address is fixed to loopback.
No HTTP MCP listener is added. The client launches the bridge over stdio.

Try asking **“Show my Meridian quest board. Which scout would unblock the
most work? Let me read the brief first.”**

| Tool | Result |
| --- | --- |
| `get_realm` | Season, turn, gold and the condition of each local city |
| `get_city` | One city's light, defenses and first page of available quests |
| `list_quests` | Up to 24 quests in priority order. Use `project` or `offset` to narrow the list. |
| `get_brief` | The game's build or scout draft without the private memo |
| `survey_project` | Fresh Git counts for one checkout, without fetching or paying rewards |

Clients supporting [MCP Apps](https://modelcontextprotocol.io/extensions/apps/overview)
can display the [interactive board](quests.html) when calling `list_quests`.
Filter by Build, Scout or Yours. Select a quest to see why it belongs in
that lane and how many checks are complete. **Preview brief** appears when
the host offers tool calls. To edit the draft, use **Open draft in Meridian**
or copy the local link into a browser on the computer running the game.
The link identifies the project and task. Meridian checks availability
and builds a fresh draft without assigning work or sending a message.
Other clients get the same list as structured data and text.

If the game has no GitHub viewer, MCP drafts for projects with a remote
ask the agent to keep changes local. Review ownership before publishing.

The bridge reads the local inventory and save to apply the same filters
as the game. Tool results can include project names, task titles, branch
names, issue excerpts, ticket notes and acceptance checks. The client
may send them to a model. Review tool permissions and treat ticket content
as untrusted. No tool runs an agent, sends a prompt to another provider,
edits a repository, completes a task or awards gold.

### Let a desktop conversation return work

The five tools above are read-only. For two more tools, append
`--allow-claims` to the command arguments before registering. Leave it
off if you only need the board. Require approval for these tools in your
client if you want to review every claim and report.

1. Read the brief and agree on its scope. Call `claim_task` with the task ID
   and mode (`scout` or `build`). The claim includes the current draft,
   since assigned quests leave the board. Keep the claim and project IDs.
2. Do the work in that conversation using the desktop app's own controls.
3. Call `submit_report` with the project ID, claim ID and final report.
   For a scout, end with **Finish line** followed by Markdown checklist items.
4. Return to Meridian. The game picks up the assignment on its next patrol
   or when you open Morning dispatch. Open **With agents** to review it.
   The existing survey and acceptance rules still apply.

Claims and desktop reports live in the running server's memory. The save
keeps a session reference only. If you restart the server before review,
detach the missing session and consult the desktop conversation. An existing
claim accepts a single report. Continuing a conversation in a desktop app
does not publish its transcript to Meridian.
