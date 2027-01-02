# What’s left

**Approved and built.** Before Meridian suggests a task, it tells you what’s left to do. If nobody has said, it offers to send a scout to find out before you pay for a build.

The pictures come from the game with an invented realm.

## Why change it

Meridian used to suggest a task without noticing that most of it was done. In one real realm, merged pull requests already mentioned 77 of 105 open issues, and 38 of those had three or more. Some of those are only passing mentions, but an agent sent to such a task first has to work out what’s already there. Twice, the morning’s bearing chose a task whose code was finished. What was left was for a person to check.

Most of those issues don’t record their progress. Many have a finish line, such as a **Done when** list, but a finish line doesn’t say which parts are done. One had seven items, none of them ticked, and 21 merged pull requests. Calling that “7 left” would be wrong. So Meridian uses different words for what’s left and for what done looks like.

| What the task says | What you see | Of 105 issues |
| --- | --- | ---: |
| Some items are ticked, or there’s a heading such as **What’s left** or **Remaining** | **Left:** and the first item still open | 32 |
| There’s a finish line with nothing ticked, and fewer than three merged pull requests mention the task | **Done when:** and the first item | 33 |
| Three or more merged pull requests mention it, and it doesn’t say what they finished | **Nobody has said what’s left**, under **Scout** | 22 |
| None of these | What you saw before | 18 |

If a section on what’s left is a paragraph, Meridian uses the first one that asks for something. A paragraph can also say how things stand, so if none asks for anything, the line names the section: **Left:** See “What remains”.

## 1. Morning dispatch

![Morning dispatch. Under Send, one task says what is left and another says when it is done. Under Scout, a task says nobody has said what is left. Under Yours, a task is left for a person to check.](whats-left/morning.webp)

Most tasks get one more line. **2 merged** means that two merged pull requests mention the task.

- **Explain what a missing reading means** has one item left, so an agent can finish it.
- **Print the songs in larger type** hasn’t been started. You see what done looks like.
- **Ship v2.1 to the harbor** has no finish line and nothing merged, so it looks as it did before.
- **Keep a year of tide readings** has five merged pull requests and no record of what they finished. It used to be under **Send**. Now it’s under **Scout**.
- **Ring the bell when the lamp goes out** is marked for a person, and the line says what to do.

If Meridian has it wrong, you can still send a build. Open **Read brief**, choose **Edit and send this one alone** and switch to **Build**.

On a phone, the line wraps under the title.

![The same list on a phone](whats-left/phone.webp)

## 2. The task’s page

![A task page that says nobody has said what is left, with five merged pull requests and their dates](whats-left/task.webp)

**What’s left** lists the merged pull requests, newest first, so you can often tell for yourself. If the task has items to tick, you can tick them here, and the line changes from **Done when** to **Left**. Once every item is ticked, the task moves to **Yours**, because checking and closing it is up to you.

## 3. What the agent is told

A build brief has two short parts about this:

> What’s left: 2 of 3 items are ticked. Still open:
> - Say so on the printed page
>
> Read first: merged pull requests #52 and #49 mention this task. If they already finished it, stop and say so.

A scout gets the same list and a narrower job: read the merged work, compare it with what the task asks for and list what remains. It changes nothing.

## 4. The scout comes back

![A question from a scout’s report. It lists what is done and what is left, and asks whether to build the two things left](whats-left/desk-some.webp)

The **Review desk** asks what to do about what’s left. **Build these two** sends an agent for those two things only. This first looked like any other report. [One question at a time](review-desk.md#3-your-answers-change-whats-left) made it a question.

If the scout found nothing left, the desk asks whether the task is finished and offers to open the issue instead:

![A question from a scout’s report that says nothing is left. It asks whether the task is finished, with a button to open the issue on GitHub](whats-left/desk-none.webp)

You decide whether the scout is right. Meridian never closes the issue for you. If you close it, you’re paid what closing an issue always pays. Sending a scout pays nothing.

## 5. The next morning

![Morning dispatch, where the scouted task is now under Send with what is left](whats-left/later.webp)

If you don’t want to build right away, choose **Detach session**. The scout’s list stays with the task, along with the day the scout went out, and the task moves back to **Send**. After three more pull requests merge, the list is too old to trust, and Meridian offers a scout again. If the list is wrong, choose **Clear the scout’s list** on the task’s page.

## 6. Plan the day

![Plan the day, where the bearing says the bell is built and a person still has to hear it from the pier](whats-left/bearing.webp)

The cards show the same line. The agent that picks the bearing gets it too, so it can tell work to build from work to check.

This adds to what you agreed to send. If a bearing is ready for you each morning, **Plan the day** asks once:

> **Your bearing can go by what’s left.** Claude would also get what’s left in each task and how many merged pull requests mention it. Until you agree, it gets the same list as before.
>
> **See the new list** · Keep the old one

The new list opens before anything is sent. You can use it from tomorrow or ask again now. If you ask for bearings yourself, the page that shows the list has a box for the new part.

## Other days

**The first visit.** Until Meridian has read GitHub, a task can still show **Left** or **Done when**, but says nothing about merged work. Meridian never takes a missing reading to mean that nothing merged or nothing is left.

**A quiet day.** Nothing changes, and no scout goes out unless you send it. If every task that’s ready needs a scout, **Send** is empty and the list still offers at most two scouts.

**Several days away.** The lines show how things stand when you return. A scout’s list shows its day and how many pull requests have merged since.

**GitHub can’t be reached.** The last reading stays, with its date on the task’s page.

**A scout fails or is unsure.** The task still says **Nobody has said what’s left**. A list the scout isn’t sure about says so in its report, and you can choose **Ask for more**.

**Azure DevOps and ticket files.** Azure DevOps counts completed pull requests linked to the work item. Ticket files have no links to count, so they only get **Left** or **Done when**.

## How this differs from earlier walkthroughs

- **Morning dispatch** put a clear request under **Send** even if it had no finish line. This moves some of those, and some with a finish line, to **Scout**.
- [Today’s bearing](bearing.md) lists what is sent to the agent. This adds what’s left and how many merged pull requests mention each task.

## What changed while building it

- A task with every item ticked goes to **Yours**. The proposal didn’t say where it would go.
- **Clear the scout’s list** is new, because a scout can be wrong.
- Meridian counts the pull requests that merged after the scout went out. The proposal would have saved a number to compare with, which goes wrong if an old pull request mentions the task later.
- The first version took the opening paragraph of a section on what’s left. In a real realm, that line was wrong for three of 11 tasks, because the paragraph described what already worked.

## Costly to change later

- **What the save keeps.** A scout’s list is kept with its task, along with when the scout went out. An older save has none of this, and its tasks work the same way without it.
- **What the bearing sends.** Adding anything else means asking again.
- **The words.** **Left** is only for work someone has recorded as open. **Done when** makes no claim about progress. Both are in [the glossary](../../GLOSSARY.md).

The number of pull requests that calls for a scout is easy to change. A passing mention counts, because GitHub doesn’t say how much a pull request did. Three keeps one or two stray mentions from sending a scout.

## Checks

- Play each day above with an invented realm, by keyboard, on a phone and with reduced motion. Use a save from before this change too.
- Show that a finish line with nothing ticked never appears as **Left**, and that a failed reading never appears as “nothing merged.”
- Show that a scout’s “nothing left” pays nothing and closes nothing.
- On a copy of a real realm, compare the top ten suggestions before and after. For each, read the issue and its merged pull requests, and count how often the line is right. It passes if at least nine are right and no finished task is under **Send**. On January 2, 2027, all ten were right, and no issue or ticket under **Send** was finished.
