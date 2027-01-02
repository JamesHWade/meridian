# The daily agent decides what held up

The morning report says whether a **Verdict** held up, and verdicts that did count toward the next age, so something has to decide that. The daily agent links later repairs to the **Batch** they fixed, and the player can dispute it. When the agent is off, the morning report asks the player.

## Considered Options

- **A later fix that touches the same files.** Across the player's repositories, 92% of 1,099 changes had a file touched again within three days, so nearly all good work would look like a failure.
- **Reverts.** None of 405 merged pull request titles started with "Revert".
- **Main-branch checks alone.** They describe the whole project, so one broken build would fail every **Batch** in it. They stay as supporting evidence.

## Consequences

The daily agent costs provider usage and reads private code, so it runs only after the player turns it on.
