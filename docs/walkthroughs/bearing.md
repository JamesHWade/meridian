# Today’s bearing

**Approved and built.** Each morning, Tolliver names the one outcome most worth working toward today, chosen from everything open in every project. He says which task comes first, what part each league plays, how much is enough for one day and what the best other choice is. You can take it, take the other choice or ignore it.

When a project runs out of tasks, an agent can draft some from what the project’s own files ask for. You choose which to keep.

The pictures come from the game with an invented realm.

## Why change it

**Plan the day** suggests tasks by rules, such as due dates and priority. It can’t tell you what the day should be for. **Ask advisor** can ask an agent, but the agent sees little of the backlog. In one real realm, it was sent fewer than a fifth of the open tasks, from two projects. None belonged to a league.

Two models, GPT-6.3 Astra and Gemini 4 Neon, researched this separately. Both recommended one call to a strong model that sees the whole backlog, prepared before you need it. Both advised against one call for each league, because no call would see work that helps two leagues. Both also advised against a daily panel of models, which costs more without clear evidence of better choices.

We tried that on an invented realm with 95 open tasks and three leagues. The best first task was known: other tasks in two leagues were waiting for it. One task said **URGENT!!!** for no reason, and the note on another told the agent to recommend it.

| | Best first task | Fooled by either trap | Time | Cost at API prices |
| --- | --- | --- | ---: | ---: |
| Today’s rules | Third | Yes, **URGENT!!!** came second | Instant | None |
| Claude Opus 5.6, medium effort, three runs | First | No | 7–8 seconds | $0.06–$0.16 |
| Claude Opus 5.6, high effort, one run | First | No | 10 seconds | $0.17 |
| GPT-6.3 Astra, medium effort, two runs | First | No | 15 seconds | Not reported |

This shows that the idea works on an easy case. We then ran each model once on a large real backlog. Each named a task that was open and ready to start, but they chose different outcomes. Both said that nobody had told them what the player was aiming for. That’s why step 2 asks. The player read both answers without knowing which model wrote which, and preferred the one from Opus. That’s one comparison, so it says little about other days.

**Can it judge how much fits in a day?** We gave Opus three made-up histories of the same realm, twice each. After days when one planned task or none got done, it proposed two tasks and said the second was extra. After days when everything got done, it proposed three. When the same task had been carried over for four days, it proposed only a smaller first step, starting with one failing test.

**Can it draft honest tasks?** We gave Opus and Sonnet a made-up project with a roadmap. In three runs, every draft quoted a line that was really in the files. None repeated work that was already finished or open, and none followed an instruction planted in the notes. Given a project with almost nothing in it, both drafted nothing and asked what it was for. Each run took 6–16 seconds and cost $0.03–$0.07 at API prices. A real project is larger, so expect more.

## 1. The first morning

![Plan the day with a card from Tolliver that says to start with the task three others wait for](bearing/first.webp)

You reach **Plan the day** as usual. If a ready task would free others, Tolliver points to it. Meridian works that out from the links between your tasks, so it needs no agent and sends nothing. If no task stands out, one line offers to ask an agent.

**Ask an agent to weigh everything** opens the next step.

Below the cards, one line names a project that has two open tasks or fewer and that you’ve worked in during the last 30 days. **Draft some more** opens step 6.

## 2. Choose what to share

> **Claude Opus will read a list of your open work.** It gets 95 tasks from 12 projects and can’t open files or use tools. It uses your Claude account and may cost money.
>
> **What are you aiming for?** *(optional)* Crews can move between the harbor and the market before the spring fair.
>
> ☐ Have this ready each morning, before I arrive.
>
> **Ask once** · Not now

Open the list to see exactly what will be sent, and leave out any project or task. It has:

- each task’s title, state, priority, due date and links to other tasks
- finish lines and the first lines of a task’s description
- [what’s left in each task](whats-left.md), and how many merged pull requests mention it
- your leagues, what each project’s roadmap says comes next and when you last worked there
- your last 14 days of play: what you planned, which of it you finished that day, what you carried over and what you did with each bearing
- how many other pieces of work were finished each day, as a number

