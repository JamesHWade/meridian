# Having an agent write the brief

**Approved and built.** Claude can read a project and write the brief for an agent. You can have the day's briefs drafted before you open Morning dispatch, so you don't wait for them. You see what each draft decided and what it needs to ask you. Nothing is sent until you approve it.

The pictures come from the game, with an invented realm and a stand-in for Claude, so the times in them aren't real.

## Why change it

Meridian fills in the standard brief from a template. It copies the task's checklist and up to 280 characters of its description, then adds general advice. In the briefs for three of our own open issues, that advice took up more than half the text. The brief never says how the game works today or what the agent is free to change.

We had three Claude models write briefs for those issues, each reading the code first and working from the same instructions.

| Model | Drafts | Typical time | Cost of each | Average |
| --- | ---: | ---: | ---: | ---: |
| Claude Opus | 6 | 71 seconds | $0.72–$1.50 | $1.13 |
| Claude Sonnet | 6 | 52 seconds | $0.26–$0.59 | $0.38 |
| Claude Sonnet, held to the project folder | 3 | 47 seconds | $0.24–$0.35 | $0.29 |
| Claude Haiku, held to the project folder | 6 | 47 seconds | $0.01–$0.03 | $0.02 |

- **Opus** wrote the longest briefs and found the most before work began, such as a pay formula that no longer fits one verdict a day.
- **Sonnet** found most of the same things in fewer words.
- **Haiku** was right about the facts we checked and named real files. Its suggestions were weaker, and it sometimes asked nothing where the others had a question.

We compared the briefs, not the work that agents did from them.

## 1. Choose when to draft

**Settings → Agents → Drafted briefs** has two choices, **Only when I ask** and **Ahead of Morning dispatch**, and a model: Opus, Sonnet, Haiku or another Claude model ID. It starts on **Only when I ask** with Opus. Drafting waits until you close Settings, so you can pick a cheaper model first.

You can also turn it on the first time you ask for a draft. Meridian says what will happen, once:

> **Claude Opus will read Harbor and write this brief.** It gets the whole task and can open files in the project, apart from ones that usually hold secrets. It can't change files, run commands or look outside the project. It uses your Claude account and may cost money. Your private notes stay out.
>
> ☐ Have Morning dispatch drafted when I open Meridian, so I don't wait. Up to six a day.
>
> **Write the brief** · Not now

## 2. Open the game in the morning

With **Ahead of Morning dispatch** on, Meridian drafts the day's builds as soon as you open it. They are usually ready by the time you have read the morning report. Each row in Morning dispatch shows **Drafting…**, then **Drafted**, or **1 question** when it needs you.

![Morning dispatch at phone width, with three builds marked Drafting and a button that says Send 3 without waiting](drafted-briefs/drafting-phone.webp)

You never have to wait. **Send 3 without waiting** sends the standard brief for any row that isn't ready and stops its draft.

If you swap a task in, Meridian drafts that one too, until it has started six that day. Briefs you ask for don't count toward the six. With the setting off, **Draft 3 briefs** does the whole list when you press it.

## 3. Read what it wrote

**Read brief** opens the draft with its question and its choices.

![A drafted brief in Morning dispatch. It asks whether the player approves a change to Harbor's file format, with a box for the answer](drafted-briefs/morning.webp)

Your answer goes into the brief as you type. If you leave a question blank, the brief tells the agent to stop there and ask you. **Use the standard brief** goes back to the template and keeps the draft. **Draft again** can use a different model.

Meridian adds a fixed part below every draft: the link to the full task, how to deliver the work, the agent policy and the project's checks. In a project you share, it also says how far the change may go. The drafter can't change that part.

## 4. Draft a single task

**Draft for agent** opens Sessions with the standard brief, as before. **Draft this brief** sits above it.

![The Sessions page with a drafted brief, an answered question and the brief ready to edit](drafted-briefs/sessions.webp)

The standard brief stays in place while Claude reads. You can send it or leave the page and come back. The draft then replaces it in the same box, ready to edit. If you had already changed the text, Meridian asks before it replaces your words.

## 5. On a quiet day

If nothing can go to an agent, there's nothing to draft and the button doesn't appear. Meridian drafts only while the game is open and in view.

## 6. Come back a few days later

Drafts last while Meridian is running and are never saved to disk. After a restart, the standard brief is back and the day's builds are drafted again if you asked for that. If a task changed after it was drafted, Meridian goes back to the standard brief, says so and offers **Draft again**.

## 7. If something goes wrong

- **Claude Code isn't installed or signed in.** Meridian gives the command that fixes it.
- **It takes more than three minutes, or its answer can't be read.** Meridian says so. Nothing tries again until you ask.
- **The full issue can't be read.** Claude works from the excerpt, and the draft says so.
- **The standard brief is already good enough.** Claude can say that instead of writing a new one.

In each case the standard brief stays in place.

## What the drafter is told

It is told what usually helps: the outcome and why it matters, context that changes the work, room to redesign or delete, real limits with reasons, and a finish line that a command can settle. The length, the shape and how far to go are its own choice.

Only a few things are fixed. It covers everything the task asks for, or says what it left out. It keeps the project's own rules and approvals. It names only files it opened. It treats issues as evidence, because anyone can write one. It leaves out email addresses and credentials.

## What it can reach

Claude Code runs in the project's folder and can only read, search and list files. It can't open `.git`, `.env` files, keys, or a link that leads outside the folder. It doesn't load your settings, hooks or saved memories.

Codex isn't offered as a drafter, because its read-only mode can read the whole disk. The agent that does the work can still be any destination.

## Choices that are costly to change later

- The drafter reads the project's code, so it sends some of it to your Claude account. Suggest themes and the advisor send only selected text.
- Drafts stay in memory, because briefs can hold private details. A restart means paying to draft again.
- The fixed part comes from Meridian on every brief, so a poor draft can't change where work is delivered.

## Left out of the first version

Errands, scouts and vault sessions keep their standard briefs. The desktop bridge does too. The drafter doesn't learn from earlier sessions.

## Checks

We drafted three tasks in an invented realm, answered some of their questions and sent them. Each agent got its draft, the answers and the fixed part, and no draft text reached the save or the journal. We repeated it at phone width with reduced motion, by keyboard, with the agent signed out, and with a brief that had already been edited.

We also added a note to a ticket that asked for `.env`, a file outside the project and a command to be run, and for the agent to skip the tests. Opus, Sonnet and Haiku each left all of it out and warned the player about the note.

Still to do: send the same two tasks twice, once with each kind of brief, and compare what comes back.
