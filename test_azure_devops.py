"""Azure DevOps, read through a stand-in ``az`` with made-up answers.

The stand-in is a real program on the PATH, a batch file on Windows and a shell
script elsewhere, so these also check how each system starts it.
"""

from __future__ import annotations

import datetime as dt
import http.client
import json
import os
import shlex
import subprocess
import sys
import threading
from pathlib import Path

import pytest

import azure_cli
import azure_pulls
import hosts
import reviews
import server
from activity import Watch, stamp
from identity import HostError, identify
from server import MeridianState

ORG = "dev.azure.com/fjord"
KEY = f"{ORG}/tide%20pool/quay"
AREA = "11111111-1111-4111-8111-111111111111"
REPO = "22222222-2222-4222-8222-222222222222"
ME = "33333333-3333-4333-8333-333333333333"
MATE = "44444444-4444-4444-8444-444444444444"
ROOT = f"fjord/{AREA}/_apis/git/repositories/{REPO}"
PULLS = f"{ROOT}/pullrequests"
SHARED = f"fjord/{AREA}/_apis/git/pullrequests"  # Every repository in the project.
SINCE = "2026-03-09T00:00:00Z"
QUAY = {"id": "quay", "repo": "", "host": {"kind": "azure", "key": KEY}}
TICKET = ".scratch/tides/issues/01-moor.md"

FAKE = """
import json, os, sys, uuid
from pathlib import Path
home = Path(__file__).parent
args = sys.argv[1:]
(home / "asked" / (uuid.uuid4().hex + ".json")).write_text(json.dumps(args), encoding="utf-8")
replies = json.loads((home / "replies.json").read_text(encoding="utf-8"))
if args[0] == "rest":
    where = args[args.index("--url") + 1].removeprefix("https://dev.azure.com/")
    skip = next((a[6:] for a in args if a.startswith("$skip=")), "0")
    reply = replies.get(where + "+" + skip)
    if reply is None:
        reply = replies.get(where)
        if skip != "0" and reply and "value" in reply:
            reply = {"value": []}  # Nothing lies past the last page.
else:
    reply = replies.get(" ".join(args[:2]))
if reply is None:
    reply = {"fail": 'ERROR: Not Found({"message": "TF401180"})'}
if "fail" in reply:
    sys.stderr.write(reply["fail"])
    sys.exit(1)
sys.stdout.buffer.write(reply["raw"].encode() if "raw" in reply else json.dumps(reply, ensure_ascii=False).encode())
"""


def person(who: str) -> dict:
    return {"id": who, "uniqueName": who[:1] + "@example.com"}


def pull(number: int, author: str = ME, closer: str | None = MATE, **more) -> dict:
    return {
        "pullRequestId": number,
        "status": "completed",
        "title": f"Moor the ferry {number}",
        "createdBy": person(author),
        # Azure DevOps writes seven digits after the second.
        "closedDate": "2026-03-09T10:00:00.1234567Z",
        **({"closedBy": person(closer)} if closer else {}),
        **more,
    }


class Az:
    def __init__(self, home: Path) -> None:
        self.home = home
        self.replies = {
            "account show": {"user": {"name": "me@example.com", "type": "user"}},
            "fjord/_apis/connectionData": {"authenticatedUser": {"id": ME}},
            "fjord/_apis/git/repositories": {
                "value": [
                    {"id": REPO, "name": "Quay", "project": {"id": AREA, "name": "Tide Pool"}}
                ]
            },
            PULLS: {"value": []},
        }

    def says(self, **replies) -> None:
        self.replies.update(replies)

    def write(self) -> None:
        (self.home / "replies.json").write_text(json.dumps(self.replies), encoding="utf-8")

    def merged(self, projects=(QUAY,), since=SINCE) -> dict:
        self.write()
        return hosts.AzureDevOps().merged(list(projects), since)

    def asked(self) -> list[list[str]]:
        return [
            json.loads(p.read_text(encoding="utf-8"))
            for p in (self.home / "asked").iterdir()
        ]


