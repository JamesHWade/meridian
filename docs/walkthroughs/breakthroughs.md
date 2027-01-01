# Breakthroughs in Meridian

This walks through [choosing and working toward a breakthrough](https://github.com/JamesHWade/meridian/issues/96), [the six new choices they open](https://github.com/JamesHWade/meridian/issues/97), [telling their stories](https://github.com/JamesHWade/meridian/issues/98), and [private story packs](https://github.com/JamesHWade/meridian/issues/99).

One breakthrough is in progress at a time. Your working days and verdicts that held up carry it forward, about four working days per breakthrough, however many projects you run. Gold never buys breakthrough progress, and missed days cost nothing.

## 1. First visit

Open **Breakthroughs** from the golden ribbon in the top bar (or press **K**). Nothing opens by itself on your first morning, and nothing in the council, plan, dispatch, review desk, or wonders screens hints at locked choices before you earn them.

The Hall opens beneath its painted gallery banner with Hartley at the desk. Six starter breakthroughs are open from the start, whatever your age: **Paper**, **Printing**, **Mechanical Clock**, **Distillation**, **Glass Lenses**, and **Blast Furnace**.

Every card shows before you choose:
- Its framed plate painting, era, and places
- A one-sentence hook
- **What it unlocks** in plain words
- **Its Spark** — the one kind of real work that jumps it a third of the way, once

Select **Pursue** on one card. The map ribbon now shows its miniature plate, name, and how many days remain (**About 4 working days** — never points). Switching to another breakthrough later keeps every step you earned on the first one.

## 2. Work and Spark

Finish any real task, pull request, issue, or errand during the day and your active breakthrough moves forward by one working day. Finishing ten tasks across six cities still counts as one working day, so running more projects never speeds it up.

When you finish a breakthrough’s **Spark** — for example, a writing task for Paper, shipping a release for Printing, closing three days for Mechanical Clock, finding a problem in a batch for Distillation, finishing a scout or research task for Glass Lenses, or clearing a repair errand for Blast Furnace — a notice chimes and jumps that breakthrough a third of the way, once. Sparks work without any daily agent.

Each merged-batch verdict that holds up also moves the active breakthrough forward by a third of a day.

## 3. Unveiling the story

When a breakthrough finishes, the unveiling fanfare rings out (if sound is on) and its story page opens (or waits cleanly in the notice and Morning report if you were mid-edit):

- Full-bleed framed plate painting with era and places, plus a toggle to hear its Age’s chamber loop
- Title, reading time (~1 minute), and a highlighted **Remember this** takeaway worth telling someone else
- The full global story, tracing earlier chapters in China and the Islamic world before Europe
- **The cost and who was left out** callout
- **What this unlocks** card explaining your new choice, with a direct link where helpful
- Verified clickable sources, marking which ones are free to read

Finished breakthroughs join the **Chronicle** and stay readable anytime from the Hall or Chronicle. Finishing four of a set’s six counts as one deed toward the next age.

## 4. The next morning

The morning after a breakthrough completes, both the **Morning report** and the Hall offer one optional question about the story:
- Four choices (shuffled cleanly per story)
- A right answer gives a little extra progress toward your active breakthrough (or holds it ready until you pick the next one)
- A wrong answer reveals the right answer and its short explanation, and costs nothing
- **Skip for now** puts it away with no penalty

## 5. Quiet days and returning after several days

- **A quiet day:** Nothing drops or resets. Your active breakthrough waits exactly where you left it.
- **Returning after several days away:** Each past day that had finished work advances your active breakthrough once, and held-up verdicts credit once each. If a breakthrough finished while you were away, the Morning report invites you to open its story.

## 6. The six new choices

Before its breakthrough is complete, each choice is simply absent from the interface.

| Breakthrough | Where it appears | Rule |
| --- | --- | --- |
| **Paper** | The council meets | Pay gold to draw three fresh decrees before proclaiming one. Undo until you proclaim. |
| **Printing** | Plan the day & Turn plan | Pay gold to open a fourth planned slot today. Undo until a fourth task fills it. |
| **Mechanical Clock** | Morning dispatch | Pay gold to add one extra build slot today. Never starts an agent; review limits and approval still apply. Undo until sent. |
| **Distillation** | Review desk (merged batch) | Swap one offered batch for another waiting batch. Cannot swap away the riskiest batch two days in a row. |
| **Glass Lenses** | Close the day | Preview tomorrow morning’s council decrees tonight. |
| **Blast Furnace** | Build wonders | Break ground on a second wonder in a region while another is already rising. |

Prices for the three gold purchases scale with your recent daily income (so quiet players aren’t shut out), rise with each purchase that day, and reset the next morning.

## 7. Private story packs

Teams, classes, or groups can add local stories in `.private/story-packs/` (ignored by Git). Packs are read-only JSON plus local artwork images and may reuse existing Meridian unlocks, but cannot define rules or run code. Meridian validates every pack on load, reports any problem in plain words under **Settings → Gameplay and sound**, and never lets a broken pack stop the game. Removing a pack keeps earned progress and unlocks while hiding its stories.

## 8. Phone, keyboard, screen reader, and reduced motion

- **Keyboard:** Press **K** on the map to open the Hall, **Tab** through cards and quiz buttons, **Enter** to select, and **Escape** to return.
- **Screen reader:** Progress is announced in plain days remaining, quiz results use live status regions, and artwork carries descriptive context without decorative clutter.
- **Phone:** Cards stack into a single clean column, the plate scales edge to edge, and action buttons stay reachable with full tap targets.
- **Reduced motion:** Unveiling opens cleanly without animations, and sound/music respect the existing Sound and Music switches.
