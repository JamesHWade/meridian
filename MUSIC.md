# Meridian music

Meridian plays bundled stereo loops from `public/audio/` (configured in `public/world.json`) using gapless Web Audio looping, region crossfades, fanfare ducking, and focus-mode softening. Any region without an audio file on disk automatically falls back to the built-in procedural synthesizer in `public/music.mjs`.

## Co-op Lyria 4 workflow (Gemini App)

1. Open the Gemini App with Lyria 4 access and choose **Instrumental** (no vocals or lyrics).
2. For **The Crownlands** (and optionally the other four cues so the whole soundtrack shares one musical family), attach `trailer/stems/score.wav` as an instrumental reference.
3. Paste one prompt below, listen to the result, and iterate with a follow-up edit if needed (for example: *"make it calmer and sparser for coding focus, remove heavy percussion, keep the ending gentle so it loops seamlessly"*).
4. Download the finished MP3 or WAV into `.private/music-raw/` using the theme name—and add `-2`, `-3`, etc. for additional variants of any region:
   - `.private/music-raw/crownlands.mp3` (and optional `crownlands-2.mp3`, `crownlands-3.mp3`, …)
   - `.private/music-raw/skyreach.mp3`
   - `.private/music-raw/coast.mp3`
   - `.private/music-raw/sea.mp3`
   - `.private/music-raw/town.mp3`
5. Master all downloaded tracks into seamless, loudness-matched loops in `public/audio/` and sync `public/world.json`:

```sh
python3 master_music.py --sync-world
```

The script extracts audio (including from `.mp4` downloads via `-vn`), trims dead silence, applies a tail-to-head loop crossfade for solo tracks or clean natural intros/outros for multi-variant playlists, normalizes every cue to `-18 LUFS`, encodes compact 48 kHz stereo MP3 files in `public/audio/`, and updates `public/world.json` with single paths or variant arrays. At runtime, `public/music.mjs` lazy-loads only the active variant on demand, warms the next variant a few seconds before crossfading, and keeps at most 3 decoded PCM buffers in an LRU cache.

## Track mapping (3 variants per theme)

| Theme | Variant 1 | Variant 2 | Variant 3 |
| --- | --- | --- | --- |
| `crownlands` | `crownlands.mp3` (`Morning_at_the_Highland_Ridge.mp3`) | `crownlands-02.mp3` (`crownlands-02.mp4`) | `crownlands-03.mp3` (`crownlands-03.mp4`) |
| `skyreach` | `skyreach.mp3` (`Orchard_at_Noon.mp3`) | `skyreach-02.mp3` (`skyreach-02.mp4`) | `skyreach-03.mp3` (`skyreach-03.mp4`) |
| `coast` | `coast.mp3` (`Sundial_on_the_Port.mp3`) | `coast-02.mp3` (`coast-02.mp4`) | `coast-03.mp3` (`coast-03.mp4`) |
| `sea` | `sea.mp3` (`Beneath_the_Keel.mp3`) | `sea-02.mp3` (`sea-02.mp4`) | `sea-03.mp3` (`sea-03.mp4`) |
| `town` | `town.mp3` (`Sails_and_Cobblestones.mp3`) | `town-02.mp3` (`town-02.mp4`) | `town-03.mp3` (`town-03.mp4`) |

---

## The opening

The film that opens a new game has two pieces of music. The ones in `public/audio/` now are stand-ins, written in `prologue/score.py` and played by a sound bank. Replacing them takes two prompts and no code.

| File | Where it plays | What it has to do |
| --- | --- | --- |
| `overture.mp3` | Ink, ideas and mist, for as long as the player takes | Loop quietly. It is muffled when the mist comes in and opens up as the lamp clears it |
| `anthem.mp3` | From the moment the mist lifts to the title | Play once, about 45 seconds. The cities go up in time with it |

1. In the Gemini App choose **Instrumental**. Attach `trailer/stems/score.wav` for the tune and the board named with each prompt for the picture.
2. Make three or four takes of the anthem and keep the one with the best stop before the finish. It matters more than the exact timing.
3. Save the takes you like as `.private/music-raw/overture.mp3` and `.private/music-raw/anthem.mp3`.
4. Master them, then let the game find the big moments in your recording:

