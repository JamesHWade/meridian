# Meridian

A single-player strategy game for managing a real portfolio of projects. Your projects are cities. Each day you work is a turn.

Pointing Meridian at work code? Send [Using Meridian at work](docs/using-meridian-at-work.md) to your security or IT team for a one-page summary of what it reads, saves, and contacts.

## Play on Windows, Linux or macOS

You need Python 3.12+ and a modern browser. Download or clone the whole repository into a folder you can write to. Meridian serves the game and its artwork, fonts and audio from that folder. There is no package installation or build step.

| System | Open [the world map](http://127.0.0.1:7842/) | Stop the game |
| --- | --- | --- |
| Windows | Double-click **Play Meridian.cmd**. It looks for `py -3`, then `python`. | Keep the window open while playing. Press **Ctrl+C** to stop. |
| Linux | In the Meridian folder, run `sh "Play Meridian.sh"`. | Keep the terminal open while playing. Press **Ctrl+C** to stop. |
| macOS | Double-click **Play Meridian.command**. It reuses a running game or starts one for this login. You can close Terminal. | Log out or run `launchctl remove com.jameshwade.meridian.local`. |

If you close the browser tab, reopen the world map while the server is running. Install Git to survey your checkouts. All three launchers turn on the activity watch, which reads GitHub if the GitHub CLI (`gh`) is signed in and [Azure DevOps](#azure-devops) if `az` is. Only the Mac launcher automatically tries to [share with your phone](#play-on-your-phone).

## Run from a terminal

From the Meridian folder, run `py -3 server.py --open` on Windows or `python3 server.py --open` on Linux and macOS. These commands leave automatic activity checks off. Add `--watch` to enable them. Press **Ctrl+C** to stop.

Meridian looks for checkouts in the **Projects** folder under your home directory (`%USERPROFILE%\Projects` on Windows, `~/Projects` elsewhere). To choose another folder, add `--root "D:\My Projects"` or `--root "$HOME/src"`. You can play without the example projects. The Windows and Linux launchers also accept these options, plus `--no-watch` and `--no-open` to skip automatic checks and browser launch.

## Play on your phone

[Tailscale](https://tailscale.com/download) connects your phone to the computer running Meridian without opening the game to the internet.

1. Install Tailscale on both and sign in with the same account.
2. On macOS, open **Play Meridian.command**. On Windows or Linux, stop any existing game and use the commands below in two terminals from the Meridian folder. Start the game first. Make sure the `tailscale` command is on your PATH.
3. The first time, Tailscale may show a link for turning on HTTPS. Approve it and wait for the address. Open that address on your phone and add it to your Home Screen.

If your Home Screen still shows an **M**, the old compass on navy or an ivory background when you choose dark icons, reopen the game in your browser and add it again. Check that the new shortcut opens your game before removing the old one. Both use the same save.

| System | Start the game | Share it from the second terminal |
| --- | --- | --- |
| Windows | `py -3 server.py --open --watch --tailscale` | `py -3 tailnet.py` |
| Linux or macOS | `python3 server.py --open --watch --tailscale` | `python3 tailnet.py` |

If Windows has only `python`, use it in place of `py -3` throughout.

- Meridian lets in only the Tailscale account signed in on the host computer. It refuses other accounts, shared visitors and tagged devices.
- Anyone holding your unlocked phone can use the game, including to start agent sessions. If you lose it, remove it from your Tailscale machines page.
- The host must be awake with Meridian running. **Open in T3** links work only on that computer.
- To stop sharing, run `tailscale serve --https=7842 off`. The Mac launcher shares the game again the next time you open it with Tailscale connected.

### Play through a Cloudflare Tunnel

If you already expose local apps under your own domain with [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/) and **Cloudflare Access**, Meridian can run behind it too, including alongside Tailscale.

1. Point a published hostname in your Cloudflare Tunnel (for example `meridian.example.com`) at `http://127.0.0.1:7842`.
2. Protect that hostname with a **Cloudflare Access** self-hosted application that allows only your account, and copy its **Application Audience (AUD) Tag** and your Zero Trust team domain (`your-team.cloudflareaccess.com`).
3. Create `.private/cloudflare.json` (ignored by Git):

```json
{
  "host": "meridian.example.com",
  "team": "your-team",
  "aud": "<cloudflare-access-aud-tag>",
  "emails": ["you@example.com"]
}
```

4. Check the configuration and key fetch with `python3 cloudflare.py`, then start Meridian with `--cloudflare` (the Mac launcher passes `--cloudflare` automatically whenever `.private/cloudflare.json` exists). You can also pass `--cloudflare-host`, `--cloudflare-team`, `--cloudflare-aud` and `--cloudflare-email` on the command line instead of using a file.

- Meridian verifies Cloudflare Access’s signed `Cf-Access-Jwt-Assertion` header (RS256 against your team’s `/cdn-cgi/access/certs` keys), along with `iss`, `aud`, `exp`, `email` and `Host`. If an Access policy is ever missing or misconfigured, Meridian refuses the request instead of exposing local coding agents.
- Keep Cloudflare features that inject inline scripts (such as Rocket Loader or Web Analytics) turned off for the Meridian hostname, because Meridian’s Content-Security-Policy allows only its own scripts.
- As with Tailscale, remote connections cannot enter arbitrary disk paths in Settings or submit local desktop claims, and **Open in T3** links work only on the host computer.

## Move to a new computer

Your progress is in `.private/`, which is not in Git, so a fresh clone starts a new game.

1. Close Meridian's tabs and stop the server on your old computer.
2. Copy the whole Meridian folder, including the hidden `.private/` directory, or copy `.private/` into a fresh checkout before starting the game. Keep `save.json`, the separate `activity.json` journal and `projects.json`.
3. Install Python 3.12+ and Git. For GitHub checks, install `gh` and run `gh auth login`. For Azure DevOps, install `az` and run `az login`. Update any absolute vault paths in `.private/portfolio.json`.
4. Use the launcher for your new system. If you play on your phone, use the new address.

Play on one computer at a time. Saves from two copies cannot be merged.

## Play while working

The launcher starts a read-only GitHub watch through your existing `gh` login. Its first check looks back 24 hours. It checks every five minutes while Meridian runs, including when no tab is open. It’s also what gets [Today’s bearing](#todays-bearing) ready overnight, if you chose that. It resumes from the previous check after a restart, with overlap for indexing delays. The game reads the local journal on open, on returning to the tab and periodically while playing. Changes wait for open editors and undo prompts. Use **Chronicle** to check now, pause or resume and open the original PRs and issues. Run without `--watch` for a session without automatic network requests.

- A PR you authored that merges, a PR you merged or an issue you closed earns gold, one renown for the project and one league. The GitHub account must match the journal. A PR and a separate issue it closes each count once. An issue closed by a teammate clears matching work without earning you a reward. Replays and manually reopening a completed item earn nothing.
- For merged PRs, Meridian checks the paths changed against known Markdown tickets. It reads matching files from GitHub’s default branch. Matching project, path and title let completed checks follow their text. A completed status or a fully checked list finishes the ticket. Linked tickets count toward the turn plan, with one planned bonus per PR. Renamed or ambiguous tickets are left alone. You can still change the result locally.
- Projects on [Azure DevOps](#azure-devops) follow the same schedule and earn the same rewards.
- **[Explore](http://127.0.0.1:7842/#explore)** opens the Veiled Sea. Your ship sails on its own, uncovering islands, new routes and treasure. **Set course** lets you choose the other branch without losing distance. **Charter** offers passage for 10 gold per remaining league. Select a flag to revisit a discovery. Both automatic and manual completions move the ship. Once all six islands are charted, **Sail again** starts another voyage. The mist returns, the treasure and charter prices grow, and the ship follows city-days instead of completions.

## Manage coding sessions

Open **[Sessions](http://127.0.0.1:7842/#sessions)** on the map or in a city. **Draft for agent** on an open task or errand takes you there with an editable brief. You can also start from a blank message. Blocked, archived, completed and missing tasks have no dispatch button. Personal projects without checkouts still support **Copy brief**.

Choose **Destination** in Sessions or Morning dispatch. Meridian remembers your choice in this browser. Opening a session always follows its original agent. Old saves still open T3 threads.

You can also [bring the quest board into your desktop app](integrations/README.md#use-meridian-from-a-desktop-app). The optional MCP bridge reads your realm and drafts briefs. Enable claims to send a report back to the review desk.

| Destination | What happens |
| --- | --- |
| Claude Code | Runs the signed-in `claude` CLI here. Builds use default permissions. Scouts and second opinions request plan mode with read tools. |
| Codex | Runs `codex exec` with workspace-write for builds and read-only for scouts and second opinions. |
| GitHub Copilot | Runs the signed-in `copilot` CLI with `--output-format json`. Builds allow file edits in the checkout (`--allow-tool=write`); shell and external access follow your Copilot permissions. Scouts, second opinions and vault sessions enforce read-only tools (`--available-tools=view,grep,glob`) with `write`, `shell`, `url`, `memory` and built-in MCPs denied. |
| T3 Code | Select a provider, model, effort, skills and workspace through the local T3 host. |
| [Your own command](integrations/README.md) | Send a brief on stdin or implement the `meridian-v1` conversation protocol. Includes an offline practice courier and an [in-house CLI wrapper](integrations/inhouse_agent.py). |
| Copy brief | Edit and copy the instructions for any application. Starts no session and leaves the task open. |

Direct agents run on the computer hosting Meridian, in the **current checkout**, including uncommitted changes. Sign in to the CLI first (`claude auth login`, `codex login`, or `copilot login` / `gh auth login`). Only use projects you trust. Local settings, hooks and tools may run, the agent can change files and provider usage may incur charges. Enter a model ID or leave it blank for the CLI default. Use one task per checkout per dispatch. **Stop agent** terminates the current run and leaves edits for review. Replies resume the original mode after a turn finishes. Start a new session to change mode. Direct reports stay in memory while Meridian runs. The private [agent index](integrations/README.md) lets you resume after a restart.

If a chosen CLI is missing or signed out, Meridian shows the install or sign-in command in plain language and keeps your draft intact so you can switch to **Copy brief** or fix the tool and refresh without losing edits. If a direct run stops with an error, **Edit draft again** puts your message back into the composer.

Windows uses native executables (`claude.exe`, `codex.exe`, `copilot.exe`, `t3.exe`) for CLI sessions (install Copilot on Windows with `winget install GitHub.Copilot`, on macOS with `brew install --cask copilot-cli`, or with `npm install -g @github/copilot`). The optional **Open project** handoff appears for detected Claude Desktop installs on macOS and Linux and Codex on macOS. On Windows, use **Copy brief** or the [desktop bridge](integrations/README.md#use-meridian-from-a-desktop-app) to work in another app.

**Open project** opens the checkout on the computer running Meridian. Write a draft and the same button becomes **Copy brief & open**. Paste it into the app and review it before sending. Neither action starts a turn or assigns the task.

On supported [Claude Desktop installations](https://code.claude.com/docs/en/desktop), **Continue in Claude Desktop** opens an eligible finished local session using its native ID. Session transfer requires a compatible subscription and CLI. For Codex on macOS, Meridian recognizes Codex.app and ChatGPT.app builds with the Codex bundle ID. Further turns in desktop apps aren't automatically streamed back.

Every open task shows who should take it next, with the reason on its page. Use the filters in **Tasks** to list each group.

| Label | What it means | What Meridian drafts |
| --- | --- | --- |
| Agent-ready | It says what's left, has a finish line or a `ready-for-agent` label, or is a clear request | A build brief |
| Scout first | Nobody has said what's left, it asks a question or it hasn't been triaged | A read-only scout brief |
| Needs you | It is labeled `ready-for-human`, waits for information or has every item ticked | A build brief, if you want one |

**Morning dispatch** and **Plan the day** add a line that says how far along a task is, as far as anyone has said:

- **Left:** is the first item still open. You see it when some items are ticked, or when the task has a heading such as **What's left** or **Remaining**. If that section only describes how things stand, the line names the section so you can read it.
- **Done when:** is the first item of a finish line with nothing ticked. It says nothing about progress.
- **Nobody has said what's left** means that three or more merged pull requests mention the task and it doesn't say what they finished. Meridian suggests a scout, even if the task is labeled `ready-for-agent`. You can still send a build.

**What's left** on the task's page lists those pull requests, newest first. You can tick items there. Ticks stay in Meridian.

- **Build** hands over the task, its acceptance checks, what's left and a pointer to the full issue or ticket. It names the merged pull requests that mention the task, and asks the agent to stop if they already finished it. It asks for the whole job, not the smallest edit that would close the task. In a repository you own, the agent may redesign, replace or delete code to get there. In an allied repository or one outside GitHub, it proposes wider changes instead of making them. It asks for one draft PR that closes the issue or ticks the ticket, so your merge finishes the task here too. Repositories you don't own get a contained change on a local branch and no PR.
- **Draft this brief** has Claude read the project first and write the brief for you. See [Drafted briefs](#drafted-briefs).
- **Scout** asks a session to size up the work without changing anything and to end with a finish line. If nobody has said what's left, it reads the merged work and lists only what remains. [The scout's list](#when-a-scout-says-whats-left) then stands in for the task's own. When it returns, the review desk asks whether to build it. If you say so, those checks join the task and a build is drafted with the report attached. Switching between Build and Scout keeps your edits to each.
- **Skills** in T3 can go with a new Claude Code or Codex session, up to three of the ones you have installed. Most tasks need none. If one clearly fits, Meridian suggests it and says why. It never picks one for you. Meridian reads only their names and descriptions, and the prompt shows exactly what will be sent.
- **One task has one session.** From the moment you send a task, its row, its page and the turn panel show **Sending…**, then **At work** or **Back for review**, and the button opens that session. A second window or your phone can't send it again. To start over, choose **Stop watching** first. A build from a scout's report takes over from that scout.
- **With agents** in the turn panel counts the sessions that are out and names the one to look at next. The game chimes when something returns and stops suggesting that task. **Stop watching** takes a session off that list. The task stays open and the session is left alone.
- When three sessions are waiting for you, a new build reminds you to review one first. You can still send it.

### When a scout says what's left

The review desk turns the report into a question, such as **Build the two things left?** It shows what's done and what's left, then what decides it, the catch and what the scout didn't check. A scout that left one of those out didn't say, and the card says so. The whole report is one click away. Reports from before this change open in full.

- **Build these two** sends an agent for those items only. The brief says that a scout found the rest already merged.
- **If you don't build right away**, choose **Stop watching**. The list stays with the task, which goes back to **Send** and says which day's scout made it. After three more pull requests merge, the list is too old to trust and the task asks for a scout again. If a later scout finds something still open that you had ticked, the tick goes.
- **If nothing is left**, the desk asks **Is this finished?** and offers to open the issue or work item so you can close it. Meridian never closes it for you. Closing it pays what it always has, and the scout pays nothing.
- **If the scout couldn't tell**, the task still says that nobody has said what's left, and the desk asks whether to ask for more.
- **If the list is wrong**, choose **Clear the scout's list** on the task's page.

### Morning dispatch

Press **M**, or choose **Morning dispatch** in the turn panel or in Sessions. When an agent is connected, the morning plan offers it too. It suggests up to three builds, two scouts and one task for you, and leaves out tasks you have planned. When the **Hear the Court** decree is in force, it suggests one fewer build to leave room for judging. Swap, remove or add tasks, read any brief, then start the whole list with one approval. **Not today** puts it away until tomorrow.

- Builds go to different projects, because two agents in one repository can get in each other's way.
- Sessions already out make the list shorter. With three waiting for you, it sends you to review instead.
- Sessions start one at a time. If one fails, the others still go. If an agent never confirms a start, the list stops there. **Check sessions** looks for the session, and Meridian looks again before it sends anything twice.
- The dispatch skips roadmaps, parent issues, parked work, tasks that wait for something and tickets already closed on an unmerged branch. Releases, decisions and work in progress stay with you.
- **PR open** means GitHub links an open pull request to close that issue. Mere mentions don’t count here. Tap the PR number to open it. The issue in Meridian lists up to ten linked PRs.
- Dispatch and turn suggestions skip covered issues and parents with open children. A failed issue refresh keeps the old links marked stale. If the last PR closes without merging, refresh issues to make the task eligible again. A PR link alone earns nothing and leaves dependent tasks waiting.

### Drafted briefs

The standard brief can copy a task, but it can't say how the code works today or what the agent is free to replace. Claude can read the project and write that part. Choose **Draft this brief** on a build in Sessions, or **Draft briefs** in Morning dispatch. The first time, Meridian says what Claude will read and asks which model to use.

**To have them waiting for you,** set **Settings → Agents → Drafted briefs** to **Ahead of Morning dispatch**. Meridian then drafts the day's builds when you open it, up to six a day. Sending never waits. If a draft isn't ready, the standard brief goes out instead.

- **You see it before it goes.** A draft lists what it decided for you and asks what only you can answer. Your answers go into the brief. If you leave a question blank, the agent stops there to ask. You can go back to the standard brief, draft again with another model, or edit the text in Sessions.
- **Meridian still adds the parts that matter most:** the link to the task, how to deliver the work, how far a change may go in a project you share, and the repository's checks.
- **It only reads.** Claude Code runs in the project's folder with no shell, web access, hooks or personal settings. It can't open files outside the folder, `.git`, `.env` files or keys. What it reads goes to your Claude account, including the task and its GitHub issue with comments. *My notes* stay out.
- **Drafts stay in memory** until you send them or Meridian closes. If the task changes, its brief goes back to the standard one.
- **It needs Claude Code,** installed and signed in. The agent that does the work can be any destination.

Every model reads the same instructions. In a small trial on three Meridian issues, each draft took about a minute:

| Model | Typical time | Average cost | What we saw |
| --- | --- | --- | --- |
| Claude Opus | 71 seconds | $1.13 | The most detail, and the most problems found before work began |
| Claude Sonnet | 47 to 52 seconds | $0.29 to $0.38 | Most of the same findings in a shorter brief |
| Claude Haiku | 47 seconds | $0.02 | Accurate on what we checked, with weaker suggestions and fewer questions |

We compared the briefs, not the work agents did from them. Bigger projects cost more. You can also enter another Claude model ID in Settings.

### Send related work together

When related tasks sit in different projects, you can send them with one approval. Each task still gets its own session, and T3 Code shows the sessions as one group. Groups need T3 Code. If you usually send elsewhere, the page can use T3 just this once.

- **From a theme**, choose **Send together** when at least two of its tasks are ready in different projects. Name the group, leave tasks out, read the briefs and choose the agent. Tasks that can't go yet are listed with the reason.
- **From Morning dispatch**, choose **Group related tasks**, name the group and tick at least two rows in different projects. The rest of the list goes out as usual.
- **Into a group T3 Code already has**, pick it under **Group** on either page. One task is enough. The list covers groups with a thread in a project Meridian reads, and leaves out groups whose threads are all settled. Meridian only reads your groups. The new sessions join with the group's own name and icon.
- **Later**, a task that was waiting offers **Send with** and the group's name on its page once it's ready.

Each brief ends with the shared outcome, the titles of the other tasks and their projects, and a step that asks the agent to put its own session in the group. **One project's task title therefore appears in another project's brief.** The brief tells the agent to keep it out of commits, issues and pull requests. Read the brief before sending if a title is private.

The turn panel counts how many of a group are back. The review desk names the group and says where the others are, but you judge each session on its own. A group pays nothing extra. If an agent skips the grouping step, its work carries on and the task says **Not grouped in T3**.

### Review desk

When an agent returns, or when pull requests merge in a tracked project, open the review desk from the turn panel. It gathers what you need to judge the work: the finish line, the checks and the change, with the agent's report for sessions sent from Meridian. Places to look first are at the top. A mark there is a place to look, not a fault.

The desk asks one question at a time. For merged work it asks **Is this good to keep?** For a session that came back, it asks whether the pull request is ready to merge or the work is done, or [what to do with a scout's report](#when-a-scout-says-whats-left). When one thing is left on a task and it needs you, it asks [whether that's done](#the-last-thing-left-for-you). The answers look alike, because neither is the one the game wants.

Pull requests in the same project that merged within ten minutes of the last form one batch, wherever the work started. A batch lists its pull requests with links to where each is hosted, its linked tasks and finish lines, combined checks and changed files with the riskiest files first. On Azure DevOps, open pull requests and completed batches also show build and policy results, pull request statuses and reviewers' votes, with reviewing, voting and completing one click away in Azure DevOps. Very large batches start with the highest-priority parts and say what was left out.

- **Three answers make the day, and the day pays once.** An answer is a verdict on a batch, or what you say about the last thing left on a task. What you do with a scout's report doesn't count, because nothing has been built yet. The third answer pays about a third of your usual day, and never less than 30 gold. Your usual day is the middle one of your last seven days with gold, leaving out what the desk paid. The desk shows the amount before you answer. When fewer than three of your batches merge, judge them all and the day is made the next morning, once every code host where your work merged that week has answered and nothing else has turned up.
- **Three is a minimum.** Each day the desk offers the riskiest waiting batch first, then another risky batch from a different city if one is waiting, then one picked at random for that day from the rest. After the third answer it says what each one did and offers another question. You can go on for as long as you like. More answers pay nothing extra, and Meridian never shows a count of unjudged work. A missed day has no penalty and breaks no streak.
- **Both answers count the same.** They are **Keep it** and **Something’s off**, and the Chronicle records them as accepted and a problem found. Choosing **Something’s off** drafts a **Follow-up** task from your notes with a finish line, ready to save or send to an agent. Any personal batch you leave unjudged settles overnight as a light accept and pays what its merges already earned.
- **You hear whether you were right.** Three mornings after a verdict, the **Morning report** says what happened. An accept held up if no later work had to repair the batch by then. A problem was real if its follow-up is finished. If Meridian can’t tell yet, it keeps checking for a week from the verdict, and then the report says why it couldn’t. Being right pays no gold, and being wrong takes none away. Meridian follows a day’s first three verdicts. A verdict you gave when the desk still paid for being right keeps the amount it was promised.
- **Teammate changes stay on your computer.** When none of your own work is waiting, the desk can offer a teammate's merged change from a shared project so you still have something real to judge. It counts toward the three but can’t make a short day, because Meridian doesn’t keep a full list of teammates’ work. It stays local to your save, never appears in the Chronicle or a play report, is never scored against anyone, and only drafts a private note if you choose **Something’s off**. Three mornings later, the report asks you whether you were right, because no agent reads a teammate’s work. The question names the city and the change’s number, and nobody else sees your answer.

#### When an agent brings work back

The desk asks **Is this ready to merge?**, or **Is this done?** when there's no pull request. If a check failed, the branch conflicts or a reviewer asked for changes, it asks **Send this back?** instead. The answer to this question doesn't count toward the three.

The card starts with the task's finish line. Each point says how the agent checked it, or that only you can say. Below that are what changed, the catch, what to look at first with a few of the changed lines, what the agent didn't check, the checks and what a merge will do to the task. Meridian asks every agent for these lines. If an agent leaves one out, the card says so, and if it leaves them all out, you see how its report begins. The whole report and every changed file open under the card.

- **Something's off** opens a box for what should change. It goes to the same agent, on the same branch. Meridian adds which pull request to update and anything that failed, and **Read the whole message** shows all of it before you send. What you type stays in your browser until you send it, even after a reload, and it never goes into the save. **Add a note** beside a changed file starts a line for that file.
- **Get a second opinion** sends a new agent to check the work. It's told not to change anything.
- **Merge on GitHub** opens the pull request. Meridian never merges for you, and it only reads from the code host and your checkout. On Azure DevOps the button names it instead.
- **Mark it done** finishes a task that has no pull request, once you judge the work done.
- **Stop watching** leaves the task open and the session alone, and the desk moves on.

When an agent finishes an errand, the card also shows what Meridian can still see in Git. It checks your checkout and refreshes any GitHub or package information the errand needs. You earn gold automatically once the evidence confirms the work. If the errand stays open, choose **Check again**, keep the items you want to leave alone, or leave the whole errand be.

An agent that stopped to ask you something still has the older page, with its last message and a button that opens the session.

#### The last thing left for you

Some work ends with something only you can do, such as hearing a bell ring from the pier. When that's the only thing left on a task, the desk shows what merged and asks **Is this done?**

- **It's done** ticks it. Nothing is left, so the card reminds you to close the issue or work item. Meridian never closes it for you.
- **Something's off** drafts a follow-up with the finish line filled in. Say what you saw, then save it for the next Morning dispatch or draft it for an agent now.
- **Not yet** puts it away until more of the task merges. It doesn't count toward the three.

The desk brings this up by itself when the newest change merged within the last week, after any sessions that are waiting and before merged batches. Older ones wait under **Yours** in Morning dispatch, and choosing one there opens the same card. It asks only about a task labeled `ready-for-human` that has no open pull request and says what's left, in its own words or in a scout's list. If two or more things are left, the task's page lists them instead. The same merged work is asked about once and counts once.

### Daily agent

Turn on the **Daily agent** in **Settings → Agents** if you want a read-only pass that names each merged batch’s kind of work and links repair batches to the earlier batch they fixed. It is off by default and separate from on-demand advisor passes. Meridian stays fully playable with it off, offline, or failing.

- **Cadence:** Runs at most once per turn day (4 a.m. to 4 a.m.), plus once when a city reaches 12, 24, or 36 completions. Settings records each run’s trigger, date/time, chosen agent, and status.
- **Kinds of work:** Assigns one kind per batch: `release`, `feature`, `repair`, `test or security`, `writing`, `research and data`, or `not sure`.
- **Callings:** At 12 completions, those kinds suggest what the city is known for. See [callings](#callings).
- **Repair links and disputes:** When a batch is classified as a `repair` of an earlier batch in the same project, the daily agent attaches a one-line reason. You can read the reason and choose **Dispute link** (with an optional note) on the repair batch’s review desk, on the earlier batch’s review desk, or in **Settings → Agents**. Your dispute persists in your save and is never overwritten by later runs; you can also undo it there.
- **What held up:** The daily agent’s repair links decide whether an accept held up. A batch with no repair linked counts only once the agent has sorted the later work in that project. If a link is wrong, choose **#9 wasn’t a repair** (with that pull request’s number) in the morning report, or dispute it on the desk. Your verdict then counts as right. With the daily agent off, the report asks you: **It held up** or **It needed a repair**. Your answer counts the same way.
- **How often work needed a repair:** **Chronicle** counts how many light accepts and random picks later needed one. It gives a percentage once there are ten to count.
- **Read-only boundary and privacy:** The Settings section names what the daily agent reads (merged PR titles, linked task titles, bounded changed file paths and diffs for batches being sorted, and earlier batch titles in the same project), which agent runs it, that external CLIs may cost money, and how to turn it off immediately. Claude Code, Codex, and GitHub Copilot run in an empty temporary folder with tools disabled (read-only mode) and cannot edit files, run project code, or write to GitHub or Azure DevOps. **Practice daily agent (offline)** runs locally with zero tokens and no network calls. Private task memos, Obsidian notes, and local checkout paths stay out, and diffs, prompts, and raw transcripts are never saved to `save.json` or `activity.json`. Replies outside the expected JSON schema are rejected without changing your save.

### Callings

A calling is what a city is known for: a **Shipyard** (releases), **Workshop** (features), **Forge** (repairs), **Bastion** (tests and security), **Library** (writing) or **Academy** (research and data). It shows beside the city’s level on the map, in its panel and in its town square. A calling pays nothing and changes no level, wonder, age or tribute.

- **With the daily agent on,** a city gets its calling at 12 completions, from the most common kind of work among its sorted batches. The daily agent looks again at 24 and 36, and the calling stays put in between. A city already past 12 gets one when you turn the agent on, or after its next run if there are batches left to sort.
- **It needs three sorted batches of the same kind.** A city past 12 with fewer waits, and gets its calling as soon as a sort brings it to three. `not sure` never counts, and a tie keeps the calling the city already has.
- **See why in the city’s panel.** It lists up to three of the batches behind the suggestion, as they were on the day it was made.
- **You have the last word.** Choose a different calling in the panel and it stays until you change it. Later looks only update the suggestion, and one click goes back to it.
- **With the daily agent off,** pick a calling yourself once the city has its first completion. Turning the agent off keeps the callings you have.

A city on the map with 36 completions can raise a **district** that suits its calling. Open the city and choose **Break ground** in its panel, or **See it on the map** to look first at where it would stand.

| Step | What appears | Price |
| --- | --- | --- |
| Break ground | The foundations | One usual day |
| Raise the walls | Walls, a scaffold and a crane | Two usual days |
| Finish | The district, painted in its region’s style | Three usual days |

A usual day is the middle of your last seven days that earned gold, not counting today, and at least 50 gold. All three prices are set when you break ground, so earning more later never raises them. A district pays nothing and changes no level, wonder, age or tribute.

The district stands on the map and on the castle lawn in the town square, and its windows light up when the day closes. If the calling changes, the old district stays and can still be finished, and the new calling can raise its own on the city’s second site. A city has room for two. They stay with the project when it moves, take the style of the new region, and wait if it leaves the map.

### Optional advisor passes

Turn on **On-demand advisor passes** in **Settings → Agents** if you want read-only help prioritizing work or checking a review. It starts off and is never required to play or earn gold.

When enabled, you can run a pass on demand from six places:

- **What next?** in Tasks combines recent merged batches with ready open tasks to suggest what to judge, plan or do next and spot cross-project themes.
- **Check against finish line** on a merged batch's review desk compares its checks and top diffs against linked finish lines and points to files worth a closer look.
- **Pre-flight check** in Morning dispatch flags candidate tasks that imply human decisions, lack finish lines or mention informal prerequisites.
- **Check drift & gaps** in a city's roadmap drawer compares the roadmap file against recent merges and open tasks. Your roadmap verdict still outranks any pass.
- **Draft from recent work** in Close the day (and **Reflect on the week** in Chronicle) summarizes the last seven days of batches, verdicts and completions and drafts a Chronicle entry you can edit or insert.
- **Spot connections** in Campaigns and The Athenaeum suggests candidate Campaigns from loose tasks and, when you opt in, links Athenaeum inquiry titles to coding cities.

Every pass previews its selected projects, sent fields, excluded data, chosen agent and estimated size before anything runs. Claude Code, Codex and GitHub Copilot run in an empty temporary folder with tools disabled or denied and may use provider tokens; **Practice advisor (offline)** runs locally at zero cost. Advisor passes never run on background checks, edit files or hosts, change gold, or save diffs, private memos or results to `save.json` or `activity.json`.

### Draft one task

For a quick handoff, press **⌘/Ctrl+K**, type a search and press **⌘/Ctrl+Enter** to draft the first task when eligible. The session icon on a task row opens the same draft. Review the text and destination, then press **⌘/Ctrl+Enter** in the message box to send. Enter alone adds a line.

With T3 selected, the following options apply.

- **New session** uses the provider, model, effort and workspace shown. Meridian remembers the last successfully started agent for this checkout in the current tab. **Effort** lists the levels the chosen model supports. **Default** leaves the choice to T3. The workspace still defaults by task type.
- **Existing session** uses that thread’s agent, context and workspace. Select it in the list to bring your edited task along. **Send task** queues work if the agent is busy. Meridian checks for pending questions before dispatch because T3 treats a message as an answer when waiting. Resolve those questions in T3 or pick another session.
- Reopening a sent task opens its session. A failed send keeps the draft open, or tells you if you have closed it. If T3 never confirms a new session for a task, the task shows **Check session**, and Meridian looks for it before it starts another. For a reply or a session without a task, check T3 before retrying.

### Set up and review T3 sessions

1. Choose **Start T3 Code** if the local server is stopped. T3 opens its own browser tab. Configure a signed-in coding agent there, then return to Meridian. If T3 is already running, Meridian uses that host. Pair an unrecognized browser in T3.
2. Select a project. **Add project to T3** registers that exact checkout. Adding a project and preparing a draft send no instructions to a model.
3. Review the message, provider, model and workspace. Choose **Project default** when available or pick a provider such as Codex, Claude Code or Antigravity. Each provider opens on its preferred model, and a new session starts with the first of these: Claude Opus 5.6, Gemini Neon, then GPT-6.3 Astra. To change them, edit `_DEFAULT_MODELS` in `sessions.py`. Changing provider updates the model list. Choose **Other…** to enter a provider instance or model ID. Catalog entries still require a working provider in T3. Ordinary sessions default to a new worktree from the branch shown, which excludes uncommitted changes. Errands about uncommitted, unpushed or old work default to the current checkout so the agent can see it.
4. **Start session** sends the displayed instructions. **T3 permissions may allow full access**, including shell commands and changes to files. Provider usage may incur charges. Review issue excerpts, branch names and other local details before sending. The draft omits the separate *My notes* field. Text you add yourself goes to T3.
5. Choose a thread to see its status and last 20 messages. The panel refreshes every 15 seconds while visible. **Send reply** can queue work or answer a pending question. Use **Open in T3** for the full conversation, approvals, diffs and stop controls. If a send times out, check the thread before trying again.

Sessions use [T3 Code’s host CLI](https://t3.codes/docs/outside-agents#host-scripts-t3-thread), tested with [0.1.17](https://github.com/pingdotgg/t3code/releases/tag/v0.1.17). The optional integration looks for `t3` on PATH, in `~/.local/bin` or in this checkout’s ignored `.cache/t3/0.1.17/` runtime. On a fresh checkout, follow the [T3 installation guide](https://t3.codes/docs/install). The game itself needs no T3 installation. Restart an older Meridian server after updating the Python code.

Meridian uses the local T3 home (`T3CODE_HOME` or `~/.t3`). It reads runtime metadata, provider settings, model lists and the active project registry in read-only mode. The models come from what each signed-in provider last reported to T3 in `caches/`, which can be newer than T3’s published manifest. The manifest fills in for a provider with no report. If the T3 database schema changes, matching may need an update. T3 owns its sessions and stays running when you close the panel. Drafts live only in the open panel. For a sent task, the save keeps the T3 thread ID, the project, the mode and the time. For a group, it also keeps the name, the shared outcome and which tasks went or may follow. Checks you take from a scout's report are saved on the task. No transcript, prompt or T3 credential is written to the game save or activity journal. While sent work is out, Meridian asks T3 for its status about every 45 seconds when the map is in view. Starting or finishing an agent session pays no rewards. Errands still require a later Git survey.

## Follow a campaign

Related tickets form campaigns: a ticket folder, a parent issue or a chain of prerequisites. Open **Tasks → Campaigns** to see each one as a road with an order and an end.

- **Follow one** to keep its next step on the map. You can follow one at a time. Following it changes what Meridian suggests, not what it pays.
- **The end stays where it was.** New tickets wait outside the campaign until you add them, so the finish doesn't keep moving.
- **When it ends**, its story joins the Chronicle and a pennant flies by its city.

Parent/child links and blockers come from GitHub issues and Azure DevOps work items, so they appear after the next refresh. An open blocker on GitHub or open predecessor work item on Azure DevOps holds a task back here too.

## Repo cleanup

Choose **Repo cleanup** in a city or a blank session to review an editable draft. Use **New task → Repo cleanup** to put the checklist on your turn. When you copy a brief or draft that task for an agent, Meridian uses the project's latest inventory to add checks. Coding task briefs include stack guidance automatically. For a freeform new session, **Add repo checks** appends the guidance without assigning cleanup work.

The agent should establish a baseline, follow callers and build inputs, then work through related improvements. It can remove verified dead files and dependencies. It should preserve other people's changes, explain uncertain removals and report commands, failures and gaps in verification. Review the diff before committing. These instructions guide the agent. The selected agent controls its actual permissions.

**Repo cleanup** and **Finish or delete old branches** both ask the agent to remove verified, inactive local branches and linked worktrees. The agent checks integration against the default branch, protects active work and local data, and reports what it removed or kept. It previews stale worktree records before pruning. Forced removal and remote branch deletion stay out of scope. Meridian’s survey remains read-only.

Meridian looks for project markers and source files at the checkout root. Mixed projects can receive several sets of checks. For nested packages and unfamiliar stacks, the draft asks the agent to inspect the affected directories and follow local instructions and CI. Rescan local projects in Settings after changing project structure.

- **R packages** prefer [S7](https://rconsortium.github.io/S7/articles/compatibility.html) for object-oriented code. Keep S3 or S4 when a specific compatibility or dispatch requirement warrants it, document the reason and test it. Follow [tidyverse design](https://design.tidyverse.org/) and [style](https://style.tidyverse.org/), r-lib conventions, [Air](https://posit-dev.github.io/air/cli.html), [Jarl](https://jarl.etiennebacher.com/), testthat and [package checks](https://devtools.r-lib.org/reference/check.html). Review [snapshot changes](https://testthat.r-lib.org/reference/expect_snapshot.html) individually.
- **Python** favors [uv with a locked environment](https://docs.astral.sh/uv/concepts/projects/sync/), [Ruff](https://docs.astral.sh/ruff/), [ty](https://docs.astral.sh/ty/) and pytest where the project supports them.
- **JavaScript and TypeScript** use the project's package manager and [scripts](https://docs.npmjs.com/cli/v11/commands/npm-run/). For UI work, [test user-visible behavior](https://playwright.dev/docs/best-practices) in a browser.

## Keep the realm lit

Meridian surveys the Git checkouts behind your cities and turns what it finds into play.

- **Mist shows neglect.** Every city has a rhythm: weekly, monthly, quarterly or resting. A commit in the checkout, a merged PR, a closed issue or a finished task counts as a visit. A city stays lit within its rhythm, fades after it and goes under mist at twice its length. Nothing you earned is lost. A misted city sends no tribute, and the bounty for returning grows with time. Projects start monthly. Repositories owned by someone else start at rest unless you committed there in the last 90 days. The lantern in the top bar counts lit cities and opens the projects that need you.
- **Errands are real chores.** The round badges on the map mark uncommitted changes left for two days, commits unpushed for a day, branches untouched for a month, a missing remote and a branch at least five commits behind. An errand has no checkbox. It pays when a later survey finds the work done. Old branches come five at a time. **Copy brief** hands an errand to a coding agent with the evidence and a finish line. Use **Keep** on individual branches, files or unpushed branches—or **Leave these be** / **Keep remaining & complete**—so items you mean to preserve stay quiet while new ones still appear. When Git proves real items were removed and you keep the rest, the errand clears and pays; leaving items without removing any waives them with no reward. Review or restore kept items under **Left alone** in the city's panel.
- **A turn is one real day.** It runs from 4 a.m. to 4 a.m. by your computer's clock and settles itself the next time Meridian opens. You can [close it yourself](#close-the-day) for the same gold. Days without work cost nothing. If GitHub reports work after its day has settled, it still counts for that day and you get any difference.
- **Decrees give each turn a trade.** The council offers three decrees suited to today’s board, including the affordable one with the best estimated return (and **Hear the Court** only when enough batches are waiting). Each card shows what it pays, its catch and an estimate for today’s board. A decree lasts one day and counts from the moment you choose it. You can swap it until you finish something or record a verdict; switching off **The Fox’s Wager** before earning anything refunds its 20-gold stake. Catches never remove gold, levels or progress already earned. Both **Close the day** and the **Morning report** show what the decree earned and what it gave up.

| Decree | Pays | Catch |
| --- | --- | --- |
| Night of Lanterns | Double bounties for lifting mist | Lit cities send half tribute |
| Clear the Harbors | +15 gold per repository errand | Planned tasks lose their 5-gold bonus |
| Open the Roads | +20 gold for unblocking work, resupply or Keystone defenses | No Guildhall bonus today |
| The Grand Tour | +15 gold for your first completion in up to four cities | Later tasks in the same city pay the 2-gold minimum |
| One Great Work | +5 gold per repeat in a city, up to 40 | Other cities send no tribute |
| The Fox’s Wager | +60 gold for finishing all three planned orders | Costs 20 gold upfront to enter |
| Hold the Walls | +25 gold per defense errand | Wonder building pauses today |
| Open the Gates | +10 gold for diplomacy | No Observatory bonus today |
| Hear the Court | Making the day at the review desk pays 30 extra (when enough batches wait) | Morning dispatch suggests one fewer build |
- **Tribute rewards breadth.** Finish at least one thing in a day and each lit city sends 2 gold plus its level, up to 12, when the day ends. Fading cities send half. If at least six cities are awake and all of them are lit, tribute rises by half.
- **The map follows your attention.** When a project off the map is busy and a city has been quiet for 60 days, **Projects** offers to swap them. The displaced project keeps its progress.

| Errand | Bounty | Clears when |
| --- | --- | --- |
| Return to a quiet city | 25 to 75 | You commit, merge or finish a task there |
| Commit or clear changes | 15 to 40 | The working tree is clean, or the old changes are committed |
| Push commits | 10 to 35 | Every commit on a tracked branch is on a remote. If a branch and its remote copy each have commits the other lacks, the errand asks you to compare them |
| Finish or delete old branches | 20 to 30 | Five fewer remain |
| Add a remote backup | 30 | The repository has a remote |
| Pull commits | 5 | The branch is fewer than five behind |
| Sweep repo detritus | 15 to 30 | Tracked junk, oversized blobs, prunable worktrees and lockfile drift are cleaned or kept |
| Clear forgotten stashes | 15 to 25 | No Git stashes remain older than 14 days |
| Resolve merge conflicts | 25 to 35 | No unfinished merge/rebase or conflict markers remain |
| Repair broken CI | 30 to 50 | Default-branch status checks pass on GitHub. Jobs GitHub never started, for example over a spending limit, don't count as broken |
| Clear CRAN check alert | 35 to 55 | CRAN and R-universe package checks return OK |
| Unstick stale pull requests | 20 to 35 | No open PRs have merge conflicts or 21+ days of silence |
| Answer aging issues | 20 to 35 | External issues have a reply and aging bugs are triaged |
| Patch security advisories (CVEs) | 50 to 115 | No unwaived advisory remains in Dependabot or, as OSV.dev reads it, in the default branch's lockfiles. [A lookout](#defend-your-cities) pays nothing |
| Seal exposed secret | 75 | No open secret-scanning alerts or tracked `.env`/key files remain |
| Tend cooling drafts *(Athenaeum)* | 10 to 20 | The draft is updated, promoted, archived, or kept |
| Review aging follow-ups *(Athenaeum)* | 10 to 20 | Open checkboxes in older notes are checked off, moved, or kept |
| Sort inbox notes *(Athenaeum)* | 10 to 20 | Inbox notes are filed into an Estate or kept |

Bounties grow by 1 gold every three days, up to the maximum shown. Decrees (including **Hold the Walls** for defenses and **Open the Gates** for diplomacy), the turn plan and wonders add to them.

### Defend your cities

Unaddressed issues, repo detritus, broken CI, CRAN check warnings/errors, exposed secrets and dependency CVEs escalate visually across four tiers without ever erasing earned levels or wonders:

- **Cluttered** (detritus, forgotten stashes): visual ivy/clutter and cleanup bounties; full tribute continues.
- **Walls strained** (failing CI, failing CRAN checks, merge conflicts, stale PRs, unanswered external issues): storm overlay; halves daily tribute in Standard mode.
- **Under raid** (high/moderate CVEs from Dependabot, or from OSV.dev for the lockfiles on the remote's default branch as of your last fetch): watchfire aura; pauses city tribute until patched or dismissed.
- **Under siege** (critical CVEs or exposed secrets): crimson siege aura; pauses tribute and blocks the realm-wide radiant bonus until lifted, posting a high-value defense bounty with an agent brief.

Sometimes no release fixes an advisory yet. The errand says **no fix yet**, and you can:

- **Post a lookout.** The advisory is set aside and stops holding up tribute. It pays no gold. When GitHub or OSV.dev lists a fixed release, the errand comes back and tells you. Until then it stays under **On lookout** in the city’s panel, where **Bring it back** returns it early.
- **Find a way around it.** The brief asks an agent whether the project uses the affected code, and how to remove or replace the package. The errand pays as usual once the alert is gone.

**Leave these be** dismisses an advisory for good, even after a fix ships.

Switch **Peril: Standard / Cozy** in **Settings** if you want visuals and bounties without reducing tribute. Resting cities remain peaceful, and individual files, branches or CVEs can be kept/dismissed cleanly.

### Play well with others

Sharing your work is encouraged and never required—core Ages, Wonders and City stages remain 100% achievable solo.

- **Harbor & world standing** inside each city panel surfaces GitHub stars, forks, external contributors, releases (with asset downloads), community profile health, and—for **public repositories** or explicitly mapped packages—CRAN/R-universe, PyPI, npm and crates.io download stats and reverse dependencies.
- **One-time world milestones** (published packages, star & download tiers, first external contributor, 100% community profile, blog posts and Hacker News mentions) are recorded in the Chronicle with bonus gold. Repositories you only follow or have checked out don’t count toward these milestones or your world stage totals. Your own pull requests merged there still earn treaties.
- **Log a dispatch** in any city panel or Chronicle lets you record blog posts, talks, podcasts or social posts manually.
- Optional outreach sources live in `.private/portfolio.json`:

```json
{
  "groups": ["work"],
  "names": { "my-api": "My API" },
  "outreach": {
    "feeds": ["https://example.com/blog/index.xml"],
    "bluesky": "handle.bsky.social",
    "mastodon": "https://mastodon.social/@handle",
    "orcid": "0000-0000-0000-0000",
    "dois": { "my-pkg": "10.5281/zenodo.12345" }
  }
}
```

Private repository names are never sent to public package registries or Hacker News. OSV.dev is asked only about lockfile packages that came from a public registry, so your own workspace packages and private registries stay on your machine. When GitHub or OSV.dev does not answer, errands wait for the next check. Suspected local secret files are flagged by filename only—their contents are never read, saved or sent in briefs.

## Know where a project is going

Each city says whether its project has a roadmap worth following. Hover over a city for the label. Open the city and select it to see the evidence, or choose **Projects → Needs a roadmap** for the mapped projects still without one. A scroll on the nameplate marks a roadmap you called compelling.

Meridian looks for a Markdown or Quarto file with *roadmap* in its name, up to two folders deep, then for a Roadmap section in the README. It skips files Git ignores. It quotes the line that answers each question:

| Question | What counts |
| --- | --- |
| Where is it going? | A goal, purpose, audience or outcome |
| What comes next? | A named milestone, phase, version or priority |
| How will you know it worked? | Exit or acceptance criteria, or “complete when…” |
| What can wait? | Later work, or work left out |
| Which open work leads there? | Full issue links or `.scratch` ticket paths that match open tasks |

| Label | What it means |
| --- | --- |
| No roadmap | No file or README section was found |
| Roadmap has gaps | The scan found no answer to at least one question |
| Roadmap out of date | It is at least 90 days old and the project has recent commits |
| Roadmap awaits your verdict | Every question has an answer |
| Compelling roadmap, or not compelling yet | You read it and said so |

- **You give the verdict.** The scan matches words, so it can miss an answer phrased another way and can’t judge a plan. **It’s compelling** and **Not yet** outrank the checks. A verdict lasts 90 days or until the roadmap’s headings change, so ticking off an item keeps it.
- **Draft roadmap** drafts a session that reads the project, weighs at least two directions and proposes one page in a draft PR. The other directions come back in its report. **Copy brief** gives you the same text. The label updates once the roadmap reaches your checkout.
- Repositories owned by someone else show no label. A resting project stays off the **Needs a roadmap** list. Roadmaps pay no gold.

### Design choices

- **Keep one page that is easy to change.** The [GOV.UK Service Manual](https://www.gov.uk/service-manual/agile-delivery/developing-a-roadmap) describes a roadmap as a plan that is easy to understand, simple to adjust and moves toward a vision in steps.
- **Say what can wait.** [Now-Next-Later roadmaps](https://www.prodpad.com/glossary/now-next-later-roadmap/) sort work by confidence and leave out dates that nobody can keep.

## Grow through the ages

Coding agents can close dozens of tasks in an afternoon. If progress followed volume, the game would be over in a day. Its long goals follow your attention instead.

- **Active days** count once across the realm. Finish work in one city or ten and you earn one active day. Pulling commits and studying in an Estate don't count. Quiet days cost nothing.
- **Pay tapers within a day.** A city's first three tasks pay 10 gold each, the next three pay 5 and the rest pay 2 (unless **The Grand Tour** drops repeat tasks in the same city to 2). It resets overnight. Errand bounties and decrees are never reduced by tapering.
- **Wonders come first.** The price of each grows by half its base cost, from the moment you break its ground, until all nine stand.
- **Each age asks for three things.** Bring every wonder up to the present age, finish any three deeds and earn 20 more active days. The Golden Age takes 20 active days in all, the Age of Lanterns 40, then 60, 80 and so on. At five days a week, you can reach the Golden Age in four weeks and Lanterns in eight if your wonders and deeds are ready. **Build wonders** shows your progress. Begin the new age when you are ready.
- **Sound judgment is one of the deeds.** Give eight verdicts that hold up for the Golden Age, 16 in all for the Age of Lanterns and eight more for each age after that. One verdict a day is enough. Verdicts from before Meridian checked them don’t count. You never need this deed, because any three will do.
- **A new age lets every wonder rise one rank.** Each rank adds its bonus again, and each price is 10% higher than the last. The ages never run out.

### Build a wonder

1. **Choose its ground.** Select the wonder in the top bar when it says **Ready to build**, or press **B** for the plans. Each region offers five named places. The one that suits the wonder best comes first, and you see it standing there before you pay.
2. **Break ground.** Gold is spent once, here. Each region can raise one wonder at a time.
3. **Finish three tasks** in any project. The first puts up the walls, the second sets the crown and the third unveils the wonder. Its bonus and its part in the next age start then.

The map waits to show each step until you are looking at it. Any click or **Escape** skips a ceremony, and with reduced motion you see the result without one. In a later age a wonder rises a rank where it stands, in the same three steps. Wonders you built before this version keep their bonuses and take the ground that suits them.

Existing saves keep their ages, gold, wonders, levels and discoveries. Meridian counts active days and deeds from the Chronicle, including full plans from older turns. If your old city-days put you farther along, **Build wonders** shows how many days carried over. Later voyages still count each city separately.

### Raise a folly

A **folly** is a large decoration for the world map. It pays nothing and changes no level, wonder, age or tribute. Once your first wonder stands, **Build wonders** shows all five with their prices:

| Folly | Price | What moves |
| --- | --- | --- |
| The Great Sundial | 2 usual days | It catches the sun |
| The Cascade Fountain | 3 usual days | The spray glints |
| The Lantern Tree | 5 usual days | Petals drift off |
| The Moon Gate | 8 usual days | Its lantern sways |
| The Starlight Wheel | 12 usual days | It turns slowly |

A usual day is the middle of your last seven days that earned gold, not counting today, and at least 50 gold. There is one of each in the realm.

1. **Choose a spot.** Each region has three, all in open water or sky. The folly stands there as it will look, in that region’s style, before you pay. The left and right arrows try each spot, and the region arrows try another region.
2. **Raise it.** Press **Enter** or the button to pay, and it rises at once. **Escape** leaves without spending anything.

**Saving for one?** Lay its footing for one usual day. That counts toward the price and sets it, so earning more later never raises it. A flag on the map and the top bar show what is left. The rest of your gold stays yours to spend. You can have one footing at a time, and giving it up returns its gold.

Select a folly on the map to **Move** it or **Put away**, for free. Follies light up when the day closes, and hold still with reduced motion.

## Learn through breakthroughs

Select **Breakthroughs** in the top bar, press **K** on the map, or open `#breakthroughs` to enter the **Hall of Breakthroughs**. Choose one breakthrough from the history of science at a time. Switching keeps all saved progress.

- **Steady pacing.** Each breakthrough takes about four working days, shown in days left rather than points. A day with finished work counts once regardless of how many projects you run, and each verdict that held up nudges it forward too. Missed days cost nothing, and gold can never buy breakthrough progress.
- **Sparks.** Each breakthrough names one kind of real work—such as finishing a writing task, shipping a release, closing three days, finding a problem in a batch, finishing a scout or inquiry task, or clearing a repair errand—that moves it a third of the way once, without a daily agent.
- **Stories, art and music.** Finishing a breakthrough unveils its original painting, a one-minute global story (tracing earlier chapters in China and the Islamic world before Europe, alongside harms and people left out), verified sources and a new choice in Meridian, accompanied by an unveiling fanfare and era chamber themes. Finished breakthroughs join the **Chronicle** and stay readable anytime. Finishing four of a set’s six counts as a deed toward the next age.
- **Next-morning check.** The morning after a breakthrough completes, the Morning report and Hall offer one optional question about the story. A right answer adds a little extra progress; a wrong answer reveals the right one and its explanation at zero cost.
- **Six new choices.** Before its breakthrough is complete, each choice stays absent from the interface:
  - **Paper** lets you pay gold to draw three fresh council decrees before proclaiming one.
  - **Printing** lets you pay gold to open a fourth plan slot for the day.
  - **Mechanical Clock** lets you pay gold to open one extra build slot in Morning dispatch (never starting an agent automatically, and respecting review limits).
  - **Distillation** lets you swap one offered merged batch on the review desk for another waiting batch (you cannot skip the riskiest batch two days in a row).
  - **Glass Lenses** previews tomorrow morning’s council decrees inside **Close the day**.
  - **Blast Furnace** lets you break ground on two wonders at once in the same region.
  Prices for the three gold purchases scale with your recent daily income, rise with each purchase that day, reset overnight, and can be undone for a full refund until used.
- **Private story packs.** Teams, classes and groups can place local JSON story packs and artwork inside `.private/story-packs/` (ignored by Git). Packs can reuse existing Meridian unlocks but cannot define rules or run code; broken packs report plain-English diagnostics under **Settings → Gameplay and sound** without stopping the game, and removing a pack preserves earned progress and unlocks while hiding its stories. See [the story pack guide](docs/story-packs/README.md) and the included *Harbor Crafts* sample pack.

### Design choices

- **Give work a finish line.** [Anthropic's guide to Claude Code](https://code.claude.com/docs/en/best-practices) recommends giving an agent a check it can run, settling the plan before building and reviewing in a fresh session. Build, Scout and Second opinion follow those steps.
- **Keep prompts short.** Current models plan and check their work without being told. Briefs state the outcome, the limits with their reasons, and how to hand the work back. A model that drafts one is told what usually helps, then left to choose its length and shape.
- **Protect review time.** [Managing coding agents](https://addyosmani.com/blog/coding-agents-manager/) describes review as the bottleneck and suggests limiting work in progress. Returned work therefore comes before new work.
- **Reward progress you can feel.** [Amabile and Kramer's diary study](https://www.library.hbs.edu/working-knowledge/how-small-wins-unleash-creativity) links good work days to small steps forward. Every completion still changes a city, even when it pays 2 gold.
- **Let long goals grow faster than output.** Incremental games use [similar curves](https://www.gamedeveloper.com/design/the-math-of-idle-games-part-iii) to keep late goals meaningful. More agents can help build wonders, but they can't earn a second active day today.

## Walk the streets

Select the land or skyline above any city name or choose **Visit clearing / camp / village / city** in its task panel to step inside. The nameplate on the map opens tasks directly. A visit alone starts no timer, sends no agent, changes no task and earns no gold.

Copy the address while you're in town to return to that city. The link uses the project ID in this realm, as in `http://127.0.0.1:7842/#city/port-2`. When names match, **Projects** and the city heading show the host when known and the ID. If Meridian still has saved tasks for a missing checkout, the city opens as **Offline**. Restore the checkout and choose **Rescan local** in Settings. If Meridian can't find the city, choose **Browse projects** to find another one.

- Every city has distinct close-up views as it grows: an open wildflower clearing with surveyor stakes (`0`), a lantern-lit frontier campfire (`1–2`), a timber hamlet (`3–11`), a royal cobblestone market square with rising scaffolding (`12–23`), a crowned grand capital (`24–35`), and a twilight lantern festival (`36+`). Use the **Era lens** pill at the top to revisit earlier stages or glide between **Square**, **Terrace** and **Quay** viewpoints.
- From Market town onward, look past the rooftops for your region’s wonders. Select one on the skyline to learn where it stands and how far the builders have come.
- Watch for a pair of repairers, inspectors with plans, builders on a platform, or a release parade. Tap a crew or choose **Board → At work in town** to open the errand, review, session, or release. The square shows up to two groups from recent checks. On a quiet project, the market thins and a lantern keeper makes the rounds.
- Spend two minutes in town to see a full day. Porters stock the stalls, friends walk together, and lanterns come out at dusk. Festivals keep the stalls open late. Choose **Atmosphere → Time in town** to skip ahead, even while paused. This only changes the current visit. Choose **Natural** lighting to see the sky change too.
- Watch residents turn away as they head up the square. Tap one to see their face as they wave. A neighbor may answer.
- Tap visiting council advisors, the plaza **Board** (to plan, focus or finish real tasks right inside the square), glowing quay errands, returned agent satchels, the harbor bell, the fountain, the bay water, campfires, market stalls, airships or the harbor cat. On entry, the masons replay the most recent building. **History** opens the timeline with source links, and the camera icon saves a framed PNG postcard.
- Open **Craft** to commission cozy civic details (benches, courtyard blossom trees, brass harbor lamps, a harbor cat, a real-time brass sundial, bay swans, a square lute player, banner walks, a teahouse gazebo or a one-turn lantern night that lights the city on the world map), tap **Move** on placed props to arrange them across plaza spots, and customize a city's motto, specialty ware, crest and banner color. Open the **Scrapbook** icon (or the Guild Banner plaque) to see every milestone built in this city, open **Atmosphere** for lighting moods, weather (complete with rain umbrellas) and a persistent ambient soundscape mixer, or enter **Focus Sanctuary** while a 25-minute timer runs. Discovering islands in the Veiled Sea collects keepsakes on your Sea Chart shelf—and clicking drift bottles at sea surfaces memories from your Chronicle.
- Select a ship or its cargo in the lower right to inspect the manifest. A **Project route** follows a real prerequisite and opens the two linked tasks. **Merchant ships** connect projects through recent completions, with a coastal trip to a neighbor if a trading city has no other partners. At least one end of each route needs nine completions. The goods are fictional. Sailing, commissions and interactive toys never earn extra gold or renown and never alter task status on their own.
- Choose **Harbor** to watch the crew at work. When a ship brings goods in, the crane lowers a crate onto a handcart. Follow the red cap to the striped stall to see what the customer takes home. Exports travel the other way. Tap the crate, a worker or the stall to open the same manifest as the ship. The crew waits while you read.
- Select the ship's nameplate to visit its trading partner. The arrow next to the cargo brings the next ship into view. Drag to pan, scroll or pinch to zoom, and press **0** to recenter. The pause control stops city motion. With reduced motion enabled, the city opens on its finished skyline and waits for you to press play.

## Meet the council

Six advisors keep the realm running while you work. Two of them open each turn with a short exchange about what happened last turn, or about each other. None repeats until you have heard them all.

| Who | Role | Where to find them |
| --- | --- | --- |
| Tolliver, a fox | Mapmaker | On the turn panel and aboard the ship. Select him to ask what he would do next |
| Maud, an owl | Lamplighter | With the cities that have gone quiet |
| Dabney, an otter | Harbormaster | With errands, cargo and the morning dispatch |
| Ashlar, a badger | Master builder | At **Build wonders**, and behind every building in a square |
| Wren, a falcon | Courier | On project routes, and back with whatever your agents send |
| Hartley, a stag | Chronicler | In **Chronicle** and at **Close the day**, with the day's entry already written |

They speak up when something happens that is their business, and each then keeps quiet for ten minutes. Ordinary completions pass without comment. Tolliver opens the morning report. On a day with nothing to report, he says hello from the map. Errors and save problems are always plain. **Settings → Chatter** stops them speaking unasked.

Names and roles live in [public/cast.mjs](public/cast.mjs) and every line in [public/dialogue.mjs](public/dialogue.mjs).

## Watch the cities grow

Select the picture in the morning report to replay what changed. Use the arrows to tour the projects, or drag the timeline between **Then** and **Now**. Each step shows the work behind that change. Select a source title to open the original PR, issue or local task. **Chronicle → Watch your cities grow** also offers the last 24 hours and the full history. A city’s illustrated panel opens its full history directly.

Every city starts as open land. Finished tasks pitch a camp, then raise a village, a town and a landmark. Something visible changes with every task.

| Finished tasks | What stands there |
| --- | --- |
| 0 | Open land, with a preview of the first camp in the city's panel |
| 1 | A camp around a fire |
| 3 | A village, with a town square you can visit |
| 6 and 9 | A village green, then the first ship or airship |
| 12 and 18 | A market town, then a second neighborhood, with the landmark still in scaffolding |
| 24 | The finished landmark |
| 36 | A festival, which changes every twelve tasks |

Builders raise each new piece while you watch, and wait if a panel is covering the map. The first time you open this version, cities you already built keep everything they earned, and Meridian offers to replay the busiest one from its founding. The same rewards already used for levels and sailing drive all of this. Your progress follows the project when you move it, while the architecture belongs to its site. An unplaced project gets a preview until you give it a home.

Meridian remembers the identities of completions seen in this browser, separately from the save, after four seconds of focused viewing. On first use it compares against the last saved game. If storage is unavailable, the visit comparison works in memory. A hidden tab never marks activity seen. Replays never pay rewards, edit the save or write to GitHub. With reduced motion enabled, replays open on the final frame and wait for your input.

### Design choices

- **Make small actions satisfying.** The [Dorfromantik team’s design interview](https://www.gamedeveloper.com/business/sparking-joy-through-tile-placement-in-idyllic-village-builder-i-dorfromantik-i-) describes using small animations and sounds to make the most frequent action enjoyable. Here each completion changes the skyline, and the existing sound switch controls milestone chimes.
- **Let detail emerge from a simple action.** The [Townscaper development interview](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making) describes how simple inputs produce varied architecture. In Meridian, terrain determines the building sites, and existing work determines how they develop.
- **Keep the player in control.** [Ryan, Rigby and Przybylski’s research on motivation in games](https://selfdeterminationtheory.org/SDT/documents/2006_RyanRigbyPrzybylski_MandE.pdf) associates autonomy and competence with enjoyment. Meridian makes progress visible, keeps the tour optional and leaves cities standing during quiet weeks. Mist marks a neglected project without taking anything away, and resting a project is always an option.

## Watch the opening

A new game starts with a short film you can put your hands in. It is dark until Maud, the lamplighter, brings a lamp. Tolliver inks the map by it while Hartley narrates over him. Your own projects are lettered onto the map, Maud lights a lamp for each one, and Ashlar, the master builder, asks where to start. Before anyone can answer, Tuesday arrives as a bank of mist. Maud lends you her own lamp to sweep it away, and Ashlar's terms are simple: you finish things and she builds things. What follows is the brochure. Then the map is yours, and where you plant the flag is where Ashlar starts.

It takes about two minutes. Click, or press **Space**, to move along to the next line. **Esc** skips the rest. To see it again, choose **Settings → How to play → Watch the opening** or open [#prologue](http://127.0.0.1:7842/#prologue). A replay changes nothing in your game, and any city you have already built stays standing when the brochure folds away.

**Begin** turns the sound on, voices included, and **Begin without sound** leaves it off. On a new game this sets the sound switch, too. With reduced motion enabled, the story becomes pages you turn yourself. Without WebGL, it plays on a flat 2D view of the chart and map.

The lines are in [public/dialogue.mjs](public/dialogue.mjs) with all the others. Each one is [voiced and lip-synced](VOICES.md), so changing the words means recording them again. The music has [a brief of its own](MUSIC.md#the-opening).

## Watch a breakthrough

How do you turn a fishing net into a page? Open the [film reel](http://127.0.0.1:7842/films/reel.html#paper) while Meridian is running and press **Play** to hear Tolliver tell the story. The list has all 36 built-in breakthroughs. Each lasts 30 seconds. The reel runs on its own and never opens your save.

In a breakthrough story, the film takes the place of the still painting. The full story and its sources stay below it. Watching is optional. Private stories keep their own illustrations.

Use **Space** on the play button to pause or resume. Tab to the slider and use the arrow keys to move through the film. **Mute** leaves the captions on. The story follows the game's sound switch. With reduced motion on, you see one still per caption.

## Your first turn

A new game starts calm: the map, one suggested city, today’s turn and **Settings**. Other destinations and map controls appear as they become useful—**Projects** and **Sessions** after your first finished task, **Wonders** when you can afford one, **Tasks** and the **Hall of Breakthroughs** once you move past your first task, **Explore** at your first landfall, **Chronicle** when you close your first day or reach your first morning, **Routes** when projects depend on each other, and **Knowledge** when you add a study, connect a vault or reach turn 3. A council member introduces each newly revealed part in a line or two, one at a time.

Choose **Settings → Show everything** to reveal every destination and control immediately. Existing saves start with everything shown. Direct links (`#explore`, `#sessions`, `#breakthroughs`, `#chronicle`, `#athenaeum`, `#foreign`, `#tasks`, `#projects`, `#build`, `#routes`, `#city/...`) and keyboard shortcuts (`k`, `b`, `m`, `e`, `/`, `⌘/Ctrl+K`) to a hidden part always work and reveal it automatically.

1. **See what matters.** Hover over a city to preview its ready and blocked work. The number on its nameplate counts open tasks, and the badges beside it are errands. Select it for the backlog, level, checkout and repository. Drag or zoom to explore and use the arrows for the other regions. On a wide window, the map opens where the most city names are clear of the panels, and shifts to keep them clear when a panel opens or folds. Once you move it, it stays where you put it. If a panel still covers a name, drag the map up or down to uncover it, or press Tab to reach the city. On a phone, drag the map up to bring the southern city out from behind the turn panel.
2. **Read the gold path.** It leads from your next planned project to cities where finishing that task will open work. **Routes → Inspect project links** shows cross-project prerequisites across the whole portfolio. **Tasks → Unlocks work** also includes dependencies within a project.
3. **Pick a first task.** The gold button takes you there. The council and its decrees arrive on your second morning. You can plan up to three tasks a day. The pencil beside **This turn** changes the order. Empty slots offer suggestions based on open dependencies, deadlines, priorities, recent completions and the current region. One suggestion is kept for upkeep when a city needs it. Tap **+** to accept one, or choose your own.
4. **Work from the map.** Start a 25-minute session, or use **Copy brief** to take the task, sources, outstanding prerequisites, notes and acceptance checks into another tool. The copy icon in the header includes all open planned tasks. Paths start at your projects folder. Briefs stay on your clipboard until you share them.
5. **Grow your realm.** Check off a task to earn 1 renown and up to 10 gold, plus 5 if you planned it. Inspect what you unlocked from the result message, or select **Undo** immediately to restore the previous state including the timer. Later, reopening a task keeps earned rewards and prevents a second payout. You begin with 25 gold, so the first planned completion pays to break ground for the Observatory. Each city gains a level every three first completions.
6. **Stop whenever you like.** The day settles itself after 4 a.m., or you can [close it](#close-the-day). Completing all three planned tasks in one day earns a 15-gold bonus, lit cities send tribute and unfinished tasks carry over. Build all nine wonders on the way to a golden age. Their benefits stack across regions.

Open a region name and choose **Suggest layout** to preview nearby towns for linked projects. Pin favorites, then choose **Apply layout** to save the arrangement and locks. **Consider off-map projects** can suggest replacing an unconnected town with a neighbor. Confirm any departures first. **Projects → Off the map** keeps displaced projects available. **Undo layout** restores the previous sites and locks until you place another town manually.

When a name is too long for its nameplate, select the nameplate and type a shorter one under **Name on the map**. It can be up to 12 characters, and it is saved when you press **Enter** or leave the field. Only the nameplate changes: hovering over it still shows the full name, and so does everything else in the game. Clear the field to go back to the full name. Estates in The Athenaeum can have one too.

Choose a region name to replace a city. A displaced project remains in **Projects**. Use **New project** there for personal projects without repositories. To link work across projects, edit a task and set **Wait for another task**. Archive and restore items from their task details and the **Archived** filter.

Press **N** on the map, type a task and press **Enter** to save. Expand the optional fields to set a due date, priority, notes, checklist or prerequisite. Use **/** or **⌘ K** to search tasks and projects together. **Enter** opens the first match. Press **Enter** on the map for the turn button. Use **M** for the morning dispatch, **B** to build, **?** for help, the arrow keys to travel, **+** and **−** to zoom, and **0** to recenter. **Escape** goes back. The speaker toggles musical feedback.

### Every morning after

The gold button names the next step, and **Enter** on the map presses it. A usual morning takes four presses. You can skip any step and come back to it that day.

1. **Morning report** adds up what the last days brought: finished work by city, tribute, a day made at the review desk, what the decree earned and gave up, which verdicts held up, and any late news. Open a row to see the tasks and their links. After a longer absence, one report covers all of it, and **Day by day** splits it up. A day with nothing to tell has no report. If you close it too soon, choose **Morning report** in the turn panel any time that day. **Chronicle → Read the last report** also opens it.
2. **Choose a decree** opens the council. Each card shows its rule, its catch and a forecast estimate for today’s board. **Decide later** moves on without one.
3. **Plan the day** opens with [today’s bearing](#todays-bearing), the one outcome most worth working toward. Below it are three slots. Unfinished tasks are already in, and suggestions wait for you to add them. **Start the day** returns you to the map and never starts an agent.

After that, the button names work waiting for your review, then your next planned task.

### Today’s bearing

**Plan the day** suggests tasks by rules, such as due dates and priority. The bearing at the top says what the day should be for, chosen from everything open in every project.

**Without an agent,** Tolliver points to the ready task that the most others wait for, if one stands out. Meridian works that out from the links between your tasks and sends nothing.

**With an agent,** choose **Ask an agent to weigh everything**. You get one outcome, the tasks that lead to it, what part each league plays, how much would be enough for today and the best other choice. **Plan these** adds the tasks that are ready, and **Or instead** adds the other one. **See why** gives the agent’s reasons beside the facts Meridian checked itself.

- **You see the list first.** It holds each open task’s title, state, links, first lines, what’s left or its finish line, and how many merged pull requests mention it. It also holds your leagues, what each roadmap says comes next, and what you planned and finished in the last 14 days. You can leave out any project or task, and say what you’re aiming for. Private notes, code, file paths, web addresses and conversations stay on this computer.
- **It tells building from checking.** If all that’s left is for you to try or look at, the bearing can say so. If you agreed to an earlier list without what’s left, Claude keeps getting that one. **Plan the day** asks once whether to use the new one.
- **It fits your days.** The agent compares what you planned with what you finished, and proposes less when days usually run short. Work that other agents finished doesn’t count.
- **To have it waiting for you,** tick **Have this ready each morning**, or set **Settings → Agents → Today’s bearing** to **Ready each morning**. Opus then reads the list just after 4 a.m., when a new day starts, as you last left it. The last line of the bearing says how old the list was. If nothing has changed since the last one, that one stays and nothing is sent. Days away cost nothing more. With three or fewer tasks ready, they’re simply the plan.
- **Overnight news counts.** If the first task was finished or held up while you were away, Opus reads the new list once more when you open Meridian. It also runs then if it couldn’t at 4 a.m., because the computer was off or Meridian wasn’t running with `--watch`.
- **You can turn it down.** Under **See why**, say that it’s not important, not ready or wrong. The next bearing is told.
- **During the day,** the turn panel keeps **Bearing · 1 of 3 done** and offers the next task once it’s ready.

**Claude Opus** runs in an empty temporary folder with no tools, so it sees only the list. **GPT Astra** answers only when you ask, because Codex can’t be kept from reading other files on this computer. Both use your own account and may cost money. A long list takes Opus about 15 seconds and would cost about 30¢ at API prices. Meridian drops anything in the answer that your tasks don’t bear out, such as a link nobody recorded.

Following a bearing pays nothing extra. The last 14 are kept in `.private/bearings.json`, and Settings can clear them. The list for the next morning is in `.private/next-bearing.json` until you turn **Ready each morning** off.

### Fill a thin backlog

A city with two open tasks or fewer offers **Draft tasks** next to **New task**. Claude reads the project and suggests up to three tasks that its own files ask for, such as the next item on a roadmap. **Plan the day** also names one thin city you’ve worked in during the last 30 days, in a line under the cards.

The first time, Meridian says what Claude will read and asks which model to use. Each draft shows its reason, the line it came from, a finish line and a rough size. Then you choose:

- **Keep in Meridian** makes it an ordinary task, marked **Drafted by Claude**. You can edit it, plan it or send it to an agent.
- **Open as a GitHub issue** opens GitHub’s new-issue page with the text filled in, for repositories you own. Nothing is created until you submit it there. The issue arrives with the next refresh.
- **Edit** changes the draft first.
- **Drop** puts it aside. Claude is told not to suggest it again. **Settings → Agents → Drafted tasks** can forget what you dropped.

Meridian looks for each quoted line in the file itself and leaves out any draft whose line isn’t there. If the files don’t say what the project is for, Claude asks you one question, and your answer goes into the next try. Drafting needs a copy of the project on this computer.

**Keeping a draft pays nothing.** When you finish one, Meridian lists your pull requests that merged in that city since you kept it. Choose the one that did the work. It has already paid you, so the task adds only the bonus for planning it. If there was no pull request, the task pays what a task of your own pays.

Claude gets the same limits as for [drafted briefs](#drafted-briefs). It also gets the titles of the project’s open tasks, recently finished tasks and drafts you turned down. In a trial on two small made-up projects, each run took under 10 seconds and would cost about 5¢ at API prices. A real project takes longer.

### Close the day

The gold button offers **Close the day** when your plan is finished, or after 5 p.m. once you have finished something. The moon beside **This turn** opens the same page at any hour.

The light drops, and caravans come in from your lit cities. The page shows what the day earned, what today’s decree earned and gave up, and which tasks carry over. Hartley has already written an entry for the Chronicle. Edit it, clear it or ask for another. Your changes save as you type.

**Close the day** pays the tribute and any bonus, and the next turn begins. **Keep working** returns you to the map with nothing changed. Closing is optional and pays the same as leaving the day open.

Work that lands before 4 a.m. still counts for the day you closed. The next morning report includes it, along with any extra tribute or bonus. Nothing already paid is taken back. Until then the button says **Day closed**, and opens the page again if you want to change the entry.

Evening stays over the regions, The Athenaeum, Foreign Shores and the Veiled Sea until 4 a.m. In the regions, every city lights what it has built, from a first campfire to the windows, street lamps and festival lanterns of a finished city, and standing wonders light their windows and solar beacons too. A fading city lights fewer than half of its lamps, and a city at rest keeps a few night lamps. Open land and a city under the mist stay dark. If finished work clears a city’s mist that evening, the mist parts first and then the lamps come on.

In The Athenaeum, the hall lights its windows and arches, and lanterns come on along the steps and bridges. Every Estate lights what it has built, from a few lanterns around a Reading Bench to all the windows of a Grand Archive. A fading Estate lights fewer than half of its lamps, and one at rest keeps one to three. An empty garden pad and an Estate under the mist stay dark.

At sea, lamps light the harbor and every island you have reached. An island still in the mist stays dark. When your ship lands in the evening, the mist parts first and then the lamps come on.

Press any key or click to skip the scene. With reduced motion, the page opens without it.

### Compare the last slot

With two tasks planned, choose **Compare last slot** under **This turn** or in the turn editor. Each map shows what finishing one candidate now would change. The flag marks its city. Numbers point to projects where a task would become ready. The list also includes work in other regions and off the map.

Change either selection to try another task. **Add A** or **Add B** fills the last slot. **Cancel** or **Escape** leaves your plan alone. Previews never start sessions, change timers or pay rewards. An errand still needs a later check to clear.

### Across projects

Open **Tasks → Across projects** to see all your projects, including those off the map. Select a count to filter the list, then a task to see its source, prerequisites and the work it unlocks. **Clear filters** restores the open list.

**Ready to add** counts project tasks the planner can suggest, leaving out planned work, work with an agent and issues whose last refresh failed. **Ready** in the regular list also includes work you’ve already taken on. The portfolio counts manual tasks, tickets and issues. Errands and private studies stay in the regular list.

Open **Sources** beside a project to check what Meridian read. An unread source, failed refresh or partial import appears there by name. Opening the summary uses what’s already in the game.

### Find a theme for the turn

Open **Tasks → Suggest themes** and choose work from at least two projects. The count beside a project opens its task list. You can leave out individual tasks. Nothing starts selected.

- **Claude Opus** looks for shared outcomes, such as fixing both ends of a crew list import and export. It uses the host’s signed-in [Claude Code CLI](https://code.claude.com/docs/en/cli-reference) and may cost money. Meridian runs it in an empty temporary folder with tools and session persistence disabled. The host’s managed policies still apply.
- **Practice** stays on the host. It shows one recorded prerequisite across projects, if there is one. You can try the whole flow without an account.

Open **Exact preview** before choosing **Ask once**. Check titles for private details. Meridian sends only the previewed task data to the chosen agent. It uses short references for projects and tasks, includes states and due dates, and shows links only between selected tasks. It omits notes, descriptions, source locations and session history. It masks words containing slashes and text between backticks in titles. A comparison can include up to 500 tasks.

The agent can suggest up to three themes or none. Each cites tasks from at least two projects. A suggestion is a guess. **Recorded prerequisite** comes from the tasks themselves. Select a title to check its source. **Add to turn** checks the latest known work and adds one eligible task to an empty slot. It never replaces a choice or sends work to an agent. [**Send together**](#send-related-work-together) opens a page where you can review and send the ready tasks as a group.

**Dismiss** hides a theme. Closing Tasks clears the comparison. It doesn’t cancel a request you already sent. You can keep using the local list while you wait or if the agent is offline.

## Where the backlog comes from

Every project can keep open work in `.scratch` tickets alongside its host (GitHub issues or Azure DevOps work items), and Meridian counts both. A city's panel shows how many tickets and hosted items it has. **Settings → Checks and refresh → Open work by project** lists them all, with notes on where they were read and what was left out.

**`.scratch` tickets** are the files at `.scratch/<feature>/issues/NN-name.md`. Meridian reads them again every two minutes while it is in view.

- **The newest copy counts.** A checkout can sit on an old branch while its tickets close elsewhere. Meridian also reads the shared branch, usually `origin/main`, as of your last fetch, and takes what changed there. Your own edits and uncommitted tickets stay. If both sides changed a ticket, the shared copy counts unless yours is finished.
- **Finished on a branch is not finished.** When another worktree has closed a ticket and its branch has not merged, the ticket stays open and says so. Meridian stops suggesting it, so no second agent repeats the work.
- **A ticket is closed** when every acceptance box is checked or its status says so, for example `closed`, `resolved` or `wontfix`. An open ticket without a triage role counts as not triaged.
- **Some files are not counted as work:** open questions (`Type: research`, `prototype` or `grilling`) and tickets without a number in the file name. The city's panel says how many there are. A `spec.md` without an `issues` folder does not appear until it has tickets.

**GitHub issues** and **Azure DevOps work items** come from each project's `origin`. Mapped GitHub projects you own and mapped Azure DevOps projects refresh by themselves about once an hour while the watch is on. A GitHub repository that belongs to someone else waits until you choose **Refresh issues**.

Meridian also reads which merged pull requests mention each open GitHub issue, and which completed ones are linked to each open work item. It counts only pull requests from the same GitHub owner, because anyone can mention a public issue. If that can't be read, the task keeps the last count. Ticket files have no links to count.

If the same work is written down in both `.scratch` and your host, it appears twice. Close one of them.

When a project runs low, [Claude can draft more](#fill-a-thin-backlog) from what its files ask for.

### Azure DevOps

Completed pull requests and **Work items** from Azure DevOps appear in Meridian through your signed-in `az` CLI.

1. Install the [Azure command-line tool](https://learn.microsoft.com/cli/azure/install-azure-cli). You don't need an extension.
2. Run `az login`. If you have no Azure subscription, run `az login --allow-no-subscriptions`.
3. Restart Meridian with a launcher or `--watch`.

Meridian finds each project through its `origin`. Every five minutes the watch checks completed pull requests you wrote or completed and completed work items. The first check looks back 24 hours. Abandoned pull requests and Removed work items don't count. If a merged pull request already paid for a linked work item, completing that work item finishes the task without paying a second time. If a pull request changed a matching `.scratch` ticket, the ticket follows the default branch as it does on GitHub.

Open **Work items** assigned to you become tasks with their title, link, acceptance criteria, due date, priority, custom state name, parent/child campaigns, and predecessor blockers. Meridian reads each project's state categories (`Proposed`, `InProgress`, `Resolved`, `Completed`, `Removed`), so custom states like "Ready for QA" behave accurately. Comments and attachments are never read.

- **Multiple repositories in one Azure DevOps project.** Meridian uses linked pull requests, branches, and commits to match a work item to its city. When that isn't clear, Meridian asks you to choose a city once and remembers your choice in your save.
- **Unassigned team work items.** Open **Team work items** from **Tasks**, an Azure DevOps city panel, or **Settings → Projects and realms** to choose teams from your Azure DevOps projects. Their unassigned work items appear in a separate read-only list. Adding one to your day keeps it in Meridian only and never changes or assigns it in Azure DevOps; use **Open in Azure DevOps** to assign it there.

On the review desk, open and completed Azure DevOps pull requests show their description, build and policy evaluations, pull request statuses, reviewers' votes and changed files ranked with the same rules as GitHub. When the commits are already in your local checkout, Meridian reads inline diffs locally without fetching or running hooks; otherwise each file links directly to Azure DevOps. Reviewing, voting and completing stay in Azure DevOps.

**Settings → Checks and refresh** and **Chronicle** say what to do if the tool is missing, your sign-in has expired or you don't have access. The game stays playable, and the next check that works picks up what was missed. A repository Meridian can’t read keeps its own place, so it doesn’t hold up the others. Followed repositories in one Azure DevOps project are read from a shared list, though, which raises no error for one you can’t read. Such a repository looks quiet, so what it completed meanwhile may not be picked up later. Personal access tokens aren't used. Azure DevOps Server isn't supported, because the tool's sign-in works only with the cloud service.

**Other hosts.** Projects on other Git hosts play as local ones: commits, `.scratch` tickets and sessions count, and you mark tasks done yourself. The city's panel says what is missing. The watch keeps a separate sign-in and place in the journal for each host it can read, so a problem with one never holds up another.

## Your portfolio

Open **Knowledge** (the quill in the top bar), step past The Azure Coast with the region arrows, or visit `#athenaeum` to enter **The Athenaeum** as a fourth full-screen region on the world map. Up to five Estates sit on its garden pads without using any of the 18 coding city slots or changing your sea voyage.

- **Estates and personal studies.** Connect an Obsidian vault (or start a personal study without a vault) to seat up to five Estates on the grounds. Click an Estate to open its desk, plan vault checkboxes or personal tasks into today's three turn slots, run Focus timers, or change its rhythm. Auto-discovered vault folders with no open tasks start at rest so inactive folders stay quiet.
- **Proven rewards and errands.** First-time vault scans establish a zero-gold baseline for old checked boxes. After that, checking off a vault task in Obsidian and pressing **Rescan notes** (or returning to the window) pays tapered gold (`10 / 5 / 2` per Estate per day), `+5` if planned, and a study-day that grows the Estate from Study to Grand Archive. Pinned awake Estates also post playable knowledge errands (cooling drafts, aging follow-ups, loose inbox notes, and returning to a quiet Estate) with **Open note** links and **Keep** waivers, and send evening tribute (`2` plus Estate tier). Study-days don't count as active days toward the next age.
- **Read-only vault agents and charters.** From an Estate desk or knowledge errand, run **Critique draft** or **Triage notes** in **Sessions**. Vault sessions lock to read-only mode so agents never edit your Obsidian files, and their reports return to the **Review desk**. Select **Charter** on a linked note or review report to open a coding city session with the charter brief ready to send.

**Explore** and the **World atlas** also open **Foreign Shores** (`#foreign`) and **The Athenaeum** (`#athenaeum`). Search for “notes”, “study”, or an Estate name to jump straight there.

In **Settings → Projects and realms**, choose **Add watchport** or **Connect a vault**. You can also open these controls directly from **Foreign Shores** and **The Athenaeum**. Meridian saves each change in the host’s private portfolio and refreshes the realm automatically.

- **Watchports** take a public GitHub repository name like `owner/repository` or its GitHub URL. The port appears immediately. The regular GitHub watch picks it up on its next check. Adding a watchport leaves the repository and your GitHub account unchanged.
- **Obsidian vaults** appear by name if Obsidian knows about them on the host. Select one from the list, even on your phone. To connect another Markdown folder, open Meridian locally on the host and paste the folder’s full path or a path like `~/Documents/Notes`. Meridian reads notes without editing them. A personal study needs no vault.
- To stop following a repository or disconnect a vault, open **Manage watchports** or **Manage vaults**, expand its name and confirm. This removes that connection and any custom settings for it. Your files stay where they are.

The same Settings section lets you review suggested leagues. **Settings → Checks and refresh** says when Meridian last looked at each source and can look again now. **Settings → Agents** sets the default for new Sessions and Morning dispatch in this browser. It leaves existing assignments alone.

Every checkout directly under `~/Projects` is a project, and a new game settles the first 18 on the maps. An optional `.private/portfolio.json` changes how they appear. Git ignores it, so nothing about your own projects belongs in the game's code.

```json
{
  "groups": ["work"],
  "names": { "my-api": "My API" },
  "stances": {
    "org/shared-app": "allied",
    "upstream/library": "foreign"
  },
  "links": [
    { "from": "core-lib", "to": "web-app", "kind": "dependency" }
  ],
  "leagues": [
    { "id": "suite", "name": "Suite", "members": ["core-lib", "web-app"] }
  ],
  "watchports": [
    { "repo": "owner/upstream-pkg", "usedBy": ["web-app"] }
  ],
  "notes": {
    "vaults": [
      {
        "id": "obsidian",
        "path": "~/Documents/Notes",
        "estates": [
          { "id": "strategy", "name": "Strategy", "folder": "Strategy" }
        ],
        "inbox": "Inbox",
        "ignore": [".obsidian", ".trash", "Templates"]
      }
    ]
  }
}
```

`groups` lists folders inside `~/Projects` that hold more checkouts. Each one gets its own filter on the Projects page. `names` gives a project a proper name, by its folder.

Meridian keeps each project's progress under its folder name. When two folders share a name, the second gets a number, such as `port-2`. `.private/projects.json` remembers which project has which name, so a new checkout never takes another one's progress. A folder keeps its progress when its repository is renamed, but starts a new city when its `origin` moves to a different host. The old progress stays in the save, and returns if `origin` moves back.

All other keys are optional:

- **`stances`** classifies repositories as `sovereign` (yours), `allied` (co-maintained team repos with shared-hearth lighting, personal review/issue duty errands, and draft-PR briefs), or `foreign` (external OSS repos in **Foreign Shores**, with Embassy tiers, calm **Waiting at Court** PR tracking, read-only fork divergence, and Treaty Ratified **Port Seals**).
- **`links`** & automatic local manifest scanning (**Supply Lines** across `DESCRIPTION`, `pyproject.toml`, `package.json`, and `Cargo.toml`) connect upstream and downstream cities on the map, carry real package cargo on town-square ships, surface **Resupply** errands where a version limit leaves out your upstream project's version (a minimum version it already meets is fine), and pay a capped **Keystone** bonus when defending a shared upstream library. Local manifest names never leave the machine.
- **`leagues`** (or in-game **Projects → Leagues**) unites related repos into a shared **Joint backlog**, cross-repo Campaigns with a shared League Pennant, League Harmony map glow, and dependency-aware Morning Dispatch.
- **`watchports`** tracks upstream public repositories on **Foreign Shores** without requiring a local clone.
- **`notes`** powers **The Athenaeum** (Knowledge Land) through a read-only Correspondent Feed (`notes.py` / `correspondents.py`, cached locally in `.private/correspondents.json`). Meridian never mutates your vault and never writes raw note prose into `save.json` or `activity.json`.

If you edit the file by hand, use **Rescan local** for projects and watchports or **Rescan notes** for vaults.

## Sources and privacy

For a one-page summary you can forward to a company security or IT team, see [Using Meridian at work](docs/using-meridian-at-work.md). It lists every external service Meridian can contact, how to run fully offline, and how to delete all saved data.

- Meridian reads local Git metadata in immediate checkouts under `~/Projects`, and in any folders of projects you name in [your portfolio file](#your-portfolio). When several checkouts share an origin, it prefers one in a named folder. Open work comes from `.scratch` tickets, GitHub issues and Azure DevOps work items, as described in [Where the backlog comes from](#where-the-backlog-comes-from).
- The survey runs read-only Git commands in the same checkouts when the game opens, when you return to its window and every two minutes while it is in view. It never fetches, so "behind" and "unpushed" reflect your last fetch, pull or push. It collects commit dates and authors, branch names, the subject of each old branch's last commit and the names of changed files, but not their contents. The exception is the project’s roadmap, or its README when there is no roadmap file, which the survey reads for headings, short quotes and links. Copied briefs and prompts you send to agents can include those names and quotes. The save keeps your verdict, its date and a fingerprint of the headings.
- **Refresh issues** on a project or **Refresh mapped issues** in Settings reads up to the 100 newest open issues per selected GitHub repository through the existing authenticated `gh` CLI. PRs are excluded. The import keeps a short excerpt, any acceptance checks it finds in the issue text, and its parent, sub-issues and blockers. A failed refresh retains the previous cache. While the GitHub watch is on, mapped projects you own refresh by themselves once their issues are an hour old. So do other mapped projects you have refreshed before. This backlog import is separate from the activity watch, which covers GitHub remotes in the portfolio even if you haven't imported their issues.
- Automatic checks use GitHub search, PR file lists and remote ticket paths. Only GitHub receives those queries, and only about projects hosted there. For projects on Azure DevOps, Meridian runs `az account show`, read-only `az rest --method get` requests, and allowlisted read-only WIQL queries (`POST /_apis/wit/wiql`) to `dev.azure.com`. They read your account id, accessible repositories, teams and team area paths, project work item state categories, open and completed work item card fields and relations (never comments or attachments), completed pull requests, changed file paths and matching `.scratch` tickets, plus pull request details, policy evaluations, pull request statuses and changed files when you open one on the review desk. Meridian never edits, assigns or transitions work items in Azure DevOps. The tool adds your sign-in itself, so Meridian never sees or stores a token. An Azure DevOps organization or project name is never sent to GitHub, a package registry or Hacker News. The watch does not read agent transcripts, send local notes or code, or infer progress from an open session. The optional Sessions panel reads selected agent threads separately. The review desk reads pull requests, batches, checks and diffs from each supported host, or the branch in your checkout when there is no pull request. Diffs never enter the save or the activity journal. For shared projects, the watch also keeps a small local list of recent teammate merged pull requests without author identities so the review desk can offer one when none of your own work is waiting; verdicts on a teammate's work, and how they turned out, stay on your computer and never enter the Chronicle, play reports or advisor passes. Optional advisor passes stay off until you turn them on in **Settings → Agents**, run only when you press the button, preview what will be sent, and omit private task memos, local paths and raw Obsidian note prose. Search results depend on GitHub visibility, indexing and pagination. While offline the last successful activity stays available. Reconnect and use **Check now** to retry.
- Project routes come from known ticket dependencies, explicit local ticket links in requirements and tasks linked inside Meridian. Unknown prerequisites and access requirements need manual review. A completed task inside the game is your own planning record. It does not certify acceptance criteria, run an agent, edit a ticket, close an issue or change a checkout.
- The server binds only to 127.0.0.1. With `--tailscale`, it also accepts requests that Tailscale Serve carries from your own account, keeping no copy of your account name. With `--cloudflare`, it also accepts requests through a Cloudflare Tunnel whose Cloudflare Access RS256 JWT verifies against your team’s signing keys and matches `.private/cloudflare.json` (or `--cloudflare-*` flags). Keep the game and exports private. The ignored `.private/` directory contains the GitHub cache, the independent `activity.json` journal, the `projects.json` record of which project each name belongs to and, after the first action, `save.json`. The journal holds recent work before your next game action saves it. Keep all three files for a full backup. The previous save is `save.json.bak`. A stale window cannot overwrite a newer save. Use **Settings** to download the save or export the task list as CSV. To restore, stop the server, preserve the current save and copy a trusted backup into `.private/save.json`, then restart. The existing journal will reapply any earned progress missing from that save.
- For a separate portfolio, supply both `--root /path/to/projects` and `--data /path/to/private/save-folder`. Use a distinct data folder for each instance.

### Optional usage log

Usage logging is off by default. To turn it on for a single player on macOS or Linux, set `STUDIO_USAGE_DIR` in the server's environment to an absolute path outside `public/`. Meridian creates the folder with mode `0700` and writes `meridian-YYYY-MM.jsonl` with mode `0600`. It skips writes if other accounts have access. The month follows Detroit time.

The browser sends the game server the time you open or leave, the screens you see, the main action offered on the map, taps on [selected controls](public/usage.json) and failures to load the game or save progress. A line can include device type, elapsed milliseconds and a random visit code that changes after five minutes away. The first tap in a visit tells you what you tried first. A tap doesn't prove you finished work.

City and task links use `:id` in place of the record. Names, URLs, search terms, form entries and error messages stay out of these files. A lost batch doesn't hold up play. Unset the variable and restart the server to stop recording. Delete any month's file to remove those events. The weekly play report below has its own switch and keeps its counts separately.

### Private weekly play report

Turn on **Weekly play report** in **Settings → Saves and exports** to keep coarse weekly counts on this computer. It starts off, never sends data over the network, and shows the full Markdown or JSON report before you copy or save it. Turning it off deletes all stored counts from `.private/save.json` right away.

While on, Meridian stores weekly buckets under `playReport` in `.private/save.json` (up to 52 weeks). To avoid double-counting within a week, each stored week keeps weekday offsets (`workDays` and `morningDays`, integers `0` through `6` for Monday through Sunday) instead of timestamps; those offsets are left out of exported reports. An in-memory timer tracks active time spent in the morning steps (`Morning report`, `Council`, and `Plan the day`), pauses when you leave those screens or switch tabs, and writes only a duration bucket when you press **Start the day**.

| Field | JSON key | What it holds |
| --- | --- | --- |
| Format and version | `format`, `version` | Fixed report identifier (`meridian-weekly-play-report`) and schema version (`1`) |
| Week | `week`, `weekEnd` | Monday start date and Sunday end date (`YYYY-MM-DD`), using Meridian’s 4 a.m. turn boundary |
| Days worked | `daysWorked` | Count (`0`–`7`) of days in that week with at least one proven completion (excluding pulling other people’s commits and teammate closures) |
| Mornings finished | `morningsFinished` | Count of mornings where you finished **Plan the day** by pressing **Start the day** |
| Time per morning | `timePerMorning` | Bucket counts (`under1m`, `1to3m`, `3to5m`, `5to10m`, `over10m`), how many finished within three minutes (`withinThreeMinutes`), and the median bucket (`typicalBucket`) |
| Decrees chosen | `decreesChosen` | Count of each council decree chosen, keyed by decree ID (`lamps`, `harbor`, `roads`, `tour`, `focus`, `wager`, `bulwark`, `gates`, `court`) and shown with its name in Markdown; swapping a decree on the same turn updates that turn’s count |
| Verdicts given | `verdictsGiven` | Total verdicts you recorded (`total`) and counts by type (`byType`: `batch_accept`, `batch_problem`, `roadmap_compelling`, `roadmap_not_yet`); overnight light accepts and teammate actions are never counted |
| Parts of the game opened | `partsOpened` | Count of visits to allowlisted screens and destinations (`morning_report`, `council`, `morning_plan`, `close_day`, `review_desk`, `morning_dispatch`, `sessions`, `tasks`, `turn_plan`, `projects`, `city_panel`, `city_streets`, `atlas`, `routes`, `campaigns`, `leagues`, `wonders`, `breakthroughs`, `explore`, `athenaeum`, `foreign`, `chronicle`, `advisor`, `settings`, `guide`) |

The weekly play report never stores or exports project names or IDs, repository names, task titles or IDs, person names, file paths, or exact clock times.

## Checks

Run both suites from the root of this repository. They use fixtures and isolated loopback servers. Playing the game requires neither Node nor pytest.

```sh
node --test ./*.test.mjs
pytest -q
```

GitHub runs both suites on Linux for every pull request and push to `main`, covering the oldest and newest supported Python versions. Windows and macOS run both suites on standalone changes, pushes to `main` and the lowest open and top PRs in a stack. The startup test runs the native foreground launcher on Windows and the shell launcher on Linux and macOS. Tests that need FFmpeg skip when it is absent.

For a second instance alongside a running game, start a separate server with `python3 server.py --port 7843 --root /path/to/test-projects --data "$(mktemp -d)" --open`. This keeps test progress separate from your save and leaves the GitHub watch off. To test Sessions, also set `T3CODE_HOME` to a fresh temporary directory and use a disconnected test provider. A separate Meridian save does not isolate T3.

### Look at every screen

After changing how something looks, open the whole game at every size and read the pictures:

```sh
uvx --with playwright==1.66.1 python screens/look.py
```

It takes about a minute and a half on a recent laptop. It opens each screen in three made-up saves: a new game, an ordinary week and a late game with a raid. A fourth shows the Veiled Sea with every island reached. It uses seven widths from 320 to 1920, a short laptop window and a page at 200% zoom, and shows the maps in daylight and at dusk. It saves the pictures and an `index.html` that puts them side by side, prints where, and lists any text that is cut off or lies under a picture, controls that overlap, spill out or are too small to tap, city names that stay under a panel however far the map is dragged, and errors. It misses most of what makes a screen look wrong, so open the pictures too.

Name a screen to open only that one, and choose sizes and saves:

```sh
uvx --with playwright==1.66.1 python screens/look.py map 'square.*' --sizes 390,1280 --saves late
```

Add `--focus` to walk each screen with the Tab key, which also checks that a city's name comes into the clear when you reach it, `--long` to save each page at its full height, or `--motion` to leave animations on. If Playwright has no browser yet, run `uvx playwright@1.66.1 install chromium-headless-shell` once.

The check needs Node and [uv](https://docs.astral.sh/uv/). It serves only the game's own files and answers every other request itself, so it never reads your projects, touches a save or starts an agent. `screens/saves.mjs` makes the saves. One of them, `named`, is the late game with short names on its nameplates. Another, `bearing`, is the late game on a morning with no plan, where an agent has answered. `agreed` is the same morning for a player who agreed to an older list. In `scouted`, scouts are back from finding out what is left. A third, `stages`, has cities from open land to a festival, with some fading, misted or at rest, and an Estate at each stage. When you add a screen, add it to the list in `screens/look.py`.

### Try different pay rules

`public/rules.mjs` holds the numbers that decide what a day's work pays. Before changing one, replay a save to see what it would have done:

```sh
node replay.mjs .private/save.json --set tour=10 --set wager=45
```

The replay treats each day as one turn. It shows what the save recorded, what each day would pay, which decree would have paid best net of its catch and how your numbers compare. It also ranks what each source pays on a typical day. In the made-up weeks the player makes seven of ten days at the review desk, which pays about as much as the day’s tasks. Use `--rules file.json` to try several at once, `--plan none` to leave out planned tasks, `--verdicts 3` to suppose three verdicts on every day with work, or `--sample` in place of a save to use two made-up weeks. Add `--help` to list every rule.

It never writes to the save, and it prints totals without project or task names. It keeps the play exactly as it was, so it can't predict how new rules would change what a player does.

See the [trailer and production notes](trailer/README.md) and [art prompts](ART.md).

## License

The code is under the [MIT license](LICENSE). The art, voices, music and films are not. [ASSETS.md](ASSETS.md) says what you can do with them, and the font licenses are in [public/fonts](public/fonts/).
