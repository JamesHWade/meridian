# Using Meridian at work

Meridian is a local web app (`http://127.0.0.1:7842`) built with the Python standard library. It has no cloud service, account, telemetry, or package install. It reads local Git checkouts without editing files, fetching from remotes, or running Git hooks. Outside connections and AI tools are optional and can stay off.

## What Meridian reads

- **Local Git checkouts** (`~/Projects`, or `--root`, plus `groups` subfolders in `.private/portfolio.json`): read-only Git commands that never fetch, push, prompt, run hooks, or invoke external diff filters. Reads remote URLs, `user.email`, commit dates and author emails, branch names, old-branch subjects, stash dates and subjects, tracked and changed file paths, and sizes of blobs 5 MiB or larger.
- **Selected checkout files**: `.scratch` tickets and specs (working tree, already-fetched default branch, and local worktrees), roadmaps (`*roadmap*` or a `README.md` Roadmap section), root manifests (`DESCRIPTION`, `pyproject.toml`, `package.json`, `Cargo.toml`), root lockfiles (`uv.lock`, `poetry.lock`, `requirements.txt`, `package-lock.json`, `Cargo.lock`, `renv.lock`), and local blog post frontmatter (`title`, `date`, `draft`). Scans modified and untracked files (up to 8 MiB) only for Git conflict markers, returning matching paths. Local Review desk diffs stay in memory only.
- **Secret files**: tracked files with secret-looking names (`.env`, `.env.*`, `id_rsa`, `id_ed25519`, `credentials.json`, `secrets.json`, `*.pem`, `*.key`, `*.p12`, `*.pfx`) are flagged by filename only. Meridian never reads, saves, or puts their contents in briefs.
- **Optional Obsidian or Markdown vaults**: only folders you connect in Settings or `.private/portfolio.json`. Opening the vault picker reads Obsidian's local `obsidian.json` list for vault names. In connected vaults, Meridian reads `.md` and `.markdown` files (up to 256 KiB each, 2,000 per vault) for frontmatter, titles, checkboxes, wikilinks, tags, and edit times without modifying any file.
- **Optional local config**: private story packs in `.private/story-packs/` (validated JSON and local images only; no rules or executable code), custom agents in `~/.config/meridian/agents.json`, read-only T3 Code metadata in `T3CODE_HOME` (`~/.t3`), installed Claude Code and Codex `SKILL.md` names and short descriptions (never skill bodies or paths), and macOS app bundle IDs for Claude Desktop and Codex.

## What Meridian saves, and where

Server files live in `.private/` inside the Meridian folder (Git-ignored; move with `--data /path`):

- `save.json` and `save.json.bak`: game progress, custom tasks and projects, task edits and local-only *My notes* memos, verdicts, batch metadata, roadmap verdicts and heading hashes, and sent session IDs.
- `activity.json`: merged pull requests, closed issues, matched `.scratch` ticket snapshots, host account names, and poll times.
- `projects.json`: project ID to folder path and remote key map.
- `github.json`, `signals.json`, `correspondents.json`: caches of open GitHub issue excerpts, repository health/package/outreach signals, and vault task and inquiry metadata.
- `portfolio.json`, `cloudflare.json`, `story-packs/`: optional user config and private story packs.
- `agent-sessions.json`: routing IDs, timestamps, and SHA-256 brief hashes for direct CLI sessions (live messages stay in memory).
- `server.log`, `server-error.log`: written only by the macOS launcher (`Play Meridian.command`).

Source diffs, agent prompts and transcripts, raw Obsidian note bodies, advisor pass outputs, secret values, and GitHub/Azure tokens are never written to `save.json` or `activity.json`.

In the browser, Meridian saves small UI preferences in `localStorage` under `meridian.*` (chosen agent, last T3 model/effort, recent skills, sound mixer, seen-completion IDs, opening flags, and temporary pending-start times). It sets no cookies, uses no IndexedDB, and serves all assets locally under `Content-Security-Policy: default-src 'self'`.

## External services Meridian can contact

Without `--watch`, `--tailscale`, or `--cloudflare`, Meridian makes no automatic outside connections.