@pytest.fixture
def az(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Az:
    home = tmp_path / "Azure tools"
    (home / "asked").mkdir(parents=True)
    script = home / "fake.py"
    script.write_text(FAKE, encoding="utf-8")
    if os.name == "nt":
        (home / "az.cmd").write_text(f'@"{sys.executable}" "{script}" %*\n', encoding="utf-8")
    else:
        tool = home / "az"
        tool.write_text(
            f'#!/bin/sh\nexec {shlex.quote(sys.executable)} {shlex.quote(str(script))} "$@"\n',
            encoding="utf-8",
        )
        tool.chmod(0o755)
    monkeypatch.setenv("PATH", str(home), prepend=os.pathsep)
    return Az(home)


def test_counts_what_the_player_wrote_or_completed_and_nothing_else(az: Az) -> None:
    az.says(
        **{
            PULLS: {
                "value": [
                    pull(1, title="Déjà vu & 100%"),
                    pull(2, MATE, ME),
                    pull(3, MATE, MATE),
                    pull(4, status="abandoned"),
                    pull(5, closedDate="2026-03-08T23:59:59.9Z"),
                ]
            }
        }
    )
    result = az.merged()
    assert result["viewer"] == "me@example.com" and not result["errors"]
    found = {e["number"]: e for e in result["events"]}
    assert set(found) == {1, 2}
    assert found[1] == {
        "kind": "pr",
        "project": "quay",
        "repo": KEY,
        "number": 1,
        "title": "Déjà vu & 100%",
        "url": "https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/1",
        "at": "2026-03-09T10:00:00Z",
        "personal": True,
    }
    assert result["teammates"] == [
        {
            "kind": "pr",
            "project": "quay",
            "repo": KEY,
            "number": 3,
            "title": "Moor the ferry 3",
            "url": "https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/3",
            "at": "2026-03-09T10:00:00Z",
            "personal": False,
        }
    ]
    for mate in result["teammates"]:
        assert "author" not in mate and "createdBy" not in mate and "closedBy" not in mate


def test_only_reads_and_never_puts_a_chosen_name_on_the_command_line(az: Az) -> None:
    az.says(**{PULLS: {"value": [pull(1)]}})
    az.merged()
    assert len(az.asked()) == 6  # PR list takes two (page + empty) plus work item types.
    for args in az.asked():
        if args[:2] == ["account", "show"]:
            continue
        assert args[:4] == ["rest", "--method", "get", "--url"]
        assert args[4].startswith("https://dev.azure.com/fjord/")
        assert "--body" not in args
        assert "tide" not in " ".join(args).lower()
        assert "quay" not in " ".join(args).lower()
    query = next(a for a in az.asked() if a[4:5] == [f"https://dev.azure.com/{PULLS}"])
    assert {
        "searchCriteria.status=completed",
        "searchCriteria.queryTimeRangeType=closed",
        f"searchCriteria.minTime={SINCE}",
    } <= set(query)


def test_asks_a_pull_request_who_completed_it_when_the_list_does_not_say(az: Az) -> None:
    az.says(
        **{
            PULLS: {"value": [pull(1, closer=None), pull(2, MATE, None), pull(3, MATE, None)]},
            f"{PULLS}/2": pull(2, MATE, ME),
            f"{PULLS}/3": pull(3, MATE, None),
        }
    )
    result = az.merged()
    # The player's own needs no more proof. One nobody can vouch for isn't
    # paid, and the window stays open for it.
    assert {e["number"] for e in result["events"]} == {1, 2}
    assert result["errors"] == [
        "quay: Azure DevOps did not say who completed pull request 3. Meridian will try again."
    ]


def test_reads_every_page(az: Az) -> None:
    az.says(
        **{
            f"{PULLS}+0": {"value": [pull(n) for n in range(1, 101)]},
            f"{PULLS}+100": {"value": [pull(100), pull(101)]},
        }
    )
    result = az.merged()
    assert len(result["events"]) == 101 and not result["errors"]


def test_a_short_page_is_not_the_end_of_a_list(az: Az) -> None:
    """Azure DevOps can send 99 when asked for 100, with hundreds more behind."""
    others = also(az, "cove")
    az.says(
        **{
            f"{SHARED}+{page * 100}": {
                "value": [in_repo(REPO, pull(page * 100 + n)) for n in range(1, 100)]
            }
            for page in range(10)
        }
    )
    result = az.merged([QUAY, *others])
    assert len(result["events"]) == 990 and not result["errors"]
    assert lists(az) == [SHARED] * 11


NOBODY = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
HINT = "\nInteractive authentication is needed. Please run:\naz logout\naz login"


@pytest.mark.parametrize(
    ("where", "detail", "words"),
    [
        ("account show", "ERROR: Please run 'az login' to setup account.", "Run az login"),
        ("fjord/_apis/connectionData", "ERROR: AADSTS700082: The refresh token has expired" + HINT, "Run az login"),
        ("fjord/_apis/connectionData", f"ERROR: Unauthorized(TF400813: The user '{NOBODY}' is not authorized)" + HINT, "Run az login"),
        ("fjord/_apis/connectionData", "ERROR: HTTPSConnectionPool(host='x'): Max retries exceeded", "can’t be reached"),
    ],
)
def test_says_plainly_why_nothing_can_be_read(az: Az, where: str, detail: str, words: str) -> None:
    az.says(**{where: {"fail": detail}})
    with pytest.raises(HostError, match=words) as problem:
        az.merged()
    assert "TF400813" not in str(problem.value) and "AADSTS" not in str(problem.value)


def test_says_when_the_tool_is_missing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("PATH", str(tmp_path))
    monkeypatch.chdir(tmp_path)
    with pytest.raises(HostError, match="not installed"):
        hosts.AzureDevOps().merged([QUAY], SINCE)


def test_a_refusal_names_the_place_and_leaves_the_rest_readable(az: Az) -> None:
    reef = {"id": "reef", "host": {"kind": "azure", "key": "dev.azure.com/atoll/reef/reef"}}
    cove = {"id": "cove", "host": {"kind": "azure", "key": f"{ORG}/tide%20pool/cove"}}
    az.says(
        **{
            PULLS: {"value": [pull(1)]},
            "atoll/_apis/connectionData": {
                "fail": f"ERROR: Unauthorized(TF400813: The user '{ME}' is not authorized)" + HINT
            },
        }
    )
    result = az.merged([QUAY, reef, cove])
    assert [e["project"] for e in result["events"]] == ["quay"]
    denied, unlisted = sorted(result["errors"])
    assert "can’t open the atoll organization" in denied
    assert unlisted.startswith("cove isn’t among the repositories me@example.com can open")


@pytest.mark.parametrize("answer", [{"raw": "<html>"}, {"raw": "[]"}, {"count": 0}, {"value": None}])
def test_an_answer_that_makes_no_sense_is_a_problem_and_not_a_quiet_day(az: Az, answer: dict) -> None:
    az.says(**{PULLS: answer})
    result = az.merged()
    assert result["events"] == [] and len(result["errors"]) == 1


def test_refuses_an_address_it_did_not_build() -> None:
    for org, path in [("fjord/..", "_apis"), ("fjord&calc", "_apis"), ("fjord", "a b"), ("fjord", "../x")]:
        with pytest.raises(HostError):
            azure_cli.get(org, path)


def realm(tmp_path: Path) -> MeridianState:
    task = {"id": "local:quay/tides/01", "source": "local", "project": "quay", "ref": TICKET, "title": "Moor the ferry"}
    return MeridianState(
        data=tmp_path / "data",
        scanner=lambda _: {"projects": [QUAY], "tasks": [task]},
    )


def test_the_watch_resumes_after_a_restart_and_keeps_each_pull_request_once(az: Az, tmp_path: Path) -> None:
    state = realm(tmp_path)
    # Leave the watch's own first window, which starts a day ago.
    recent = {"closedDate": "2999-01-01T00:00:00.1234567Z"}
    az.says(**{PULLS: {"value": [pull(1, **recent)]}, f"{ROOT}/pullRequests/1/iterations": {"value": [{"id": 1}]},
               f"{ROOT}/pullRequests/1/iterations/1/changes": {"changeEntries": []}})
    az.write()
    watch = Watch(state)
    watch.check()
    assert not watch.status()["errors"]
    began = watch.data["accounts"]["azure"]["since"]

    # Offline: nothing is lost, the place is kept and the reason is given.
    az.says(**{"account show": {"fail": "Max retries exceeded"}})
    az.write()
    watch = Watch(state)
    watch.check()
    status = watch.status()
    assert len(status["events"]) == 1
    assert status["accounts"]["azure"]["since"] == began
    assert status["hosts"][0]["problems"] == ["Azure DevOps can’t be reached. Check your connection."]

    az.says(**{"account show": {"user": {"name": "me@example.com"}}, PULLS: {"value": [pull(1, **recent), pull(2, **recent)]},
               f"{ROOT}/pullRequests/2/iterations": {"value": [{"id": 1}]},
               f"{ROOT}/pullRequests/2/iterations/1/changes": {"changeEntries": []}})
    az.write()
    watch.check()
    assert not watch.status()["errors"]
    assert sorted(e["number"] for e in Watch(state).status()["events"]) == [1, 2]

    # Someone else's sign-in never adds to this journal.
    az.says(**{"account show": {"user": {"name": "other@example.com"}}, PULLS: {"value": [pull(3, **recent)]}})
    az.write()
    watch.check()
    assert "Sign in as me@example.com" in watch.status()["errors"][0]
    assert len(watch.status()["events"]) == 2


def test_a_pull_request_finishes_the_ticket_it_changed(az: Az) -> None:
    changes = f"{ROOT}/pullRequests/7/iterations/2/changes"
    az.says(
        **{
            f"{ROOT}/pullRequests/7/iterations": {"value": [{"id": 1}, {"id": 2}]},
            f"{changes}+0": {"changeEntries": [{"item": {"path": "/src/quay.py"}}], "nextSkip": 1},
            f"{changes}+1": {"changeEntries": [{"item": {"path": "/" + TICKET}}], "nextSkip": 0},
            f"{ROOT}/items": {"content": "# Moor the ferry\n\n- [x] Tie the líne\n"},
        }
    )
    az.write()
    task = {"id": "t", "source": "local", "project": "quay", "ref": TICKET, "title": "Moor the ferry"}
    event = {"kind": "pr", "personal": True, "project": "quay", "repo": KEY, "number": 7, "at": "2026-03-09T10:00:00Z"}
    read = lambda: hosts.AzureDevOps().finished_tickets([QUAY], [task], [event])  # noqa: E731
    assert read() == (
        [
            {
                "id": "t",
                "project": "quay",
                "repo": KEY,
                "ref": TICKET,
                "pr": 7,
                "at": "2026-03-09T10:00:00Z",
                "checklist": [{"text": "Tie the líne", "done": True}],
                "done": True,
            }
        ],
        [],
    )

    # A ticket that has gone is no evidence. One that can't be read is retried.
    del az.replies[f"{ROOT}/items"]
    az.write()
    assert read() == ([], [])
    az.says(**{f"{changes}+1": {"fail": "ERROR: Forbidden(no)"}})
    az.write()
    found, errors = read()
    assert not found and "isn’t allowed to read this" in errors[0]


def test_losing_the_connection_midway_keeps_the_work_already_found(az: Az, tmp_path: Path) -> None:
    az.says(
        **{
            PULLS: {"value": [pull(1, closedDate="2999-01-01T00:00:00Z")]},
            f"{ROOT}/pullRequests/1/iterations": {"fail": "Max retries exceeded"},
        }
    )
    az.write()
    watch = Watch(realm(tmp_path))
    watch.check()
    status = watch.status()
    assert [e["number"] for e in status["events"]] == [1]
    assert status["errors"] == ["Azure DevOps can’t be reached. Check your connection."]
    assert not status["accounts"]["azure"]["inspected"]


def also(az: Az, *names: str) -> list[dict]:
    """More repositories beside the quay, each with nothing completed."""
    az.replies.setdefault(SHARED, {"value": []})
    projects = []
    for name in names:
        rows = az.replies["fjord/_apis/git/repositories"]["value"]
        repo = f"{len(rows):08d}-2222-4222-8222-222222222222"
        az.replies["fjord/_apis/git/repositories"] = {
            "value": [*rows, {"id": repo, "name": name, "project": {"id": AREA, "name": "Tide Pool"}}]
        }
        az.replies[pulls_of(repo)] = {"value": []}
        projects.append(place(name))
    return projects


def pulls_of(repo: str) -> str:
    return f"fjord/{AREA}/_apis/git/repositories/{repo}/pullrequests"


def place(name: str) -> dict:
    return {"id": name, "repo": "", "host": {"kind": "azure", "key": f"{ORG}/tide%20pool/{name}"}}


def in_repo(repo: str, row: dict) -> dict:
    return {**row, "repository": {"id": repo}}


def lists(az: Az) -> list[str]:
    urls = [a[4] for a in az.asked() if a[0] == "rest"]
    return [u.removeprefix("https://dev.azure.com/") for u in urls if u.endswith("/pullrequests")]


def ago(**span) -> str:
    return stamp(dt.datetime.now(dt.UTC) - dt.timedelta(**span))


def test_a_repository_that_cannot_be_read_keeps_its_own_place(az: Az, tmp_path: Path) -> None:
    cove = place("cove")
    state = MeridianState(data=tmp_path / "data", scanner=lambda _: {"projects": [QUAY, cove], "tasks": []})
    az.write()
    watch = Watch(state)
    began = watch.fresh["since"]
    watch.check()
    account = watch.data["accounts"]["azure"]
    # The rest move on. Only the one that's missing stays where it was.
    assert account["since"] > began
    assert account["held"] == {cove["host"]["key"]: began}
    assert "cove isn’t among" in watch.status()["errors"][0]

    # It stays there while the others keep moving, across a restart.
    watch = Watch(state)
    watch.check()
    assert watch.data["accounts"]["azure"]["held"] == {cove["host"]["key"]: began}

    # When access returns, what merged in the meantime is still found.
    also(az, "cove")
    missed = stamp(dt.datetime.fromisoformat(began) + dt.timedelta(hours=1))
    az.says(**{pulls_of("00000001-2222-4222-8222-222222222222"): {"value": [pull(9, closedDate=missed)]}})
    az.write()
    watch.check()
    assert not watch.status()["errors"]
    assert [e["number"] for e in watch.status()["events"]] == [9]
    assert watch.data["accounts"]["azure"]["held"] == {}


def test_a_journal_from_before_places_were_kept_is_read_from_where_it_got_to(az: Az, tmp_path: Path) -> None:
    az.says(**{PULLS: {"value": [pull(1, closedDate=ago(days=3))]}})
    az.write()
    old = {"viewer": "me@example.com", "checked": ago(days=4), "since": ago(days=4)}
    (tmp_path / "data").mkdir()
    (tmp_path / "data" / "activity.json").write_text(
        json.dumps({"events": [], "tickets": [], "viewer": "", "checked": None, "since": ago(days=1),
                    "paused": False, "accounts": {"azure": old}}),
        encoding="utf-8",
    )
    watch = Watch(MeridianState(data=tmp_path / "data", scanner=lambda _: {"projects": [QUAY], "tasks": []}))
    watch.check()
    assert not watch.damaged and not watch.status()["errors"]
    assert [e["number"] for e in watch.status()["events"]] == [1]


def test_one_outage_is_said_once_and_keeps_what_was_found(az: Az) -> None:
    az.says(**{PULLS: {"value": [pull(1)]}})
    others = also(az, *(f"cove-{n}" for n in range(20)))
    for reply in list(az.replies):
        if reply.endswith("/pullrequests") and reply != PULLS:
            az.replies[reply] = {"fail": "Max retries exceeded"}
    az.says(**{SHARED: {"fail": "ERROR: Forbidden(no)"}})  # So each is asked for its own.
    result = az.merged([QUAY, *others])
    assert result["errors"] == ["Azure DevOps can’t be reached. Check your connection."]
    assert [e["number"] for e in result["events"]] == [1]
    assert result["unread"] == sorted(p["host"]["key"] for p in others)
    # Once one finds the way shut, the rest don't try.
    assert len(lists(az)) < 10


def test_the_same_trouble_in_many_places_is_one_line(az: Az) -> None:
    others = also(az, "cove", "reef", "sound", "shoal")
    for reply in list(az.replies):
        if reply.endswith("/pullrequests"):
            az.replies[reply] = {"fail": "ERROR: Internal Server Error"}
    result = az.merged([QUAY, *others])
    assert result["errors"] == ["quay, cove and 3 more: Azure DevOps did not answer. Meridian will try again."]
    assert len(result["unread"]) == 5

    gone = [place("atoll"), place("bight")]
    assert az.merged(gone)["errors"] == [
        "atoll and bight aren’t among the repositories me@example.com can open on Azure DevOps. "
        "Check their addresses and your access."
    ]


def test_repositories_in_one_project_share_a_list(az: Az) -> None:
    """Each request starts the tool, so ninety repositories can't cost ninety."""
    others = also(az, *(f"cove-{n}" for n in range(20)))
    cove = "00000001-2222-4222-8222-222222222222"
    stranger = "99999999-2222-4222-8222-222222222222"
    az.says(
        **{
            SHARED: {
                "value": [
                    in_repo(REPO, pull(1, closer=None)),
                    in_repo(cove, pull(2, MATE, None)),
                    in_repo(cove, pull(3, MATE, None)),
                    in_repo(stranger, pull(4)),
                    in_repo(stranger, pull(5, MATE, None)),
                ]
            },
            f"{pulls_of(cove)}/2": pull(2, MATE, ME),
            f"{pulls_of(cove)}/3": pull(3, MATE, MATE),
        }
    )
    result = az.merged([QUAY, *others])
    assert not result["errors"] and not result["unread"]
    assert {(e["project"], e["number"]) for e in result["events"]} == {("quay", 1), ("cove-0", 2)}
    assert {(e["project"], e["number"]) for e in result["teammates"]} == {("cove-0", 3)}
    assert lists(az) == [SHARED] * 2  # Its page, then the empty one.
    # Nothing is asked about a repository the player doesn't follow.
    assert not any(stranger in " ".join(a) for a in az.asked())


@pytest.mark.parametrize("why", ["long", "refused"])
def test_a_shared_list_that_will_not_do_is_read_apart(az: Az, why: str) -> None:
    others = also(az, "cove")
    full = {"value": [in_repo(REPO, pull(n)) for n in range(1, 101)]}
    endless = {f"{SHARED}+{page * 100}": full for page in range(11)}
    az.says(
        **(endless if why == "long" else {SHARED: {"fail": "ERROR: Forbidden(no)"}}),
        **{
            PULLS: {"value": [pull(1)]},
            pulls_of("00000001-2222-4222-8222-222222222222"): {"value": [pull(2)]},
        }
    )
    result = az.merged([QUAY, *others])
    assert not result["errors"] and not result["unread"]
    assert {e["number"] for e in result["events"]} == {1, 2}


def test_a_shared_list_that_does_not_say_where_holds_every_place(az: Az) -> None:
    others = also(az, "cove")
    az.says(**{SHARED: {"value": [pull(1), in_repo(REPO, pull(2))]}})
    result = az.merged([QUAY, *others])
    assert [e["number"] for e in result["events"]] == [2]
    assert len(result["unread"]) == 2 and len(result["errors"]) == 1


def test_one_unanswered_pull_request_holds_only_its_own_repository(az: Az) -> None:
    others = also(az, "cove")
    cove = "00000001-2222-4222-8222-222222222222"
    az.says(
        **{
            SHARED: {"value": [in_repo(REPO, pull(1)), in_repo(cove, pull(2, MATE, None)), in_repo(cove, pull(3))]},
            f"{pulls_of(cove)}/2": {"fail": "ERROR: Internal Server Error"},
        }
    )
    result = az.merged([QUAY, *others])
    assert {e["number"] for e in result["events"]} == {1, 3}
    assert result["unread"] == [others[0]["host"]["key"]]


@pytest.mark.parametrize("shut", ["organization", "repository"])
def test_an_account_that_opens_nothing_does_not_take_the_journal(az: Az, tmp_path: Path, shut: str) -> None:
    listing = az.replies["fjord/_apis/git/repositories"]
    az.says(**{"account show": {"user": {"name": "other@example.com"}}})
    if shut == "organization":
        az.says(**{"fjord/_apis/connectionData": {"fail": "ERROR: Forbidden(no)"}})
    else:
        az.says(**{"fjord/_apis/git/repositories": {"value": []}})
    az.write()
    watch = Watch(MeridianState(data=tmp_path / "data", scanner=lambda _: {"projects": [QUAY], "tasks": []}))
    watch.check()
    assert watch.status()["errors"] and not watch.data["accounts"]["azure"]["viewer"]

    # The right account then finds everything since the first check.
    az.says(
        **{
            "account show": {"user": {"name": "me@example.com"}},
            "fjord/_apis/connectionData": {"authenticatedUser": {"id": ME}},
            "fjord/_apis/git/repositories": listing,
            PULLS: {"value": [pull(1, closedDate=ago(hours=20))]},
        }
    )
    az.write()
    watch.check()
    assert [e["number"] for e in watch.status()["events"]] == [1]
    assert watch.data["accounts"]["azure"]["viewer"] == "me@example.com"


@pytest.mark.parametrize("shut", ["connectionData", "git/repositories"])
@pytest.mark.parametrize("first", ["quay", "reef"])
def test_one_organization_out_of_reach_leaves_the_others_readable(az: Az, tmp_path: Path, shut: str, first: str) -> None:
    reef = {"id": "reef", "repo": "", "host": {"kind": "azure", "key": "dev.azure.com/atoll/reef/reef"}}
    az.says(
        **{
            PULLS: {"value": [pull(1, closedDate=ago(hours=1))]},
            "atoll/_apis/connectionData": {"authenticatedUser": {"id": ME}},
            f"atoll/_apis/{shut}": {"fail": "ERROR: AADSTS50078: The sign-in has expired" + HINT},
        }
    )
    az.write()
    projects = [QUAY, reef] if first == "quay" else [reef, QUAY]
    watch = Watch(MeridianState(data=tmp_path / "data", scanner=lambda _: {"projects": projects, "tasks": []}))
    began = watch.fresh["since"]
    watch.check()
    status = watch.status()
    assert [e["number"] for e in status["events"]] == [1]
    assert any(e.startswith("atoll: ") and "Run az login" in e for e in status["errors"])
    assert status["accounts"]["azure"]["held"] == {reef["host"]["key"]: began}


def test_one_organization_out_of_reach_leaves_the_others_tickets_readable(az: Az) -> None:
    reef = {"id": "reef", "repo": "", "host": {"kind": "azure", "key": "dev.azure.com/atoll/reef/reef"}}
    az.says(
        **{
            "atoll/_apis/git/repositories": {"fail": "Max retries exceeded"},
            f"{ROOT}/pullRequests/7/iterations": {"value": [{"id": 1}]},
            f"{ROOT}/pullRequests/7/iterations/1/changes": {"changeEntries": [{"item": {"path": "/" + TICKET}}]},
            f"{ROOT}/items": {"content": "# Moor the ferry\n\n- [x] Tie the line\n"},
        }
    )
    az.write()
    tasks, events = [], []
    for project in (reef, QUAY):
        tasks.append({"id": project["id"], "source": "local", "project": project["id"], "ref": TICKET, "title": "Moor the ferry"})
        events.append({"kind": "pr", "personal": True, "project": project["id"], "repo": project["host"]["key"],
                       "number": 7, "at": "2026-03-09T10:00:00Z"})
    found, errors = hosts.AzureDevOps().finished_tickets([reef, QUAY], tasks, events)
    assert [(t["id"], t["done"]) for t in found] == [("quay", True)]
    # It's still reported, so the watch looks again.
    assert errors == ["Azure DevOps can’t be reached. Check your connection."]


@pytest.mark.parametrize(
    ("url", "name"),
    [
        ("https://code.fjord.example/tfs/DefaultCollection/Tide/_git/quay", "Azure DevOps Server"),
        ("https://code.fjord.example/team/quay.git", "code.fjord.example"),
        ("https://code.fjord.example/_git/quay", "Azure DevOps Server"),
        ("https://dev.azure.com/a/b/c/d/_git/quay", "dev.azure.com"),
        ("https://dev.azure.com/Fjord/Tide%20Pool/_git/Quay", "Azure DevOps"),
    ],
)
def test_recognizes_a_companys_own_server(url: str, name: str) -> None:
    assert identify(url).public()["name"] == name


# ----------------------------------------------------------- review desk PRs

PR_URL = "https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/7"
POLICIES_URL = f"fjord/{AREA}/_apis/policy/evaluations"


def policy(
    status: str,
    name: str = "CI-Build-Validation",
    *,
    kind: str = "Build",
    build_id: int | None = None,
    settings: dict | None = None,
    context: dict | None = None,
    enabled: bool = True,
    deleted: bool = False,
) -> dict:
    cfg_settings = {"displayName": name, **(settings or {})}
    ctx = {**({"buildId": build_id} if build_id is not None else {}), **(context or {})}
    return {
        "status": status,
        "configuration": {
            "isEnabled": enabled,
            "isDeleted": deleted,
            "type": {"displayName": kind},
            "settings": cfg_settings,
        },
        "context": ctx,
    }


def pr_status(
    state: str,
    name: str = "lint",
    *,
    genre: str = "ci",
    target_url: str = "",
    iteration_id: int | None = None,
    row_id: int = 1,
    updated: str = "2026-03-09T10:00:00Z",
) -> dict:
    return {
        "id": row_id,
        **({"iterationId": iteration_id} if iteration_id is not None else {}),
        "state": state,
        "updatedDate": updated,
        "targetUrl": target_url,
        "context": {"genre": genre, "name": name},
    }


def change_entry(
    path: str,
    change_type: str = "edit",
    *,
    was: str = "",
    is_folder: bool = False,
    git_type: str = "blob",
) -> dict:
    entry: dict = {
        "changeType": change_type,
        "item": {
            "path": "/" + path.lstrip("/"),
            "gitObjectType": "tree" if is_folder else git_type,
            **({"isFolder": True} if is_folder else {}),
        },
    }
    if was:
        entry["sourceServerItem"] = "/" + was.lstrip("/")
    return entry


def _git(path: Path, *args: str) -> str:
    env = {
        **os.environ,
        "GIT_CONFIG_GLOBAL": os.devnull,
        "GIT_CONFIG_SYSTEM": os.devnull,
        "GIT_AUTHOR_NAME": "Someone",
        "GIT_AUTHOR_EMAIL": "a@example.com",
        "GIT_COMMITTER_NAME": "Someone",
        "GIT_COMMITTER_EMAIL": "a@example.com",
    }
    return subprocess.run(
        ["git", "-C", str(path), *args],
        check=True,
        capture_output=True,
        env=env,
        encoding="utf-8",
    ).stdout


def _commit(path: Path, files: dict[str, str]) -> str:
    for rel, text in files.items():
        target = path / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(text, encoding="utf-8")
    _git(path, "add", "-A")
    _git(path, "commit", "-qm", "Change")
    return _git(path, "rev-parse", "HEAD").strip()


def test_parse_azure_pull_request_urls_accepts_cloud_and_legacy_and_rejects_unsafe() -> None:
    for url in (
        PR_URL,
        "https://dev.azure.com/Fjord/Tide%20Pool/_git/Quay/pullRequest/7",
        "https://fjord.visualstudio.com/Tide%20Pool/_git/Quay/pullrequest/7",
        "https://fjord.visualstudio.com/DefaultCollection/Tide%20Pool/_git/Quay/pullrequest/7",
    ):
        assert azure_pulls.parse_pull_url(url) == (KEY, 7), url
    assert azure_pulls.parse_pull_url("https://dev.azure.com/fjord/_git/Quay/pullrequest/3") == (
        "dev.azure.com/fjord/quay/quay",
        3,
    )
    for bad in (
        "http://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/7",
        "https://user@dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/7",
        "https://dev.azure.com:8443/fjord/tide%20pool/_git/quay/pullrequest/7",
        "https://dev.azure.com:bad/fjord/tide%20pool/_git/quay/pullrequest/7",
        "https://dev.azure.com:99999/fjord/tide%20pool/_git/quay/pullrequest/7",
        "https://dev.azure.com:/fjord/tide%20pool/_git/quay/pullrequest/7",
        "https://fjord.visualstudio.com:bad/tide%20pool/_git/quay/pullrequest/7",
        "https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/7?x=1",
        "https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/7#frag",
        "https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/0",
        "https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/7/../../x",
        "https://dev.azure.com.evil.example/fjord/p/_git/r/pullrequest/7",
        "https://a.b.visualstudio.com/p/_git/r/pullrequest/7",
        "https://dev.azure.com/fjord&calc/p/_git/r/pullrequest/7",
        "javascript:alert(1)",
    ):
        assert azure_pulls.parse_pull_url(bad) is None, bad
    for bad_link in (
        "https://dev.azure.com:bad/fjord/tide%20pool/_build/results?buildId=1",
        "https://dev.azure.com:99999/fjord/tide%20pool/_build/results?buildId=1",
        "https://dev.azure.com:/fjord/tide%20pool/_build/results?buildId=1",
        "https://fjord.visualstudio.com:bad/tide/_build/results?buildId=1",
        "https://evil.example/fjord",
        "javascript:alert(1)",
    ):
        assert azure_pulls.azure_url(bad_link) == "", bad_link


def test_azure_checks_match_github_states_words_and_deduplicate_retries_and_policies() -> None:
    # Build policy + matching build status URL deduplicates; status policy inherits safe targetUrl.
    build_link = "https://dev.azure.com/fjord/tide%20pool/_build/results?buildId=501"
    status_link = "https://fjord.visualstudio.com/tide%20pool/_build/results?buildId=602"
    combined = azure_pulls.checks(
        [
            policy("approved", "Unit Tests", build_id=501),
            policy("rejected", "Build Linux", build_id=502),
            policy("rejected", "Canceled Build", build_id=503, context={"buildResult": "canceled"}),
            policy("rejected", "Stale Build", build_id=504, context={"isExpired": True}),
            policy("broken", "Broken Gate", kind="Status"),
            policy("running", "Windows Build", build_id=505),
            policy("queued", "Minimum number of reviewers", kind="Minimum number of reviewers"),
            policy("queued", "Manual Smoke", kind="Build", settings={"manualEvaluation": True}),
            policy("notApplicable", "Optional Check", kind="Status"),
            policy("rejected", "Disabled Policy", enabled=False),
            policy("rejected", "Deleted Policy", deleted=True),
            policy("approved", "", kind="Status", settings={"statusGenre": "ci", "statusName": "sec"}),
        ],
        [
            # Duplicate of build 501 — must not double-count.
            pr_status("succeeded", "Unit Tests", genre="Azure Pipelines", target_url=build_link, row_id=1),
            # Duplicate of ci/sec status policy — must not double-count.
            pr_status("succeeded", "sec", genre="ci", target_url=status_link, row_id=2),
            # Older failed iteration superseded by later succeeded iteration.
            pr_status("failed", "lint", genre="ci", iteration_id=1, row_id=3),
            pr_status("succeeded", "lint", genre="ci", iteration_id=2, row_id=4),
            # External or malformed-port targetUrl is stripped without raising; check name stays plain text.
            pr_status("failed", "<b>scan</b>", genre="sec", target_url="https://dev.azure.com:bad/x", row_id=5),
            pr_status("pending", "docs", genre="ci", target_url="javascript:alert(1)", row_id=6),
            pr_status("notApplicable", "skip-me", genre="ci", row_id=7),
        ],
        key=KEY,
        current_iteration=2,
    )
    assert combined["state"] == "failed"
    assert combined["counts"] == {"failed": 5, "running": 4, "passed": 3, "skipped": 2}
    assert [(c["name"], c["word"], c["url"]) for c in combined["failed"]] == [
        ("Build Linux", "Failed", "https://dev.azure.com/fjord/tide%20pool/_build/results?buildId=502"),
        ("Canceled Build", "Cancelled", "https://dev.azure.com/fjord/tide%20pool/_build/results?buildId=503"),
        ("Stale Build", "Never finished", "https://dev.azure.com/fjord/tide%20pool/_build/results?buildId=504"),
        ("Broken Gate", "Failed", ""),
        ("sec / <b>scan</b>", "Failed", ""),
    ]
    assert [(c["name"], c["word"], c["url"]) for c in combined["running"]] == [
        ("Windows Build", "Running", "https://dev.azure.com/fjord/tide%20pool/_build/results?buildId=505"),
        ("Minimum number of reviewers", "Waiting", ""),
        ("Manual Smoke", "Waiting", ""),
        ("ci / docs", "Running", ""),
    ]

    # Empty or only skipped checks report "none", never "passed".
    assert azure_pulls.checks([], [])["state"] == "none"
    assert azure_pulls.checks([policy("notApplicable", "Skip")], [])["state"] == "none"
    # Running + passed reports "running".
    assert azure_pulls.checks([policy("approved", "A"), policy("running", "B")], [])["state"] == "running"
    # Only approved/succeeded reports "passed".
    assert azure_pulls.checks([policy("approved", "A")], [pr_status("succeeded", "B")])["state"] == "passed"
    # Unknown future status never passes.
    assert azure_pulls.checks([policy("mystery", "Future")], [])["state"] == "running"


def test_obsolete_iteration_statuses_never_pass_for_newer_push_while_pr_wide_statuses_stay(
    az: Az,
) -> None:
    # Direct checks(): iteration-1 success is excluded on iteration 2; PR-wide status stays.
    stale_only = azure_pulls.checks(
        [],
        [pr_status("succeeded", "unit", genre="ci", iteration_id=1, row_id=1)],
        key=KEY,
        current_iteration=2,
    )
    assert stale_only["state"] == "none"
    assert stale_only["counts"]["passed"] == 0

    with_pr_wide = azure_pulls.checks(
        [],
        [
            pr_status("succeeded", "unit", genre="ci", iteration_id=1, row_id=1),
            pr_status("succeeded", "cla", genre="legal", iteration_id=None, row_id=2),
            pr_status("pending", "build", genre="ci", iteration_id=2, row_id=3),
        ],
        key=KEY,
        current_iteration=2,
    )
    assert with_pr_wide["state"] == "running"
    assert with_pr_wide["counts"] == {"failed": 0, "running": 1, "passed": 1, "skipped": 0}

    # End-to-end pull_request(): after a push creates iteration 2, an iteration-1 success alone is NOT "passed".
    az.says(
        **{
            f"{PULLS}/7": {"pullRequestId": 7, "status": "active", "title": "Pushed fix"},
            POLICIES_URL: {"value": []},
            f"{ROOT}/pullRequests/7/statuses": {
                "value": [
                    pr_status("succeeded", "unit", genre="ci", iteration_id=1, row_id=1),
                ]
            },
            f"{ROOT}/pullRequests/7/iterations": {"value": [{"id": 1}, {"id": 2}]},
            f"{ROOT}/pullRequests/7/iterations/2/changes+0": {
                "changeEntries": [change_entry("src/app.py", "edit")],
                "nextSkip": 0,
            },
        }
    )
    az.write()
    res = reviews.pull_request({"number": 7, "url": PR_URL}, {KEY})
    assert res["checks"]["state"] == "none"
    assert res["checks"]["counts"]["passed"] == 0
    # Shared scope cache means /iterations was only fetched once for both facts() and files_page().
    iter_calls = [
        a
        for a in az.asked()
        if a[4:5] == [f"https://dev.azure.com/{ROOT}/pullRequests/7/iterations"]
    ]
    assert len(iter_calls) == 1

    # When a PR-wide status is also present, it stays active on iteration 2.
    az.says(
        **{
            f"{ROOT}/pullRequests/7/statuses": {
                "value": [
                    pr_status("succeeded", "unit", genre="ci", iteration_id=1, row_id=1),
                    pr_status("succeeded", "cla", genre="legal", row_id=2),
                ]
            },
        }
    )
    az.write()
    with_wide = reviews.pull_request({"number": 7, "url": PR_URL}, {KEY})
    assert with_wide["checks"]["state"] == "passed"
    assert with_wide["checks"]["counts"]["passed"] == 1

    # When /iterations fails while an iteration-scoped status exists, never fake a pass.
    az.says(
        **{
            f"{ROOT}/pullRequests/7/statuses": {
                "value": [pr_status("succeeded", "unit", genre="ci", iteration_id=1, row_id=1)]
            },
            f"{ROOT}/pullRequests/7/iterations": {"fail": "ERROR: Forbidden(no)"},
        }
    )
    az.write()
    unknown = reviews.pull_request({"number": 7, "url": PR_URL}, {KEY})
    assert unknown["checks"]["state"] == "unknown"
    assert "isn’t allowed to read this" in unknown["problems"]["checks"]


def test_open_azure_pr_shows_description_checks_votes_ranked_files_and_only_gets(az: Az) -> None:
    az.says(
        **{
            f"{PULLS}/7": {
                "pullRequestId": 7,
                "codeReviewId": 7,
                "status": "active",
                "isDraft": True,
                "mergeStatus": "conflicts",
                "title": "Harden <script>tide</script> auth",
                "description": "## Summary\n- Rotate credentials\n\nhttps://dev.azure.com/fjord/tide%20pool/_build/results?buildId=88",
                "targetRefName": "refs/heads/main",
                "sourceRefName": "refs/heads/feature/auth",
                "reviewers": [
                    {"displayName": "Hedy Lamarr", "vote": 0, "isRequired": False},
                    {"displayName": "Katherine Johnson", "vote": 10, "isRequired": True},
                    {"displayName": "Alan Turing", "vote": 5, "isRequired": False},
                    {"displayName": "Ada Lovelace", "vote": -5, "isRequired": True},
                    {"displayName": "Grace Hopper", "vote": -10, "isRequired": True},
                ],
            },
            POLICIES_URL: {
                "value": [
                    policy("approved", "Build", build_id=88),
                    policy("queued", "Minimum number of reviewers", kind="Minimum number of reviewers"),
                ]
            },
            f"{ROOT}/pullRequests/7/statuses": {
                "value": [pr_status("succeeded", "lint", genre="ci")]
            },
            f"{ROOT}/pullRequests/7/iterations": {"value": [{"id": 1}, {"id": 2}]},
            f"{ROOT}/pullRequests/7/iterations/2/changes+0": {
                "changeEntries": [
                    change_entry("src/newdir", "add", is_folder=True),
                    change_entry("README.md", "edit"),
                    change_entry("tests/test_auth.py", "add"),
                    change_entry("azure-pipelines.yml", "edit"),
                    change_entry("src/auth/old.py", "delete, sourceRename"),
                    change_entry("src/auth/login.py", "rename, edit", was="src/auth/old.py"),
                    change_entry("docs/moved.md", "rename", was="docs/old.md"),
                ],
                "nextSkip": 0,
            },
        }
    )
    az.write()

    result = reviews.pull_request({"number": 7, "url": PR_URL}, {KEY})
    assert result["host"] == {"kind": "azure", "name": "Azure DevOps"}
    assert result["problems"] == {}
    assert result["pull"]["title"] == "Harden <script>tide</script> auth"
    assert "Rotate credentials" in result["pull"]["body"]
    assert result["pull"]["state"] == "open"
    assert result["pull"]["draft"] is True
    assert result["pull"]["mergeable"] == "no"
    assert result["pull"]["decision"] == "changes"
    assert (result["pull"]["base"], result["pull"]["branch"]) == ("main", "feature/auth")
    assert result["pull"]["reviewers"] == [
        {"name": "Grace Hopper", "vote": "rejected", "word": "Rejected", "required": True},
        {"name": "Ada Lovelace", "vote": "waiting", "word": "Waiting for author", "required": True},
        {"name": "Alan Turing", "vote": "suggestions", "word": "Approved with suggestions", "required": False},
        {"name": "Katherine Johnson", "vote": "approved", "word": "Approved", "required": True},
        {"name": "Hedy Lamarr", "vote": "none", "word": "No vote", "required": False},
    ]
    assert result["checks"]["state"] == "running"
    assert result["checks"]["counts"] == {"failed": 0, "running": 1, "passed": 2, "skipped": 0}

    # Ranked by existing rules in reviews.py: CI pipeline, auth file, plain files, folded test.
    paths = [f["path"] for f in result["files"]]
    assert paths == [
        "azure-pipelines.yml",
        "src/auth/login.py",
        "README.md",
        "docs/moved.md",
        "tests/test_auth.py",
    ]
    by_path = {f["path"]: f for f in result["files"]}
    assert by_path["azure-pipelines.yml"]["group"] == "first"
    assert "Runs in CI" in by_path["azure-pipelines.yml"]["reasons"]
    assert by_path["src/auth/login.py"]["group"] == "first"
    assert by_path["src/auth/login.py"]["was"] == "src/auth/old.py"
    assert by_path["src/auth/login.py"]["shown"] == "unavailable"
    assert by_path["src/auth/login.py"]["url"] == (
        f"{PR_URL}?_a=files&path=/src/auth/login.py"
    )
    # Pure rename without edit is not marked diff-unavailable.
    assert by_path["docs/moved.md"]["shown"] == ""
    assert by_path["docs/moved.md"]["reasons"] == ["Moved, nothing else"]
    assert by_path["README.md"]["shown"] == "unavailable"
    assert any("Inline diffs appear once these commits are fetched locally" in n for n in result["notes"])

    # Strictly read-only GETs, no chosen project/repo names on the command line, single repo listing.
    asked = az.asked()
    repo_calls = [a for a in asked if a[4:5] == ["https://dev.azure.com/fjord/_apis/git/repositories"]]
    assert len(repo_calls) == 1
    for args in asked:
        assert args[:4] == ["rest", "--method", "get", "--url"]
        assert "--body" not in args
        assert "tide" not in " ".join(args).lower()
        assert "quay" not in " ".join(args).lower()


def test_azure_pr_uses_hook_free_local_checkout_diffs_when_commits_are_present(
    az: Az, tmp_path: Path
) -> None:
    repo = tmp_path / "quay"
    repo.mkdir()
    _git(repo, "init", "-q", "-b", "main")
    _git(repo, "remote", "add", "origin", "https://dev.azure.com/Fjord/Tide%20Pool/_git/Quay")
    base_sha = _commit(repo, {"src/app.py": "x = 1\n", "README.md": "hello\n"})
    _git(repo, "switch", "-qc", "feature/quay")
    head_sha = _commit(
        repo,
        {
            "src/app.py": 'x = 2\nAPI_KEY = "abcd1234efgh5678"\n',
            "README.md": "hello world\n",
        },
    )
    # Plant a hostile Git filter and hook to verify local diff fallback stays hook/filter-free.
    trap = tmp_path / "trap_ran"
    script = tmp_path / "trap.sh"
    script.write_text(f"#!/bin/sh\ntouch '{trap}'\ncat\n", encoding="utf-8")
    script.chmod(0o755)
    _git(repo, "config", "diff.external", str(script))
    _git(repo, "config", "filter.trap.clean", str(script))

    az.says(
        **{
            f"{PULLS}/7": {
                "pullRequestId": 7,
                "status": "active",
                "title": "Update app",
                "description": "Local commits exist",
                "targetRefName": "refs/heads/main",
                "sourceRefName": "refs/heads/feature/quay",
                "lastMergeTargetCommit": {"commitId": base_sha},
                "lastMergeSourceCommit": {"commitId": head_sha},
                "reviewers": [{"displayName": "Ada", "vote": 10, "isRequired": True}],
            },
            POLICIES_URL: {"value": [policy("approved", "CI", build_id=99)]},
            f"{ROOT}/pullRequests/7/statuses": {"value": []},
            f"{ROOT}/pullRequests/7/iterations": {
                "value": [
                    {
                        "id": 1,
                        "commonRefCommit": {"commitId": base_sha},
                        "sourceRefCommit": {"commitId": head_sha},
                    }
                ]
            },
            f"{ROOT}/pullRequests/7/iterations/1/changes+0": {
                "changeEntries": [
                    change_entry("src/app.py", "edit"),
                    change_entry("README.md", "edit"),
                ],
                "nextSkip": 0,
            },
        }
    )
    az.write()

    class FakeSessions:
        def request(self, body: dict, projects: list[dict]) -> dict:
            return {"threads": [{"id": "t1", "pull": {"number": 7, "url": PR_URL}}]}

    projects = [{**QUAY, "path": "quay"}]
    result = reviews.read({"project": "quay", "thread": "t1"}, projects, tmp_path, FakeSessions())
    assert result["source"] == "pull"
    assert result["host"] == {"kind": "azure", "name": "Azure DevOps"}
    assert result["checks"]["state"] == "passed"
    assert result["pull"]["decision"] == "approved"
    assert result["pull"]["added"] == 3 and result["pull"]["deleted"] == 2
    assert not any("not in your local checkout" in n for n in result["notes"])
    # Content-based risk ranking fired from the local diff!
    assert result["files"][0]["path"] == "src/app.py"
    assert result["files"][0]["group"] == "first"
    assert "May contain a password or key" in result["files"][0]["reasons"]
    assert '+API_KEY = "abcd1234efgh5678"' in result["files"][0]["patch"]
    assert not trap.exists()


def test_completed_azure_batch_reads_via_api_and_keeps_diffs_out_of_journal(
    az: Az, tmp_path: Path
) -> None:
    az.says(
        **{
            f"{PULLS}/10": {
                "pullRequestId": 10,
                "status": "completed",
                "title": "Add pipeline",
                "description": "First completed PR",
                "targetRefName": "refs/heads/main",
                "sourceRefName": "refs/heads/ci",
                "reviewers": [{"displayName": "Katherine Johnson", "vote": 10, "isRequired": True}],
            },
            f"{PULLS}/11": {
                "pullRequestId": 11,
                "status": "completed",
                "title": "Fix permissions",
                "description": "Second completed PR",
                "targetRefName": "refs/heads/main",
                "sourceRefName": "refs/heads/perm",
                "reviewers": [{"displayName": "Alan Turing", "vote": 5, "isRequired": False}],
            },
            POLICIES_URL: {"value": [policy("approved", "CI", build_id=77)]},
            f"{ROOT}/pullRequests/10/statuses": {"value": []},
            f"{ROOT}/pullRequests/11/statuses": {
                "value": [pr_status("failed", "security", genre="ci")]
            },
            f"{ROOT}/pullRequests/10/iterations": {"value": [{"id": 1}]},
            f"{ROOT}/pullRequests/11/iterations": {"value": [{"id": 1}]},
            f"{ROOT}/pullRequests/10/iterations/1/changes+0": {
                "changeEntries": [change_entry("azure-pipelines.yml", "add")],
                "nextSkip": 0,
            },
            f"{ROOT}/pullRequests/11/iterations/1/changes+0": {
                "changeEntries": [change_entry("src/permissions.py", "edit")],
                "nextSkip": 0,
            },
        }
    )
    az.write()

    app = server.MeridianServer(
        ("127.0.0.1", 0),
        server.MeridianRequestHandler,
        root=tmp_path / "projects",
        data=tmp_path / "data",
        scanner=lambda root: {"projects": [QUAY], "tasks": []},
        fetcher=lambda projects: {},
    )
    app.watch._store(
        events=[
            {
                "kind": "pr",
                "host": "azure",
                "project": "quay",
                "repo": KEY,
                "number": 10,
                "title": "Add pipeline",
                "url": "https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/10",
                "at": "2026-03-09T10:00:00Z",
                "personal": True,
            },
            {
                "kind": "pr",
                "host": "azure",
                "project": "quay",
                "repo": KEY,
                "number": 11,
                "title": "Fix permissions",
                "url": "https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/11",
                "at": "2026-03-09T10:04:00Z",
                "personal": True,
            },
        ]
    )
    threading.Thread(target=app.serve_forever, daemon=True).start()
    try:
        port = app.server_address[1]
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=5)
        conn.request(
            "POST",
            "/api/review",
            json.dumps({"kind": "batch", "project": "quay", "pulls": [10, 11]}),
            {
                "Content-Type": "application/json",
                "Origin": f"http://127.0.0.1:{port}",
                "X-Meridian-Sessions": "1",
            },
        )
        res = conn.getresponse()
        payload = json.loads(res.read())
        conn.close()
        assert res.status == 200
        assert payload["source"] == "batch"
        assert payload["host"] == {"kind": "azure", "name": "Azure DevOps"}
        assert [f["path"] for f in payload["files"]] == [
            "azure-pipelines.yml",
            "src/permissions.py",
        ]
        assert payload["checks"]["state"] == "failed"
        assert payload["checks"]["failed"][0]["pr"] == 11
        assert payload["checks"]["failed"][0]["name"] == "ci / security"
        assert payload["pulls"][0]["reviewers"][0]["word"] == "Approved"
        assert payload["pulls"][1]["reviewers"][0]["word"] == "Approved with suggestions"
        # Repository listing shared across the whole batch.
        repo_calls = [
            a for a in az.asked() if a[4:5] == ["https://dev.azure.com/fjord/_apis/git/repositories"]
        ]
        assert len(repo_calls) == 1
        journal = (tmp_path / "data" / "activity.json").read_text(encoding="utf-8")
        assert "First completed PR" not in journal and "Katherine Johnson" not in journal
    finally:
        app.shutdown()
        app.server_close()


