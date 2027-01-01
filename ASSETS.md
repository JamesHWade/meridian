# Art and audio

The [MIT license](LICENSE) covers Meridian's code, tests and written documentation. It does not cover the pictures, voices, music, sound effects and films. Those are here so that you can play the game, and these terms apply to them.

**You may** keep them in a copy or fork of Meridian, share them as part of it, and record or stream yourself playing.

**Please ask first** before using them in anything else, or sharing them on their own.

**You may not** use them to train an AI model or to clone a voice. The terms for the voices and music rule it out, and I'm asking the same for the art.

Some of these files came from services with their own terms. Nothing here gives you more rights than those terms allow.

## Where they came from

Most of the art, and all of the voices, were made with AI.

| What | Where | Made with |
| --- | --- | --- |
| Paintings and characters | `public/art/`, `prologue/cast/`, `trailer/` | AI image generators, with the prompts in [ART.md](ART.md). The larger copies in `public/art/fine/` were enlarged with Real-ESRGAN |
| Follies and turning Starlight Wheel | `public/art/follies-*.webp` | Nano Banana 3 (`image-generator`). Three 1536 × 1024 regional folly sheets, three evening light sheets, and the 2048 × 1536 turning Starlight Wheel parts and light sheets. See [ART.md](ART.md#follies). |
| [App compass](ART.md#home-screen-compass) | `public/favicon.png`, `public/apple-touch-icon.png`, `public/art/compass-*.png` | OpenAI image generation, supplied as the Field guide PNG exports |
| Athenaeum and Foreign Shores | `public/art/realms/` | OpenAI image generation. Two 1672 × 941 painted maps and twelve 192 × 192 transparent markers from an original sheet. The art terms above apply. See the [prompts and stage gallery](ART.md#the-athenaeum-and-foreign-shores). |
| Breakthrough illustrations | `public/art/breakthroughs/`, `public/art/breakthroughs-hall.webp`, `docs/story-packs/sample-pack/art/` | Nano Banana (`image-generator`). Thirty-six 1024 × 576 WebP catalog plates, the Hall of Breakthroughs banner, and two sample story-pack plates of tools and places referencing `council-hall.webp` and `isle-0.webp`. See [ART.md](ART.md#history-of-science-breakthroughs). |
| Breakthrough films | `public/films/`, `public/audio/narration/` | Original Canvas drawings over the catalog paintings. The [opening cast](VOICES.md#breakthrough-films) recorded the narration in ElevenLabs. |
| Voices | `public/audio/voices/`, `prologue/voices/`, `trailer/fox/`, `trailer/mostly-grass/voice/` | ElevenLabs, on a paid plan. See [VOICES.md](VOICES.md) |
| Region, sea and town music | `public/audio/` | Lyria, in the Gemini app. See [MUSIC.md](MUSIC.md) |
| History of science music | `public/audio/breakthroughs/` | Generated with OpenAI Sound via Codex and mastered locally with `master_music.py` (−18 LUFS seamless loops and −15 LUFS unveiling fanfare). See [MUSIC.md](MUSIC.md#history-of-science) |
| `overture.mp3`, `anthem.mp3` and the first trailer's score | `public/audio/`, `trailer/stems/` | Written in code and played with the GeneralUser GS sound bank, which is not included |
| Study, Port Seal and landfall effects | `public/audio/effects/` | Generated with OpenAI Sound for Meridian. The original page turn, stamp and ship’s bell were trimmed, balanced and encoded locally. |
| Other sound effects and fallbacks | Made as the game runs, and in `trailer/` | Synthesized in code |
| Films | `trailer/` | All of the above |

## Fonts

Cinzel and Source Sans 3 are under the SIL Open Font License 1.1. Their licenses are in [public/fonts](public/fonts/).