| Service | Host or tool | When it runs | Why, and what is sent |
| --- | --- | --- | --- |
| GitHub | `api.github.com` via `gh` | `--watch`, **Refresh issues**, **Check now**, or GitHub **Review desk** | Read-only `gh api` calls using your signed-in `gh` CLI (no tokens seen or stored). Reads merged PRs, closed issues, matched `.scratch` tickets, open issues, alert summaries (no secret values), CI status, releases, and PR checks/diffs. GitHub repos only. |
| Azure DevOps | `dev.azure.com` via `az` | `--watch` or **Chronicle → Check now** (cloud repos only) | Read-only `az account show` and `az rest --method get` via your `az login` (no personal access tokens). Reads signed-in ID, accessible repos, your completed PRs, changed paths, and matched `.scratch` tickets. Skips Azure DevOps Server; org and project names never go elsewhere. |
| OSV.dev | `api.osv.dev` | `--watch` (6h) or signals check, unless `"osv": false` | Lockfile CVE lookup. Sends only `(ecosystem, package, version)` for dependencies proven to come from a public registry. Workspace packages, Git deps, private registries, and `requirements.txt` with custom indexes stay local. No repo name or code is sent. |
| Package registries | `cran.r-universe.dev`, `cranlogs.r-pkg.org`, `cranchecks.info`, `pypi.org`, `pypistats.org`, `api.npmjs.org`, `crates.io` | `--watch` (24h) or signals check | Versions, downloads, reverse dependencies, and CRAN checks **only** for confirmed public GitHub repos (non-private manifests) or packages explicitly mapped in `.private/portfolio.json`. Private and non-GitHub repo names are never sent. |
| Hacker News | `hn.algolia.com` | `--watch` (4h) or signals check, unless `"hn": false` | Public story search for up to four confirmed public GitHub repos (or explicit `hnQueries`). Private and non-GitHub repo names are never sent. |
| Opt-in outreach | `public.api.bsky.app`, `api.openalex.org`, plus configured `feeds` and `mastodon` RSS | Off unless set under `"outreach"` in `.private/portfolio.json` | Reads your public posts, configured RSS/Atom/JSON feeds, or ORCID/DOI citation counts to match mentions locally. |
| Opt-in remote access | `tailscale` CLI; `*.cloudflareaccess.com` | Off unless enabled (`--tailscale` / `tailnet.py`, or `--cloudflare` with `.private/cloudflare.json`) | Tailscale Serve proxies loopback for your account (`tailscale status --json`). Cloudflare Access fetches `/cdn-cgi/access/certs` public keys to verify signed login tokens. Note: macOS `Play Meridian.command` enables Tailscale when installed, and Cloudflare if `.private/cloudflare.json` exists. |

## Coding agents, advisor passes, and AI providers

Every AI feature is off until you use it. Meridian holds no AI keys and never calls a model in the background.

- **Coding sessions** (`claude`, `codex`, `t3` on `127.0.0.1`, or a custom command in `~/.config/meridian/agents.json`): nothing runs until you start a session or approve Morning dispatch. Meridian sends the reviewed brief (omitting local-only *My notes* memos) and runs the agent in the checkout or a T3 worktree, which sends code and context to whichever provider you signed in to. Build mode can edit files; Scout, Second opinion, and vault sessions request read-only or plan mode (vaults allow only Claude Code, Codex, or **Copy brief**). **Copy brief** only copies to your clipboard.
- **On-demand advisor passes and Suggest themes**: advisor passes start off in **Settings → Agents** and run only when clicked; each previews selected projects, sent fields, excluded data, agent, and size first. **Suggest themes** (**Tasks → Suggest themes**) also shows an **Exact preview** (anonymized refs, masked paths and backticks) before calling `claude`. Claude Code and Codex run in an empty temp folder with tools disabled (custom commands also run in an empty temp folder, using their own permissions) and receive only that bounded payload (never *My notes*, local paths, or raw vault prose). Both offer an offline **Practice** mode that contacts nothing.
- **Optional desktop bridge** (`integrations/meridian-mcp.mjs`): off unless registered in a desktop AI app. Talks only to local `127.0.0.1` over standard input/output and returns quest and brief data to that app.
- **Planned daily agent**: the optional daily agent in [GLOSSARY.md](../GLOSSARY.md) is not yet in this version. When added, it will also stay off until enabled and send selected merged-batch context only to your chosen provider.

## How to turn off every outside connection

1. **Run from a terminal without `--watch`, `--tailscale`, or `--cloudflare`**: `python3 server.py --open` on macOS/Linux or `py -3 server.py --open` on Windows (or pass `--no-watch` to `Play Meridian.sh` / `Play Meridian.cmd`). On macOS, skip `Play Meridian.command`; stop any running job with `launchctl remove com.jameshwade.meridian.local` and turn off Tailscale Serve with `tailscale serve --https=7842 off`.
2. **Skip manual remote buttons**: do not click **Refresh issues**, **Check now** / **Check again** on remote errands, or GitHub PR/batch views on the Review desk. Meridian then binds only to `127.0.0.1` and makes zero outside calls.
3. **Keep AI and outreach off**: leave **On-demand advisor passes** off, do not dispatch coding sessions or run **Suggest themes** with Claude Opus, do not register `integrations/meridian-mcp.mjs`, and omit `outreach` and `.private/cloudflare.json`.
4. **Using `--watch` with work hosts only**: add `"outreach": { "osv": false, "hn": false }` to `.private/portfolio.json` to disable OSV.dev and Hacker News while keeping GitHub or Azure DevOps tracking.

## How to delete everything Meridian saved

1. Stop Meridian (`Ctrl+C`, or `launchctl remove com.jameshwade.meridian.local` on macOS; run `tailscale serve --https=7842 off` if shared).
2. Delete `.private/` inside the Meridian folder (or your `--data` folder) to remove all saves, journals, caches, portfolio and Cloudflare configs, story packs, local agent index, and macOS logs.
3. If used, delete `~/.config/meridian/agents.json`, delete `.cache/` inside Meridian, and remove `meridian` from your desktop app's MCP config.
4. Clear browser site data (`localStorage`) for `http://127.0.0.1:7842` (and any Tailscale or Cloudflare hostname used).
5. Delete the Meridian folder to uninstall. Your Git repos, Obsidian vaults, `gh`/`az` logins, and separate agent transcripts in Claude Code, Codex, or T3 Code stay untouched.
