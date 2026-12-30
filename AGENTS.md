# Working on Meridian

Meridian is a strategy game played with a real portfolio of projects. A local Python server reads the projects, and browser modules run the game. It uses only the Python standard library and has no build step.

This is a standalone, public repository. Run Git and both test suites from this directory. Check `git status` before editing and leave other agents' work in progress alone.

## Where things are

- `server.py` serves the game and stores the save. `survey.py` reads the player's repositories.
- `public/game.mjs` holds the rules of play and upgrades old saves. `public/rules.mjs` holds what a day's work pays. `public/app.mjs` connects the screens.
- [The roadmap](docs/roadmap.md) says what comes next, [the glossary](GLOSSARY.md) defines the words to use, and [docs/adr](docs/adr) records decisions that are hard to reverse.
- Before changing art, music, voices or the trailer, read [ART.md](ART.md), [MUSIC.md](MUSIC.md), [VOICES.md](VOICES.md) or [the trailer notes](trailer/README.md).

## Run and test

```sh
node --test ./*.test.mjs
uvx pytest@9.2.0 -q
```

- To play a change, start a second server with its own port, projects and save folder, as shown in [the README](README.md#checks). Port 7842 is the player's real game. Set `T3CODE_HOME` to a temporary folder too, because a separate save doesn't isolate T3.
- To test with a real save, use a copy.
- After a visible change, [open every screen](README.md#look-at-every-screen) at every size and look at the pictures. Add a new screen to the list in `screens/look.py`.
- Before changing what play pays, compare the old and new numbers with [`replay.mjs`](README.md#try-different-pay-rules). It shows what past days would have paid. It can't show how players would respond.

## Build something new

1. **Write a walkthrough first.** For a new screen or a change to the daily flow, describe what the player sees and can do, one screen at a time. Include a first visit, a quiet day and a return after several days. Wait for the maintainer to approve it before building.
2. **Make a rough version playable early.** Polish it once you can click all the way through.
3. **Start visual work from a picture.** Then compare the same view in the game, in daylight and at dusk.
4. **Settle early what is costly to change later,** such as when a day starts, how a project is identified, what the save holds and which art must work at dusk.
5. **When adding a second of anything, look for code that assumes there is only one.** This applies to code hosts, regions and ages.

Give each task a finish line you can check yourself. Don't make it wait for outside testers.

## Fix a bug

Reproduce it with a failing test, then fix it and keep the test. For a visual bug, save a screenshot and the steps that led to it. If a fix depends on a new field in the save, test a save that lacks it.

## Always

- Never add a command to `survey.py` that fetches, writes or runs hooks. It may only read the player's repositories.
- Keep `.private/` out of Git. The save and the activity journal each hold progress the other may lack.
- Keep private projects, employers, people and local paths out of code, tests, screenshots, commits, issues and pull requests. Use a made-up realm for examples.
- Keep each fact in one place, and have everything else read it from there.

## Before you call it done

- Both suites pass, and you have tried a visible change in the running game, including by keyboard, at phone width and with reduced motion.
- The README matches what the game now does.
- Your final response lists each taste or design choice the maintainer left open, why you made it and what else you considered. If there were none, say so briefly.

## Code Review Rules

- **Progress survives.** Flag a change that could lose, repeat or reorder earned progress, or that fails on an older save. Safe path: treat a missing field as unknown, and test an older save.
- **Gold follows the player's own proven work.** Flag gold paid for someone else's work, paid twice for the same work, or paid because data was missing. Errands clear only when a later survey proves the work is done. Safe path: pay once, from a record that names the work.
- **Reading stays reading.** Flag a survey or import that writes to a project or code host, runs its hooks, or sends its contents somewhere the player didn't choose. Safe path: a read-only command run with the player's own sign-in.
