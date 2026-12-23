from __future__ import annotations

import importlib.util
import json
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location("marks", Path(__file__).parent / "prologue" / "marks.py")
marks = importlib.util.module_from_spec(spec)
spec.loader.exec_module(marks)


def levels(*parts: tuple[float, float]) -> list[float]:
    """Seconds and decibels, one section after another."""
    return [db for seconds, db in parts for _ in range(round(seconds / marks.STEP))]


def test_it_hears_the_chord_the_silence_and_the_finish() -> None:
    # A slower take than the story: 24, 40 and 43 instead of 19.5, 33 and 35.25.
    found = marks.find_marks(levels((9, -34), (15, -28), (16, -17), (3, -58), (13, -12)))
    assert found["tent"] == pytest.approx(9, abs=0.15)
    assert found["castle"] == pytest.approx(24, abs=0.15)
    assert found["hush"] == pytest.approx(40, abs=0.3)
    assert found["golden"] == pytest.approx(43, abs=0.15)
    assert list(found.values()) == sorted(found.values())
    # The finish may take its time, and fade into nothing after that.
    unhurried = marks.find_marks(levels((9, -34), (15, -28), (16, -17), (3, -58), (12, -12), (6, -40)))
    assert unhurried["end"] == pytest.approx(55.6, abs=0.1)


def test_it_copes_when_the_music_never_stops() -> None:
    found = marks.find_marks(levels((20, -30), (16, -20), (20, -12)))
    assert found["golden"] == pytest.approx(36, abs=0.15)
    assert found["hush"] < found["golden"] - 1.5
    assert list(found.values()) == sorted(found.values())
    with pytest.raises(ValueError, match="seconds long"):
        marks.find_marks(levels((12, -20)))


def test_writing_marks_leaves_the_rest_of_the_world_alone(tmp_path: Path) -> None:
    original = (Path(__file__).parent / "public" / "world.json").read_text(encoding="utf-8")
    world = tmp_path / "world.json"
    world.write_text(original, encoding="utf-8")
    new = {"tent": 9, "castle": 24.05, "cities": 28, "hush": 40, "golden": 43, "end": 52.75}
    marks.write_marks(world, new)
    after = json.loads(world.read_text(encoding="utf-8"))
    before = json.loads(original)
    assert after.pop("anthem") == new
    before.pop("anthem")
    assert after == before
    assert len(world.read_text(encoding="utf-8").splitlines()) == len(original.splitlines())
