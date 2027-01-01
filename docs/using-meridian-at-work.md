# Using Meridian at work

Meridian runs locally at `http://127.0.0.1:7842` with Python’s standard library. No cloud account or package install is required. Outside connections, AI and usage logging are optional.

## What Meridian reads

- **Local Git checkouts** (`~/Projects`, or `--root`, plus `groups` subfolders in `.private/portfolio.json`): read-only Git commands that never fetch, push, prompt, run hooks, or invoke external diff filters. Reads remote URLs, `user.email`, commit dates and author emails, branch names, old-branch subjects, stash dates and subjects, tracked and changed file paths, and sizes of blobs 5 MiB or larger.
- **Selected checkout files**: `.scratch` tickets and specs (working tree, already-fetched default branch, and local worktrees), roadmaps (`*roadmap*` or a `README.md` Roadmap section), root manifests (`DESCRIPTION`, `pyproject.toml`, `package.json`, `Cargo.toml`), root lockfiles (`uv.lock`, `poetry.lock`, `requirements.txt`, `package-lock.json`, `Cargo.lock`, `renv.lock`), and local blog post frontmatter (`title`, `date`, `draft`). Scans non-binary modified and untracked files (up to 8 MiB) in memory for Git conflict markers (`<<<<<<<` / `=======` / `>>>>>>>`), returning only matching paths. Local Review desk diffs stay in memory.
- **Secret files**: tracked files with secret-looking names (`.env`, `.env.*`, `id_rsa`, `id_ed25519`, `credentials.json`, `secrets.json`, `*.pem`, `*.key`, `*.p12`, `*.pfx`) are flagged by filename only, and Meridian's secret check and conflict-marker scan never save, send, or put file contents in briefs. Two caveats: if a secret-named file is modified or untracked (and not Git-ignored), the conflict-marker scan opens it in memory; and optional coding agents, batch advisor passes, and the Daily agent do not run an outbound secret filter on repo files or merged PR diffs sent to your chosen AI provider.
- **Optional Obsidian or Markdown vaults**: only folders you connect in Settings or `.private/portfolio.json`. The vault picker reads Obsidian's local `obsidian.json` for vault names. Meridian reads `.md` and `.markdown` files (up to 256 KiB each, 2,000 per vault) for frontmatter, titles, checkboxes, wikilinks, tags, and edit times without modifying any file.
- **Optional local config**: private story packs in `.private/story-packs/` (JSON and local images only; no code), agents in `~/.config/meridian/agents.json`, read-only T3 Code metadata in `T3CODE_HOME` (`~/.t3`), local GitHub Copilot sign-in state in `~/.copilot/config.json` and `gh`'s `hosts.yml` (offline, storing no tokens), Claude Code and Codex `SKILL.md` names and short descriptions (never bodies or paths), and macOS app bundle IDs for Claude Desktop and Codex.

## What Meridian saves, and where

Game data lives in Git-ignored `.private/` or your `--data` folder.

- `save.json` and `save.json.bak`: progress, custom tasks and projects, edits, local *My notes*, verdicts and outcomes, batch metadata, city callings, example PR titles, roadmap verdicts and heading hashes, sent session IDs. **Weekly play report** (**Settings → Saves and exports**, off by default) keeps up to 52 weeks of local counts in `playReport` (workdays, morning duration buckets, decrees, verdicts and screen visits). No names or exact times. Switching it off deletes the counts.
- `activity.json`: your merged PRs, closed issues and work items, matched `.scratch` ticket snapshots, host account names, poll times, and a bounded `teammates` list (up to 5 recent merged PRs per shared project, 30 total, with author identities stripped) for Review desk fallback when none of your own work is waiting. Teammate verdicts stay local in `save.json` and never enter the Chronicle, weekly play reports, advisor passes, or daily-agent runs.
- `projects.json`: project ID to folder path and remote key map.
- `github.json`, `azure.json`, `signals.json`, `correspondents.json`: caches of open GitHub issue excerpts, Azure DevOps work item excerpts and team scopes, repository health/package/outreach signals, and vault task/inquiry metadata.
- `portfolio.json`, `cloudflare.json`, `story-packs/`: optional user config and private story packs.
- `drafts.json`: a daily count of drafted briefs. Draft text stays in memory.
- `agent-sessions.json`: routing IDs, timestamps, and SHA-256 brief hashes for direct CLI sessions (live messages stay in memory).
- `server.log`, `server-error.log`: written only by the macOS launcher (`Play Meridian.command`).

