# Meridian

A single-player strategy game for managing a real portfolio of projects. Your projects are cities. Your working session is a turn.

## Play on this Mac

Double-click **Play Meridian.command** to open [the world map](http://127.0.0.1:7842/). The launcher reuses a running game or starts one for this login. You can close Terminal. After logging out, reopen the launcher to resume. To stop the background game manually, run `launchctl remove com.jameshwade.meridian.local`.

## Run from a terminal

Open the Meridian repository in a terminal and run `python3 server.py --open`. Add `--watch` to enable the same GitHub activity checks as the Mac launcher. Stop a terminal session with **Ctrl+C**.

Meridian needs Python 3.12+ and a modern browser. The local server serves the game, artwork, fonts and audio directly from this checkout. There is no package installation or build step. You can play even if none of the example projects are on your machine.

## Play while working

The launcher starts a read-only GitHub watch through your existing `gh` login. Its first check looks back 24 hours. It checks every five minutes while Meridian runs, including when no tab is open. It resumes from the previous check after a restart, with overlap for indexing delays. The game reads the local journal on open, on returning to the tab and periodically while playing. Changes wait for open editors and undo prompts. Use **Chronicle** to check now, pause or resume and open the original PRs and issues. Run without `--watch` for a session without automatic network requests.

- A PR you authored that merges, a PR you merged or an issue you closed earns gold, one renown for the project and one league. The GitHub account must match the journal. A PR and a separate issue it closes each count once. An issue closed by a teammate clears matching work without earning you a reward. Replays and manually reopening a completed item earn nothing.
- For merged PRs, Meridian checks the paths changed against known Markdown tickets. It reads matching files from GitHub’s default branch. Matching project, path and title let completed checks follow their text. A completed status or a fully checked list finishes the ticket. Linked tickets count toward the turn plan, with one planned bonus per PR. Renamed or ambiguous tickets are left alone. You can still change the result locally.
- **[Explore](http://127.0.0.1:7842/#explore)** opens the Veiled Sea. Your ship sails on its own, uncovering islands, new routes and treasure. **Set course** lets you choose the other branch without losing distance. **Charter** offers passage for 10 gold per remaining league. Select a flag to revisit a discovery. Both automatic and manual completions move the ship.

## Walk the streets

Select the buildings above a city name or choose **Visit city** in its task panel. Try [Parallax](http://127.0.0.1:7842/#city/parallax), [Crucible](http://127.0.0.1:7842/#city/crucible) and [DowBench](http://127.0.0.1:7842/#city/dowbench). The nameplate on the map still opens tasks directly.

- Tap a resident for local gossip or a building to see the work that raised it. On entry, the masons replay the most recent building. The lower left button replays construction from the first cottages. **History** opens the timeline with source links. New GitHub activity can arrive while you watch.
- Select a ship or its cargo in the lower right to inspect the manifest. A **Project route** follows a real prerequisite and opens the two linked tasks. **Merchant ships** connect projects through recent completions, with a coastal trip to a neighbor if a trading city has no other partners. At least one end of each route needs nine completions. The goods are fictional. Sailing and watching construction earn no extra rewards and never change task status.
- Select the ship's nameplate to visit its trading partner. The arrow next to the cargo brings the next ship into view. Drag to pan, scroll or pinch to zoom, and press **0** to recenter. The pause control stops city motion. With reduced motion enabled, the city opens on its finished skyline and waits for you to press play.

## Watch the cities grow

Select **Cities grew** on either map to replay what changed since your last visit. Use the arrows to tour the projects, or drag the timeline between **Then** and **Now**. Each step shows the work behind that change. Select a source title to open the original PR, issue or local task. **Chronicle → Watch your cities grow** also offers the last 24 hours and the full history. A city’s illustrated panel opens its full history directly.

The first completion builds cottages. Districts follow at three and six, trade begins at nine, and a landmark rises at twelve. Garden terraces and guild towers arrive at eighteen and twenty-four. After thirty-six, festivals rotate every twelve completions. The same rewards already used for levels and sailing drive all of this. Your progress follows the project when you move it, while the architecture belongs to its site. An unplaced project gets a preview until you give it a home.

Meridian remembers the identities of completions seen in this browser, separately from the save, after four seconds of focused viewing. On first use it compares against the last saved game. If storage is unavailable, the visit comparison works in memory. A hidden tab never marks activity seen. Replays never pay rewards, edit the save or write to GitHub. With reduced motion enabled, replays open on the final frame and wait for your input.

### Design choices

- **Make small actions satisfying.** The [Dorfromantik team’s design interview](https://www.gamedeveloper.com/business/sparking-joy-through-tile-placement-in-idyllic-village-builder-i-dorfromantik-i-) describes using small animations and sounds to make the most frequent action enjoyable. Here each completion changes the skyline, and the existing sound switch controls milestone chimes.
- **Let detail emerge from a simple action.** The [Townscaper development interview](https://www.gamedeveloper.com/game-platforms/how-townscaper-works-a-story-four-games-in-the-making) describes how simple inputs produce varied architecture. In Meridian, terrain determines the building sites, and existing work determines how they develop.
- **Keep the player in control.** [Ryan, Rigby and Przybylski’s research on motivation in games](https://selfdeterminationtheory.org/SDT/documents/2006_RyanRigbyPrzybylski_MandE.pdf) associates autonomy and competence with enjoyment. Meridian makes progress visible, keeps the tour optional and leaves cities standing during quiet weeks.

## Your first turn

1. **See what matters.** Hover over a city to preview its ready and blocked work. Its number counts open tasks. Select it for the backlog, level, checkout and repository. Drag or zoom to explore and use the arrows for the other regions.
2. **Read the gold path.** It leads from your next planned project to cities where finishing that task will open work. **Routes → Inspect project links** shows cross-project prerequisites across the whole portfolio. **Tasks → Unlocks work** also includes dependencies within a project.
3. **Choose up to three tasks.** The initial plan uses Parallax first-investigation 02 and 05 and DowBench first-investigation 01 when available. The pencil beside **This turn** changes the order. Empty slots offer suggestions based on open dependencies, deadlines, priorities, recent completions and the current region. Tap **+** to accept one, **Fill open slots** in the editor for the set, or choose your own.
4. **Work from the map.** Start a 25-minute session, or use **Copy brief** to take the task, sources, outstanding prerequisites, notes and acceptance checks into another tool. The copy icon in the header includes all open planned tasks. Paths start at your projects folder. Briefs stay on your clipboard until you share them.
5. **Grow your realm.** Check off a task to earn 1 renown and 15 gold for planned work or 10 otherwise. Inspect what you unlocked from the result message, or select **Undo** immediately to restore the previous state including the timer. Later, reopening a task keeps earned rewards and prevents a second payout. You begin with 25 gold, so the first planned completion pays for the Observatory. Each city gains a level every three first completions.
6. **End the turn** whenever you choose. Review gains by project and optionally record a note. Completing all three planned tasks for the first time in one turn earns a 15-gold bonus. Unfinished eligible tasks carry over and the season changes. Build all nine wonders to reach a golden age. Their benefits stack across regions.

Choose a region name to replace a city. A displaced project remains in **Projects**. Use **New project** there for personal projects without repositories. To link work across projects, edit a task and set **Wait for another task**. Archive and restore items from their task details and the **Archived** filter.

Press **N** on the map, type a task and press **Enter** to save. Expand the optional fields to set a due date, priority, notes, checklist or prerequisite. Use **/** or **⌘ K** to search tasks and projects together. **Enter** opens the first match. Use **B** to build, **?** for help, the arrow keys to travel, **+** and **−** to zoom, and **0** to recenter. **Escape** goes back. The speaker toggles musical feedback.

## Sources and privacy

- Meridian reads local Git metadata in immediate checkouts under `~/Projects` and `~/Projects/ai4r`. It prefers ai4r when multiple checkouts share an origin. It reads active Markdown tickets under `.scratch/<feature>/issues/`. **Settings → Rescan local** picks up new files or edits. These reflect the current local branches, including uncommitted tickets.
- **Refresh issues** on a project or **Refresh mapped issues** in Settings reads up to the 100 newest open issues per selected GitHub repository through the existing authenticated `gh` CLI. PRs are excluded. A failed refresh retains the previous cache. This backlog import is separate from the activity watch, which covers GitHub remotes in the portfolio even if you haven't imported their issues.
- Automatic checks use GitHub search, PR file lists and remote ticket paths. Only GitHub receives those queries. Meridian does not read Codex transcripts, send local notes or code, or infer progress from an open session. Search results depend on GitHub visibility, indexing and pagination. While offline the last successful activity stays available. Reconnect and use **Check now** to retry.
- Project routes come from known ticket dependencies, explicit local ticket links in requirements and tasks linked inside Meridian. Unknown prerequisites and access requirements need manual review. A completed task inside the game is your own planning record. It does not certify acceptance criteria, run an agent, edit a ticket, close an issue or change a checkout.
- The server binds only to 127.0.0.1. Keep the game and exports private. The ignored `.private/` directory contains the GitHub cache, the independent `activity.json` journal and, after the first action, `save.json`. The journal holds recent work before your next game action saves it. Keep both files for a full backup. The previous save is `save.json.bak`. A stale window cannot overwrite a newer save. Use **Settings** to download the save or export the task list as CSV. To restore, stop the server, preserve the current save and copy a trusted backup into `.private/save.json`, then restart. The existing journal will reapply any earned progress missing from that save.
- For a separate portfolio, supply both `--root /path/to/projects` and `--data /path/to/private/save-folder`. Use a distinct data folder for each instance.

## Checks

Run both suites from the root of this repository. They use fixtures and isolated loopback servers. Playing the game requires neither Node nor pytest.

```sh
node --test ./*.test.mjs
pytest -q
```

For a second instance alongside a running game, start a separate server with `python3 server.py --port 7843 --root /path/to/test-projects --data "$(mktemp -d)" --open`. This keeps test progress separate from your save and leaves the GitHub watch off.

See the [trailer and production notes](trailer/README.md), [art prompts](ART.md) and bundled font licenses in [public/fonts](public/fonts/).