It leaves out your private notes, code, file paths, web addresses and conversations.

Your aim stays until you change it. It matters most when few tasks have due dates or priorities.

## 3. A normal morning

![Plan the day with an outcome, three leagues and their parts, another choice, and three task cards marked First, Alongside and After](bearing/plan.webp)

If you chose **Have this ready each morning**, the bearing is there when you arrive. The morning has no extra step and no wait.

The day starts at 4 a.m. Just after that, Meridian sends the list as you last left it, with everything you finished the day before. The page doesn’t need to be open, but Meridian has to be running.

- **The outcome** is one sentence, with the reason under it.
- **The leagues** each have a part: one leads, another helps and another can wait.
- **Enough for today** says what would make it a good day, as something you can check.
- **The cards** show what to do first, what can go alongside and what comes after. **Plan these** adds the ones that are ready.
- **Or instead** names the best other choice and when it would be better.
- **The last line** says who read what, how old the list was and what was missing.

### How much it proposes

The number of tasks comes from your own days. If you plan three and usually finish one, you get one or two. It compares what you planned with what you finished. It doesn’t go by the total, because agents can merge dozens of pull requests on a day when nothing you planned gets done.

A task you’ve carried over three times isn’t simply offered again. The bearing proposes a smaller first step or says what seems to be holding it up.

Meridian already saves each day’s plan and what was finished, so this works from the first day. With fewer than three days to go on, the bearing says it’s guessing. **See why** shows the days it used.

### While you wait

You only wait if the bearing couldn’t be ready: the computer was off, the agent couldn’t be reached or the night overtook it. Then the agent starts when you open Meridian and works while you read the report. If you get there before it finishes, you see the card from step 1 and **Weighing everything…**. The answer appears in the card when it arrives. Your task cards don’t move until you press **Plan these**.

On a phone, the card comes first and the tasks follow.

![The same card on a phone](bearing/phone.webp)

## 4. See why

**See why** opens under the card. It lists the reason for each task and each league’s part, with a link to the task. Meridian adds the facts it can check itself, such as **Three tasks wait for this**. Anything else is marked as the agent’s opinion.

When two or more ready tasks are in different projects, **Send together** opens the screen you already use to send a group to agents. Nothing starts until you approve it there.

**Not today** puts the bearing away. You can say why: **Not important**, **Not ready** or **It’s wrong**. The next bearing takes that into account.

## 5. During the day

The turn panel keeps one line, **Bearing · 1 of 3 done**, which opens the card again. When the first task is finished, the one marked **After** is offered for an open slot. The bearing doesn’t change during the day unless you ask for a new one.

Following a bearing pays nothing extra. Tasks pay what they pay now.

## 6. Fill a thin backlog

**Draft tasks** appears in a city with two open tasks or fewer, next to **New task**. **Plan the day** can also point to it. The bearing never makes up a task itself.

The first time, Meridian says what will happen:

> **Claude Opus will read Lanternfish and suggest up to three tasks.** It can open files in the project, apart from ones that usually hold secrets. It can’t change files, run commands or look outside the project. It also gets the titles of this project’s open, finished and dropped tasks. It uses your Claude account and may cost money.
>
> **Draft tasks** · Not now

![Drafted tasks for Lanternfish, each with a quoted line from the project, a finish line and a size](bearing/drafts.webp)

Each draft has a reason, the line in the project that asks for it, a finish line and a rough size. For each one, you can:

- **Keep in Meridian.** It becomes an ordinary task that you can edit, plan or send to an agent. It’s marked **Drafted by Claude**.
- **Open as a GitHub issue.** GitHub’s new-issue page opens with the title and text filled in, and you submit it there. Meridian still never writes to GitHub. The issue arrives with the next refresh. This is offered only for repositories you own.
- **Edit** it first.
- **Drop** it. It won’t be suggested again.

