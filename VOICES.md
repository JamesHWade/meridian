# Voices

Everybody was recorded in ElevenLabs with Eleven v4 (`eleven_v4`) and its default settings. The [trailer](trailer/README.md#mostly-grass) and the opening share a cast, except for Ashlar.

| Character | Voice in ElevenLabs | Voice ID |
| --- | --- | --- |
| Tolliver, the fox, singed or not | George - Warm, Captivating Storyteller | `JBFqnCBsd6RMkjVDRZzb` |
| Maud, the owl | Harriet- Mature British Actress | `aAsWcN5jdLdiYG7Hq0YL` |
| Ashlar, the badger, in the opening | Lynda | `SB13jgWjPxi4e4JoTT1H` |
| Ashlar in the trailer | Scottish Paisley | `YIn3yKpQSeXNJMF5CIuj` |
| Hartley, the stag | Elder Rowan | `N8jsIhEtPnj3PWFmH8hZ` |

Hartley narrates the opening and some of the breakthrough films. Of the four voices tried for him, Elder Rowan has the darkest tone, uses the widest range of pitch and is the hardest to mistake for George. The other three were Eldrin (`LvmvHEBEmMJBJw9UuhwO`), Daniel (`htZQqY7WtacRNV7s62Iy`) and Alistair Fox (`8JCUMl9Ev0c6NwL19LvI`).

The game calls Ashlar “she”, so in the opening she is a woman. The trailer was finished first, and its badger has a man’s voice. Use Lynda for anything new. She is Scottish, like the trailer’s badger, and well below Maud in pitch. The other women tried were Iona (`r3jX8PdCqoCV8ddsyMEg`), also Scottish but higher and smoother, Wilshi Eckerslyke (`LOE6OtKY65AfLLoge1Eb`) and Miri (`ZR8ruiC9tbg7bV9RmBmC`).

The recording sessions are in ElevenLabs Flows: [the trailer](https://elevenlabs.io/app/flows/nEkxKLgBsoaR7N8gclp1) and [the opening](https://elevenlabs.io/app/flows/vFzFRvROVhb1lMd7wVhI). They cost 611 and 4,026 credits. That includes the auditions and the takes nobody used.

## Directions

Each line starts with a short direction in square brackets, such as `[flat, exhausted, deadpan] …Once.` The model acts it and doesn't read it out. A second direction can turn the line halfway through. An ellipsis adds a pause, and capitals lean on a word. What was sent for every line of the opening is in [script.json](prologue/voices/script.json), with the take that was kept. The kept takes are beside it, and the trailer's are in [its own folder](trailer/mostly-grass/voice/).

## Breakthrough films

Tolliver, Maud, Ashlar and Hartley each narrate nine [breakthroughs](docs/history-of-science.md). They use the voices from the opening. Ashlar tells the stories of machines and materials. Maud gets the Argand lamp, of course.

The [recording session](https://elevenlabs.io/app/flows/9augTUNYZrDQM32Nh3wz) has two takes per film. We sent the five [captions](public/films/captions.mjs) as a single reading, with a blank line between them. These directions went before the first line.

| Character | Direction |
| --- | --- |
| Tolliver | [warmly curious, with a light touch] |
| Maud | [gentle, quietly fascinated] |
| Ashlar | [confident, measured, enjoying the details] |
| Hartley | [thoughtful, telling a story by the fireside] |

[The take list](public/films/takes.json) gives the narrator, the four caption changes in seconds and the ElevenLabs generation ID for each film. Its key is the name of the MP3 in [the narration folder](public/audio/narration/).

For a new reading, find the four pauses using the word times and check them against the sound. Leave a little room around each pause and adjust the tempo without shifting pitch to fit 30 seconds. These recordings are mono, 44.1 kHz, 96 kbps, mastered to a target of −18 LUFS. Update the four times after mastering. The drawings follow those times even with the sound off.

## Change a line in the opening

The game finds a recording by the exact words of its caption. A caption without one still appears, but whoever says it keeps their mouth shut. The tests will tell you.

1. Record two takes with the voice and model above, and put the better one in `prologue/voices/`.
2. Update the line in `script.json`. `said` is the caption, `send` is what you sent and `take` is the file. `sounds` spells it in [ARPAbet](https://en.wikipedia.org/wiki/ARPABET), with `/` between words and `_` between words with a pause.
3. If you have changed a take that has corrections in `BY_EYE` in `voices.py`, delete them. They belong to the old recording.
4. Build the voices.

   ```sh
   uv run --with numpy --with scipy prologue/voices.py
   ```

5. Change the caption and its times in [dialogue.mjs](public/dialogue.mjs). Leave it up for at least as long as the recording. `node --test prologue.test.mjs` checks that.

`voices.py` trims and levels each take, finds when every sound is spoken and writes `public/voices.json`. That holds the length of each line, the start of each word and what the mouth does 30 times a second. The lip sync is [the trailer's](trailer/README.md#mostly-grass). `tempo` in the script speeds a take up slightly, `cut` keeps part of it (“This is yours.” and “It’s mostly grass.” share a take), `gain` makes it louder by that many decibels, and `near` says roughly when each word starts, which helps with long lines.

The search for sounds is usually right to within a few hundredths of a second. To check it, pass a folder and `voices.py` saves the spectrum and the boundaries of each line there. Corrections go in `BY_EYE`.

## Acting

Each line has its own performance in [prologue-cast.mjs](public/prologue-cast.mjs): where the eyes go, when the brows lift, when the book comes up. They are tied to the words, so they follow a new recording. Whoever is on stage listening can have one too, under `hears`. Blinks, breathing and ears that trail behind the head come from [acting.mjs](public/acting.mjs).

One person can have several paintings. Each is a role with a name of its own, such as `herald` for Hartley with his arm up or `mason` for Ashlar with her mallet, and the name in front of a line picks the painting. People come on just before they speak and leave when the conversation moves on. To keep somebody around for longer or send them off early, add them to `also` in that scene of [prologue.mjs](public/prologue.mjs).

The mouths move with the sound off as well. With **Reduce motion** on, still portraits speak.
