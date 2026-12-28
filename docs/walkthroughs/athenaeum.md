# Knowledge work in The Athenaeum

**Approved and built.** This walks through moving The Athenaeum from a modal list onto the world map as a fourth full-screen region, with playable Estates, knowledge errands, read-only agent briefs, and daily-turn rewards. Examples below use an invented realm (Estates: Field Notes, Essays, Reading List, Research; cities: Tidepool, Harbor Ledger).

Knowledge work follows the same daily rhythm as coding work, without taking any of the 18 city slots or writing to your vault. You step into The Athenaeum on the main map, open an Estate, put a draft or note task on today's turn, send a read-only agent when you want feedback, and collect proven progress in the Morning report and evening close.

| Action | Where it happens | What it earns |
| --- | --- | --- |
| Check off a vault task in Obsidian and rescan | Estate panel or Turn plan | Tapered gold (`10 / 5 / 2` per Estate per day), `+5` if planned, and a study-day |
| Finish a personal study task in Meridian | Estate panel or Turn plan | Same tapered gold and study-day rules as vault tasks |
| Clear a cooling draft, aging follow-up, or inbox note | Estate errand, proven on next rescan | Errand bounty (`10–20` gold), boosted by Clear the Harbors |
| Keep (waive) a draft or inbox item without clearing any | Estate errand | `0` gold; stays quiet until it leaves and returns |
| Run Critique draft, Triage notes, or Charter into city | Sessions and Review desk | `0` gold for the session itself; gold follows real finished work |

## 1. Arrive in The Athenaeum

You reach The Athenaeum three ways: choose **Knowledge** in the top bar, step past The Azure Coast with the region arrows (`The Crownlands → The Skyreach → The Azure Coast → The Athenaeum`), or open **World atlas → The Athenaeum** (`#athenaeum`).

Instead of opening a modal window, the main map switches to the painted Athenaeum grounds with animated water light and sparkles. The top bar, gold action button, and bottom turn dock stay in view.

```text
+-------------------------------------------------------------------------+
| [Meridian]  Map  Explore  Projects  Tasks  [Knowledge*]  Sessions  ...  |
+-------------------------------------------------------------------------+
|  < Skyreach            THE ATHENAEUM              [Rescan] [+ Study]    |
|                                                                         |
|              [2. Essays (4)]                                            |
|               (scroll pip)                    [3. Reading List (2)]     |
|                                                                         |
|                       [1. Field Notes (6)]                              |
|                        (book) (letter)                                  |
|                                                                         |
|         [4. Research (1)]                 [5. + Pin an Estate]          |
|          ~ mist ~                                                       |
|                                                                         |
|  [Estates (7)]                                                          |
+-------------------------------------------------------------------------+
|  THIS TURN (2/3)  [Tidepool · Fix sync] [Essays · Outline ch. 3] [ + ] |
|                                          [ Review 1 ]  [ Focus 25:00 ]  |
+-------------------------------------------------------------------------+
```

Up to five Estates stand on the five garden stone pads, painted at their current stage: **Reading Bench** (`0`), **Study** (`1+`), **Garden Cloister** (`3+`), **Scriptorium** (`6+`), and **Grand Archive** (`12+`). Each nameplate matches a coding city: Estate name, open item count, mist when quiet past its rhythm, and round errand pips hanging underneath.

When your vault and personal studies hold more than five Estates, **Estates** in the corner opens the full ledger so you can inspect off-map Estates or swap which five sit on the garden pads, just as **Projects** manages off-map cities. **Rescan notes** refreshes connected vaults on demand, and **New personal study** starts a study without Obsidian.

## 2. Open an Estate desk

Select any Estate on the map to open its panel. Like a city panel, it focuses on one Estate at a time rather than listing your entire vault.

```text
+----------------------------------------------------------------------+
|  [Study badge]   Field Notes · Study (2 / 3 to Garden Cloister)      |
|                  42 notes · 9 study-days · Lit 2 days ago            |
|                  Rhythm: [Monthly v]    [+ Add task] (personal only) |
+----------------------------------------------------------------------+
|  ERRANDS                                                             |
|  [scroll] Tend 2 cooling drafts · 24d                  15g  [+] [>]  |
|  [letter] Sort 3 inbox notes · 9d                      12g  [+] [>]  |
+----------------------------------------------------------------------+
|  OPEN ITEMS (6)                                                      |
|  - Outline field trial metrics · due Thu    [Open note] [Focus] [+]  |
|  - Verify calibration table                 [Open note] [Focus] [+]  |
|  ...                                                                 |
+----------------------------------------------------------------------+
|  INQUIRIES & DRAFTS (2)                                              |
|  - Sensor drift study (draft -> Tidepool)                            |
|      [Open note]  [Critique draft]  [Charter into Tidepool]          |
|  - Quarterly notes outline (draft)                                   |
|      [Open note]  [Critique draft]  [Charter into city...]           |
+----------------------------------------------------------------------+
|  > Left alone (1)                                                    |
+----------------------------------------------------------------------+
```