Source diffs, agent prompts and transcripts, raw Obsidian note bodies, advisor outputs, secret values, and GitHub/Azure tokens are never written to `save.json` or `activity.json`.

Browser `localStorage` keys under `meridian.*` hold agent, T3 model/effort, recent skills, mixer settings, seen-completion IDs, opening flags and pending-start times with brief hashes. No cookies. Assets load locally under `Content-Security-Policy: default-src 'self'`.

If you set `STUDIO_USAGE_DIR` for [usage logging](../README.md#optional-usage-log), the browser sends the game server timestamps, device type, screen and action codes, durations and a random visit code. Session storage holds that code and departure time. Logs exclude names, record IDs and typed text.

## External services Meridian can contact

Without `--watch`, `--tailscale`, or `--cloudflare`, Meridian makes no automatic outside connections.

| Service | Host or tool | When it runs | Why, and what is sent |
| --- | --- | --- | --- |
| GitHub | `api.github.com` via `gh` | `--watch`, **Refresh issues**, **Check now**, or GitHub **Review desk** | Read-only `gh api` calls using your signed-in `gh` CLI (no tokens seen or stored). Reads merged PRs, closed issues, matched `.scratch` tickets, open issues, alert summaries (no secret values), CI status, releases, and PR checks/diffs. GitHub repos only. |
| Azure DevOps | `dev.azure.com` via `az` | `--watch`, **Refresh work items**, **Chronicle → Check now**, or Azure DevOps **Review desk** (cloud repos only) | Read-only `az account show`, `az rest --method get`, and allowlisted read-only WIQL queries (`POST /_apis/wit/wiql` only; writes are blocked) via `az login` (no personal access tokens). Reads your ID, repos, completed PRs, changed paths, matched `.scratch` tickets, open assigned and chosen-team unassigned work items, and PR checks, statuses, votes, and files. Never reads comments, revisions, or attachments, and never edits or assigns work items. Skips Azure DevOps Server; org/project names never go elsewhere. |
| OSV.dev | `api.osv.dev` | `--watch` (6h) or signals check, unless `"osv": false` | Lockfile CVE lookup. Sends only `(ecosystem, package, version)` for dependencies proven to come from a public registry. Workspace packages, Git deps, private registries, and `requirements.txt` with custom indexes stay local. No repo name or code is sent. |
| Package registries | `cran.r-universe.dev`, `cranlogs.r-pkg.org`, `cranchecks.info`, `pypi.org`, `pypistats.org`, `api.npmjs.org`, `crates.io` | `--watch` (24h) or signals check | Versions, downloads, reverse dependencies, and CRAN checks **only** for confirmed public GitHub repos (non-private manifests) or packages mapped in `.private/portfolio.json`. Private and non-GitHub repo names are never sent. |
| Hacker News | `hn.algolia.com` | `--watch` (4h) or signals check, unless `"hn": false` | Public story search for up to four confirmed public GitHub repos (or explicit `hnQueries`). Private and non-GitHub repo names are never sent. |
| Opt-in outreach | `public.api.bsky.app`, `api.openalex.org`, plus configured `feeds` and `mastodon` RSS | Off unless set under `"outreach"` in `.private/portfolio.json` | Reads your public posts, configured RSS/Atom/JSON feeds, or ORCID/DOI citation counts to match mentions locally. |
| Opt-in remote access | `tailscale` CLI; `*.cloudflareaccess.com` | Off unless enabled (`--tailscale` / `tailnet.py`, or `--cloudflare` with `.private/cloudflare.json`) | Tailscale Serve proxies loopback for your account (`tailscale status --json`). Cloudflare Access fetches `/cdn-cgi/access/certs` public keys to verify signed login tokens. macOS `Play Meridian.command` enables Tailscale if installed, and Cloudflare if `.private/cloudflare.json` exists. |

## Coding agents, daily agent, advisor passes, and AI providers

Every AI feature is off until you use it or turn it on, and Meridian holds no AI keys. For the Daily agent, advisor passes and **Suggest themes**, built-in CLIs (`claude`, `codex`, `copilot`) run in an empty temp folder with tools disabled or denied (custom commands also use an empty temp folder, with their own permissions), never receive *My notes*, local paths, or raw Obsidian prose, and include an offline **Practice** option with zero tokens and zero network calls.

- **Coding sessions** (`claude`, `codex`, `copilot`, `t3` on `127.0.0.1`, or a custom command in `~/.config/meridian/agents.json`, including [inhouse_agent.py](../integrations/inhouse_agent.py)): nothing runs until you start a session or approve Morning dispatch. Meridian sends the reviewed brief (without *My notes*) and runs the agent in the checkout or a T3 worktree, sending code and context to your provider. Build mode can edit files; Scout, Second opinion, and vault sessions enforce or request read-only tools (vaults allow only Claude Code, Codex, GitHub Copilot, or **Copy brief**). **Copy brief** only copies to your clipboard.
- **Drafted briefs**: off until you ask for one or choose **Ahead of Morning dispatch** in **Settings → Agents** (up to six a day). Runs `claude` read-only in the project's checkout, which it can't leave. It is refused `.git`, `.env` files, keys and likely credentials, and loads no personal Claude settings, hooks or memories. The files it opens, the task and the GitHub issue with comments (read with `gh`) go to your Claude provider.
- **Daily agent**: off by default in **Settings → Agents**. When enabled, runs at most once per turn day (4 a.m. to 4 a.m.) plus once when a city hits 12, 24, or 36 completions to classify merged batches, link repairs, and suggest city callings. Sends merged PR titles, linked tasks, bounded changed paths/diffs, and earlier same-project batch titles; never sends teammate verdicts.
- **On-demand advisor passes and Suggest themes**: advisor passes start off in **Settings → Agents** and run only when clicked, previewing projects, sent fields, excluded data, agent, and size first. **Suggest themes** (**Tasks → Suggest themes**) shows an **Exact preview** (anonymized refs, masked paths/backticks) before calling `claude`.
- **Optional desktop bridge** (`integrations/meridian-mcp.mjs`): off unless registered in a desktop AI app. Talks only to `127.0.0.1` over standard input/output and returns quest and brief data to that app.

## How to turn off every outside connection

1. **Run from a terminal without `--watch`, `--tailscale`, or `--cloudflare`**: `python3 server.py --open` on macOS/Linux or `py -3 server.py --open` on Windows (or pass `--no-watch` to `Play Meridian.sh` / `Play Meridian.cmd`). On macOS, skip `Play Meridian.command`; stop any job with `launchctl remove com.jameshwade.meridian.local` and turn off Tailscale Serve with `tailscale serve --https=7842 off`.
2. **Skip manual remote buttons**: do not click **Refresh issues**, **Refresh work items**, **Check now** / **Check again**, or GitHub/Azure DevOps PR and batch views on the Review desk. Meridian then makes zero outside calls.
3. **Keep AI and outreach off**: leave **Daily agent** and **On-demand advisor passes** off, do not draft briefs, dispatch coding sessions, run **Suggest themes** or register `integrations/meridian-mcp.mjs`, and omit `outreach` and `.private/cloudflare.json`.
4. **Limiting traffic to GitHub or Azure DevOps**: adding `"outreach": { "osv": false, "hn": false }` to `.private/portfolio.json` disables OSV.dev and Hacker News during `--watch`. Private GitHub repos and all Azure DevOps repos never contact public package registries (unless mapped in `outreach.packages`), but `--watch` still checks them for confirmed public GitHub repos with non-private manifests. For strictly work-host traffic, leave `--watch` off and refresh by hand (**Refresh issues**, **Refresh work items**, **Review desk**), or run a separate `--root` and `--data` instance for work repos only.

## How to delete everything Meridian saved

1. Stop Meridian (`Ctrl+C`, or `launchctl remove com.jameshwade.meridian.local` on macOS; run `tailscale serve --https=7842 off` if shared).
2. Delete `.private/` or your `--data` folder and any `meridian-YYYY-MM.jsonl` files in `STUDIO_USAGE_DIR`.
3. If used, delete `~/.config/meridian/agents.json`, delete `.cache/` inside Meridian, and remove `meridian` from your desktop app's MCP config.
4. Clear browser site data (`localStorage`) for `http://127.0.0.1:7842` (and any Tailscale or Cloudflare hostname used).
5. Delete the Meridian folder to uninstall. Your Git repos, vaults, `gh`/`az` logins, and coding agents' own transcripts stay untouched.
