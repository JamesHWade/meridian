# Gold pays for the day at the review desk

The third **Verdict** makes the day, and a **Made day** pays once: a third of a usual day, and at least 30 gold. A verdict pays nothing itself, and neither does being right. There is no limit on verdicts. The desk used to pay 5 gold for each of the first three, and a third of a usual day for each one that **held up**.

The game can't tell care from luck yet. Of 284 batches nobody judged in one realm, 276 had no repair linked to them, so accepting everything unread would have earned about 98% of what careful judging did. Paying per verdict also made three a limit, because the fourth paid nothing.

## Considered Options

- **Pay more for a verdict that holds up, without a limit.** A day of 26 questions could have paid more than 10,000 gold for not reading.
- **Pay nothing at the desk.** Judging is the heart of the game, and a day of it should count like a day of other work.
- **Make a short day as soon as nothing is waiting.** On the busiest day measured, the first verdict came at 7:10 a.m. with one batch waiting, and 50 had merged by night. So a day with fewer than three verdicts is paid the next morning.
- **Let teammates' changes make a short day.** Meridian keeps only a teammate's newest merges and never saves the ones nobody judged, so it can't tell whether all of them were. They count toward three, and a short day rests on the player's own work.

## Consequences

A **Made day** is one entry in the Chronicle, and that entry is the only record that the day was paid. A short day waits up to a week for every code host where the player's work merged that week to answer, and then stays unpaid. Verdicts are saved with a `share` of 0, which means they were promised nothing for holding up. One without a `share`, or with a larger one, was given under the old rule and still pays what it was promised.

Only a day's first three verdicts are followed for what held up, so one long day can't finish the deed for two ages.
