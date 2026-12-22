from __future__ import annotations

from pathlib import Path

import pytest

import roadmap

FULL = """# Port roadmap

The port moves cargo.

## Goal

A harbor clerk can book a berth without calling anyone.

## v0.4: online booking

The gate is complete when a clerk books a berth on the shared
server and the captain gets a receipt.

See [the form](https://github.com/Owner/Port/issues/12), graft #84,
row (#4) and [the ledger](../.scratch/ledger/issues/01-write-it.md).

## Later

- Tides. Deferred until someone asks.
"""


def test_a_full_roadmap_is_quoted_part_by_part() -> None:
    result = roadmap.read(FULL)
    assert result["parts"] == {
        # A heading brings the first thing said under it.
        "goal": "Goal · A harbor clerk can book a berth without calling anyone.",
        "next": "v0.4: online booking · The gate is complete when a clerk books a berth "
        "on the shared server and the captain gets a receipt.",
        # Wrapped lines come back as one sentence.
        "proof": "The gate is complete when a clerk books a berth on the shared "
        "server and the captain gets a receipt.",
        "later": "Later · Tides.",
    }
    # Bare numbers can be rows or other repositories, so they aren't links.
    assert result["links"] == ["owner/port#12", ".scratch/ledger/issues/01-write-it.md"]


@pytest.mark.parametrize(
    "text",
    [
        "# What comes next: goals and later work\n\nWe like boats.",
        "# Plan\n\n## Non-goals of the past\n\nWe like boats.",
        "# Plan\n\n```sh\n# Goal\n# Next\n# Acceptance\n```\n",
        "# Plan\n\n### ~~1. Next: rename the package~~ (RESOLVED)\n",
        "# Plan\n\nWe might do this next week, or later, for some reason.",
    ],
)
def test_titles_code_finished_items_and_passing_mentions_answer_nothing(text) -> None:
    assert not {"goal", "next", "proof"} & set(roadmap.read(text)["parts"])


def test_tables_and_labels_count_as_answers() -> None:
    parts = roadmap.read(
        "# Plan\n\n**Goal:** Teach fit first.\n\n"
        "## Stages\n\n| Stage | Exit criterion |\n| --- | --- |\n| 0 | Two prints fit |\n\n"
        "## Limits\n\nOut of scope: resin.\n"
    )["parts"]
    assert parts["goal"] == "Goal: Teach fit first."
    assert parts["next"] == "Stages"
    assert parts["proof"] == "Stage · Exit criterion"
    assert parts["later"] == "Out of scope: resin."


def test_the_outline_follows_headings_not_progress() -> None:
    base = roadmap.read(FULL)["outline"]
    assert roadmap.read(FULL + "\n- [x] Booked a berth\n")["outline"] == base
    assert roadmap.read(FULL.replace("## Later", "## Someday"))["outline"] != base
    # Without headings there is only the text to go by.
    assert roadmap.read("Ship it.")["outline"] != roadmap.read("Sink it.")["outline"]


def test_the_plainest_roadmap_wins_and_hidden_or_deep_files_do_not() -> None:
    assert roadmap.choose(
        [
            "README.md",
            "docs/roadmap-connectors.md",
            "docs/ROADMAP.md",
            "docs/site/en/roadmap.md",
            ".scratch/roadmap/spec.md",
            ".tmp/roadmap.md",
            "docs/roadmap.pdf",
            "docs/readme.md",
        ]
    ) == ["docs/ROADMAP.md", "docs/roadmap-connectors.md", "README.md"]


def test_a_readme_section_stands_in_for_a_file(tmp_path: Path) -> None:
    readme = tmp_path / "README.md"
    readme.write_text(
        "# Port\n\n## Goal\n\nBoats.\n\n## Roadmap\n\n### Next: berths\n\nSoon.\n\n"
        "## License\n\nLater.\n",
        encoding="utf-8",
    )
    found = roadmap.find(tmp_path, ["README.md"])
    assert found is not None
    assert (found["path"], found["section"]) == ("README.md", "Roadmap")
    assert found["parts"] == {"next": "Next: berths · Soon."}

    readme.write_text("# Port\n\nBoats.\n", encoding="utf-8")
    assert roadmap.find(tmp_path, ["README.md"]) is None
    assert roadmap.find(tmp_path, ["roadmap.md"]) is None
    (tmp_path / "secret").write_text("# Goal\n", encoding="utf-8")
    (tmp_path / "roadmap.md").symlink_to(tmp_path / "secret")
    assert roadmap.find(tmp_path, ["roadmap.md"]) is None
