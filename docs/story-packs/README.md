# Private story packs

A team, class, or study group can add its own Breakthrough stories to Meridian without publishing them or editing the game’s code.

## Quick start

1. Copy the made-up sample pack from [`docs/story-packs/sample-pack/`](sample-pack/) into your ignored `.private/story-packs/` folder:

```sh
mkdir -p .private/story-packs
cp -R docs/story-packs/sample-pack .private/story-packs/harbor-crafts
```

2. Reload Meridian (no restart needed). Open **Breakthroughs** to see **Harbor Crafts** alongside the built-in starter set.
3. Open **Settings → Gameplay and sound** to check loaded packs or see plain-English diagnostics if a file has an error.

## Format

Put each pack in its own folder inside `.private/story-packs/<folder>/pack.json`, with its artwork beside it (for example `art/indigo-vats.webp`). Every pack is plain JSON:

```json
{
  "id": "harbor-crafts",
  "title": "Harbor Crafts",
  "description": "Two coastal technologies from a made-up Meridian guild.",
  "breakthroughs": [
    {
      "id": "indigo-vats",
      "title": "Natural Indigo Vats",
      "era": "c. 2000 BCE – 1800",
      "place": "Indus Valley · West Africa · Bengal",
      "hook": "Indigo stays pale yellow in the vat and turns deep blue only when oxygen hits the wet cloth.",
      "nugget": "Fermentation vats reduced insoluble blue indigotin into soluble yellow-green leuco-indigo so fibers could absorb it.",
      "story": "One-minute story text...",
      "harm": "Who was harmed or left out...",
      "unlock": {
        "id": "fresh_decrees",
        "title": "Buy a fresh set of decrees",
        "summary": "Pay gold to draw three new council decrees before proclaiming one."
      },
      "spark": {
        "kind": "writing",
        "text": "Finish a writing task"
      },
      "art": "art/indigo-vats.webp",
      "question": {
        "prompt": "When does indigo-dyed cloth turn its signature deep blue?",
        "choices": [
          "After leaving the vat, when oxygen in the air oxidizes the dye on the fibers.",
          "While boiling in salt brine."
        ],
        "answer": 0,
        "explanation": "Oxygen turns soluble yellow-green leuco-indigo back into insoluble blue indigotin."
      },
      "sources": [
        {
          "title": "Indigo dye",
          "publisher": "Encyclopædia Britannica",
          "url": "https://www.britannica.com/technology/indigo-dye",
          "free": true
        },
        {
          "title": "Natural Indigo",
          "publisher": "The Metropolitan Museum of Art",
          "url": "https://www.metmuseum.org/",
          "free": true
        }
      ]
    }
  ]
}
```

## Rules and safety

- **Private by default:** Meridian loads story packs only from `.private/story-packs/`, which Git ignores.
- **No executable code:** Packs may not include `rules`, `script`, or `code` fields. All text is escaped as untrusted content and links must use `https://`.
- **Existing unlocks only:** Reuse any Meridian unlock ID (`fresh_decrees`, `fourth_plan_slot`, `extra_dispatch_build`, `swap_batch`, `preview_tomorrow_decrees`, `two_wonders_region`).
- **Safe artwork:** Use WebP, PNG, or JPEG images stored inside the pack folder (1024×576 landscape works best). Symlinks or `..` paths outside the pack folder are rejected.
- **Fault-tolerant:** A broken pack reports its exact problem in plain words and never stops Meridian or other packs from running.
- **Progress survives removal:** Deleting a pack from `.private/story-packs/` hides its stories cleanly while keeping every completed breakthrough’s progress, unlock, and age-deed credit in your save.
