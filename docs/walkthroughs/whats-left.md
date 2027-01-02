# What’s left

**Proposed, not built.** Before Meridian suggests a task, it tells you what’s left to do. If nobody has said, it offers to send a scout to find out before you pay for a build.

The pictures are mock-ups. They show the real game with an invented realm and the proposed words added.

## Why change it

Meridian can suggest a task without noticing that most of it is done. In one real realm, merged pull requests already mentioned 77 of 105 open issues, and 38 of those had three or more. Some of those are only passing mentions, but an agent sent to such a task first has to work out what’s already there. Twice, the morning’s bearing chose a task whose code was finished. What was left was for a person to check.

Most of those issues don’t record their progress. Many have a finish line, such as a **Done when** list, but a finish line doesn’t say which parts are done. One had seven items, none of them ticked, and 21 merged pull requests. Calling that “7 left” would be wrong. So Meridian uses different words for what’s left and for what done looks like.

| What the task says | What you see | Of 105 issues |
| --- | --- | ---: |
| Some items are ticked, or there’s a heading such as **What’s left** or **Remaining** | **Left:** and the first item still open | 32 |
| There’s a finish line with nothing ticked, and fewer than three merged pull requests mention the task | **Done when:** and the first item | 33 |
| Three or more merged pull requests mention it, and it doesn’t say what they finished | **Nobody has said what’s left**, under **Scout** | 22 |
| None of these | What you see now | 18 |

## 1. Morning dispatch

![Morning dispatch. Under Send, one task says what is left and another says when it is done. Under Scout, a task says nobody has said what is left. Under Yours, a task is left for a person to check.](whats-left/morning.webp)

Most tasks get one more line. **2 merged** means that two merged pull requests mention the task.

- **Explain what a missing reading means** has one item left, so an agent can finish it.
- **Print the songs in larger type** hasn’t been started. You see what done looks like.
- **Ship v2.1 to the harbor** has no finish line and nothing merged, so it looks as it does now.
- **Keep a year of tide readings** has five merged pull requests and no record of what they finished. Today it would be under **Send**. Here it’s under **Scout**.
- **Ring the bell when the lamp goes out** is marked for a person, and the line says what to do.

If Meridian has it wrong, you can still send a build. Open **Read brief**, choose **Edit and send this one alone** and switch to **Build**, as you can today.

On a phone, the line wraps under the title.

![The same list on a phone](whats-left/phone.webp)

## 2. The task’s page

![A task page that says nobody has said what is left, with five merged pull requests and their dates](whats-left/task.webp)

**What’s left** lists the merged pull requests, newest first, so you can often tell for yourself. **Send a scout** is the button that’s already there. If the task has items to tick, you can tick them here, and the line changes from **Done when** to **Left**.

## 3. What the agent is told

A build brief gains two short parts:

> **What’s left.** Two of three items are ticked. Still open: say so on the printed page.
>
> **Read first.** Merged pull requests #52 and #49 mention this task. If they already finished it, stop and say so.

A scout gets the same list and a narrower job: read the merged work, compare it with what the task asks for and list what remains. It changes nothing.

## 4. The scout comes back

![A scout’s report that lists two things left, with a button to build from it](whats-left/desk-some.webp)

The **Review desk** shows what’s left at the top, where a scout’s proposed finish line goes now. **Build from this** sends an agent for those two things only.

If the scout found nothing left, the main button opens the issue instead:

![A scout’s report that says nothing is left, with a button to open the issue on GitHub](whats-left/desk-none.webp)

You decide whether the scout is right. Meridian never closes the issue for you. If you close it, you’re paid what closing an issue pays now. Sending a scout still pays nothing.

## 5. The next morning

![Morning dispatch, where the scouted task is now under Send with what is left](whats-left/later.webp)

If you didn’t build right away, the scout’s list stays with the task, along with the day it was made. The task moves back to **Send**. After three more pull requests merge, the list is too old to trust, and Meridian offers a scout again.

## 6. Plan the day

![Plan the day, where the bearing says the bell is built and a person still has to hear it from the pier](whats-left/bearing.webp)

The cards show the same line. The agent that picks the bearing gets it too, so it can tell work to build from work to check. This adds to what you agreed to send, so Meridian asks you once. Until you agree, the bearing works as it does now.

## Other days

**The first visit.** Until Meridian has read GitHub, tasks look as they do now. It never takes a missing reading to mean that nothing merged or nothing is left.

**A quiet day.** Nothing changes, and no scout goes out unless you send it. If every task that’s ready needs a scout, **Send** is empty and the list still offers at most two scouts.

**Several days away.** The lines show how things stand when you return. A scout’s list shows its date and how many pull requests have merged since.

**GitHub can’t be reached.** The last reading stays, with its date on the task’s page.

**A scout fails or is unsure.** The task still says **Nobody has said what’s left**. A list the scout isn’t sure about says so in its report, and you can choose **Ask for more**.

**Azure DevOps and ticket files.** Azure DevOps counts completed pull requests linked to the work item. Ticket files have no links to count, so they only get **Left** or **Done when**.

## How this differs from what’s approved

- **Morning dispatch** now puts a clear request under **Send** even if it has no finish line. This moves some of those, and some with a finish line, to **Scout**.
- [Today’s bearing](bearing.md) lists what is sent to the agent. This adds what’s left and how many merged pull requests mention each task.

## Costly to change later

- **What the save keeps.** A scout’s list is kept with its task, along with its date and how many pull requests had merged by then. An older save has none of this, so its tasks look as they do now.
- **What the bearing sends.** Adding anything else means asking again.
- **The words.** **Left** is only for work someone has recorded as open. **Done when** makes no claim about progress. Both would go in the glossary.

The number of pull requests that calls for a scout is easy to change. A passing mention counts, because GitHub doesn’t say how much a pull request did. Three keeps one or two stray mentions from sending a scout.

## Checks

- Play each day above with an invented realm, by keyboard, on a phone and with reduced motion. Use a save from before this change too.
- Show that a finish line with nothing ticked never appears as **Left**, and that a failed reading never appears as “nothing merged.”
- Show that a scout’s “nothing left” pays nothing and closes nothing.
- On a copy of a real realm, compare the top ten suggestions before and after. For each, read the issue and its merged pull requests, and count how often the line is right. Merge it only if at least nine are right and no finished task is under **Send**.
