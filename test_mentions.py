"""What is left of a task, and which merged pull requests mention it."""

import json
import subprocess

import pytest

import github_issues
import hosts
import inventory
import mentions
from server import MeridianState

LAMP = {"id": "lamp", "repo": "Keeper/lamp"}
PIER = {"id": "pier", "repo": "keeper/pier"}


def pull(number, state="MERGED", repo="Keeper/lamp", **fields):
    return {
        "source": {
            "number": number,
            "title": f"Change {number}",
            "state": state,
            "mergedAt": f"2026-03-{number:02}T10:00:00Z" if state == "MERGED" else None,
            "repository": {"nameWithOwner": repo},
            **fields,
        }
    }


def issue(number, *events, older=False, **fields):
    timeline = {"pageInfo": {"hasPreviousPage": older}, "nodes": list(events)}
    return {"number": number, "title": f"Task {number}", "timelineItems": timeline, **fields}


@pytest.fixture
def github(monkeypatch):
    """Answers both queries from one made-up set of issues."""

    class Fake:
        repos: dict = {}
        broken: set = set()
        down = False
        asked: list = []

        def run(self, query, variables):
            about = "CROSS_REFERENCED_EVENT" in query
            self.asked.append((about, query))
            if about and self.down:
                raise subprocess.TimeoutExpired("gh", 20)
            data, errors = {}, []
            for n in range(len(variables) // 2):
                repo = f"{variables[f'owner{n}']}/{variables[f'name{n}']}"
                data[f"repo{n}"] = {"issues": {"nodes": self.repos.get(repo, [])}}
                if about and repo in self.broken:
                    data[f"repo{n}"] = None
                    errors.append({"message": "Something broke", "path": [f"repo{n}"]})
            answer = {"data": data, **({"errors": errors} if errors else {})}
            return subprocess.CompletedProcess(["gh"], 0, json.dumps(answer), "")

    fake = Fake()
    fake.repos, fake.broken, fake.asked = {}, set(), []
    monkeypatch.setattr(github_issues, "_run_gh", fake.run)
    return fake


def work(*projects):
    return hosts.open_work(list(projects))


def test_a_task_names_the_merged_pull_requests_that_mention_it_newest_first(github):
    github.repos = {
        "Keeper/lamp": [
            issue(1, pull(3), pull(7), pull(3), pull(8, "OPEN"), pull(9, "CLOSED")),
            issue(2),
        ]
    }
    first, second = work(LAMP)["tasks"]
    assert first["merged"]["count"] == 2
    assert [(p["number"], p["title"], p["url"]) for p in first["merged"]["pulls"]] == [
        (7, "Change 7", "https://github.com/Keeper/lamp/pull/7"),
        (3, "Change 3", "https://github.com/Keeper/lamp/pull/3"),
    ]
    assert first["merged"]["at"].endswith("Z")
    # Read, and there were none. That is different from not being read.
    assert (second["merged"]["count"], second["merged"]["pulls"]) == (0, [])


def test_a_mention_counts_from_the_same_owner_only(github):
    github.repos = {
        "Keeper/lamp": [
            issue(1, pull(3, repo="stranger/fork"), pull(4, repo="keeper/pier"), {"source": {}}, {"source": None}, None)
        ]
    }
    [task] = work(LAMP)["tasks"]
    assert [(p["repo"], p["number"]) for p in task["merged"]["pulls"]] == [("keeper/pier", 4)]


def test_mentions_that_cannot_be_read_are_unknown_not_none(github):
    github.repos = {"Keeper/lamp": [issue(1, pull(3))], "keeper/pier": [issue(5, pull(6))]}
    github.broken = {"Keeper/lamp"}
    result = work(LAMP, PIER)
    lamp, pier = result["tasks"]
    assert "merged" not in lamp
    assert pier["merged"]["count"] == 1
    assert result["fetched"] == ["lamp", "pier"], "the issues themselves were read"
    github.down = True
    result = work(LAMP, PIER)
    assert not any("merged" in task for task in result["tasks"])


def test_nothing_is_asked_about_a_project_without_open_issues(github):
    github.repos = {"keeper/pier": [issue(5)]}
    work(LAMP, PIER)
    assert [about for about, _ in github.asked] == [False, True]
    assert "owner1" not in github.asked[1][1]
    assert "mutation" not in github.asked[1][1]


def test_many_projects_are_asked_about_in_parts(github):
    places = [{"id": f"p{n}", "repo": f"keeper/p{n}"} for n in range(mentions.REPOS_AT_ONCE * 2 + 1)]
    github.repos = {p["repo"]: [issue(1, pull(2))] for p in places}
    result = work(*places)
    assert sum(about for about, _ in github.asked) == 3
    assert {task["merged"]["count"] for task in result["tasks"]} == {1}


@pytest.fixture
def shelf(tmp_path):
    def scan(*_, **__):
        host = {"kind": "github", "name": "GitHub", "key": "github.com/keeper/lamp"}
        return {"projects": [{**LAMP, "host": host}], "tasks": []}

    return MeridianState(root=tmp_path, data=tmp_path / "data", scanner=scan)


def test_the_last_answer_about_merged_work_stands_when_the_next_one_fails(shelf, github):
    github.repos = {"Keeper/lamp": [issue(1, pull(3))]}
    [task] = shelf.refresh(["lamp"])["tasks"]
    before = task["merged"]
    github.down = True
    github.repos = {"Keeper/lamp": [issue(1, title="A better title"), issue(2)]}
    first, second = shelf.refresh(["lamp"])["tasks"]
    assert (first["title"], first["merged"]) == ("A better title", before)
    assert "merged" not in second
    github.down = False
    [first, _] = shelf.refresh(["lamp"])["tasks"]
    assert first["merged"]["count"] == 0


def test_a_partial_answer_adds_to_the_last_one_and_never_lowers_it(shelf, github):
    def read(*events, **fields):
        github.repos = {"Keeper/lamp": [issue(1, *events, **fields)]}
        [task] = shelf.refresh(["lamp"])["tasks"]
        merged = task.get("merged")
        return merged and (merged["count"], [p["number"] for p in merged["pulls"]])

    # The pull requests could all be among the mentions it couldn't see.
    assert read(pull(9, "OPEN"), older=True) is None
    assert read(pull(3), older=True) == (1, [3])
    assert read(pull(3), pull(4), pull(5)) == (3, [5, 4, 3])
    assert read(pull(9, "OPEN"), older=True) == (3, [5, 4, 3])
    assert read(pull(5), pull(7), older=True) == (4, [7, 5, 4, 3])
    assert read(pull(5), pull(7), older=True) == (4, [7, 5, 4, 3]), "nothing counts twice"
    assert read(*map(pull, range(3, 16)), older=True) == (13, [*range(15, 5, -1)])
    # It has counted some that it no longer names, and number 5 is one of them.
    assert read(pull(5), pull(16), older=True) == (14, [*range(16, 6, -1)])
    assert read(pull(5)) == (1, [5]), "a full answer replaces them all"
    # One it counted without naming can have merged at the same moment as one it names.
    same = [pull(n, mergedAt="2026-03-01T10:00:00Z") for n in range(1, 12)]
    count, named = read(*same)
    [unnamed] = {*range(1, 12)} - {*named}
    assert count == 11
    assert read(pull(unnamed, mergedAt="2026-03-01T10:00:00Z"), older=True)[0] == 11


@pytest.mark.parametrize(
    "heading",
    ["What’s left", "What's still left to do", "What remains on the pier", "Remaining work", "Remaining Scope",
     "Next step", "Next deliverable", "Still to do"],
)
def test_a_heading_that_says_what_is_left_is_read(heading):
    body = f"## Done when\n- It rings\n\n## {heading}\n- Hear it from the pier\n  at night\n- Oil it\n\n## Notes\n- No"
    assert inventory.remaining(body) == ["Hear it from the pier at night", "Oil it"]


@pytest.mark.parametrize(
    "body",
    [
        "## Done when\n- It rings\n- It is loud",
        "## Done when\n- [ ] It rings\n- [ ] It is loud",
        "## Remaining risks\n- Rust",
        "## Remaining core steps ✅ COMPLETE\n- It rings",
        "## What the storm left behind\n- Sand",
        "## Remaining work\nNone.",
        "## What's left\nNothing left!",
        "## Remaining work\n- [x] It rings",
        "```\n## Remaining work\n- an example\n```",
        "Just words about what's left.",
        "",
        None,
    ],
)
def test_a_finish_line_or_an_empty_section_never_counts_as_what_is_left(body):
    assert inventory.remaining(body) == []


@pytest.mark.parametrize(
    ("body", "left"),
    [
        # What already works is not what is left. The next paragraph asks for it.
        (
            "## What remains on the pier\nThe [lamp](https://example.com/lamp) is checked at minute 17.\n\n"
            "Record who hears the bell and how to stop it. A lit lamp doesn’t show that.",
            ["Record who hears the bell and how to stop it. A lit lamp doesn’t show that."],
        ),
        # Nothing asks for anything, so say where to read it.
        ("## Next deliverable ##\n#185 adds two examples.\n\nThe keeper must name the bell.", ["See “Next deliverable”"]),
        ("## **What’s left** in the [tower](https://example.com)\nThe comparison is still open.", ["See “What’s left in the tower”"]),
        ("## Remaining work\nTest coverage is at 90%.", ["See “Remaining work”"]),
        ("## Remaining work\nTest the bell in fog.", ["Test the bell in fog."]),
        # A list says more than a later paragraph.
        ("## Remaining scope\n- Cast the bell\n- Hang it\n\n## Next step\nQueued until spring.", ["Cast the bell", "Hang it"]),
        ("## Remaining scope\n- Cast the bell\n\n## What’s left\n- Hang it", ["Hang it"]),
        ("## What’s left\nNothing.", []),
        # The newest section that answers wins, even if the answer is nothing.
        ("## Remaining work\n- [ ] Cast the bell\n\n## What’s left\n- [x] Cast the bell", []),
        ("## Remaining work\n- Cast the bell\n\n## What’s left\nNothing.", []),
        ("## Remaining work\nCast the bell.\n\n## What’s left\n- None", []),
        ("## Steps\n- [x] Draw it\n- [ ] Cast it\n\n## What’s left\nNothing.", []),
        ("## Remaining work\n- Cast the bell\n\n## What’s left\n", ["Cast the bell"]),
        ("## Remaining work\n- [x] Cast the bell\n\n## Next step\nTest the bell in fog.", ["Test the bell in fog."]),
        ("## What’s left\n\n", []),
    ],
)  # fmt: skip
def test_a_paragraph_counts_only_if_it_asks_for_something(body, left):
    assert inventory.remaining(body) == left



def test_a_long_list_is_kept_whole():
    # A shorter one would look finished once every item on it was ticked.
    items = [f"Part {n}" for n in range(30)]
    boxes = "".join(f"- [ ] {item}\n" for item in items)
    assert inventory.remaining(f"## What's left\n{boxes}") == items
    assert inventory.remaining(f"## Steps\n- [x] Draw it\n{boxes}") == items
    assert [c["text"] for c in inventory.finish_line(f"## Done when\n{boxes}")] == items


def test_ticks_and_later_sections_say_what_is_left():
    read = inventory.remaining
    assert read("## What's left\n- [x] Old\n- [ ] New") == ["New"]
    assert read("## Next step\nAsk the keeper\nabout the bell.") == ["Ask the keeper about the bell."]
    assert read("## What's left\n- Oil it\n\n  before spring\n\nThanks, everyone.") == ["Oil it before spring"]
    assert read("## What's left\nFix the hinge.\n\nIt squeaks when it is cold.") == ["Fix the hinge."]
    assert read("## Remaining work\n- First\n## More\ntext\n## Remaining work\n- Second") == ["Second"]
    # Ticks outside the finish line show progress. Ticks on it already do.
    body = "## Done when\n- It rings\n\n## Steps\n- [x] Buy a bell\n- [ ] Hang it"
    assert read(body, inventory.finish_line(body)) == ["Hang it"]
    body = "## Acceptance\n- [x] It rings\n- [ ] It is loud"
    assert read(body, inventory.finish_line(body)) == []


def test_a_ticket_file_keeps_its_plain_finish_line_and_what_is_left(tmp_path):
    board = tmp_path / "lamp" / ".scratch" / "bell" / "issues"
    board.mkdir(parents=True)
    (tmp_path / "lamp" / ".git").mkdir()
    (board / "01-ring.md").write_text(
        "# 01 — Ring the bell\n\nStatus: ready-for-agent\n\n## Done when\n\n- It rings\n- It is loud\n\n## What's left\n\n- Hear it from the pier\n",
        encoding="utf-8",
    )
    (board / "02-oil.md").write_text(
        "# 02 — Oil the hinge\n\nStatus: ready-for-agent\n\n- [x] Buy oil\n- [ ] Use it\n\n## Done when\n\n- It is quiet\n",
        encoding="utf-8",
    )
    ring, oil = inventory.scan(tmp_path)["tasks"]
    assert [c["text"] for c in ring["checklist"]] == ["It rings", "It is loud"]
    assert not any(c["done"] for c in ring["checklist"])
    assert ring["remaining"] == ["Hear it from the pier"]
    assert "merged" not in ring, "nothing links a ticket file to a pull request"
    # A ticket's own boxes are matched by their text when it merges, so they win.
    assert [c["text"] for c in oil["checklist"]] == ["Buy oil", "Use it"]