**Errands** show cooling drafts, aging follow-ups, and loose inbox notes as regular errand cards with their current bounty, **Add to turn** (`+`), and **Draft brief** (`>`). Opening an errand lists every flagged note with **Open note**, **Keep** (waive one item), and **Keep remaining**.

**Open items** list vault checkboxes alongside personal study tasks. Vault tasks never show a fake checkbox inside Meridian: select **Open note** to check them off in Obsidian, and the next rescan credits them. Every item can be added to today's 3-slot turn (`+`), started on the **25-minute Focus timer**, or drafted for a read-only agent. Personal study tasks can still be checked off directly in Meridian.

**Inquiries & drafts** gather notes marked as drafts, research, RFCs, or strategy, plus notes linked to coding cities. **Critique draft** opens **Sessions** with a read-only brief. **Charter into city** opens **Sessions** pre-selected to the linked project, or asks you to choose a city if the note has no link yet.

**Left alone** holds waived notes and drafts so you can click **Watch again** at any time.

## 3. Plan knowledge into today's turn

Knowledge work sits beside coding work in **Plan the day** and the bottom turn dock:

- Empty plan slots suggest at most one knowledge item or errand when an Estate needs attention, leaving room for coding priorities.
- **Pick a task** includes Estates, vault tasks, personal study tasks, and knowledge errands alongside cities.
- Starting the **25-minute Focus timer** on a planned note task runs the same focus bar and chimes as a coding task.
- When you check off a planned vault item in Obsidian and Meridian rescans (automatically while in view, or via **Rescan notes**), the slot completes itself, pays the tapered reward plus the `+5` planned bonus, counts toward the `+15` full-plan bonus, and plays the estate-growth chime if the Estate reaches a new stage.

## 4. Work with agents and the Review desk

Knowledge work offers three agent handoffs through **Sessions** (Claude Code, Codex, T3 Code, or Copy brief):

1. **Critique draft** (from a cooling draft or inquiry): reads the referenced note, flags unclear claims or missing structure, and returns three concrete edits you can make.
2. **Triage notes** (from loose inbox or aging follow-ups): inspects the listed notes and recommends where each belongs, which checkboxes look stale, and which belong in a coding project.
3. **Charter into city** (from any inquiry): targets the chosen coding repository, reads the note for context, and opens a Scout or Build session (such as a roadmap proposal or draft PR) without editing the vault.

**Critique draft** and **Triage notes** always run read-only and never edit your vault. When a knowledge session finishes, it lands on the **Review desk** beside your returned coding sessions.

On the Review desk, a knowledge session shows the note title, the agent's report, and four actions: **Open note** (to apply edits yourself), **Charter into city** (to turn findings into a coding session), **Send follow-up**, or **Mark reviewed** (to clear it from the desk). Starting or finishing a session pays no gold; gold arrives when your own finished work shows up on rescan or when you finish a personal task.

## 5. Morning report, Decrees, and Evening close

- **Morning report**: Finished vault items, cleared knowledge errands, and personal study tasks appear in the same list as coding cities, grouped by Estate with gold earned and links back to the Estate. Any Estate that crossed a stage (`Study → Garden Cloister`) appears in the growth preview.
- **Decrees**: Existing decrees apply cleanly without adding extra cards to the council. **The Grand Tour** pays `+15` on your first completion in an Estate; **One Great Work** pays `+5` on repeats in the same Estate; **The Fox's Wager** counts planned knowledge items; **Clear the Harbors** adds `+15` to proven knowledge errands; **Night of Lanterns** doubles the bounty for reviving a misted Estate.
- **Evening close**: Lit Estates send daily tribute alongside lit cities, and Hartley's draft Chronicle entry mentions Estates that saw work or grew.

## Other days

**First visit (no vault connected).** The Athenaeum opens on sunlit grounds with five empty stone pads and a note from Hartley. Two buttons sit at the top: **Connect a vault** and **Start a personal study**. Creating a study places a Reading Bench on the central pad right away and prompts for a first task. Connecting an Obsidian vault scans read-only, sets a zero-gold baseline for historical checked boxes, and seats up to five Estates on the grounds.

**A quiet day.** Nothing changed in the vault and no new drafts cooled. The Estates rest calmly in daylight. The Morning report leaves out silent Estates, and nothing interrupts the map.

**Return after several days away.** Suppose you checked off twelve items across three Estates in Obsidian and cleared two inbox notes over a week away. On rescan, newly checked items are credited to the day each note was modified, tapered per Estate per day (`10 / 5 / 2`), and folded into one **Welcome back** Morning report. Cleared inbox notes and updated cooling drafts clear their errands and pay their bounties once. Repeating a scan or editing the same note later never pays twice.

**Vault unavailable or scan failed.** If a vault folder is moved, unmounted, or unreadable, The Athenaeum keeps showing the last cached scan with a calm status line (*"Vault unavailable — showing last scan from Tuesday"*) and a **Rescan notes** button. No knowledge errands clear or pay while a scan is incomplete. Personal studies keep working offline without a vault.