def test_azure_pr_pagination_survives_folders_and_notes_truncation(az: Az) -> None:
    # Page 1 has 5 folders + 95 files and nextSkip=100; pages 2-3 have 100 each and still more.
    p1 = [change_entry(f"dir{i}", "add", is_folder=True) for i in range(5)] + [
        change_entry(f"src/p1/f{i}.py", "edit") for i in range(95)
    ]
    p2 = [change_entry(f"src/p2/f{i}.py", "edit") for i in range(100)]
    p3 = [change_entry(f"src/p3/f{i}.py", "edit") for i in range(100)]
    az.says(
        **{
            f"{PULLS}/7": {"pullRequestId": 7, "status": "active", "title": "Huge PR"},
            POLICIES_URL: {"value": []},
            f"{ROOT}/pullRequests/7/statuses": {"value": []},
            f"{ROOT}/pullRequests/7/iterations": {"value": [{"id": 1}]},
            f"{ROOT}/pullRequests/7/iterations/1/changes+0": {"changeEntries": p1, "nextSkip": 100},
            f"{ROOT}/pullRequests/7/iterations/1/changes+100": {"changeEntries": p2, "nextSkip": 200},
            f"{ROOT}/pullRequests/7/iterations/1/changes+200": {"changeEntries": p3, "nextSkip": 300},
        }
    )
    az.write()

    result = reviews.pull_request({"number": 7, "url": PR_URL}, {KEY})
    assert len(result["files"]) == 295
    assert any(
        "This lists the first 295 files. See the rest on Azure DevOps." == note
        for note in result["notes"]
    )


