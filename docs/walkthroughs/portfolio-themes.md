# Finding a day’s work across projects

**Proposed for review.** [The portfolio view](https://github.com/JamesHWade/meridian/issues/136) works on its own. [Suggest themes](https://github.com/JamesHWade/meridian/issues/137) lets you ask an agent which tasks belong together. Both start in **Tasks**. Nothing new opens when you start the day.

## 1. See the backlog

You have one slot left today. Open **Tasks**. Above the usual list, **Across projects** says **6 open · 2 ready to add · 1 source unread**. Expand it to see where those numbers came from.

| Project | Open | Ready to add | What else is happening |
| --- | ---: | ---: | --- |
| Tidepool | 3 | 1 | One planned, one waiting on Harbor |
| Harbor | 2 | 1 | One pull request open |
| Beacon · off the map | 1 | 0 | One planned. GitHub hasn’t been read |

Beacon’s one known task is a local ticket. Open the source note to see what Meridian last read, when it read it and what it left out. A capped import says **Newest 100 issues only**. A failed refresh keeps the previous list with its date. An unread source never counts as an empty project.

Select **2 ready to add** to see the two tasks the planner could suggest now. Choose **Waiting on Harbor** in Tidepool’s row to see the prerequisite. Open a task to see its source and follow the link to the original ticket or issue. **Clear filters** takes you back to the full list.

The counts cover open project tasks, including ones you wrote in Meridian. Errands and private studies stay in their usual places. The same ticket in two checkouts counts once. If a ticket and an issue sound alike, both stay visible until you resolve them.

## 2. Decide what to share

**Suggest themes** opens a preview. No projects are selected on the first visit. Choose Tidepool and Harbor. You see the agent’s name, a warning that a run may cost money and the exact list it would get. Expand any row to leave out a task.

The preview shows short references, task titles, states, due dates and links between selected tasks. Meridian leaves out source URLs, file paths, descriptions, notes, code and conversations. Check the titles for private details. You can cancel without sending anything.

Press **Ask once** to send just the preview. It’s available when at least two projects have work to compare and the chosen agent can read the list without tools. You can keep browsing while it works.

## 3. Pick one task

The agent finds one theme. You can see why a task matters even if it’s waiting for another project.

> **Keep names intact when moving a crew list**
>
> Tidepool exports a list that Harbor imports. Both have trouble with commas in names.
>
> **Harbor #12 · Import crew names that contain commas** · Add to turn
>
> **Tidepool #8 · Quote crew names with commas on export** · Add to turn
>
> **Tidepool #9 · Test the round trip** · Waiting for Harbor #12
>
> Tidepool #9 names Harbor #12 as a prerequisite. The agent suggests pairing #8 with #12 because they cover opposite ends of the same trip.

Choose Harbor #12. It fills the last slot. Tidepool #8 stays open and now says **Plan full**. Your decree and gold stay the same. Adding a task never starts an agent. You can still edit the plan as usual. **Dismiss** hides a suggestion for this visit and leaves its tasks alone.

You see at most three themes. Each needs open tasks in at least two projects and a reason to do them together. Two unrelated tasks called “Update tests” aren’t enough.

## 4. On a quiet day

With nothing open, **Tasks** offers **New task**. If all the known work is waiting, the list explains what would free it. If only one project has ready work, you can still add it directly. When a comparison finds no useful connection, the ordinary suggestions stay in place.

## 5. Come back a few days later

Harbor #12 has closed. Tidepool #9 can now appear under **Ready to add**. You see the latest local counts and no old recommendation. Returning or refreshing never sends another request.

If a pull request opens while you’re reading a theme, the row changes to **PR open** when Meridian learns about it. Pressing **Add to turn** checks again. A stale suggestion can’t replace work you planned elsewhere.

## 6. If something goes wrong

If the agent goes offline, **Couldn’t compare these tasks** leaves the local list usable. You choose whether to retry. Meridian discards suggestions that cite an unknown or unselected task, or claim a dependency the tasks don’t record. A task title that reads like an instruction is still just a title.

## Choices to settle before building

- Keep the summary in **Tasks** so the morning stays short. The first version adds no step to **Plan the day**.
- Use the existing planner’s rules for **Ready to add**. A planned task or one already with an agent may still be open. Show the reason it isn’t offered again.
- Run comparisons only on request and clear them when the player closes Tasks. Saving them would keep a second copy of work that can change elsewhere.
- Keep host and project identity with each source. Two projects called Harbor on different hosts get separate rows and distinct references.

## Checks

With a practice agent and an invented realm, reproduce the table above. Open each count and verify its rows. Try a quiet day, a failed import, duplicate project names, a full plan and a return after several days. Check keyboard and phone navigation.

Cancel the preview and confirm nothing was sent. Then compare only two projects, verify exactly what the agent received and try a reply naming a third. Open a pull request or close a task before accepting the suggestion. Only a deliberate choice of a still eligible task may change the plan.
