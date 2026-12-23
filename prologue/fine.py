"""Make larger copies of the paintings the opening goes close to.

    uv run --with pillow --with numpy --with scipy prologue/fine.py path/to/realesrgan-ncnn-vulkan

The game's paintings are 1619 pixels wide. The opening's camera goes in until a third
of one fills the screen, and on a large sharp screen that is a blur. This enlarges
them with Real-ESRGAN (https://github.com/xinntao/Real-ESRGAN, release v0.2.5.0,
model realesrgan-x4plus). Nothing moves, so districts.json still fits, and the broad
colors are taken from the original, so the film still ends on the game's own map.
"""

import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ART = Path(__file__).resolve().parent.parent / "public" / "art"
OUT = ART / "fine"
# Phones and older machines can't hold a texture wider than 4096.
SCALE = 2.5
PAINTINGS = ("kingdom-wild", "chart", "golden-age", *(f"kingdom-{n}" for n in range(6)))
# A little of the plain enlargement keeps the brushwork from looking cut out of paper.
PLAIN = 0.15


def colors(image: Image.Image) -> np.ndarray:
    return np.asarray(image.convert("RGB"), dtype=np.float32)


def finish(original: Image.Image, enlarged: Image.Image) -> Image.Image:
    size = tuple(round(side * SCALE) for side in original.size)
    plain = colors(Image.merge("RGB", original.convert("RGBA").split()[:3]).resize(size, Image.LANCZOS))
    fine = colors(enlarged.convert("RGB").resize(size, Image.LANCZOS))
    fine += (plain - fine) * PLAIN
    # The model may add detail. It may not repaint the sky.
    blur = (12, 12, 0)
    fine += gaussian_filter(plain, blur) - gaussian_filter(fine, blur)
    out = Image.fromarray(fine.clip(0, 255).round().astype(np.uint8))
    if original.mode == "RGBA":
        out.putalpha(original.getchannel("A").resize(size, Image.LANCZOS))
    return out


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    tool = Path(sys.argv[1]).resolve()
    OUT.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as folder:
        small, large = Path(folder, "small"), Path(folder, "large")
        small.mkdir()
        large.mkdir()
        for name in PAINTINGS:
            # The color goes on under the transparent parts, so edges stay clean.
            bands = Image.open(ART / f"{name}.webp").convert("RGBA").split()
            Image.merge("RGB", bands[:3]).save(small / f"{name}.png")
        subprocess.run(
            [tool, "-i", small, "-o", large, "-n", "realesrgan-x4plus", "-s", "4", "-m", tool.parent / "models"],
            check=True,
            capture_output=True,
        )
        for name in PAINTINGS:
            made = finish(Image.open(ART / f"{name}.webp"), Image.open(large / f"{name}.png"))
            made.save(OUT / f"{name}.webp", quality=82, method=6)
            print(f"{name}: {made.width}x{made.height}, {(OUT / f'{name}.webp').stat().st_size // 1024} KB")


if __name__ == "__main__":
    main()
