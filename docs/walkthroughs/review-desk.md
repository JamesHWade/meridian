# One question at a time

**Proposed. Not approved or built.** The review desk asks you one clear question at a time and puts what you need beside it. Three answers make the day. There’s no upper limit, and a day with fewer costs nothing.

The pictures are mock-ups with an invented realm. The finished desk will use the game’s own colors and type.

## Why change it

The desk shows a batch and asks for **Accept** or **Found a problem**. That leaves you to work out what the question is.

In one real realm, 29 verdicts were all accepts. We sorted that realm’s busiest recent day by hand, from the pull request descriptions:

| What the batch needed | Batches |
| --- | ---: |
| A choice the agent had made | 9 |
| A look at something visible | 8 |
| A try on a real device or real data | 7 |
| A decision that would be hard to undo | 2 |
| Nothing | 17 |

Most later repairs were for things someone noticed by using the work, or for choices an agent had made alone. The best account of those choices was often in the agent’s session. One session listed six choices the player might want to change, and none of that list reached the pull requests.

The limit of three was meant as a minimum. It became a maximum because only three verdicts pay.

## 1. The first visit

The first time you open the desk, it asks once:

> **May an agent read what merged and write your questions?** It gets each batch’s pull requests, the changed files, and the T3 sessions that made them. A second agent then tries to prove each question wrong. Neither can change files, run commands or post anything. Sessions can hold private text. Questions stay on this computer.
>
> **Write my questions** · Not now

It starts off. If you choose **Not now**, each batch is one question, **Is this good to keep?**, with the evidence the desk shows today. The pay and the minimum of three work the same way.

## 2. Answer a question

![One question with a before and after, what the agent chose, the catch and what a second agent found](review-desk/question.webp)

Each question has the same five parts:

1. **One question** you can answer.
2. **Before and after**, as a picture when the change is visible.
3. **What the agent chose,** why, and the catch.
4. **What nobody has checked,** including anything the second agent couldn’t confirm.
5. **Answers that say what they do.**

There are four kinds:

| Kind | Asks | Example answers |
| --- | --- | --- |
| **Your call** | About a choice the agent made | Keep 6 · Go back to 3 |
| **Take a look** | Whether something visible is right | Looks right · Something’s off |
| **Try it** | For a test only you can do, with the steps | Still there · It was lost · Not today |
| **Hard to undo** | Before a change becomes costly to reverse | Go ahead · Change it first |

- **An answer that asks for a change** drafts a follow-up with its finish line filled in. You read it before it goes anywhere.
- **Talk it over** opens the session that made the change, with the question in the box. It isn’t an answer yet, so the question stays.
- **Not today** brings the question back tomorrow.
- Each fact links to the line or message it came from. A question with no source isn’t asked.

Questions that are hard to undo come first. After that, the desk avoids asking about the same city twice in a row. A batch raises three questions at most.

## 3. Make the day

![The day is made after the third answer, with the gold it paid](review-desk/day-made.webp)

The third answer makes the day and pays once. If fewer than three questions are waiting, answering them all makes the day.

You can keep going for as long as you like. The desk says there’s more, but not how much, so a busy day doesn’t look like a debt.

**One of the first three is a spot check.** It’s picked at random from the batches that seemed to need nothing. It tests whether Meridian leaves out the right things.

**Batches that need nothing** sit in one group below the question. **See them** lists each one with its reason. They settle overnight as light accepts, as unjudged work does now.

## 4. Hear what happened

![The morning report, with one answer that needed a repair and three that held up](review-desk/morning.webp)

Three mornings later, the morning report says what became of every answer, including those after the third. It starts with any that needed a repair, and says whether the warning was in front of you. This pays no gold. After 20 answers, it also shows how often each kind held up.

## 5. What gold pays

**Gold pays for the day, not for each answer or for being right.**

| | Now | Proposed |
| --- | --- | --- |
| Each answer | 5 gold, for the first three | Nothing |
| The third answer | 5 gold | A third of your usual day, at least 30 gold |
| An answer that holds up | A third of your usual day, for the first three | Nothing. The report tells you |
| After the third | Nothing | Nothing |
| A missed day | Costs nothing | Costs nothing |

In the realm we measured, a usual day earns 1,242 gold. Three verdicts that hold up add 1,245, so they double it. The proposal would pay 410.

