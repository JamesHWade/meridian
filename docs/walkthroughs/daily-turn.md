# A day in Meridian

**Approved and built.** This walks through [the daily turn](https://github.com/JamesHWade/meridian/issues/80), [the morning report](https://github.com/JamesHWade/meridian/issues/81) and [closing the day](https://github.com/JamesHWade/meridian/issues/82) as a player meets them. The pictures are the mock-ups it was built from, made in the game with its own art and an invented realm.

A day runs from 4 a.m. to 4 a.m. and settles itself. The gold button leads from one step to the next. A normal morning takes four presses and less than three minutes.

| When | The gold button says |
| --- | --- |
| A new day, with something to report | **Morning report** |
| The report is read, or there’s nothing to report | **Choose a decree** |
| The decree is chosen or skipped | **Plan the day** |
| The day has started | The next thing to do, such as **Review 2** or the first planned task |
| The plan is finished, or it’s after 5 p.m. and something is done | **Close the day** |
| The day is closed | **Day closed** |

## 1. Arrive

![The map in the morning, with cities at different stages and a gold button that says Morning report](daily-turn/map.webp)

You see the map first. Nothing opens by itself. Cities that grew raise their new buildings in front of you, with the sound of hammers. The gold button says **Morning report**.

Press it, or press **Enter**. You can also ignore it and get to work.

## 2. Read the report

![The morning report, with a picture of Tidepool’s growth above a list of gold earned by city](daily-turn/report.webp)

The city that changed most gets the picture. Tolliver says one line about it. Press the picture to watch the city grow, or use the arrows to see the others. This replaces the **Cities grew** button on the map and Tolliver’s separate hello.

Below it is one list that adds up to the total: finished work by city, then tribute, then late news. Work pays as it lands, as it does now, so the report repeats that gold and doesn’t pay it again. Press a row to see the tasks and their links. After five cities, the rest fold into one row.

Three mornings after a verdict, its row joins the top of the list. It says **Held up** or **The problem was real** beside the larger share, or **Needed a repair** with the repair’s reason and a button that disputes it. If the daily agent is off, the row asks **Did it hold up?** and you answer there. If Meridian can’t tell, a row says what it’s waiting for. After a week it says **Can’t tell**, and why. Answering is optional, and the gold button still moves on.

**Choose a decree** stays in view however long the list is. **Skip to the map** leaves the morning for later.

## 3. Choose a decree

This is today’s council: two advisors talk, three cards wait and one is Tolliver’s pick. **Proclaim** or **Decide later** moves on to the plan. A decree counts from the moment you choose it.

When [every decree has a catch](https://github.com/JamesHWade/meridian/issues/83), the catch and the forecast will sit under the rule on each card.

## 4. Plan the day

![Three task cards, one already in the plan, above a note from Dabney about sending work to agents](daily-turn/plan.webp)

There are three slots. Unfinished tasks from yesterday are already in. Suggestions wait for you to add them, one at a time or with **Fill the open slots**. The picture on each card shows the city it would help.

Dabney speaks only when an agent is connected and there’s work to suggest. **See the dispatch** opens today’s Morning dispatch without the tasks you’ve planned, then brings you back. You still approve the list there before any agent starts.

**Start the day** closes the window. It never starts an agent, and an empty plan is fine.

## 5. Work

The map looks and pays as it does now. The gold button names the next useful thing: work waiting for your review first, then your planned tasks. You can close the day at any time from the turn panel.

## 6. Close the day

![Hartley at dusk in the council hall, with tribute from each city and a Chronicle entry to edit](daily-turn/close.webp)

The light drops and caravans come in along the roads. Hartley has already written the day’s entry. Edit it, clear it or leave it. When you press **Close the day**, the coins land and the first sign of the next season drifts across the map.

Closing is optional and pays the same gold as leaving the day open. Work that lands later that night still counts for the day. If it brings more tribute or finishes the plan, the next report pays the difference. Nothing already paid is taken back.

**Day closed** opens the page again, in case you want to change the entry.

## Other days

**Your first day.** After the opening, the button says **Pick a first task**. Finish it and the first camp goes up. There’s no report and no decree yet. The council introduces itself the next morning.

**A quiet morning.** If nothing happened, there’s no report. A verdict that settled, or a question only you can answer, is enough for one. The button starts at **Choose a decree**, and Tolliver says hello on the map.

**Several days away.** You get one report, titled **Welcome back**, with one row for each city. **Day by day** unfolds the rest. It never counts the days you missed. Each day with work settles on its own and sends its own tribute. So does each verdict, and after five of those the rest fold into one row too. Days without work cost nothing, and your plan is where you left it.

**Late news.** If GitHub or Azure DevOps reports work from a day that has settled, it joins that day. The difference appears as its own row, as it does for Sunday in the picture above.

**No connection.** The report shows what Meridian knows and when each source last answered. Anything that arrives afterward is late news.

**Back the same day.** The button picks up at the next step. Once you’ve opened the report, the turn panel keeps a **Morning report** line until the next day starts. Morning dispatch shares that line when it’s waiting, and the label shortens to **Report**. On a phone, open the turn panel to see it. **Read the last report**, at the top of **Chronicle**, opens the latest one on any day.

**Still playing at 4 a.m.** Nothing closes or moves. The button changes to **Morning report** when you return to the map.

**Travel and clock changes.** A day ends at 4 a.m. wherever you are. A short or long day is still one day, and a settled day never opens again.

## Phone, keyboard and reduced motion

<img src="daily-turn/report-phone.webp" alt="The morning report on a phone, with the gold button across the bottom" width="300">

- **Phone:** the gold button spans the bottom of the screen. Decrees and tasks stack, with the recommended one first.
- **Keyboard:** **Enter** presses the gold button and **Escape** returns to the map. Each step starts with the button in focus, so four presses of **Enter** finish a morning with Tolliver’s pick.
- **Reduced motion:** new buildings, caravans and coins are already in place. The evening light changes at once.
- **Sound:** every cue has a match on screen, and the existing sound switch covers them all.

## Settle these first

These choices are costly to change after players have saves.

1. **Which day work belongs to.** It belongs to the day it happened, by the clock on the computer running the game. Days before this change keep their midnight boundary, so no city-day or deed moves.
2. **What the save keeps.** Each settled day keeps its date and what it paid. Settling it again can only pay a difference, even with two windows open or after a restart.
3. **Which lights send tribute.** Tribute uses each city as it stood when the day ended. Dated work shows which lights were on. For attacks, it uses the last check that day, or the next one if there was none.
4. **What counts as a turn.** A day becomes a turn when work lands or when you choose a decree, plan a task or finish something. Leaving a window open doesn’t count. The season moves one step for each turn.

## How we’ll know it works

- A test plays two weeks that include a clock change, a trip and several days away. Every day with work settles once.
- The same two weeks pay the same gold whether each day is closed or left open.
- An older save opens with the same gold, levels, city-days and deeds.
- A normal morning takes four presses and less than three minutes, on a computer and on a phone.
- Each screen is compared with the pictures here.
