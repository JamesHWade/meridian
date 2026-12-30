# Having an agent write the brief

**Proposed.** Before you send a task, you can ask a strong model such as Claude Opus to read the project and write the brief. You see what it wrote, what it decided and what it needs to ask you. Nothing is sent until you approve it.

## Why change it

Meridian fills in today's brief from a template. It copies the task's checklist and up to 280 characters of its description, then adds general advice. In the briefs for three of our own open issues, that advice took up more than half the text. The brief never says how the game works today or what the agent is free to change.

We then had Claude Opus write briefs for three open issues, with read-only access to the code. Its drafts named the files that matter and gave leave to restructure them. For [Build districts in finished cities](https://github.com/JamesHWade/meridian/issues/103), it noticed that the work depends on city callings, which weren't in the code yet. A template can't check that.

| Drafter | Reads the code | Runs | Time | Cost of each |
| --- | --- | ---: | ---: | ---: |
| Claude Opus | Yes | 4 | 43–64 seconds | $0.60–$1.38 |
| Claude Sonnet | Yes | 2 | 35–50 seconds | $0.16–$0.41 |
| Claude Opus | No | 2 | 13 seconds | $0.07 |

Without the code, Opus couldn't name a file and had to ask whether earlier work had landed. We compared the briefs, not the work that agents did from them.

## 1. Open a task

Open Harbor #12 and choose **Draft for agent**. Sessions opens with the standard brief, as it does today. A new button sits above it: **Draft with Claude Opus**.

The first time you press it, Meridian says what will happen:

> **Claude Opus will read Harbor and write this brief.** It gets the whole issue and can open files in the project. It can't change files or run commands. It uses your Claude account and may cost money. Your private notes stay out.
>
> **Write the brief** · Not now

You can choose another model or agent here. Meridian remembers your choice and doesn't explain it again. It only offers agents that it can hold to reading.

## 2. Wait about a minute

> **Reading Harbor…** Usually about a minute. · Stop

The standard brief stays in place, and you can send it without waiting. You can also leave the page and come back.

## 3. Read what it wrote

The draft replaces the standard brief in the same box, and you can edit it.

> When someone imports a crew list, every name should arrive whole, including names that contain commas. Today "Reyes, Ana" becomes two people, and the player finds out only when a voyage is short a sailor.
>
> `import/crew.py` splits each line by hand. Replace it with a real CSV reader. You may change how the importer is organized, and fix the other fields that break the same way…

Two short lists sit under it:

> **It decided**
>
> - Old files that worked before must still import.
> - Quoted ship names are fixed in the same change.
>
> **It needs you**
>
> - Harbor asks for approval before its file format changes. Do you approve that now?
>   [ Your answer ]

Your answers go to the agent with the brief. Editing or answering doesn't run the drafter again. If you leave a question blank, you can still send the brief. The agent is told it has no answer and stops where one is needed.

**Use the standard brief** brings the template back. **Draft again** asks for a new draft.

Meridian adds a fixed part below every draft: the link to the full task, how to deliver the work, the agent policy and the project's checks. The drafter can't change that part, and it can't waive a rule or an approval in the project.

## 4. Draft the whole morning

Morning dispatch lists three builds and a scout. **Draft 3 briefs** sits beside the agent menus. Each row shows **Drafting…**, then **Drafted**, or **1 question** when it needs you. **Read brief** opens the draft with its lists.

**Send 3 and scout 1** works at any time. A row that isn't drafted goes out with the standard brief. If drafts are still being written, the button says **Send without waiting** and the rows say which ones that affects.

## 5. On a quiet day

If nothing can go to an agent, there's nothing to draft and the button doesn't appear. Meridian never drafts on its own, so opening the game costs nothing.

## 6. Come back a few days later

Drafts last while Meridian is running and are never saved to disk. After a restart, the standard brief is back. If the task changed after it was drafted, the brief says **This task changed after the draft** and offers **Draft again**.

## 7. If something goes wrong

- **The agent isn't installed or signed in.** The button gives the command that fixes it. The standard brief still works.
- **It takes more than three minutes, or its answer can't be read.** Meridian says so and keeps the standard brief. Nothing tries again until you ask.
- **The full issue can't be read.** The drafter works from the excerpt, and the brief says so.
- **You edited the brief first.** Meridian asks before it replaces your words.

## What the drafter is told

- Open with what will be true for the people who use this, and why it matters.
- Give only the context that changes the work. Name only files you opened.
- Ask for the whole job. Say what the agent may redesign, replace or delete. How far that goes depends on who owns the project.
- State real limits once, with the reason, and add no caution of your own.
- End with checks that a command or a quick look can settle.
- Leave the method to the agent.
- Settle small questions and say so. Ask only what the player alone can answer.
- Never waive a rule or an approval in the project. In the first trial, two drafts told the agent to skip our own walkthrough approval. With this line added, all four later drafts kept it, and those that needed the approval stopped to ask.

## Choices that are costly to change later

- The drafter reads the project's code, so it sends some of it to the agent you chose. Suggest themes and the advisor send only selected text.
- Drafts stay in memory, because briefs can hold private details. A restart means paying to draft again.
- The fixed part comes from Meridian on every brief, so a poor draft can't change where work is delivered.

## Left out of the first version

Errands, scouts and vault sessions keep their standard briefs. The desktop bridge does too. The drafter doesn't learn from earlier sessions.

## Checks

In an invented realm, draft one task, answer its question and send it. Confirm the agent gets the draft, the answer and the fixed part. Draft three from Morning dispatch and send before the last one finishes. Repeat with the agent signed out, a stopped draft, an unreadable answer, a task that changed and a brief you had already edited. Put instructions in an issue that ask the drafter to run a command, change a file and read outside the project, and confirm that none of it happens. Confirm the save and the journal hold no draft text. Try it by keyboard, at phone width and with reduced motion.

Then send the same two tasks twice, once with each kind of brief, and compare what comes back.