**Why not pay for being right?** The game can’t yet tell care from luck. Of 284 batches nobody judged, 276 have had no repair linked to them. Someone who accepts everything unread would earn about 98% of what a careful player earns. Someone who sends everything back would earn slightly more than either, because a finished follow-up counts as proof. Without the limit, a day of 26 questions could pay more than 10,000 gold for not reading. These figures assume a careful player catches 60% of real problems and sends back 5% of good work.

**What the research says:**

- Across 183 studies, incentives predicted how much people did, and interest in the work predicted how well they did it ([Cerasoli and others, 2014](https://doi.org/10.1037/a0035661)).
- Across 128 studies, expected rewards such as money reduced interest in the task afterward, and positive feedback raised it ([Deci and others, 1999](https://doi.org/10.1037/0033-2909.125.6.627)). That includes rewards for simply taking part, so this one is small and comes once a day. Game gold isn’t money, and the effect may differ.
- Points and leaderboards got people to tag more images without changing their interest in the work ([Mekler and others, 2017](https://glassmanlab.seas.harvard.edu/annotated_works/mekler17.pdf)).
- After GitHub removed streak counters, weekend work and days with a single contribution became less common ([Moldon and others, 2021](https://arxiv.org/abs/2006.02371)). So there’s no streak here.
- On Stack Overflow, activity rose before a badge and fell back almost at once afterward ([Anderson and others, 2013](https://archives.iw3c2.org/www2013/proceedings/p95.pdf)). Three may act as a stopping point for the same reason. We’ll watch for it.
- Airport screeners found more threats just after a run of bags where threats were common and they got feedback ([Wolfe and others, 2013](https://doi.org/10.1167/13.3.33)). That supports leaving out batches that need nothing, and saying what happened afterward.

None of these studied a game like this one, so the checks below matter more.

**The rest of the economy stays as it is for now.** The same realm has 10,304 gold unspent, more than eight usual days. Gold needs better things to buy, such as [the council’s projects](https://github.com/JamesHWade/meridian/issues/104). Follies and districts are priced in usual days, so paying more would also raise their prices.

**Related rules:**

- Ages and Sparks still count held-up verdicts, up to three a day. Otherwise one long day could finish the deed for two ages.
- **Hear the Court** doubles the third verdict today. It would add 40 gold to the day’s pay instead, about what the other decrees pay. Check this in the replay first.
- A verdict given before the change still pays what the desk promised.

## 6. A quiet day

- **One or two questions:** answering them makes the day.
- **Nothing of yours merged:** the desk offers a teammate’s change, as it does now.
- **Nothing at all:** the desk says so. Nothing is paid, and nothing is missed.

## 7. Back after several days

The desk opens on the question that matters most today, not the oldest. Questions that later work has already settled are gone. A question leaves after seven days and its batch settles as a light accept. **Hard to undo** and **Try it** questions stay until you answer them or choose **Stop asking**.

## 8. If something goes wrong

- **The questions aren’t ready.** You can answer the ones that are. The day’s batches are never hidden while you wait.
- **A project, pull request or session can’t be read.** The desk names it. Its batches aren’t put in the group that needs nothing, and an empty desk doesn’t count as a finished one.
- **The agents fail or run out of usage.** Each batch goes back to **Is this good to keep?**
- **The two agents disagree.** The desk shows both views.
- **The question is a bad one.** **Not a useful question** removes it. It doesn’t count toward the three.

## Costly to change later

- **What the save holds.** An answer keeps its batch, kind, one-line question, choice, day and outcome. The evidence stays in `.private/`, so losing it never loses progress.
- **Old verdicts.** They keep their meaning and count as before.
- **What makes a day.** Its pay is recorded once under the day, so a reload or a second device can’t pay it again.
- **What the agent may read.** Sessions are new. Widening this later needs a new yes.

## Build it in this order

1. **Test the questions first.** Draft them for one real day, from merges and sessions, and read them as plain text. Go on only if the player can answer eight of ten without opening the pull request. Record the time and cost.
2. Remove the limit and change the pay.
3. Ask one question at a time, with agents off.
4. Let the agents write the questions, and add the spot check.
5. Report what happened to every answer.

## How we’ll know it works

- The player answers most questions without opening the pull request.
- Some answers ask for a change. In the first 29 verdicts, none did.
- Spot checks rarely find something the desk should have asked about.
- On days with more than three questions, the player sometimes keeps going.
- Few questions are marked as not useful.
- An older save loads with its gold, verdicts and deeds unchanged, and no day pays twice.
- Every step works by keyboard, at phone width and with reduced motion. After an answer, focus moves to the next question.