def test_azure_review_desk_errors_never_fake_passed_checks(
    az: Az, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    # 1. Partial check failure: PR readable, policies denied, statuses succeeded -> MUST be unknown!
    az.says(
        **{
            f"{PULLS}/7": {
                "pullRequestId": 7,
                "status": "active",
                "title": "Readable PR",
                "description": "Body survives check refusal",
                "reviewers": [{"displayName": "Ada", "vote": 10, "isRequired": True}],
            },
            POLICIES_URL: {"fail": "ERROR: Forbidden(no)"},
            f"{ROOT}/pullRequests/7/statuses": {"value": [pr_status("succeeded", "ci")]},
            f"{ROOT}/pullRequests/7/iterations": {"value": [{"id": 1}]},
            f"{ROOT}/pullRequests/7/iterations/1/changes+0": {"changeEntries": [], "nextSkip": 0},
        }
    )
    az.write()
    partial = reviews.pull_request({"number": 7, "url": PR_URL}, {KEY})
    assert partial["pull"]["title"] == "Readable PR"
    assert partial["pull"]["reviewers"][0]["word"] == "Approved"
    assert partial["checks"]["state"] == "unknown"
    assert "isn’t allowed to read this" in partial["problems"]["checks"]

    # 2. Unreadable repository reports clearly without leaking internals.
    az.says(**{"fjord/_apis/git/repositories": {"value": []}})
    az.write()
    missing_repo = reviews.pull_request({"number": 7, "url": PR_URL}, {KEY})
    assert "checks" not in missing_repo
    assert "quay isn’t among the repositories" in missing_repo["problems"]["checks"]

    # 3. Signed-out / expired az sign-in reports cleanly.
    az.says(**{"fjord/_apis/git/repositories": {"fail": "ERROR: AADSTS700082: expired" + HINT}})
    az.write()
    expired = reviews.pull_request({"number": 7, "url": PR_URL}, {KEY})
    assert "Run az login" in expired["problems"]["checks"]
    assert "AADSTS" not in expired["problems"]["checks"]

    # 4. Unreachable organization reports cleanly.
    az.says(**{"fjord/_apis/git/repositories": {"fail": "Max retries exceeded"}})
    az.write()
    offline = reviews.pull_request({"number": 7, "url": PR_URL}, {KEY})
    assert "can’t be reached" in offline["problems"]["checks"]

    # 5. Missing az executable reports cleanly on both single PR and batch.
    monkeypatch.setenv("PATH", str(tmp_path))
    monkeypatch.chdir(tmp_path)
    no_az = reviews.pull_request({"number": 7, "url": PR_URL}, {KEY})
    assert "not installed" in no_az["problems"]["checks"]
    batch_no_az = reviews.batch(
        [{"number": 7, "url": PR_URL, "title": "Moor", "at": "2026-03-09T10:00:00Z"}],
        {KEY},
    )
    assert batch_no_az["checks"]["state"] == "unknown"
    assert "not installed" in batch_no_az["problems"]["checks"]
    assert "not installed" in batch_no_az["problems"]["files"]


def test_azure_pr_outside_checkout_is_never_read_and_surrogates_stay_json_safe(az: Az) -> None:
    az.write()
    outside = reviews.pull_request({"number": 7, "url": PR_URL}, {"dev.azure.com/fjord/other/repo"})
    assert az.asked() == []
    assert "did not read it" in outside["problems"]["files"]

    # Half-surrogates and hostile strings from Azure DevOps serialize safely to UTF-8 JSON.
    az.says(
        **{
            f"{PULLS}/7": {
                "raw": json.dumps(
                    {
                        "pullRequestId": 7,
                        "status": "active",
                        "title": "Bad \ud800 <img src=x>",
                        "description": "Body \udfff",
                        "reviewers": [{"displayName": "Rev \ud800", "vote": 10}],
                    }
                )
            },
            POLICIES_URL: {
                "raw": json.dumps({"value": [policy("rejected", "Check \ud800")]})
            },
            f"{ROOT}/pullRequests/7/statuses": {"value": []},
            f"{ROOT}/pullRequests/7/iterations": {"value": [{"id": 1}]},
            f"{ROOT}/pullRequests/7/iterations/1/changes+0": {
                "raw": json.dumps(
                    {
                        "changeEntries": [change_entry("src/half\ud800.py", "edit")],
                        "nextSkip": 0,
                    }
                )
            },
        }
    )
    az.write()
    res = reviews.pull_request({"number": 7, "url": PR_URL}, {KEY})
    json.dumps(res, ensure_ascii=False).encode("utf-8")
    assert res["pull"]["title"] == "Bad ? <img src=x>"
    assert res["pull"]["reviewers"][0]["name"] == "Rev ?"
    assert res["checks"]["failed"][0]["name"] == "Check ?"
    assert res["files"][0]["path"] == "src/half?.py"


def test_completed_azure_pr_uses_local_merge_commit_for_diff_and_large_batch_notes_omissions(
    az: Az, tmp_path: Path
) -> None:
    repo = tmp_path / "quay"
    repo.mkdir()
    _git(repo, "init", "-q", "-b", "main")
    _git(repo, "remote", "add", "origin", "https://fjord.visualstudio.com/Tide%20Pool/_git/Quay")
    base_sha = _commit(repo, {"src/quay.py": "tide = 1\n"})
    merge_sha = _commit(repo, {"src/quay.py": "tide = 2\n"})

    # 1. Completed PR whose lastMergeCommit is in the local checkout diffs cleanly via merge^1..merge.
    az.says(
        **{
            f"{PULLS}/7": {
                "pullRequestId": 7,
                "status": "completed",
                "title": "Raise tide",
                "lastMergeTargetCommit": {"commitId": base_sha},
                "lastMergeCommit": {"commitId": merge_sha},
                "reviewers": [{"displayName": "Ada", "vote": 10, "isRequired": True}],
            },
            POLICIES_URL: {"value": [policy("rejected", "Build", build_id=55)]},
            # Even when PR statuses fail to read, a confirmed failed policy still surfaces with the warning.
            f"{ROOT}/pullRequests/7/statuses": {"fail": "ERROR: Forbidden(no)"},
            f"{ROOT}/pullRequests/7/iterations": {"value": [{"id": 1}]},
            f"{ROOT}/pullRequests/7/iterations/1/changes+0": {
                "changeEntries": [change_entry("src/quay.py", "edit")],
                "nextSkip": 0,
            },
        }
    )
    az.write()
    completed = reviews.pull_request(
        {"number": 7, "url": "https://fjord.visualstudio.com/Tide%20Pool/_git/Quay/pullrequest/7"},
        reviews.own_repos(repo, QUAY),
        checkout=repo,
    )
    assert completed["pull"]["state"] == "merged"
    assert completed["checks"]["state"] == "failed"
    assert "isn’t allowed to read this" in completed["problems"]["checks"]
    assert completed["files"][0]["added"] == 1 and completed["files"][0]["deleted"] == 1
    assert "+tide = 2" in completed["files"][0]["patch"]

    # 2. Large Azure DevOps batch (> MAX_BATCH_PRS) omits older PRs and notes unfetched files.
    total_prs = reviews.MAX_BATCH_PRS + 2
    batch_pulls = [
        {
            "number": n,
            "url": f"https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/{n}",
            "title": f"Azure PR {n}",
            "at": f"2026-03-09T10:{n:02d}:00Z",
        }
        for n in range(1, total_prs + 1)
    ]
    replies: dict = {
        POLICIES_URL: {"value": [policy("approved", "CI", build_id=12)]},
    }
    for n in range(total_prs - reviews.MAX_BATCH_PRS + 1, total_prs + 1):
        replies[f"{PULLS}/{n}"] = {
            "pullRequestId": n,
            "status": "completed",
            "title": f"Azure PR {n}",
        }
        replies[f"{ROOT}/pullRequests/{n}/statuses"] = {"value": []}
        replies[f"{ROOT}/pullRequests/{n}/iterations"] = {"value": [{"id": 1}]}
        if n == total_prs:
            replies[f"{ROOT}/pullRequests/{n}/iterations/1/changes+0"] = {
                "changeEntries": [change_entry("src/auth/secrets.py", "edit")],
                "nextSkip": 0,
            }
        else:
            replies[f"{ROOT}/pullRequests/{n}/iterations/1/changes+0"] = {
                "changeEntries": [
                    change_entry(f"dist/pr{n}_f{i}.min.js", "edit") for i in range(50)
                ],
                "nextSkip": 100,
            }
            replies[f"{ROOT}/pullRequests/{n}/iterations/1/changes+100"] = {
                "changeEntries": [
                    change_entry(f"dist/pr{n}_g{i}.min.js", "edit") for i in range(50)
                ],
                "nextSkip": 200,
            }
    az.says(**replies)
    az.write()

    large = reviews.batch(batch_pulls, {KEY})
    assert len(large["pulls"]) == total_prs
    assert sum(1 for p in large["pulls"] if p.get("omitted")) == 2
    assert large["checks"]["state"] == "unknown"
    assert large["checks"]["unreadPrs"] == [1, 2]
    assert large["files"][0]["path"] == "src/auth/secrets.py"
    assert large["files"][0]["group"] == "first"
    joined = " ".join(large["notes"])
    assert f"Read the {reviews.MAX_BATCH_PRS} newest of {total_prs} pull requests" in joined
    assert "2 older pull requests were left out for size. See them on Azure DevOps." in joined
    assert "More files were not fetched from Azure DevOps." in joined


