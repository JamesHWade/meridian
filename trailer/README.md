# Meridian trailers

## Came Tuesday

[Watch the 1080p trailer](came-tuesday/Meridian-Came-Tuesday.mp4) or [get the smaller 720p copy](came-tuesday/Meridian-Came-Tuesday-720p.mp4). Follows one real repository (`my-app`) from start to finish: empty grass to tent to castle, stepping inside its living streets and twilight Focus Sanctuary, dispatching coding agents at dawn and checking their tests at the Review Desk, real repo trouble arriving on Tuesday (broken CI, critical CVE and exposed secret putting the city under siege until a merged PR lifts it in a golden sunbreak), Harbor & World Standing on the Veiled Sea, raising a wonder that explodes, and shipping it into a Golden Age with all six council advisors taking a bow. It runs for 46.0 seconds at 30 fps. Both files include optional English captions, also available as a [separate SRT](came-tuesday/Meridian-Came-Tuesday.srt).

**Voices.** Uses the canonical ElevenLabs v4 performances already in the repository (`public/audio/voices/` and `mostly-grass/voice/`): George as Tolliver, Harriet as Maud, Lynda as Ashlar and Elder Rowan as Hartley. `came-tuesday/sound.py` trims, levels and places them, and merges lip-sync tracks from `public/voices.json` and `mostly-grass/phones.json` into `came-tuesday/timing.json`.

**Animation.** `came-tuesday/film.mjs` stages the full story using the game's high-res `public/art/fine/` maps, the live town square renderer (`public/square.mjs` and `public/town-life.mjs`), and the full-res animated puppets (`public/puppet.mjs`, `public/rigs.mjs`, `public/acting.mjs`).

**Music & foley.** Edited directly from the game's mastered soundtrack (`crownlands.mp3`, `town.mp3`, `skyreach.mp3`, `overture.mp3`, `sea.mp3` and `anthem.mp3`) with synthesized effects from `foley.py` and `came-tuesday/sound.py`.

To render it again from this directory (requires Chrome, Node, FFmpeg, and Python with `numpy` and `scipy`; no external soundfont or Playwright install needed):

```sh
sh came-tuesday/build.sh came-tuesday
```

For a quick check, `node came-tuesday/render.cjs /tmp/stills 1.6 15.8 29.4 45.1` creates individual frames.

## Mostly Grass

[Watch the 1080p trailer](mostly-grass/Meridian-Mostly-Grass.mp4) or [get the smaller 720p copy](mostly-grass/Meridian-Mostly-Grass-720p.mp4). A side project starts as an empty meadow and grows into a castle. Then the fox raises a wonder, it explodes, and he ships it anyway. He stays singed for the rest of the trailer. It runs for 29.9 seconds at 30 fps. Both files include optional English captions, also available as a [separate SRT](mostly-grass/Meridian-Mostly-Grass.srt).

**Voices.** Recorded in ElevenLabs with Eleven v4: George is the fox, Harriet is the owl and Scottish Paisley is the badger. Their IDs are in [VOICES.md](../VOICES.md). The takes are in [voice](mostly-grass/voice/). `sound.py` trims, levels and places them.

**Lip sync.** `phones.py` finds when each sound of a line is spoken and saves the times in `phones.json`. `lips.py` turns those sounds into mouth shapes. Lips always meet on M, B and P, round for OO and OH, and show teeth for EE and S. The aligner learns from every take it lists, so `fox-10` and `fox-11` stay in the folder although the trailer no longer plays them.

**Animation.** [puppet.mjs](../public/puppet.mjs) bends each portrait and stretches it between [painted mouth shapes](mostly-grass/cast/). Eyelids slide over the eyes, and the eyes look around underneath. [rigs.mjs](../public/rigs.mjs) marks the lips, eyes, ears and brows on each painting. [acting.mjs](../public/acting.mjs) handles performance: anticipation, overshoot, blinks, and ears that trail behind the head. The game’s opening uses all three. `film.mjs` stages every shot. The meadow, districts, wonder and airships are the game’s own art, and the [extra paintings](mostly-grass/props/) were made for this trailer from [these prompts](mostly-grass/cast/prompts.md). The tasks and projects are fictional, and the growth is compressed. In the game, wonders do not explode.

**Music.** The game’s Crownlands theme, edited by whole bars, with extra GeneralUser GS percussion and brass. Effects come from `foley.py` and `sound.py`.