```sh
python3 master_music.py overture anthem --sync-world
python3 prologue/marks.py --write
```

5. Open [#prologue](http://127.0.0.1:7842/#prologue) and watch it with the sound on.

The anthem gets one volume change from end to end and no crossfade, so its silence stays silent. `marks.py` listens for the landmarks below and writes them to `"anthem"` in `public/world.json`. The story then stretches to fit, so a take that reaches the castle at 24 seconds is as good as one that gets there at 19.5. If a picture lands early or late, change that number by hand.

The cast talk over both pieces, and the game turns the music down under them. A take much quicker than the stand-in leaves them short of time, and `node --test prologue.test.mjs` names any line that no longer fits.

| Mark | In the stand-in | On screen |
| --- | --- | --- |
| (start) | 0:00 | Colour floods the map. The music starts on the first beat |
| `tent` | 0:07.5 | One tent goes up in an enormous meadow. Then a village, a town and scaffolding |
| `castle` | 0:19.5 | The castle stands up. The biggest chord so far |
| `cities` | 0:22.5 | Five more cities, one every bar, then balloons, a ship and the wonders |
| `hush` | 0:33 | “Not one of them has ever caught fire.” Silence. The singed fox says “Once.” |
| `golden` | 0:35.25 | The golden age and the title, everyone playing |
| `end` | 0:45 | The last chord has rung. The picture turns out to be a postcard and falls off the wall |

### `public/audio/overture.mp3` — Ink and mist

*Attach `trailer/stems/score.wav` and `prologue/board-overture.jpg`.*

> Purely instrumental opening music for a cozy fantasy strategy game, about 90 seconds long. A mapmaker inks a coastline by candlelight on a wooden table at night. Slow, hushed 6/8 in D major, with a fragment of the folk melody from the attached reference that starts, stops to think and starts again, like a pen lifting from the page. Solo Celtic harp and soft felt piano, a breathy low wooden flute, one warm cello underneath, a single celesta note here and there. Curious, intimate and a little amused, as if somebody is about to tell you a very good story. Plenty of silence between phrases. No vocals, no choir, no drums or percussion of any kind, no swells and no climax. Keep it quiet and even from start to finish, and end on an open D-major chord that leads back to the beginning so it loops seamlessly.

If it feels too sleepy, follow up with: *"Keep the same quiet dynamics, but give the harp a little more forward motion and one playful grace note in each phrase."*

### `public/audio/anthem.mp3` — Tent to golden age

*Attach `trailer/stems/score.wav` and `prologue/board-anthem.jpg`.*

> Purely instrumental main title for a cozy fantasy strategy game, about 45 seconds long, in D major, 6/8 at 80 dotted-quarter beats per minute. It is a proud, sunlit, joyful fanfare built on the folk jig in the attached reference, in the spirit of a classic Civilization opening with a storybook sense of humor. Begin on the very first beat with no intro. 0:00–0:07: warm strings and harp bloom like sunrise. 0:07: everything drops away to one tiny, very proud glockenspiel note and light pizzicato. 0:08–0:19: the jig starts small on flute, lute and pizzicato strings and gains players every few bars, then snare and timpani lean in. 0:19: the biggest chord so far, full orchestra with horns, cymbal and wordless choir. 0:19–0:33: the melody at full stride in brass and strings, a new color joining every bar. 0:33: an abrupt, complete stop for two seconds, a comic held breath with only two dry pizzicato plucks. 0:35: the whole orchestra and choir return in glory, louder and wider than before, for a broad final statement of the theme. 0:41–0:45: one long, ringing D-major chord with a timpani roll and a clean final hit. No lyrics, no sung words, no electronic drums, no dark or menacing trailer sounds, no fade-out.

Useful follow-ups:

- *"Make the stop at 0:33 total silence for two full seconds before the finale."*
- *"Start smaller after 0:07 so the arrival at 0:19 feels twice as big."*
- *"End with a clean final chord instead of a fade."*

## Prompts

### `public/audio/crownlands.mp3` — The Crownlands

*Attach `trailer/stems/score.wav` as an instrumental reference.*

> Purely instrumental cozy fantasy strategy game background music for a sun-drenched pastoral kingdom map, about 2 minutes long. Inspired by the warm D-major 6/8 folk motif of the attached reference, slowed down into a calm, unhurried, deeply pleasant listening pace suitable for working and focusing. Acoustic Celtic harp arpeggios, warm fingerpicked lute, lyrical wooden flute carrying gentle melodies with plenty of breathing space between phrases, soft sustained cello and chamber strings, and delicate celesta glints. Warm spring morning light, idyllic, sophisticated, and comforting like Dorfromantik or Civilization peaceful exploration themes. No vocals, no lyrics, no drums or heavy percussion, no sudden loud climaxes. Maintain a steady gentle energy from start to finish and resolve peacefully back to a warm D-major chord so it loops seamlessly.

### `public/audio/skyreach.mp3` — The Skyreach

*Optional reference: `trailer/stems/score.wav` or `public/art/reach.webp`.*

> Purely instrumental cozy fantasy strategy game background music for sunlit floating sky-island highlands, about 2 minutes long. Airy G-Lydian harmonic color with shimmering concert harp harmonics, breathy wooden alto flute floating above open warm chamber strings, soft hammered dulcimer, and delicate crystalline celesta accents. Luminous, weightless, wondrous, and peaceful for deep focus work—like a Studio Ghibli sky-kingdom vista or serene indie city-builder. Leave open airy pauses between melodic phrases so the music breathes. No vocals, no lyrics, no drums or pounding percussion, no abrupt drops. Steady tranquil flow returning softly to G-major/Lydian harmony at the end for seamless looping.

### `public/audio/coast.mp3` — The Azure Coast

*Optional reference: `trailer/stems/score.wav` or `public/art/coast.webp`.*

> Purely instrumental cozy fantasy strategy game background music for a sunlit Mediterranean archipelago and seafaring republic, about 2 minutes long. Warm A-Mixolydian gentle 6/8 coastal lilt led by expressive nylon-string acoustic guitar and Renaissance lute arpeggios, mellow singing wooden flute, warm plucked acoustic bass, soft mandolin tremolo highlights, and sun-baked chamber strings. Relaxed golden-hour harbor atmosphere, charming, inviting, and unobtrusive while working. Leave gentle open space between melodic phrases. No vocals, no lyrics, no drum kit or loud brass fanfares. Keep consistent warm dynamics and settle gracefully back into A-major/Mixolydian at the end for seamless looping.

### `public/audio/sea.mp3` — The Veiled Sea

*Optional reference: `trailer/stems/score.wav` or `public/art/isles.webp`.*

> Purely instrumental cozy fantasy exploration music for sailing across a sparkling misty archipelago chart, about 2 minutes long. Gentle rolling 6/8 nautical waltz in D-Dorian opening into sunlit D-major horizons, played by warm cello and low chamber strings swaying like calm ocean swells, acoustic harp waves, tender tin whistle and wooden flute melodies, soft French horn warmth in the distance, and subtle lute accompaniment. Adventurous yet serene and meditative, suitable for steady concentration. No vocals, no choir, no sea-shanty shouting, no war drums or cinematic trailer hits. Maintain an even, swaying momentum and return smoothly to the opening harmonic pulse so it loops seamlessly.

### `public/audio/town.mp3` — Market Square (Town view)

*Optional reference: `trailer/stems/score.wav` or `public/art/town.webp`.*

> Purely instrumental cozy fantasy village-square chamber music for watching miniature merchants, masons, and harbor ships in a sunlit port town, about 2 minutes long. Warm G-major storybook pastoral lilt with lively yet gentle acoustic lute and harp, cheerful wooden recorder/flute trading playful short phrases with soft pizzicato strings, warm wooden marimba, and glockenspiel sparkles. Intimate, bustling in a charming miniature diorama way without ever feeling frantic or distracting while working. No vocals, no lyrics, no heavy percussion or crowd noise. Keep even, cozy chamber dynamics and resolve softly to G-major so it loops seamlessly.

---

## History of science

The six ages of breakthroughs in `public/breakthroughs.json` have six matching era loops and one unveiling fanfare in `public/audio/breakthroughs/`. All seven recordings were generated with OpenAI Sound (via Codex `generate_audio`) and mastered locally with `master_music.py` into 48 kHz stereo 128 kbps MP3 files: 3.5-second equal-power tail-to-head loop crossfades normalized to `-18 LUFS` for the six age tracks, and single-gain `-15 LUFS` leveling with natural decay for `breakthrough-fanfare.mp3`.

To re-master raw takes placed in `.private/music-raw/breakthroughs/`, run:

```sh
python3 master_music.py --input .private/music-raw/breakthroughs --output public/audio/breakthroughs
```

| File | Where it plays | Key and meter | Length | Loudness | True peak |
| --- | --- | --- | --- | --- | --- |
| `founding.mp3` | Age of Founding (Ancient world) | D Dorian, 6/8 | 55.7 s | −17.6 LUFS | −3.2 dBTP |
| `golden.mp3` | The Golden Age (about 750 to 1700) | D major, 6/8 | 55.4 s | −17.8 LUFS | −4.6 dBTP |
| `lanterns.mp3` | Age of Lanterns (about 1770 to 1830) | G major / E minor, 3/4 | 59.4 s | −17.2 LUFS | −2.4 dBTP |
| `sails.mp3` | Age of Sails (about 1830 to 1860) | A Mixolydian, 6/8 | 50.2 s | −18.0 LUFS | −4.2 dBTP |
| `stars.mp3` | Age of Stars (about 1860 to 1945) | F major, 4/4 | 60.0 s | −18.0 LUFS | −6.3 dBTP |
| `legends.mp3` | Age of Legends (1945 to today) | G Lydian, 4/4 | 48.0 s | −18.0 LUFS | −5.6 dBTP |
| `breakthrough-fanfare.mp3` | One-shot cue when a breakthrough completes | D major, one-shot | 8.7 s | −15.5 LUFS | −3.7 dBTP |

### OpenAI Sound prompts

#### `public/audio/breakthroughs/founding.mp3` — Age of Founding

*`seconds: 66.5`, `seed: 742010`. Mastered to a rhythmically aligned 55.7 s loop.*

> Original instrumental chamber loop for reading in a cozy strategy game. Ancient salt pans, bronze foundries, glassworks and limestone kilns in morning sun. D Dorian, gentle 6/8 at 69 dotted beats per minute. A tactile repeating plucked oud and nylon lute figure over a resonant open fifth cello drone. Breathy low wooden flute and bamboo panflute trade calm lyrical phrases with long rests. Warm harp harmonics and a very soft frame drum under the pulse. Clear intimate acoustic stereo, steady quiet dynamics. First and last two bars share the same open D drone and plucking pattern for a seamless loop, no fade or finale. No vocals, lyrics, choir, speech, sound effects, electronics or heavy hits.

#### `public/audio/breakthroughs/golden.mp3` — The Golden Age

*`seconds: 66.5`, `seed: 742011`. Mastered to a 55.4 s loop after trimming a brief chirping passage.*

> Original instrumental folk chamber loop for a cozy strategy game. Sunlight across paper, brass clocks and ground lenses in a scholar's printing workshop. D major, lilting 6/8 at 69 dotted beats per minute. Rippling Celtic harp and softly fingerpicked lute keep time. A lyrical wooden flute plays an inquisitive tune with breathing room over warm sustained cello and soft chamber strings. A few delicate celesta glints answer the flute. Unhurried and peaceful for reading. Clear intimate acoustic stereo, even gentle dynamics. First and last two bars share the same D major harp pattern and cello for a seamless loop, no fade or finale. No vocals, lyrics, choir, speech, percussion, electronics or sound effects.

#### `public/audio/breakthroughs/lanterns.mp3` — Age of Lanterns

*`seconds: 66.5`, `seed: 742012`. Mastered to a 59.4 s loop.*

> Original purely instrumental classical chamber waltz for a cozy strategy game. A candlelit Enlightenment laboratory with an Argand lamp, brass balance and early steam engine. Gentle 3/4, quarter note 103 bpm, G major wandering into E minor and back. Broken harp arpeggios and expressive cello outline each turn. Warm clarinet and wooden flute trade short inquisitive phrases with restful pauses. Soft French horn harmonies, sparse celesta sparkles. Intimate acoustic stereo, thoughtful and quiet, steady dynamics for reading. First and last two bars share the same G major harp figure and cello for a seamless loop, no fade or finale. No vocals, lyrics, choir, speech, percussion, electronics or sound effects.

#### `public/audio/breakthroughs/sails.mp3` — Age of Sails

*`seconds: 59.5` (default seed). Mastered to a rhythmically aligned 50.2 s loop.*

> Original purely instrumental acoustic chamber loop for a cozy strategy game. A cable ship slips past sunlit dye houses, steelworks and green trial fields. Buoyant maritime 6/8 in A Mixolydian, about 69 dotted-quarter beats per minute. Fingerpicked nylon guitar rocks over a warm swaying cello bass. Harp swells, mellow wooden flute and clarinet trade short lilting phrases, with distant French horn harmonies and gentle chamber strings. A to G to D back to A. Optimistic, unhurried, space to think. Intimate clean stereo, even dynamics. First and last 3.5 seconds share the same open A guitar and cello pattern, continuous pulse for seamless looping. No fade or final cadence. No vocals, lyrics, choir, speech, drums, electronics, trailer hits or sound effects.

#### `public/audio/breakthroughs/stars.mp3` — Age of Stars

*`seconds: 63.5` (default seed). Mastered to a 60.0 s loop.*

> Original purely instrumental modern classical chamber loop for a cozy strategy game. Morning light on periodic tables, electrolytic towers and glass penicillin fermenters. Hopeful F major, steady 4/4 at 80 bpm. Warm felt piano arpeggios interlock with soft wooden marimba patterns. Lyrical wooden flute and warm clarinet float above cello, gentle French horn and soft chamber strings. F major through D minor and B flat back to F. Orderly, bright, meditative, breathing space between phrases. Intimate clean acoustic stereo, rounded attacks, even dynamics. First and last 3.5 seconds share the same flowing F major piano figure for seamless looping. No fade or final cadence. No vocals, lyrics, choir, speech, drums, electronics, trailer hits or sound effects.

#### `public/audio/breakthroughs/legends.mp3` — Age of Legends

*`seconds: 67.5` (default seed). Mastered to a rhythmically aligned 48.0 s loop.*

> Original purely instrumental contemporary chamber minimalism for a cozy strategy game. Sunlit silicon cleanrooms, desalination halls and solar terraces. Luminous G Lydian, steady 4/4 at 60 bpm. Airy concert harp ripples against soft warm vibraphone, delicate celesta accents. Breathy wooden flute and warm clarinet exchange spacious phrases over sustained chamber strings and quiet cello. G major to A over a G pedal, C sharp glinting, returning to G. Serene, quietly moving, deep focus. Intimate clean acoustic stereo, even dynamics. First and last 3.5 seconds share the same gentle G harp pulse and open strings for seamless looping. No fade or final cadence. No vocals, lyrics, choir, speech, drums, electronics, trailer hits or sound effects.

#### `public/audio/breakthroughs/breakthrough-fanfare.mp3` — Breakthrough unveiling

*`seconds: 8.2`, `seed: 742013` (take 2, paired with a rising harp pickup from the Lanterns recording and single-gain `-15 LUFS` mastering to 8.7 s).*

> Original purely instrumental D major chamber fanfare for a scientific discovery in a cozy strategy game. Start with SOLO Celtic harp, the first 0.8 seconds a quick clear sweep of plucked strings rising from low to high. Only then do warm chamber strings, mellow French horn and soaring wooden flute enter, blooming through G major then A major. At 2.6 seconds resolve together on a radiant open D major chord with celesta and one delicate glockenspiel shimmer. Release that chord and let only the acoustic resonance ring down naturally into silence. Joyful and triumphant at 96 bpm, intimate clear stereo recording. No vocals, lyrics, choir, speech, drums, electronics or trailer hits.