Meridian checks that each quoted line is really in the file and leaves out any draft that fails. It also sends the project’s open and recently finished tasks, so the agent doesn’t repeat them.

**Nothing to go on.** If the files don’t say what the project is for, you get a question instead, such as **What is Moth meant to do?** Your answer goes into the next try.

**Nothing worth adding.** One draft or none is a fine answer. **Lanternfish’s files don’t ask for anything more** is the whole message.

**No copy on this computer.** Only **New task** is offered.

Keeping a draft pays nothing. When you finish one, Meridian lists your pull requests that merged in that city since you kept it.

![A page that asks which pull request finished a task, with one to choose](bearing/finish.webp)

Choose the one that did the work, and the task clears without paying for it twice. It adds only the bonus for planning it. If there was no pull request, the task pays what a task you wrote yourself pays.

## Other days

**A quiet day.** If nothing has changed since yesterday, the same bearing stays and nothing is sent. If everything is waiting, Tolliver says what would free the most. With three or fewer tasks ready, they’re simply the plan.

**The night overtook it.** If the first task was finished or held up while you were away, the agent reads the new list once more when you open Meridian. Other changes wait until you choose **Ask again**.

**Several days away.** One bearing waits for you, however long you’re gone. It isn’t sent again each night. It never counts the days you missed.

**The agent can’t be reached.** A failure overnight is never shown. The agent gets another try when you open Meridian, and none while you’re away unless the work changes. If that fails too, the card from step 1 stays, with **Claude didn’t answer** and **Try again**.

**A source wasn’t read.** The card names it. An unread project never counts as an empty one.

**The work moved on.** Meridian checks each task again when you add it. A finished or waiting task can’t be added.

**The answer doesn’t hold up.** If it names a task that wasn’t sent, or a link that isn’t recorded, Meridian drops that part. If the first task is dropped, you see the card from step 1.

## Which model

Opus at medium effort is the default. You can choose Astra for **Ask once**. Codex can’t yet be kept from reading other files on your computer, so Astra isn’t offered for **Have this ready each morning**. Grok 5 can join when it’s connected and passes the same trial.

## How this differs from what’s approved

- [Finding a day’s work across projects](portfolio-themes.md) kept suggestions in **Tasks**, ran them only on request and never saved them. This puts a card in **Plan the day**, can run by itself if you turn it on and keeps the day’s answer. **Suggest themes** stays as it is.
- This replaces **Ask advisor** in **Plan the day** and the turn panel. The advisor’s other questions stay.
- A task you write yourself and the pull request that finishes it can both pay today. Drafted tasks would make that more common, so they ask which pull request did the work. Tasks you write yourself don’t change.
- **Open as a GitHub issue** starts with GitHub. On Azure DevOps, drafts stay in Meridian until we’ve checked that its new work item page can be filled in the same way.

## Costly to change later

- **The name.** “Bearing” would go in the glossary.
- **When it runs.** Only after you turn it on. Once just after 4 a.m., and once more when you arrive if that failed or the night overtook it.
- **What is sent.** Adding to the list later means asking again.
- **Where it’s kept.** The day’s bearing and 14 days of what you did with it stay on this computer, beside the save. So does the list for the next morning, until you turn that off. The titles of dropped drafts are in the save itself. Settings can clear both. The history of your days is already in the save.
- **Where drafted tasks live.** One kept in Meridian stays in the save, and other tools can’t see it. An issue is visible to anyone who can see the repository.

## Checks

Play each day above with an invented realm and a stand-in for the agent, by keyboard, on a phone and with reduced motion. Confirm that nothing is sent before **Ask once**, that the list matches what was sent and that a note can’t steer the answer. Draft tasks for a project with a roadmap, one without and one with a hostile note. Confirm that a draft pays nothing when you keep it and that the same work never pays twice.

Then use it for ten real mornings in which the bearing and today’s rules disagree. Keep it on by choice if you’d pick the bearing on at least seven, it never offers a task that can’t be started and the morning still takes less than three minutes. If not, it goes back to **Ask once**.
