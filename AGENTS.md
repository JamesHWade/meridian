# Working on Meridian

Meridian is a standalone repository. Run Git and both test suites from this directory. Check `git status` before editing and preserve work in progress from other agents.

While implementing, keep a running list of taste and design decisions the user left open. In the final response, report each choice, why you made it and the alternatives you considered. If none came up, say so briefly.

- Run `pytest -q` and `node --test ./*.test.mjs`. The game itself uses the Python standard library and browser modules in `public/`.
- For manual tests, use a separate port, projects directory and save folder as shown in [the README](README.md#checks). The Mac launcher uses the player's real portfolio and GitHub watch on port 7842.
- `survey.py` may only read the player's repositories. Never add a command that fetches, writes or runs hooks. Errands clear only when a later survey proves the work is done.
- Keep `.private/` out of Git. The save and activity journal hold independent pieces of player progress.
- See [trailer production notes](trailer/README.md) for the offline renderer and narration mix.
