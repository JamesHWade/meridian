# One question at a time

**Approved on January 2, 2027, and being built.** The review desk asks you one clear question at a time and puts what you need beside it. Three answers make the day. There’s no upper limit, and a day with fewer costs nothing. Later, the desk will learn from your answers how to ask better.

**Built so far:** the pay, no daily limit, and one question at a time without agents. That covers merged batches, scouts’ reports, checks only you can do and [work an agent brings back](#12-work-an-agent-brings-back). [Where the build differs](#where-the-build-differs) lists what changed along the way. The rest of this page is still the plan.

This builds on [*What’s left*](whats-left.md). That one shows what’s left of a task before you send an agent. This one brings the decisions back to you, and [your answers change what’s left](#3-your-answers-change-whats-left).

The pictures are mock-ups, except [the one of what’s built](#where-the-build-differs). They show the real game with an invented realm and the proposed desk drawn in.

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

That sort was too generous. When we drafted real questions from the same day, [a second reader threw out nearly half](#what-the-first-trial-showed). Expect fewer real questions than the 26 above.

The limit of three was meant as a minimum. It became a maximum because only three verdicts paid.

## What the first trial showed

We drafted questions from that day, first from pull requests alone and then with the sessions too. A second agent tried to prove the second set wrong.

| Written from | Questions | Fine as written | Corrected | Dropped |
| --- | ---: | ---: | ---: | ---: |
| Pull requests | 3 | 0 | 1 | 2 |
| Pull requests and sessions | 9 | 0 | 5 | 4 |

- **Some had already been answered.** The player had approved one catch when they merged. They had asked for another change themselves, tried it and said it worked better.
- **Some didn’t need a person.** Meridian’s own record showed that an overnight job had run. Another question was a bug that an agent could reproduce and fix.
- **Some facts were wrong or stale.** One card said every merge waited for a yes, after the player had told the agent to stop asking.
- **Reading further also found better questions.** Four merged fixes weren’t live in the player’s own app, and an agent had asked twice about updating it without getting an answer.

So the desk has to look for an answer before it asks, and the second reader isn’t optional. Both agents read whole sessions and the code around a change. We won’t cut that reading to save tokens, because missing facts were the main problem. Checking nine questions took 3 minutes 21 seconds, so the questions are written before you arrive, as the bearing is.

## 1. The first visit

The first time you open the desk, it asks once:

> **May an agent read what merged and write your questions?** It gets each batch’s pull requests, the changed files, and the T3 sessions that made them. A second agent then checks whether each question is true, still open and worth asking you. Neither can change files, run commands or post anything. Sessions can hold private text. Questions stay on this computer.
>
> **Write my questions** · Not now

It starts off. If you choose **Not now**, each batch is one question, **Is this good to keep?**, with the evidence the desk shows today. Scouts’ reports and checks that only you can do still come as questions, because *What’s left* already has what they need. The pay and the minimum of three work the same way.

This is separate from what you let the bearing send. **Settings → Agents** lists both, and you can turn off either one.

## 2. Answer a question

![A question about a tide chart, with a before and after, what the agent chose, the catch, what a second agent found and two equal answers](review-desk/question.webp)

Each question has the same five parts:

1. **One question** you can answer.
2. **Before and after**, as a picture when the change is visible.
3. **What the agent chose,** why, and the catch.
4. **What nobody has checked,** including anything the second agent couldn’t confirm.
5. **Answers that say what they do.** They look equally important. Today’s desk puts **Accept** in gold, which leans toward yes.

There are five kinds:

| Kind | Asks | Example answers |
| --- | --- | --- |
| **Your call** | About a choice the agent made | Keep 6 · Go back to 3 |
| **Take a look** | Whether something visible is right | Looks right · Something’s off |
| **Try it** | For a test only you can do, with the steps | Still there · It was lost · Not today |
| **Hard to undo** | Before a change becomes costly to reverse | Go ahead · Change it first |
| **A scout is back** | What to do with what it found | Build these two · Ask for more |

- **An answer that asks for a change** drafts a follow-up with its finish line filled in. You read it before it goes anywhere.
- **Talk it over** opens the session that made the change, with the question in the box. It isn’t an answer yet, so the question stays.
- **Not today** brings the question back tomorrow.
- **Something’s missing** and **Not a useful question** are on every card. [The desk learns from both](#6-it-learns-how-to-ask).
- Each fact links to the line or message it came from. A question with no source isn’t asked.
- **The desk looks for an answer first,** in Meridian’s own records, what’s left of the task, later merges and what you told the agent. If it finds one, it doesn’t ask.
- **If an agent could settle it,** the desk offers a task instead of a question.

Questions that are hard to undo come first. After that, the desk avoids asking about the same city twice in a row. A batch raises three questions at most.

The desk no longer asks you to guess before you read, as in “how big do you expect this to be?” Those guesses didn’t change anything.

On a phone, the same card stacks.

![Three question cards on a phone](review-desk/phone.webp)

## 3. Your answers change what’s left

The desk and **Morning dispatch** read the same record of what’s left. An answer on one shows up on the other.

**A scout’s report comes back as a question.** *What’s left* shows the report with a button to build from it. This turns that report into the same card as everything else.

![A scout is back. The card lists what is done and what is left, and asks whether to build the two things left](review-desk/scout.webp)

If the scout found nothing left, the question is **Is this finished?** You can open the issue on GitHub or ask for more.

**A check only you can do is one question, wherever you open it.** The task below is under **Yours** in Morning dispatch. Choosing it there opens this card.

![A question with three steps, asking whether you can hear the bell from the pier](review-desk/pier.webp)

The desk brings up a check like this by itself only when the work merged since your last visit. Older ones wait under **Yours**. The realm we measured has 23 open issues marked for a person, and asking about all of them would bury the day’s questions.

| You answer | What changes |
| --- | --- |
| **Build these two** | An agent gets those two things and nothing else |
| **Ask for more** | The scout keeps going, and the task still says nobody has said what’s left |
| **I heard it** | That item is ticked. If it was the last one, you can open the issue to close it. Meridian never closes it for you |
| **I didn’t hear it** | You get a follow-up to read. Once you save it, it joins the next Morning dispatch with **Done when:** the bell can be heard from the pier |
| **Keep 6** | Nothing is ticked. Your choice is kept with the task, so the desk doesn’t ask again |

## 4. Make the day

![The day is made. It pays 410 gold, says what each of the three answers did and offers another question](review-desk/day-made.webp)

The third answer makes the day and pays once. The desk then says what each answer did. If fewer than three of your batches merge, answering about all of them makes the day too. More can merge until the day is over, so a short day pays the next morning.

Only questions about merged work count, including checks only you can do. A scout’s question never counts, because nothing has been built yet. Sending a scout still pays nothing.

You can keep going for as long as you like. The desk says there’s more, but not how much, so a busy day doesn’t look like a debt.

**One of the first three is a spot check.** It’s picked at random from the batches that seemed to need nothing. It tests whether Meridian leaves out the right things.

**Batches that need nothing** sit in one group below the question. **See them** lists each one with its reason. They settle overnight as light accepts, as unjudged work does now.

## 5. Hear what happened

![The morning report, with one answer that needed a repair and three that held up](review-desk/morning.webp)

Three mornings later, the morning report says what became of every answer, including those after the third. It starts with any that needed a repair, and says whether the warning was in front of you. This pays no gold. After 20 answers, it also shows how often each kind held up.

## 6. It learns how to ask

**It learns from what you do:**

| What you do | What it may mean |
| --- | --- |
| Choose **Not a useful question** | Ask fewer like it |
| Choose **Something’s missing** | Show more of what you picked: a picture, what it means for you, the other options, or why it matters now. You can also type your own |
| Open the pull request or session before you answer | The card was missing something, and what you opened shows what |
| Choose **Talk it over** | Your first message says what the card should have answered |
| Choose **I’d want to know** on a spot check | Ask about this kind of change |
| Keep something that later needs a repair | Check whether the warning was on the card |

If you choose **Something’s missing** before you answer, an agent looks for it and the question waits. None of this is required. The desk doesn’t use how fast you answer, because a quick answer can mean a clear question or a careless one.

**What it learned is a short list you can read.** **How to ask me** holds plain sentences, such as:

> - Show a picture for anything on a screen. *From 4 answers.*
> - In Tidepool, say what a change does to old logs. *From 3 answers.*
> - Don’t ask about wording in help pages. *You added this.*

The agents read this list before they write, along with a few recent questions that worked and a few that didn’t. You can change or remove any line. Each line covers every project or just one.

**The desk asks before it changes the list.** When three answers point the same way, it shows one of your past questions both ways: “You opened the pull request on 4 of 5 chart questions. Put the numbers under the chart from now on?” This comes up at most once a week and doesn’t count toward the three.

**What it must not learn:**

- **It learns how to ask, never what you’ll say.** It doesn’t predict your answer, pick one for you or mention what you usually choose.
- **Always saying yes isn’t a reason to stop asking.** Only you can turn off a kind of question.
- **Hard to undo questions and the spot check always stay.** They catch what a tailored desk would hide.
- **A bad lesson comes back.** If something you stopped being asked about needs a repair, the morning report says so and offers to ask again.
- **Feedback pays no gold,** so there’s no reason to give more than you mean.

A new player starts with the same five-part card and an empty list.

## 7. What gold pays

**Gold pays for the day, not for each answer or for being right.**

| | Before | Now |
| --- | --- | --- |
| Each answer | 5 gold, for the first three | Nothing |
| The third answer | 5 gold | A third of your usual day, at least 30 gold |
| An answer that holds up | A third of your usual day, for the first three | Nothing. The report tells you |
| After the third | Nothing | Nothing |
| Sending a scout | Nothing | Nothing |
| A missed day | Costs nothing | Costs nothing |

In the realm we measured, a usual day earns 1,242 gold. Three verdicts that held up added 1,245, so they doubled it. A made day now pays 410. Replayed under both rules, that realm’s 14 days come to 14,125 gold before and 14,080 after.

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

- Ages and Sparks still count held-up verdicts on merged work, up to three a day. Otherwise one long day could finish the deed for two ages. Answers to a scout’s question don’t count there either.
- **Hear the Court** adds 30 gold to the day’s pay. It used to double the third verdict. At 40 gold it would have been the best decree on half of the days in the made-up weeks, for someone who makes every day.
- A verdict given before the change still pays what the desk promised.

This part is built. [The decision](../adr/0005-gold-pays-for-the-day.md) says what else was considered.

## 8. A quiet day

- **One or two questions:** answer them, and the day is made the next morning if nothing else of yours merged.
- **Nothing of yours merged:** the desk offers a teammate’s change, as it does now. Three of those make the day. Fewer don’t, because Meridian can’t be sure it saw them all.
- **Nothing at all:** the desk says so. Nothing is paid, and nothing is missed.

## 9. Back after several days

The desk opens on the question that matters most today, not the oldest. Questions that later work has already settled are gone. A question leaves after seven days and its batch settles as a light accept. **Hard to undo** and **Try it** questions stay until you answer them or choose **Stop asking**.

## 10. If something goes wrong

- **The questions aren’t ready.** You can answer the ones that are. The day’s batches are never hidden while you wait.
- **A project, pull request or session can’t be read.** The desk names it. Its batches aren’t put in the group that needs nothing, and an empty desk doesn’t count as a finished one.
- **The agents fail or run out of usage.** Each batch goes back to **Is this good to keep?**
- **A scout fails or isn’t sure.** No question is asked as if it were settled. The card says what the scout couldn’t tell, and offers **Ask for more**.
- **The two agents disagree.** The desk shows both views.
- **The question is a bad one.** **Not a useful question** removes it. It doesn’t count toward the three.

## 11. The same card for everything the game asks

Meridian also asks you things in other places. Once the desk works, they can use the same card, one at a time:

| What asks | Today | With the card |
| --- | --- | --- |
| **An agent that stopped to ask** | Its last message and **Answer in the session** | Its question, the options, what it suggests and what’s costly to change |
| **A drafted brief that needs you** | The question over an empty box | The same question with suggested answers, and what the agent will do if you leave it blank |
| **Did it hold up?** | **It held up** or **It needed a repair** | The same question, with what has changed there since |

![An agent is waiting. The card compares two ways to date old letters and says which one the agent suggests](review-desk/agent.webp)

The waiting agent comes first. In the trial, an agent asked twice whether to update the player’s app and never got an answer. These don’t count toward the three either.

Each of these gets its own pictures and approval before it’s built.

## 12. Work an agent brings back

![Two pictures from the game. The card asks whether a pull request is ready to merge, with the finish line, the catch, a few changed lines and three answers. The second shows the box for what should change](review-desk/back.webp)

This page was approved and built on January 2, 2027. The old one showed a generic finish line, a long report and a mostly empty column of checks. Its box for notes didn’t say where they went, and its buttons didn’t say what they did.

- **The card shows what decides it.** Each point of the finish line says how the agent checked it. Then come what changed, the catch, where to look first, what the agent didn’t check, the checks and what a merge will do to the task. A line the agent left out says so.
- **The question fits the work:** **Is this ready to merge?**, **Is this done?** without a pull request, or **Send this back?** when something would stop a merge. If the agent stopped early, it’s **Ask it to carry on?**
- **Every answer has a line that says what it does.**
- **The box opens from the answer that uses it,** and says who gets the message and what Meridian adds. You can read all of it first. It stays in the browser until it’s sent.
- **An errand** also shows what Meridian still sees in Git.
- **Points aren’t ticked here.** The agent’s word for how it checked something isn’t yours. The ticks are on the task’s page, one click away.

None of this counts toward the three. An agent that stopped to ask keeps its older page until step 7.

## Costly to change later

- **What the save holds.** An answer keeps its batch or task, kind, one-line question, choice, day and outcome. The evidence stays in `.private/`, so losing it never loses progress.
- **Old verdicts.** They keep their meaning and count as before.
- **One record of what’s left.** The desk uses the one that *What’s left* keeps. A second one would soon disagree with it.
- **What makes a day.** Its pay is recorded once under the day, so a reload or a second device can’t pay it again.
- **The list of what it learned.** It’s plain text in `.private/`, one line per lesson with the answers behind it. Plain text can move to another model or agent.
- **What the agent may read.** Sessions are new. Widening this later needs a new yes.

## Build it in this order

*What’s left* came first. Steps 2 and 3 are built.

1. **Test the questions.** Draft them for real days, from merges and sessions, and read them without the game. Turn on step 4 only if the player can answer eight of ten without opening the pull request. The first day is drafted and checked.
2. **Remove the limit and change the pay.**
3. **Ask one question at a time, with agents off.** This includes scouts’ reports and checks only you can do. Scouts are also asked for the catch and for what they couldn’t check. The guess before each report goes.
4. **Let the agents write the questions,** and add the spot check. They read merged pull requests through the reader *What’s left* adds.
5. **Report what happened to every answer.**
6. **Start the list of what it learned,** by hand from the trial. Let the desk suggest lines once there are enough answers.
7. **Use the card for a waiting agent,** then for drafted briefs.

**Left** and **Done when** keep the meanings *What’s left* gives them. **Question** and **Spot check** join the glossary here.

## Where the build differs

![Two pictures from the game. The card asks whether the bell is done, with what merged and three answers. The page after the third answer says what each one did](review-desk/built.webp)

- **Is this done?** comes up only when one thing is left on a task. In the realm we measured, 9 of the 23 issues marked for a person said what was left and had merged work. Most of those listed several things, and an agent could do many of them. A question about each would have been a poor one. Their lists stay on the task’s page.
- **Not yet** replaces **Not today** on that card. It waits until more of the task merges. Coming back every morning would be nagging, and the task is still under **Yours**.
- **The answers are** Not yet, Something’s off and It’s done. Wording that fits each check, such as **I heard it**, waits for agents to write it.
- **A batch with no linked task** shows its report first, because it has no finish line to show.
- **Batches still settle overnight.** Keeping a question for seven days waits for step 4, along with the first visit’s question about agents, the group that needs nothing, the spot check, **Something’s missing** and **Not a useful question**.

## How we’ll know it works

- The player answers most questions without opening the pull request.
- Some answers ask for a change. In the first 29 verdicts, none did.
- Spot checks rarely find something the desk should have asked about.
- An answer on the desk changes the same item in Morning dispatch, and no check shows up as two separate things.
- On days with more than three questions, the player sometimes keeps going.
- Few questions are marked as not useful, and fewer each month.
- When a line is added to the list, the player prefers the new version of a past question.
- An older save loads with its gold, verdicts and deeds unchanged, and no day pays twice.
- Every step works by keyboard, at phone width and with reduced motion. After an answer, focus moves to the next question.
