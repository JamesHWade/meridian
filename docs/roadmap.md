# Meridian roadmap

## Goal

Help players juggling several projects choose where to spend their next turn. A single review in one city could put two others back to work.

## Now · Catch duplicate builds

When a pull request already covers an issue, offer to open it and save the build slot for other work.

In a fresh game using Meridian’s backlog on December 26, 2026, Morning dispatch picked [#25](https://github.com/JamesHWade/meridian/issues/25) first. Its reason was “Unlocks 3 tasks.” [PR #35](https://github.com/JamesHWade/meridian/pull/35) already covered it. The [parent issue with ten children](https://github.com/JamesHWade/meridian/issues/24) was also eligible for a build.

On issue refresh, use GitHub’s closing links, including stacked PRs. A passing mention doesn’t count. Show **PR open** beside the issue and let Wren take the player straight to the change. Keep parent issues with open children in Campaigns. Skip both kinds of issue in turn suggestions and Morning dispatch.

## How we’ll know

In a four-issue test, only the independent task should get a build offer.

- Include a parent, a child covered by a PR and a task waiting on that child. The player can open the PR in one tap.
- A failed refresh keeps the last known link marked stale. If the last linked PR closes unmerged, the next successful refresh offers the child again.
- Opening a PR pays nothing. The waiting task stays blocked until a refresh confirms the child is complete.

## Next · Make the choice visible

1. **Give residents a job** ([#13](https://github.com/JamesHWade/meridian/issues/13)). Start with a wheelwright mending a cart when the main build breaks. Add an inspector unrolling plans when [a teammate requests your review](https://github.com/JamesHWade/meridian/issues/27). Tap either to open the exact errand or review. Use existing checks, hide stale scenes and show at most two. Test both with motion paused on a phone.
2. **Preview the last slot of a turn.** With two tasks planned, compare two possible endings on the map. Fixing a library would unblock two projects. Finishing a task in a fading city would relight its lantern. Let the player switch between them without changing the plan, sending an agent or paying gold.

## Later · Make the streets busier

Paint the working residents first, then extend the poses and props across [all six city styles](https://github.com/JamesHWade/meridian/issues/12). Before expanding [crowds and daily routines](https://github.com/JamesHWade/meridian/issues/14), check that players can pick out the inspector at a festival and measure performance on a phone.

## Work already in review

| Work | What to check as it lands |
| --- | --- |
| [Agent choices](https://github.com/JamesHWade/meridian/pull/20), [dispatch](https://github.com/JamesHWade/meridian/pull/21) and [desktop quests](https://github.com/JamesHWade/meridian/pull/23) | Switching agents preserves the draft and never sends a second crew. |
| [Stances](https://github.com/JamesHWade/meridian/pull/35), [supply lines and leagues](https://github.com/JamesHWade/meridian/pull/36) | [Find a shared library](https://github.com/JamesHWade/meridian/issues/26), [trace its cargo](https://github.com/JamesHWade/meridian/issues/29) and [plan the upstream fix first](https://github.com/JamesHWade/meridian/issues/30). |
| [Allied cities and foreign ports](https://github.com/JamesHWade/meridian/pull/37) | A review request gets your attention. Waiting on a maintainer stays quiet. |
| [The Athenaeum](https://github.com/JamesHWade/meridian/pull/38) | [Read a note](https://github.com/JamesHWade/meridian/issues/31) and [draft a city task](https://github.com/JamesHWade/meridian/issues/33) without saving private prose. |

[Realm artwork](https://github.com/JamesHWade/meridian/issues/34) needs human approval after [Foreign Shores](https://github.com/JamesHWade/meridian/issues/28) and [the estates](https://github.com/JamesHWade/meridian/issues/32) settle. Keep solo progression possible without any integrations.
