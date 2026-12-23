"""Fit the painted cast for the opening.

    uv run --with pillow --with numpy --with scipy prologue/cast.py [who...]

The trailer's paintings and the opening's own (cast/) are too big to load into a game. This
shrinks them to the largest size a portrait is ever shown and blanks whatever the
puppet never reads: a mouth painting only lends its mouth, and a blink its lids. So
each of those weighs a few kilobytes. Rigs are in ../public/rigs.mjs.
"""

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

HERE = Path(__file__).resolve().parent
TRAILER = HERE.parent / "trailer"
OUT = HERE.parent / "public" / "art" / "cast"
FULL, SIZE = 1254, 880
SHEETS = {
    "stag": ("neutral", "ah", "ee", "oh", "blink"),
    "fox": ("neutral", "ah", "ee", "oh", "blink"),
    "shrug": ("neutral", "ah", "ee", "oh", "blink"),
    "burnt": ("neutral", "ah", "ee", "oh", "blink"),
    "owl": ("neutral", "ah", "blink"),
    "badger": ("neutral", "ah", "ee", "oh", "blink"),
    "herald": ("neutral", "ah", "ee", "oh", "blink"),
    "rue": ("neutral", "ah", "ee", "oh", "blink"),
    "offer": ("neutral", "ah", "blink"),
    "calm": ("neutral", "ah", "blink"),
    "mason": ("neutral", "ah", "ee", "blink"),
    "scribe": ("neutral", "ah", "ee", "blink"),
}
OURS = ("stag", "herald", "rue", "offer", "calm", "mason", "scribe")


def painting(who, kind):
    if (who, kind) == ("burnt", "neutral"):
        return TRAILER / "landfall.webp"
    folder = HERE / "cast" if who in OURS else TRAILER / "mostly-grass" / "cast"
    return folder / f"{who}-{kind}.webp"


def clean(pixels):
    """Drop stray specks around the edge, and carry the edge colour outwards."""
    alpha = pixels[..., 3].astype(float)
    alpha = np.clip((alpha - 14) / (242 - 14), 0, 1) * 255
    spots, count = ndimage.label(alpha > 0)
    sizes = ndimage.sum(alpha > 0, spots, range(1, count + 1))
    alpha[np.isin(spots, 1 + np.flatnonzero(sizes < 400))] = 0
    solid = alpha > 150
    _, (y, x) = ndimage.distance_transform_edt(~solid, return_indices=True)
    colour = np.where(solid[..., None], pixels[..., :3], pixels[y, x, :3])
    return np.dstack([colour, alpha]).astype(np.uint8)


def window(boxes):
    """What to keep, with soft edges well clear of anything the puppet reads."""
    mask = Image.new("L", (FULL, FULL), 0)
    for left, top, right, bottom in boxes:
        mask.paste(
            255, (int(left) - 26, int(top) - 26, int(right) + 26, int(bottom) + 26)
        )
    return mask.filter(ImageFilter.GaussianBlur(5))


def eyes(rig):
    for eye in rig["eyes"]:
        points = eye["top"] + eye["low"] + eye["lash"]
        xs, ys = [p[0] for p in points], [p[1] for p in points]
        spare = eye.get("spare", 4)
        yield (
            min(xs) - spare,
            min(ys) - eye.get("above", 60) - 30,
            max(xs) + spare,
            max(ys) + eye.get("below", 34) + 10,
        )


def main():
    rigs = json.loads(subprocess.check_output(["node", "-e", f"import({json.dumps((HERE.parent / 'public/rigs.mjs').as_uri())}).then((m) => console.log(JSON.stringify(m.default)))"]))  # fmt: skip
    OUT.mkdir(parents=True, exist_ok=True)
    wanted = sys.argv[1:] or SHEETS
    for who, kinds in ((who, SHEETS[who]) for who in wanted):
        for kind in kinds:
            image = Image.open(painting(who, kind)).convert("RGBA").resize((FULL, FULL))
            pixels = np.array(image)
            pixels = clean(pixels) if who in OURS else pixels
            if (who, kind) == ("stag", "blink"):
                pixels[420:450, 731:] = (
                    0  # Lashes past the edge of the face came out speckled.
                )
            if kind != "neutral":
                boxes = (
                    [rigs[who]["ring"]] if kind != "blink" else list(eyes(rigs[who]))
                )
                pixels[..., 3] = pixels[..., 3] * (np.array(window(boxes)) / 255.0)
                pixels[pixels[..., 3] == 0] = 0
            # Shrink with the colour weighted by alpha, or the edges go dark.
            soft = pixels.astype(np.float32)
            soft[..., :3] *= soft[..., 3:] / 255
            small = np.dstack(
                [
                    np.array(
                        Image.fromarray(soft[..., c]).resize(
                            (SIZE, SIZE), Image.LANCZOS
                        )
                    )
                    for c in range(4)
                ]
            )
            alpha = np.clip(small[..., 3:], 0, 255)
            small[..., :3] = np.where(
                alpha > 0.5, small[..., :3] * 255 / np.maximum(alpha, 0.5), 0
            )
            with tempfile.NamedTemporaryFile(suffix=".png") as png:
                Image.fromarray(
                    np.dstack([small[..., :3], alpha])
                    .round()
                    .clip(0, 255)
                    .astype(np.uint8)
                ).save(png.name)
                subprocess.run(
                    [
                        "cwebp",
                        "-quiet",
                        "-q",
                        "86",
                        "-alpha_q",
                        "92",
                        "-m",
                        "6",
                        png.name,
                        "-o",
                        OUT / f"{who}-{kind}.webp",
                    ],
                    check=True,
                )
        print(
            who,
            [
                round((OUT / f"{who}-{kind}.webp").stat().st_size / 1024)
                for kind in kinds
            ],
            "KB",
        )


main()