To render it again, install the dependencies under [Render another cut](#render-another-cut), then run this from the current directory.

```sh
sh mostly-grass/build.sh /path/to/GeneralUser-GS.sf2 /path/to/output "$stage/audio/bin/python"
```

The build rewrites `mostly-grass/timing.json`, which holds the mouth movements. Set `PAGES=2` to draw faster if the machine has memory to spare, or `SOFTWARE=1` to render without a Mac’s GPU. For a quick check, `node mostly-grass/render.cjs "$stage" 3 11.6 22.9 29.3` creates individual frames. After changing a voice take, run `phones.py` before the build.

## One Tiny Typo

[Watch the 1080p trailer](Meridian.mp4) or [get the smaller 720p copy](Meridian-720p.mp4). Both run for 30 seconds at 30 fps with a stereo score and sound effects. The story works with the audio muted.

### Fox narration

[Watch the fox cut in 1080p](fox/Meridian-Fox.mp4) or [download the 720p version](fox/Meridian-Fox-720p.mp4). Both include optional English captions. A [separate SRT](fox/Meridian-Fox.srt) is available for players and editors.

George voices the cartographer in ElevenLabs Studio using Eleven v4. The [original performance](fox/George-v4.wav) is cut at pauses to fit the 30-second picture. The music and effects dip under the dialogue, and the gull waits for the fox to finish his line.

To remix the voice, use Python with NumPy and SciPy, plus FFmpeg on PATH. From this directory, run `sh fox/build.sh stems /path/to/new-output /path/to/python`. The [music](stems/score.wav) and [sound effects](stems/foley.wav) from the original render are included. The script copies both existing video streams, mixes in the narration and adds the timed captions.

### Production notes

This is an animated trailer made with the game’s [illustrations](../ART.md), compass and fonts. The task, interface close-ups and voyage are staged. All data is fictional. The render runs offline without loading a game save, reading project activity or starting Meridian.

The opening uses the game’s starting 25 gold plus 15 for a planned completion. That covers the 40-gold Observatory. Later shots compress city milestones and the voyage to Emberhold. The finished tasks at the beginning and end are a running joke.

The original score in `score.py` is a jig in D major. It uses S. Christian Collins’s [GeneralUser GS](https://schristiancollins.com/generaluser) instruments. The [sound bank](https://github.com/mrbumpy409/GeneralUser-GS) is separate from the project. All effects in `foley.py` are synthesized locally.

### Render another cut

Run from this directory with FFmpeg and ffprobe on PATH. The renderer uses Node, Playwright and a headless Chromium installation. The audio scripts use Python 3.12, NumPy, SciPy and TinySoundFont. The following example keeps the dependencies and working files in a temporary folder.

```sh
stage=$(mktemp -d)
npm install --prefix "$stage" playwright
"$stage/node_modules/.bin/playwright" install chromium
export NODE_PATH="$stage/node_modules"
uv venv --python 3.12 "$stage/audio"
uv pip install --python "$stage/audio/bin/python" numpy scipy
uv pip install --python "$stage/audio/bin/python" --no-deps tinysoundfont==0.3.7
sh build.sh /path/to/GeneralUser-GS.sf2 "$stage/Meridian.mp4" "$stage/audio/bin/python"
```

For a quick check, `node render.cjs "$stage" 0 4.6 14.5 21 27.5` creates individual frames at the specified seconds. The master uses the GeneralUser GS sound bank with SHA-256 `9575028c7a1f589f5770fccc8cff2734566af40cd26ed836944e9a5152688cfe`.

### Additional illustration

The built-in ImageGen tool made [landfall.webp](landfall.webp) using the game’s [fox](../public/art/guide.webp) as the character reference. The prompt follows.

> Use case: stylized-concept. One original TRANSPARENT game-character foreground cutout for a comic reaction shot in a lush hand-painted fantasy video game called Meridian. Image 1 is a character model reference for identity, drawing style, anatomy and costume. Illustrate this exact adult red fox cartographer after an unexpected small volcanic puff of soot. Portrait from the waist up. The same large expressive amber eyes, black-tipped fox ears, brass goggles with blue-green lenses up on its forehead, teal embroidered cape and round gold compass brooch. The fox now faces straight toward the viewer breaking the fourth wall with an impeccably deadpan, stunned, wide-eyed expression, uneven raised eyebrows, singed fur sticking out and comical black soot smudges across the fluffy cheeks and nose. Both paws hold up the same illustrated parchment map but its top edge is now scorched, one irregular round hole burnt through it with glowing orange edges, and a tiny orange flame at just one corner. Fox is perfectly fine, just comically surprised. Match the sumptuous, meticulous painterly shading of the reference, warm luminous orange rim light and subtle cool turquoise fill, vibrant expressive fantasy character key art. Crisp edges, high detail. Square composition; full ears and all fur visible with a little margin around silhouette; both paws visible, bottom of torso extends off bottom edge. Real transparent background everywhere behind character, no scene, no panels, no text, no caption, no border, no smoke or floating particles.