**Playing on a phone (Tailscale or Cloudflare).** Switching to The Athenaeum, opening Estates, planning tasks, running Focus timers, dispatching agents, and reading reports on the Review desk all work on a phone. **Open note** still uses `obsidian://`, so it opens if Obsidian and that vault are synced on the phone. Adding a folder by arbitrary disk path stays host-only, while choosing a registered Obsidian vault works remotely.

## Phone, keyboard, reduced motion, and dusk

- **Phone**: The Athenaeum pans and zooms like the three coding regions. Tapping an Estate opens a full-width panel, and the gold button spans the bottom.
- **Keyboard**: Arrow keys step across regions including The Athenaeum; `Tab` and `Enter` open an Estate; `Escape` closes the panel; `/` and `⌘K` search Estates, vault tasks, and inquiries alongside coding work.
- **Reduced motion**: Water glints, sparkles, and mist transitions pause, and stage upgrades appear immediately without animation.
- **Dusk**: The painted grounds and all five Estate stage buildings are checked in both daylight and evening dusk so nameplates, mist banks, and errand pips stay legible.

## Where this differs from the current Athenaeum

- Moves The Athenaeum out of a modal dialog onto the main world map as a fourth region. **Foreign Shores** stays as it is for now.
- Turns knowledge upkeep (`cooling drafts`, `open follow-ups`, `loose inbox`) from dismiss-only lines into real errands with note links, briefs, bounties, and proven clearance.
- Changes newly checked vault items from `0` gold to tapered gold after a zero-gold baseline, so knowledge work counts in the Morning report, tribute, and decrees.
- Changes **Charter into city** from clipboard-only copy to a direct Sessions handoff, and adds read-only **Critique draft** and **Triage notes** sessions returning to the **Review desk**.

## Settle these first

These choices are costly to change once players have saves with active Estates.

1. **Zero-gold baseline on first scan and save upgrade.** When a vault is connected for the first time, or when an older save opens with note completions previously recorded at `0` gold, pre-existing checked boxes establish each Estate's starting stage and seen-item baseline without paying retroactive gold. Only newly checked items after that baseline earn gold.
2. **Separate region type, fixed 18 coding slots.** The three coding regions keep their 18 city slots and 9 wonders untouched. The Athenaeum is a fourth map region with 5 Estate pin slots and no wonders, so nothing assumes an Estate is a Git repository or holds a wonder.
3. **Proven clearance for knowledge errands.** A cooling draft clears when its status leaves `draft`, its modified date moves back inside the 21-day window, or the note is removed or archived. Aging follow-ups clear when unchecked items in that note reach zero. Loose inbox notes clear when moved out of the inbox folder. Keeping items without clearing any real item waives them for `0` gold; clearing at least one real item and keeping the rest pays once (matching old-branch errands). An incomplete vault scan clears nothing.
4. **How Estates count in Tribute, Radiant bonus, and Ages.**
   - *Task pay*: `10 / 5 / 2` per Estate per day, matching coding cities.
   - *Tribute*: lit Estates send `2` gold plus stage tier (`2` at Reading Bench up to `6` at Grand Archive); fading sends half; resting sends `0`.
   - *Default rhythm*: configured vault Estates and personal studies start `monthly`; auto-discovered vault folders with no open tasks start `resting` so a large vault with many folders never breaks the `1.5x` radiant bonus by surprise.
   - *Ages*: keep **study-days** separate from coding **city-days** so knowledge work grows Estates and pays gold without skipping coding Age requirements. (Say so before building if you want study-days to count toward Ages too.)
5. **Read-only vault and save privacy.** Vault scanning never writes to disk. Raw note prose never enters the save or activity journal. Only packed seen-item hashes, Estate IDs, planned or completed task titles, and timestamps are stored. Read-only agent briefs reference the vault-relative path and never persist note text in the save.
6. **Dusk contrast.** Check the painted grounds and all five stage buildings in both daylight and evening dusk before finalizing nameplate and mist colors.

## How we'll know it works

- An older save opens with the same Estate stages, study-days, and waivers, and pays zero retroactive gold.
- Connecting a vault with 500 pre-checked boxes establishes the baseline with `0` gold; checking off four new boxes in Obsidian and rescanning pays `10 + 10 + 10 + 5 = 35` gold once, appears in the Morning report, and never double-pays on repeat scans or note edits.
- Planning a vault task into today's turn, checking it off in Obsidian, and rescanning clears the slot, pays the `+5` planned bonus (and `+15` full-plan bonus if all three finished), and drops it from tomorrow's carryover.
- Clearing a cooling draft, aging follow-up, or inbox note in Obsidian and rescanning clears the errand and pays its bounty; pressing **Keep** without clearing anything pays `0` gold; a failed scan clears nothing.
- Running **Critique draft** or **Triage notes** starts a read-only session, leaves the vault untouched on disk, returns the report to the **Review desk**, and pays `0` gold for the session itself.
- Replaying a sample save with `replay.mjs` compares old and new daily totals before any pay-rule change lands.
- The Athenaeum region and Estate panel work by mouse and keyboard, at phone width (`390px`), with reduced motion, and in both daylight and dusk.
