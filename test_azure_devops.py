"""Azure DevOps, read through a stand-in ``az`` with made-up answers.

The stand-in is a real program on the PATH, a batch file on Windows and a shell
script elsewhere, so these also check how each system starts it.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import shlex
import sys
from pathlib import Path

import pytest

import azure_cli
import hosts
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


def test_only_reads_and_never_puts_a_chosen_name_on_the_command_line(az: Az) -> None:
    az.says(**{PULLS: {"value": [pull(1)]}})
    az.merged()
    assert len(az.asked()) == 5  # The list takes two: its page, then the empty one.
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
