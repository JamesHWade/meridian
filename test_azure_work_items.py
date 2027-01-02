"""Azure DevOps work items, read-only WIQL allowlist, teams, states, and city resolution."""

from __future__ import annotations

import datetime as dt
import json
import os
import shlex
import sys
from pathlib import Path

import pytest

import azure_cli
import azure_work_items
import hosts
import inventory
from activity import Watch
from identity import HostError
from server import MeridianState

ORG = "dev.azure.com/fjord"
AREA = "11111111-1111-4111-8111-111111111111"
REPO_QUAY = "22222222-2222-4222-8222-222222222222"
REPO_COVE = "55555555-5555-4555-8555-555555555555"
TEAM_HARBOR = "66666666-6666-4666-8666-666666666666"
TEAM_DOCK = "77777777-7777-4777-8777-777777777777"
ME = "33333333-3333-4333-8333-333333333333"
MATE = "44444444-4444-4444-8444-444444444444"
SCOPE = f"fjord/{AREA}"

QUAY_KEY = f"{ORG}/tide%20pool/quay"
COVE_KEY = f"{ORG}/tide%20pool/cove"
QUAY = {"id": "quay", "name": "Quay", "repo": "", "host": {"kind": "azure", "key": QUAY_KEY}}
COVE = {"id": "cove", "name": "Cove", "repo": "", "host": {"kind": "azure", "key": COVE_KEY}}

FAKE_WIT = r"""
import datetime as dt
import json, sys, uuid
from pathlib import Path

home = Path(__file__).parent
args = sys.argv[1:]
body = None
if "--body" in args:
    raw = args[args.index("--body") + 1]
    if raw.startswith("@"):
        body = json.loads(Path(raw[1:]).read_text(encoding="utf-8"))
record = {"args": args, "body": body}
(home / "asked" / (uuid.uuid4().hex + ".json")).write_text(
    json.dumps(record, ensure_ascii=False), encoding="utf-8"
)
replies = json.loads((home / "replies.json").read_text(encoding="utf-8"))

if args[0] == "rest":
    method = args[args.index("--method") + 1].lower()
    where = args[args.index("--url") + 1].removeprefix("https://dev.azure.com/")
    params = {}
    if "--url-parameters" in args:
        idx = args.index("--url-parameters") + 1
        while idx < len(args) and not args[idx].startswith("--"):
            k, _, v = args[idx].partition("=")
            params[k] = v
            idx += 1
    if method == "post" and body and "query" in body:
        q = body["query"]
        if "[System.State] IN" in q:
            reply = replies.get(where + "::completed", replies.get(where))
            if isinstance(reply, dict) and isinstance(reply.get("workItems"), list):
                import re as _re
                items = list(reply["workItems"])
                m = _re.search(r"\[System\.Id\]\s*>\s*(\d+)", q)
                if m:
                    after = int(m.group(1))
                    items = [r for r in items if isinstance(r, dict) and r.get("id", 0) > after]
                if "ORDER BY [System.Id] ASC" in q:
                    items.sort(key=lambda r: r.get("id", 0) if isinstance(r, dict) else 0)
                top = int(params["$top"]) if params.get("$top", "").isdigit() else None
                if top is not None:
                    items = items[:top]
                reply = {"workItems": items}
        elif "[System.AssignedTo] = @Me" in q:
            reply = replies.get(where + "::assigned", replies.get(where))
        elif "[System.AssignedTo] = ''" in q:
            reply = replies.get(where + "::unassigned", replies.get(where))
        else:
            reply = replies.get(where)
    elif where.endswith("/_apis/wit/workitems") and "ids" in params:
        catalog = replies.get(where, {})
        wanted = [int(x) for x in params["ids"].split(",") if x.isdigit()]
        if isinstance(catalog, dict) and "fail" in catalog:
            reply = catalog
        elif params.get("errorPolicy") == "Omit":
            reply = {"value": [catalog.get(str(n)) for n in wanted]}
        else:
            reply = {"value": [catalog[str(n)] for n in wanted if str(n) in catalog]}
    else:
        skip = params.get("$skip", "0")
        reply = replies.get(where + "+" + skip)
        if reply is None:
            reply = replies.get(where)
            if skip != "0" and isinstance(reply, dict) and "value" in reply:
                reply = {"value": []}
else:
    reply = replies.get(" ".join(args[:2]))

if reply is None:
    reply = {"fail": 'ERROR: Not Found({"message": "TF401180"})'}
if "fail" in reply:
    sys.stderr.write(reply["fail"])
    sys.exit(1)
sys.stdout.buffer.write(json.dumps(reply, ensure_ascii=False).encode())
"""


def wi(
    num: int,
    title: str,
    *,
    wi_type: str = "User Story",
    state: str = "Active",
    priority: int | None = 2,
    due: str = "",
    ac: str = "",
    desc: str = "",
    assigned: dict | None = None,
    closed_by: dict | None = None,
    closed_date: str = "",
    changed_date: str = "2026-03-09T11:00:00Z",
    created_date: str = "2026-03-01T09:00:00Z",
    tags: str = "",
    relations: list[dict] | None = None,
    extra_fields: dict | None = None,
) -> dict:
    fields: dict = {
        "System.Title": title,
        "System.WorkItemType": wi_type,
        "System.State": state,
        "System.CreatedDate": created_date,
        "System.ChangedDate": changed_date,
    }
    if priority is not None:
        fields["Microsoft.VSTS.Common.Priority"] = priority
    if due:
        fields["Microsoft.VSTS.Scheduling.DueDate"] = due
    if ac:
        fields["Microsoft.VSTS.Common.AcceptanceCriteria"] = ac
    if desc:
        fields["System.Description"] = desc
    if assigned is not None:
        fields["System.AssignedTo"] = assigned
    if closed_by is not None:
        fields["Microsoft.VSTS.Common.ClosedBy"] = closed_by
    if closed_date:
        fields["Microsoft.VSTS.Common.ClosedDate"] = closed_date
    if tags:
        fields["System.Tags"] = tags
    if extra_fields:
        fields.update(extra_fields)
    return {
        "id": num,
        "fields": fields,
        "relations": list(relations or []),
        "_links": {"html": {"href": "https://evil.example/phish"}},
    }


def pr_rel(repo_id: str, pr_num: int) -> dict:
    return {
        "rel": "ArtifactLink",
        "url": f"vstfs:///Git/PullRequestId/{AREA}%2F{repo_id}%2F{pr_num}",
        "attributes": {"name": "Pull Request"},
    }


def branch_rel(repo_id: str, branch: str = "feature/moor") -> dict:
    return {
        "rel": "ArtifactLink",
        "url": f"vstfs:///Git/Ref/{AREA}%2F{repo_id}%2FGB{branch}",
        "attributes": {"name": "Branch"},
    }


def wi_rel(rel_type: str, target_num: int) -> dict:
    return {
        "rel": rel_type,
        "url": f"https://dev.azure.com/fjord/{AREA}/_apis/wit/workItems/{target_num}",
    }


class FakeAz:
    def __init__(self, home: Path) -> None:
        self.home = home
        self.work_items: dict[str, dict] = {}
        self.replies: dict = {
            "account show": {"user": {"name": "me@example.com", "type": "user"}},
            "fjord/_apis/connectionData": {"authenticatedUser": {"id": ME}},
            "fjord/_apis/git/repositories": {
                "value": [
                    {"id": REPO_QUAY, "name": "Quay", "project": {"id": AREA, "name": "Tide Pool"}},
                    {"id": REPO_COVE, "name": "Cove", "project": {"id": AREA, "name": "Tide Pool"}},
                ]
            },
            f"fjord/{AREA}/_apis/wit/workitemtypes": {
                "value": [
                    {
                        "name": "User Story",
                        "referenceName": "Microsoft.VSTS.WorkItemTypes.UserStory",
                        "states": [
                            {"name": "Triaged", "category": "Proposed"},
                            {"name": "Active", "category": "InProgress"},
                            {"name": "Ready for QA", "category": "Resolved"},
                            {"name": "Shipped", "category": "Completed"},
                            {"name": "Won't Do", "category": "Removed"},
                        ],
                    },
                    {
                        "name": "Task",
                        "referenceName": "Microsoft.VSTS.WorkItemTypes.Task",
                        "states": [
                            {"name": "New", "category": "Proposed"},
                            {"name": "Ready for QA", "category": "InProgress"},
                            {"name": "Done", "category": "Completed"},
                            {"name": "Removed", "category": "Removed"},
                        ],
                    },
                    {
                        "name": "Epic",
                        "referenceName": "Microsoft.VSTS.WorkItemTypes.Epic",
                        "states": [
                            {"name": "New", "category": "Proposed"},
                            {"name": "In Progress", "category": "InProgress"},
                            {"name": "Done", "category": "Completed"},
                        ],
                    },
                ]
            },
            f"fjord/_apis/projects/{AREA}/teams": {
                "value": [
                    {"id": TEAM_HARBOR, "name": "Harbor Crew"},
                    {"id": TEAM_DOCK, "name": "Dock & Pier's Team"},
                ]
            },
            f"fjord/{AREA}/{TEAM_HARBOR}/_apis/work/teamsettings/teamfieldvalues": {
                "field": {"referenceName": "System.AreaPath"},
                "values": [{"value": "Tide Pool\\Harbor", "includeChildren": True}],
            },
            f"fjord/{AREA}/{TEAM_DOCK}/_apis/work/teamsettings/teamfieldvalues": {
                "field": {"referenceName": "System.AreaPath"},
                "values": [{"value": "Tide Pool\\Dock's Area", "includeChildren": False}],
            },
            f"fjord/{AREA}/_apis/git/pullrequests": {"value": []},
            f"fjord/{AREA}/_apis/git/repositories/{REPO_QUAY}/pullrequests": {"value": []},
            f"fjord/{AREA}/_apis/git/repositories/{REPO_COVE}/pullrequests": {"value": []},
            f"fjord/{AREA}/_apis/wit/wiql::assigned": {"workItems": []},
            f"fjord/{AREA}/_apis/wit/wiql::completed": {"workItems": []},
            f"fjord/{AREA}/{TEAM_HARBOR}/_apis/wit/wiql::unassigned": {"workItems": []},
            f"fjord/{AREA}/{TEAM_DOCK}/_apis/wit/wiql::unassigned": {"workItems": []},
            f"fjord/{AREA}/_apis/wit/workitems": self.work_items,
        }

    def add_items(self, *items: dict) -> None:
        for item in items:
            self.work_items[str(item["id"])] = item

    def write(self) -> None:
        (self.home / "replies.json").write_text(
            json.dumps(self.replies, ensure_ascii=False), encoding="utf-8"
        )

    def asked(self) -> list[dict]:
        return [
            json.loads(p.read_text(encoding="utf-8"))
            for p in sorted((self.home / "asked").iterdir())
        ]


@pytest.fixture
def az(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> FakeAz:
    home = tmp_path / "az-tools"
    (home / "asked").mkdir(parents=True)
    script = home / "fake_wit.py"
    script.write_text(FAKE_WIT, encoding="utf-8")
    if os.name == "nt":
        (home / "az.cmd").write_text(
            f'@"{sys.executable}" "{script}" %*\n', encoding="utf-8"
        )
    else:
        tool = home / "az"
        tool.write_text(
            f'#!/bin/sh\nexec {shlex.quote(sys.executable)} {shlex.quote(str(script))} "$@"\n',
            encoding="utf-8",
        )
        tool.chmod(0o755)
    monkeypatch.setenv("PATH", str(home), prepend=os.pathsep)
    return FakeAz(home)


# --- 1. Strictly read-only allowlist and no-comments / no-attachments guards ---


@pytest.mark.parametrize(
    "path",
    [
        f"{AREA}/_apis/wit/workitems/$Task",
        f"{AREA}/_apis/wit/workitems/42",
        f"{AREA}/_apis/wit/workitems/42/comments",
        f"{AREA}/_apis/wit/workitemsbatch",
        f"{AREA}/_apis/git/repositories/{REPO_QUAY}/pullrequests",
        f"{AREA}/_apis/wit/wiql/extra",
        f"../{AREA}/_apis/wit/wiql",
        "_apis/wit/wiql",
        f"not-a-guid/_apis/wit/wiql",
    ],
)
def test_post_allowlist_blocks_all_mutation_endpoints(
    monkeypatch: pytest.MonkeyPatch, path: str
) -> None:
    monkeypatch.setattr(azure_cli, "_read", pytest.fail)
    with pytest.raises(azure_cli.Denied, match="read-only"):
        azure_cli.post("fjord", path, {"query": "SELECT [System.Id] FROM WorkItems"})


def test_post_allowlist_blocks_extra_payload_keys_and_empty_query(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(azure_cli, "_read", pytest.fail)
    for bad_body in (
        {},
        {"query": ""},
        {"query": "SELECT [System.Id] FROM WorkItems", "op": "replace"},
        {"op": "add", "path": "/fields/System.AssignedTo"},
    ):
        with pytest.raises(azure_cli.Denied):
            azure_cli.post("fjord", f"{AREA}/_apis/wit/wiql", bad_body)


@pytest.mark.parametrize(
    "path",
    [
        f"{AREA}/_apis/wit/workitems/42/comments",
        f"{AREA}/_apis/wit/workItems/42/Comments",
        f"{AREA}/_apis/wit/workitems/comments",
        f"{AREA}/_apis/wit/attachments/11111111-1111-4111-8111-111111111111",
        f"{AREA}/_apis/wit/workitems/42/revisions",
        f"{AREA}/_apis/wit/workitems/42/updates",
    ],
)
def test_get_blocks_comments_and_attachments_endpoints(
    monkeypatch: pytest.MonkeyPatch, path: str
) -> None:
    monkeypatch.setattr(azure_cli, "_read", pytest.fail)
    with pytest.raises(azure_cli.Denied, match="comments or attachments"):
        azure_cli.get("fjord", path)


# --- 2. Assigned items, custom states ("Ready for QA"), HTML sanitization, no comments/attachments ---


def test_assigned_work_items_custom_states_html_sanitization_and_no_comments_or_attachments(
    az: FakeAz,
) -> None:
    az.add_items(
        wi(
            41,
            "Fix <script>alert(1)</script>dock lantern",
            wi_type="User Story",
            state="Ready for QA",  # Custom state mapped to Resolved category
            priority=1,
            due="2026-04-20T00:00:00Z",
            ac=(
                "<div><script>evil()</script><style>.x{}</style>"
                "<ul><li><input type='checkbox' checked>Verify north beam</li>"
                "<li>Handle <b>storm &amp; fog</b> gracefully</li></ul></div>"
            ),
            desc="<p>Inspect <em>lantern</em> housing.</p><script>bad()</script>",
            assigned={"id": ME, "uniqueName": "me@example.com"},
            relations=[
                pr_rel(REPO_QUAY, 7),
                {
                    "rel": "AttachedFile",
                    "url": f"https://dev.azure.com/fjord/{AREA}/_apis/wit/attachments/99999999-9999-4999-8999-999999999999",
                    "attributes": {"name": "secret-dump.log"},
                },
            ],
            extra_fields={
                "System.History": "Private comment text that must never be kept",
                "Custom.SecretComment": "Never keep",
            },
        ),
        wi(
            42,
            "Draft berth map",
            wi_type="Task",
            state="Ready for QA",  # Custom state mapped to InProgress category
            priority=4,
            assigned={"id": ME},
            relations=[branch_rel(REPO_COVE, "feature/berth")],
        ),
        wi(
            43,
            "Already shipped story",
            wi_type="User Story",
            state="Shipped",  # Completed category -> excluded from open tasks
            assigned={"id": ME},
            relations=[pr_rel(REPO_QUAY, 8)],
        ),
        wi(
            44,
            "Cancelled story",
            wi_type="User Story",
            state="Won't Do",  # Removed category -> excluded from open tasks
            assigned={"id": ME},
            relations=[pr_rel(REPO_QUAY, 9)],
        ),
    )
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::assigned"] = {
        "workItems": [{"id": 41}, {"id": 42}, {"id": 43}, {"id": 44}]
    }
    az.replies[f"fjord/{AREA}/_apis/git/pullrequests"] = {
        "value": [{"pullRequestId": 7, "repository": {"id": REPO_QUAY}}]
    }
    az.write()

    result = hosts.AzureDevOps().open_work([QUAY, COVE])
    assert not result["errors"]
    assert set(result["fetched"]) == {"quay", "cove"}

    by_id = {t["id"]: t for t in result["tasks"]}
    assert set(by_id) == {"ado:fjord#41", "ado:fjord#42"}

    story = by_id["ado:fjord#41"]
    assert story["project"] == "quay"
    assert story["source"] == "azure"
    assert story["ref"] == "#41"
    # Built safely from org + project + id, never trusting _links.html.href
    assert story["url"] == "https://dev.azure.com/fjord/Tide%20Pool/_workitems/edit/41"
    assert story["sourceState"] == "Ready for QA"
    assert story["stateCategory"] == "Resolved"
    assert story["status"] == "doing"
    assert story["priority"] == "high"
    assert story["sourcePriority"] == 1
    assert story["due"] == "2026-04-20"
    assert story["checklist"] == [
        {"text": "Verify north beam", "done": True},
        {"text": "Handle storm & fog gracefully", "done": False},
    ]
    assert story["notes"] == "Inspect lantern housing."
    assert story["openPulls"] == [
        {
            "repo": QUAY_KEY,
            "number": 7,
            "url": "https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/7",
        }
    ]
    # No comment or attachment text leaked anywhere in the result
    serialized = json.dumps(result)
    assert "Private comment text" not in serialized
    assert "secret-dump.log" not in serialized
    assert "evil.example" not in serialized
    assert "evil()" not in serialized

    task_42 = by_id["ado:fjord#42"]
    assert task_42["project"] == "cove"  # Resolved via linked branch
    assert task_42["sourceState"] == "Ready for QA"
    assert task_42["stateCategory"] == "InProgress"
    assert task_42["status"] == "doing"
    assert task_42["priority"] == "low"
    assert task_42["sourcePriority"] == 4

    # Verify every az call was read-only and never queried comments/attachments or leaked chosen names
    for call in az.asked():
        args = call["args"]
        if args[:2] == ["account", "show"]:
            continue
        method = args[args.index("--method") + 1]
        url = args[args.index("--url") + 1]
        assert method in ("get", "post")
        if method == "post":
            assert url.endswith("/_apis/wit/wiql")
        assert "/comments" not in url.lower()
        assert "/attachments" not in url.lower()
        assert "tide" not in " ".join(args).lower()
        assert "quay" not in " ".join(args).lower()
        assert "cove" not in " ".join(args).lower()


# --- 3. Multi-repo ambiguity -> ask once and persist ---


def test_ambiguous_work_item_asks_once_and_persists_choice_in_server(
    az: FakeAz, tmp_path: Path
) -> None:
    az.add_items(
        wi(50, "Unlinked multi-repo story", state="Triaged", assigned={"id": ME}),
        wi(51, "Linked to quay", state="Triaged", assigned={"id": ME}, relations=[pr_rel(REPO_QUAY, 3)]),
    )
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::assigned"] = {
        "workItems": [{"id": 50}, {"id": 51}]
    }
    az.write()

    state = MeridianState(
        data=tmp_path / "data",
        scanner=lambda _: {"projects": [QUAY, COVE], "tasks": []},
    )
    # Refreshing just "quay" expands to sibling repo "cove" so multi-repo ambiguity is detected!
    first = state.refresh(["quay"])
    assert [t["id"] for t in first["tasks"]] == ["ado:fjord#51"]
    assert [a["id"] for a in first["azure"]["ambiguous"]] == ["ado:fjord#50"]
    assert first["azure"]["ambiguous"][0]["candidates"] == ["cove", "quay"]

    # Player chooses "cove" once and saves.
    ok, _ = state.save(0, {"azure": {"cities": {"ado:fjord#50": "cove"}}})
    assert ok
    second = state.refresh(["quay"])
    by_id = {t["id"]: t for t in second["tasks"]}
    assert by_id["ado:fjord#50"]["project"] == "cove"
    assert by_id["ado:fjord#51"]["project"] == "quay"
    assert second["azure"]["ambiguous"] == []
    assert (tmp_path / "data" / "azure.json").exists()


# --- 4. Unassigned team work items (read-only, chosen teams only) ---


def test_unassigned_team_work_items_only_for_chosen_teams_and_strictly_read_only(
    az: FakeAz, tmp_path: Path
) -> None:
    az.add_items(
        wi(60, "Harbor unassigned item", state="Triaged", priority=2, ac="- [ ] Check buoys"),
        wi(61, "Dock unassigned item", state="Active", priority=1, relations=[branch_rel(REPO_COVE)]),
        wi(62, "Secretly assigned item", state="Triaged", assigned={"id": MATE}),
    )
    az.replies[f"fjord/{AREA}/{TEAM_HARBOR}/_apis/wit/wiql::unassigned"] = {
        "workItems": [{"id": 60}, {"id": 62}]
    }
    az.replies[f"fjord/{AREA}/{TEAM_DOCK}/_apis/wit/wiql::unassigned"] = {
        "workItems": [{"id": 61}]
    }
    az.write()

    state = MeridianState(
        data=tmp_path / "data",
        scanner=lambda _: {"projects": [QUAY, COVE], "tasks": []},
    )
    # Before choosing any team, teams are discovered and unassigned list is empty.
    before = state.refresh(["quay"])
    assert {t["name"] for t in before["azure"]["teams"]} == {
        "Harbor Crew",
        "Dock & Pier's Team",
    }
    assert before["azure"]["unassigned"] == []

    # Choose both teams in save (including one whose area path has an apostrophe).
    ok, _ = state.save(0, {"azure": {"teams": {SCOPE: [TEAM_HARBOR, TEAM_DOCK]}}})
    assert ok
    after = state.refresh(["quay"])
    unassigned = {u["id"]: u for u in after["azure"]["unassigned"]}
    # #62 had System.AssignedTo set, so it is excluded; #60 and #61 are returned separately from tasks.
    assert set(unassigned) == {"ado:fjord#60", "ado:fjord#61"}
    assert after["tasks"] == []
    assert unassigned["ado:fjord#60"]["teamName"] == "Harbor Crew"
    assert unassigned["ado:fjord#60"]["project"] == ""
    assert unassigned["ado:fjord#60"]["candidates"] == ["cove", "quay"]
    assert unassigned["ado:fjord#60"]["unassigned"] is True
    assert unassigned["ado:fjord#61"]["teamName"] == "Dock & Pier's Team"
    assert unassigned["ado:fjord#61"]["project"] == "cove"

    # Verify WIQL properly escaped the apostrophe and used UNDER vs = correctly.
    wiql_bodies = [c["body"]["query"] for c in az.asked() if c["body"]]
    assert any("[System.AreaPath] UNDER 'Tide Pool\\Harbor'" in q for q in wiql_bodies)
    assert any("[System.AreaPath] = 'Tide Pool\\Dock''s Area'" in q for q in wiql_bodies)
    # Never any write / PATCH / assign call.
    assert all(
        c["args"][c["args"].index("--method") + 1] in ("get", "post")
        for c in az.asked()
        if c["args"][0] == "rest"
    )


# --- 5. Parents, children, and predecessors for campaigns and blockers ---


def test_parents_children_and_predecessors_feed_campaigns_and_blockers(
    az: FakeAz,
) -> None:
    az.add_items(
        wi(
            100,
            "Epic: Harbor overhaul",
            wi_type="Epic",
            state="In Progress",
            desc="Goal: Rebuild the north seawall.",
            assigned={"id": MATE},  # Owned by someone else; still forms an effort!
            relations=[
                wi_rel("System.LinkTypes.Hierarchy-Forward", 101),
                wi_rel("System.LinkTypes.Hierarchy-Forward", 102),
                wi_rel("System.LinkTypes.Hierarchy-Forward", 103),
                wi_rel("System.LinkTypes.Hierarchy-Forward", 104),
                wi_rel("System.LinkTypes.Hierarchy-Forward", 105),
            ],
        ),
        wi(
            101,
            "Pour foundation",
            state="Active",
            assigned={"id": ME},
            relations=[
                wi_rel("System.LinkTypes.Hierarchy-Reverse", 100),
                pr_rel(REPO_QUAY, 10),
            ],
        ),
        wi(
            102,
            "Set masonry",
            state="Triaged",
            assigned={"id": ME},
            relations=[
                wi_rel("System.LinkTypes.Hierarchy-Reverse", 100),
                wi_rel("System.LinkTypes.Dependency-Reverse", 101),  # Open predecessor -> blocks!
                wi_rel("System.LinkTypes.Dependency-Reverse", 104),  # Completed predecessor -> does NOT block!
                pr_rel(REPO_QUAY, 11),
            ],
        ),
        wi(
            103,
            "Mount lanterns",
            state="Triaged",
            assigned={"id": ME},
            relations=[
                wi_rel("System.LinkTypes.Hierarchy-Reverse", 100),
                wi_rel("System.LinkTypes.Dependency-Reverse", 102),
                pr_rel(REPO_QUAY, 12),
            ],
        ),
        wi(
            104,
            "Survey seabed",
            state="Shipped",
            closed_date="2026-03-05T14:00:00Z",
            relations=[pr_rel(REPO_QUAY, 9)],
        ),
        wi(
            105,
            "Gold-plated bollards",
            state="Won't Do",
            changed_date="2026-03-06T12:00:00Z",
            relations=[pr_rel(REPO_QUAY, 9)],
        ),
    )
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::assigned"] = {
        "workItems": [{"id": 101}, {"id": 102}, {"id": 103}]
    }
    az.write()

    result = hosts.AzureDevOps().open_work([QUAY, COVE])
    tasks = {t["id"]: t for t in result["tasks"]}
    assert tasks["ado:fjord#101"]["parent"] == "ado:fjord#100"
    assert tasks["ado:fjord#101"]["blockedBy"] == []
    assert tasks["ado:fjord#102"]["blockedBy"] == ["ado:fjord#101"]
    assert tasks["ado:fjord#102"]["status"] == "blocked"
    assert tasks["ado:fjord#103"]["blockedBy"] == ["ado:fjord#102"]

    assert len(result["efforts"]) == 1
    effort = result["efforts"][0]
    assert effort["id"] == "ado:fjord#100"
    assert effort["title"] == "Epic: Harbor overhaul"
    assert effort["goal"] == "Rebuild the north seawall."
    finished = {f["id"]: f for f in effort["finished"]}
    assert set(finished) == {"ado:fjord#104", "ado:fjord#105"}
    assert "dropped" not in finished["ado:fjord#104"]
    assert finished["ado:fjord#105"]["dropped"] is True


# --- 6. Completed work items in Watch, PR links, and non-collision with PR numbers ---


def test_completed_work_items_emit_activity_events_with_pr_links_and_respect_city_choices(
    az: FakeAz, tmp_path: Path
) -> None:
    recent = "2999-01-01T10:00:00Z"
    az.add_items(
        wi(
            7,  # Same number as PR #7 — must NEVER collide!
            "Repair north cleat",
            state="Shipped",
            assigned={"id": ME},
            closed_by={"id": ME},
            closed_date=recent,
            relations=[pr_rel(REPO_QUAY, 7)],
        ),
        wi(
            8,
            "Write harbor charter",
            state="Shipped",
            assigned={"id": ME},
            closed_by={"id": ME},
            closed_date=recent,
        ),
        wi(
            9,
            "Teammate's finished item",
            state="Shipped",
            assigned={"id": MATE},
            closed_by={"id": MATE},
            closed_date=recent,
            relations=[pr_rel(REPO_QUAY, 15)],
        ),
        wi(
            10,
            "Removed item never counts as completed",
            state="Won't Do",
            assigned={"id": ME},
            closed_by={"id": ME},
            closed_date=recent,
            relations=[pr_rel(REPO_QUAY, 16)],
        ),
    )
    az.replies[f"fjord/{AREA}/_apis/git/pullrequests"] = {
        "value": [
            {
                "pullRequestId": 7,
                "status": "completed",
                "title": "Fix north cleat",
                "createdBy": {"id": ME},
                "closedBy": {"id": ME},
                "closedDate": recent,
                "repository": {"id": REPO_QUAY},
            }
        ]
    }
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::completed"] = {
        "workItems": [{"id": 7}, {"id": 8}, {"id": 10}]
    }
    az.replies[f"fjord/{AREA}/_apis/git/repositories/{REPO_QUAY}/pullRequests/7/iterations"] = {
        "value": [{"id": 1}]
    }
    az.replies[
        f"fjord/{AREA}/_apis/git/repositories/{REPO_QUAY}/pullRequests/7/iterations/1/changes"
    ] = {"changeEntries": []}
    az.write()

    state = MeridianState(
        data=tmp_path / "data",
        scanner=lambda _: {
            "projects": [QUAY, COVE],
            "tasks": [{"id": "ado:fjord#9", "project": "quay", "source": "azure"}],
        },
    )
    # Save a city choice for ambiguous work item #8 ("cove").
    state.save(0, {"azure": {"cities": {"ado:fjord#8": "cove"}}})
    watch = Watch(state)
    watch.check()
    status = watch.status()
    assert not status["errors"]

    by_kind_num = {(e["kind"], e["number"]): e for e in status["events"]}
    assert set(by_kind_num) == {("pr", 7), ("workitem", 7), ("workitem", 8), ("workitem", 9)}
    assert by_kind_num[("workitem", 7)]["linkedPrs"] == [7]
    assert by_kind_num[("workitem", 7)]["personal"] is True
    assert by_kind_num[("workitem", 7)]["project"] == "quay"
    assert by_kind_num[("workitem", 8)]["project"] == "cove"
    assert by_kind_num[("workitem", 8)]["personal"] is True
    assert by_kind_num[("workitem", 9)]["personal"] is False

    # A later poll that discovers a linked PR on an already-recorded work item
    # merges linkedPrs into the journal so PR deduplication works across polls.
    az.add_items(
        wi(
            8,
            "Write harbor charter",
            state="Shipped",
            assigned={"id": ME},
            closed_by={"id": ME},
            closed_date=recent,
            relations=[pr_rel(REPO_COVE, 18)],
        )
    )
    az.write()
    watch.check()
    updated = {(e["kind"], e["number"]): e for e in watch.status()["events"]}
    assert updated[("workitem", 8)]["linkedPrs"] == [18]
    assert updated[("workitem", 8)]["personal"] is True


def test_completed_work_items_exhaust_more_than_100_items_and_watch_campaign_stops(
    az: FakeAz, tmp_path: Path
) -> None:
    recent = "2999-01-01T10:00:00Z"
    # 150 personal completions (> 100 single-page limit) plus a reassigned campaign
    # stop #500 closed by a teammate and a missing watched ID #999 (omitted cleanly).
    personal_items = [
        wi(
            n,
            f"Completed work item {n}",
            state="Shipped",
            assigned={"id": ME},
            closed_by={"id": ME},
            closed_date=recent,
            relations=[pr_rel(REPO_QUAY, 1000 + n)],
        )
        for n in range(1, 151)
    ]
    teammate_stop = wi(
        500,
        "Reassigned campaign stop",
        state="Shipped",
        assigned={"id": MATE},
        closed_by={"id": MATE},
        closed_date=recent,
        relations=[pr_rel(REPO_QUAY, 1500)],
        extra_fields={"System.TeamProject": "Tide Pool"},
    )
    other_project_item = wi(
        501,
        "Different Azure project",
        state="Shipped",
        assigned={"id": MATE},
        closed_by={"id": MATE},
        closed_date=recent,
        relations=[pr_rel(REPO_QUAY, 1501)],
        extra_fields={"System.TeamProject": "Other Harbor"},
    )
    az.add_items(*personal_items, teammate_stop, other_project_item)
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::completed"] = {
        "workItems": [{"id": n} for n in range(1, 151)]
    }
    az.write()

    state = MeridianState(
        data=tmp_path / "data",
        scanner=lambda _: {
            "projects": [QUAY, COVE],
            "tasks": [
                {"id": "ado:fjord#501", "project": "quay", "source": "azure"},
                {"id": "ado:fjord#999", "project": "quay", "source": "azure"},
            ],
        },
    )
    # #500 disappeared from assigned tasks after reassignment, remaining only on
    # the followed campaign's stops.
    state.save(
        0,
        {
            "campaign": {
                "id": "ado:fjord#400",
                "title": "North seawall",
                "project": "quay",
                "since": 1,
                "stops": [{"id": "ado:fjord#500", "title": "Reassigned campaign stop", "project": "quay"}],
            }
        },
    )
    watch = Watch(state)
    watch.check()
    status = watch.status()
    assert not status["errors"]

    wi_events = {e["number"]: e for e in status["events"] if e["kind"] == "workitem"}
    assert set(wi_events) == {*range(1, 151), 500}
    assert wi_events[150]["personal"] is True
    assert wi_events[500]["personal"] is False
    # Verify the WIQL query scoped to @Me and paginated with [System.Id] > 100.
    wiql_queries = [c["body"]["query"] for c in az.asked() if c["body"]]
    assert any(
        "([System.AssignedTo] = @Me OR [Microsoft.VSTS.Common.ClosedBy] = @Me)" in q
        for q in wiql_queries
    )
    assert any("[System.Id] > 100" in q for q in wiql_queries)


def test_completed_work_items_hold_watch_cursor_when_window_exceeds_page_cap(
    az: FakeAz, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(azure_work_items, "COMPLETED_PAGE", 5)
    monkeypatch.setattr(azure_work_items, "COMPLETED_MAX_PAGES", 2)
    recent = "2999-01-01T10:00:00Z"
    az.add_items(
        *[
            wi(
                n,
                f"Bulk completed {n}",
                state="Shipped",
                assigned={"id": ME},
                closed_by={"id": ME},
                closed_date=recent,
                relations=[pr_rel(REPO_QUAY, 2000 + n)],
            )
            for n in range(1, 13)
        ]
    )
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::completed"] = {
        "workItems": [{"id": n} for n in range(1, 13)]
    }
    az.write()

    state = MeridianState(
        data=tmp_path / "data",
        scanner=lambda _: {"projects": [QUAY, COVE], "tasks": []},
    )
    watch = Watch(state)
    initial_since = watch.fresh["since"]
    watch.check()
    status = watch.status()
    assert any("too many completed work items" in err for err in status["errors"])
    # The first 10 read items are still kept, and the cursor is held so items
    # 11 and 12 are not skipped permanently.
    nums = {e["number"] for e in status["events"] if e["kind"] == "workitem"}
    assert nums == set(range(1, 11))
    held = watch.data["accounts"]["azure"].get("held", {})
    assert held.get(QUAY_KEY) == initial_since
    assert held.get(COVE_KEY) == initial_since


def test_unresolved_multi_repo_completion_survives_cursor_advance_and_recovers_on_city_choice(
    az: FakeAz, tmp_path: Path
) -> None:
    now = dt.datetime.now(dt.UTC)
    # Completed 4 hours ago: inside Poll 1's 24h lookback, but strictly older than
    # the cursor Watch advances to (now - 30 min) after Poll 1 succeeds.
    closed_at = (
        (now - dt.timedelta(hours=4))
        .isoformat(timespec="seconds")
        .replace("+00:00", "Z")
    )
    az.add_items(
        wi(
            50,
            "Completed without repo links",
            state="Shipped",
            assigned={"id": ME},
            closed_by={"id": ME},
            closed_date=closed_at,
            changed_date=closed_at,
        )
    )
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::completed"] = {
        "workItems": [{"id": 50}]
    }
    az.write()

    state = MeridianState(
        data=tmp_path / "data",
        scanner=lambda _: {"projects": [QUAY, COVE], "tasks": []},
    )
    watch = Watch(state)
    watch.check()
    status1 = watch.status()
    assert not status1["errors"]
    assert status1["events"] == []
    # Persisted as a pending unresolved completion in activity.json and surfaced
    # in inventory.azure.ambiguous so the player can choose its city once.
    pending = watch.data["accounts"]["azure"].get("pending", [])
    assert [p["id"] for p in pending] == ["ado:fjord#50"]
    assert pending[0]["candidates"] == ["cove", "quay"]
    assert watch.data["accounts"]["azure"]["since"] > closed_at
    inv = state.inventory_response()
    assert [a["id"] for a in inv["azure"]["ambiguous"]] == ["ado:fjord#50"]
    assert inv["azure"]["ambiguous"][0]["completed"] is True

    # Simulate restart + player choosing "cove" after the cursor has moved past
    # closed_at, and even if Azure DevOps returns no new WIQL rows in Poll 2.
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::completed"] = {"workItems": []}
    az.write()
    state.save(0, {"azure": {"cities": {"ado:fjord#50": "cove"}}})

    watch2 = Watch(state)
    watch2.check()
    status2 = watch2.status()
    assert not status2["errors"]
    assert watch2.data["accounts"]["azure"].get("pending") == []
    wi_events = [e for e in status2["events"] if e["kind"] == "workitem"]
    assert len(wi_events) == 1
    assert wi_events[0]["number"] == 50
    assert wi_events[0]["project"] == "cove"
    assert wi_events[0]["repo"] == COVE_KEY
    assert wi_events[0]["at"] == closed_at
    assert wi_events[0]["personal"] is True

    # Also verify immediate local promotion via resolve_pending() without a poll.
    az.add_items(
        wi(
            52,
            "Second unresolved completion",
            state="Shipped",
            assigned={"id": ME},
            closed_by={"id": ME},
            closed_date=closed_at,
            changed_date=closed_at,
        )
    )
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::completed"] = {"workItems": [{"id": 52}]}
    az.write()
    # Force an earlier cursor so Poll 3 observes #52 fresh as pending.
    watch2.data["accounts"]["azure"]["since"] = (
        (now - dt.timedelta(hours=12))
        .isoformat(timespec="seconds")
        .replace("+00:00", "Z")
    )
    watch2.check()
    assert [p["id"] for p in watch2.data["accounts"]["azure"].get("pending", [])] == [
        "ado:fjord#52"
    ]
    saved = state.load_save()
    state.save(
        saved["version"],
        {"azure": {"cities": {"ado:fjord#50": "cove", "ado:fjord#52": "quay"}}},
    )
    assert watch2.resolve_pending() is True
    assert watch2.data["accounts"]["azure"].get("pending") == []
    promoted = {
        e["number"]: e for e in watch2.status()["events"] if e["kind"] == "workitem"
    }
    assert promoted[52]["project"] == "quay"
    assert promoted[52]["repo"] == QUAY_KEY
    assert promoted[52]["personal"] is True


def test_late_pr_link_on_previously_paid_completion_reaches_journal_after_overlap_window(
    az: FakeAz, tmp_path: Path
) -> None:
    now = dt.datetime.now(dt.UTC)
    closed_at = (
        (now - dt.timedelta(hours=4))
        .isoformat(timespec="seconds")
        .replace("+00:00", "Z")
    )
    linked_at = (
        (now - dt.timedelta(minutes=5))
        .isoformat(timespec="seconds")
        .replace("+00:00", "Z")
    )
    # Poll 1: #80 completes 4 hours ago with no PR link yet (city resolved via branch).
    az.add_items(
        wi(
            80,
            "Repair east beacon",
            state="Shipped",
            assigned={"id": ME},
            closed_by={"id": ME},
            closed_date=closed_at,
            changed_date=closed_at,
            relations=[branch_rel(REPO_QUAY)],
        )
    )
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::completed"] = {
        "workItems": [{"id": 80}]
    }
    az.write()

    state = MeridianState(
        data=tmp_path / "data",
        scanner=lambda _: {"projects": [QUAY, COVE], "tasks": []},
    )
    watch = Watch(state)
    watch.check()
    # Cursor is now at now - 30 min (strictly newer than closed_at).
    assert watch.data["accounts"]["azure"]["since"] > closed_at
    first_wi = next(e for e in watch.status()["events"] if e["kind"] == "workitem")
    assert first_wi["number"] == 80
    assert "linkedPrs" not in first_wi

    # After the 30-minute overlap window passes, PR #88 is linked to #80
    # (updating ChangedDate while preserving original ClosedDate) and PR #88
    # merges. Meanwhile, an unrelated old work item #81 (never paid/observed)
    # also gains a PR link to #89.
    az.add_items(
        wi(
            80,
            "Repair east beacon",
            state="Shipped",
            assigned={"id": ME},
            closed_by={"id": ME},
            closed_date=closed_at,
            changed_date=linked_at,
            relations=[branch_rel(REPO_QUAY), pr_rel(REPO_QUAY, 88)],
        ),
        wi(
            81,
            "Ancient unpaid work item",
            state="Shipped",
            assigned={"id": ME},
            closed_by={"id": ME},
            closed_date=closed_at,
            changed_date=linked_at,
            relations=[pr_rel(REPO_QUAY, 89)],
        ),
    )
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::completed"] = {
        "workItems": [{"id": 80}, {"id": 81}]
    }
    az.replies[f"fjord/{AREA}/_apis/git/pullrequests"] = {
        "value": [
            {
                "pullRequestId": 88,
                "status": "completed",
                "title": "East beacon fix",
                "createdBy": {"id": ME},
                "closedBy": {"id": ME},
                "closedDate": linked_at,
                "repository": {"id": REPO_QUAY},
            },
            {
                "pullRequestId": 89,
                "status": "completed",
                "title": "New work linked to ancient item",
                "createdBy": {"id": ME},
                "closedBy": {"id": ME},
                "closedDate": linked_at,
                "repository": {"id": REPO_QUAY},
            },
        ]
    }
    az.replies[f"fjord/{AREA}/_apis/git/repositories/{REPO_QUAY}/pullRequests/88/iterations"] = {
        "value": [{"id": 1}]
    }
    az.replies[
        f"fjord/{AREA}/_apis/git/repositories/{REPO_QUAY}/pullRequests/88/iterations/1/changes"
    ] = {"changeEntries": []}
    az.replies[f"fjord/{AREA}/_apis/git/repositories/{REPO_QUAY}/pullRequests/89/iterations"] = {
        "value": [{"id": 1}]
    }
    az.replies[
        f"fjord/{AREA}/_apis/git/repositories/{REPO_QUAY}/pullRequests/89/iterations/1/changes"
    ] = {"changeEntries": []}
    az.write()

    watch.check()
    by_kind_num = {(e["kind"], e["number"]): e for e in watch.status()["events"]}
    # #80 keeps its original personal completion and now carries linkedPrs=[88].
    assert by_kind_num[("workitem", 80)]["linkedPrs"] == [88]
    assert by_kind_num[("workitem", 80)]["personal"] is True
    assert by_kind_num[("workitem", 80)]["at"] == closed_at
    assert ("pr", 88) in by_kind_num
    assert ("pr", 89) in by_kind_num
    # Ancient unpaid #81 was never observed or paid, so it is NOT recorded as earned.
    assert ("workitem", 81) not in by_kind_num

    # Also verify save-only paid work item (e.g. fresh activity.json): Watch keeps
    # a linkOnly record so applyActivity reconciles linkedPrs without paying #80 again.
    fresh_state = MeridianState(
        data=tmp_path / "fresh-data",
        scanner=lambda _: {"projects": [QUAY, COVE], "tasks": []},
    )
    fresh_state.save(
        0,
        {
            "history": [
                {
                    "kind": "complete",
                    "task": "ado:fjord#80",
                    "project": "quay",
                    "gold": 10,
                    "origin": "workitem",
                }
            ]
        },
    )
    fresh_watch = Watch(fresh_state)
    fresh_watch.data["accounts"] = {
        "azure": {
            "viewer": "me@example.com",
            "checked": None,
            "since": (
                (now - dt.timedelta(minutes=30))
                .isoformat(timespec="seconds")
                .replace("+00:00", "Z")
            ),
        }
    }
    fresh_watch.check()
    fresh_events = {(e["kind"], e["number"]): e for e in fresh_watch.status()["events"]}
    assert fresh_events[("workitem", 80)]["linkOnly"] is True
    assert fresh_events[("workitem", 80)]["personal"] is False
    assert fresh_events[("workitem", 80)]["linkedPrs"] == [88]
    assert ("workitem", 81) not in fresh_events


def test_unassigned_team_work_item_fetches_completed_and_open_predecessors(
    az: FakeAz, tmp_path: Path
) -> None:
    az.add_items(
        wi(60, "Completed predecessor", state="Shipped", closed_date="2026-03-08T10:00:00Z"),
        wi(
            61,
            "Ready team story",
            state="Triaged",
            relations=[
                branch_rel(REPO_COVE),
                wi_rel("System.LinkTypes.Dependency-Reverse", 60),
            ],
        ),
        wi(64, "Still active predecessor", state="Active"),
        wi(
            63,
            "Blocked team story",
            state="Triaged",
            relations=[
                branch_rel(REPO_COVE),
                wi_rel("System.LinkTypes.Dependency-Reverse", 64),
            ],
        ),
    )
    # No assigned items at all; only team unassigned items are returned.
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::assigned"] = {"workItems": []}
    az.replies[f"fjord/{AREA}/{TEAM_DOCK}/_apis/wit/wiql::unassigned"] = {
        "workItems": [{"id": 61}, {"id": 63}]
    }
    az.write()

    state = MeridianState(
        data=tmp_path / "data",
        scanner=lambda _: {"projects": [QUAY, COVE], "tasks": []},
    )
    ok, _ = state.save(0, {"azure": {"teams": {SCOPE: [TEAM_DOCK]}}})
    assert ok
    refreshed = state.refresh(["cove"])
    unassigned = {u["id"]: u for u in refreshed["azure"]["unassigned"]}
    # #60 was fetched and recognized as Completed, so #61 is NOT blocked.
    assert unassigned["ado:fjord#61"]["status"] == "todo"
    assert unassigned["ado:fjord#61"]["blockedBy"] == []
    # #64 is still Active, so #63 stays blocked on #64.
    assert unassigned["ado:fjord#63"]["status"] == "blocked"
    assert unassigned["ado:fjord#63"]["blockedBy"] == ["ado:fjord#64"]


def test_unresolved_historical_two_repo_linkage_update_never_becomes_payable(
    az: FakeAz, tmp_path: Path
) -> None:
    import activity as activity_mod
    import azure_activity

    dec1 = "2026-12-01T10:00:00Z"
    dec29 = "2026-12-29T10:00:00Z"
    dec30 = "2026-12-30T10:00:00Z"
    az.add_items(
        wi(
            90,
            "December 1 completed item linked to two repos on Dec 30",
            state="Shipped",
            assigned={"id": ME},
            closed_by={"id": ME},
            closed_date=dec1,
            changed_date=dec30,
            relations=[pr_rel(REPO_QUAY, 91), pr_rel(REPO_COVE, 92)],
        )
    )
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::completed"] = {
        "workItems": [{"id": 90}]
    }
    az.write()

    # Direct fetch emits the unresolved historical linkage update strictly as
    # linkOnly=True, personal=False (never payable).
    fetched = azure_activity.fetch([QUAY, COVE], dec29)
    assert fetched["events"] == []
    assert len(fetched["unresolved"]) == 1
    assert fetched["unresolved"][0]["id"] == "ado:fjord#90"
    assert fetched["unresolved"][0]["linkOnly"] is True
    assert fetched["unresolved"][0]["personal"] is False
    assert fetched["unresolved"][0]["linkedPrs"] == [91, 92]

    # Watch ignores unpaid historical linkage updates: not stored in pending,
    # not shown in ambiguous banner, and never promoted to payable after city choice.
    state = MeridianState(
        data=tmp_path / "data",
        scanner=lambda _: {"projects": [QUAY, COVE], "tasks": []},
    )
    watch = Watch(state)
    watch.data["accounts"] = {
        "azure": {"viewer": "me@example.com", "checked": None, "since": dec29}
    }
    watch.check()
    assert watch.status()["events"] == []
    assert watch.data["accounts"]["azure"].get("pending", []) == []
    assert state.inventory_response()["azure"]["ambiguous"] == []

    state.save(0, {"azure": {"cities": {"ado:fjord#90": "cove"}}})
    watch.check()
    assert watch.status()["events"] == []

    # Even if a linkOnly pending entry is passed directly into _promote_pending,
    # promotion preserves linkOnly=True and personal=False (0 gold).
    promoted_log: dict[str, dict] = {}
    pending_map = {"ado:fjord#90": dict(fetched["unresolved"][0])}
    assert activity_mod._promote_pending(
        pending_map,
        promoted_log,
        {"ado:fjord#90": "cove"},
        {"quay": QUAY, "cove": COVE},
        "azure",
    )
    assert promoted_log["ado:fjord#90"]["linkOnly"] is True
    assert promoted_log["ado:fjord#90"]["personal"] is False
    assert promoted_log["ado:fjord#90"]["linkedPrs"] == [91, 92]

    # When #90 WAS already paid in save.json, Watch keeps a linkOnly event with
    # linkedPrs=[91, 92] so neither PR pays a second time without prompting for a city.
    paid_state = MeridianState(
        data=tmp_path / "paid-data",
        scanner=lambda _: {"projects": [QUAY, COVE], "tasks": []},
    )
    paid_state.save(
        0,
        {
            "history": [
                {
                    "kind": "complete",
                    "task": "ado:fjord#90",
                    "project": "quay",
                    "gold": 10,
                    "origin": "workitem",
                }
            ]
        },
    )
    paid_watch = Watch(paid_state)
    paid_watch.data["accounts"] = {
        "azure": {"viewer": "me@example.com", "checked": None, "since": dec29}
    }
    paid_watch.check()
    paid_events = {(e["kind"], e["number"]): e for e in paid_watch.status()["events"]}
    assert paid_events[("workitem", 90)]["linkOnly"] is True
    assert paid_events[("workitem", 90)]["personal"] is False
    assert paid_events[("workitem", 90)]["linkedPrs"] == [91, 92]
    assert paid_watch.data["accounts"]["azure"].get("pending", []) == []


def test_watch_reconciles_journaled_work_item_city_when_player_changes_city(
    az: FakeAz, tmp_path: Path
) -> None:
    recent = "2999-01-01T10:00:00Z"
    az.add_items(
        wi(
            55,
            "Moved between sibling cities",
            state="Shipped",
            assigned={"id": ME},
            closed_by={"id": ME},
            closed_date=recent,
            changed_date=recent,
            relations=[branch_rel(REPO_QUAY)],
        )
    )
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::completed"] = {"workItems": [{"id": 55}]}
    az.write()

    state = MeridianState(
        data=tmp_path / "data",
        scanner=lambda _: {"projects": [QUAY, COVE], "tasks": []},
    )
    watch = Watch(state)
    watch.check()
    ev1 = next(e for e in watch.status()["events"] if e["kind"] == "workitem")
    assert ev1["project"] == "quay"
    assert ev1["repo"] == QUAY_KEY

    # Player overrides #55 to sibling city "cove" after the watch already journaled it.
    state.save(0, {"azure": {"cities": {"ado:fjord#55": "cove"}}})
    assert watch.resolve_pending() is True
    ev2 = next(e for e in watch.status()["events"] if e["kind"] == "workitem")
    assert ev2["project"] == "cove"
    assert ev2["repo"] == COVE_KEY
    assert ev2["personal"] is True
    assert ev2["at"] == recent


def test_github_only_inventory_has_no_azure_section(tmp_path: Path) -> None:
    state = MeridianState(
        data=tmp_path / "data",
        scanner=lambda _: {
            "projects": [{"id": "alpha", "name": "Alpha", "repo": "team/alpha"}],
            "tasks": [],
        },
    )
    inv = state.inventory_response()
    assert "azure" not in inv
    assert not (tmp_path / "data" / "azure.json").exists()


# --- What is left, and which completed pull requests are linked ---


def completed(number: int, repo: str = REPO_QUAY, **fields) -> dict:
    return {
        "pullRequestId": number,
        "status": "completed",
        "title": f"Change {number}",
        "closedDate": f"2026-03-{number:02}T09:00:00Z",
        "repository": {"id": repo},
        **fields,
    }


def linked(az: FakeAz, *relations: list[dict], pulls: dict) -> list[dict]:
    az.add_items(
        *(
            wi(60 + n, f"Item {n}", assigned={"id": ME}, relations=[branch_rel(REPO_QUAY), *links])
            for n, links in enumerate(relations)
        )
    )
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::assigned"] = {
        "workItems": [{"id": 60 + n} for n in range(len(relations))]
    }
    az.replies[f"fjord/{AREA}/_apis/git/pullrequests"] = pulls
    az.write()
    result = hosts.open_work([QUAY, COVE])
    assert not result["errors"]
    return sorted(result["tasks"], key=lambda t: t["id"])


def test_completed_pull_requests_linked_to_a_work_item_are_counted(az: FakeAz) -> None:
    two, none, old, other = linked(
        az,
        [pr_rel(REPO_QUAY, 3), pr_rel(REPO_QUAY, 8), pr_rel(REPO_QUAY, 90)],
        [],
        [pr_rel(REPO_QUAY, 2)],
        [pr_rel(REPO_QUAY, 12)],
        pulls={
            "value": [completed(3), completed(8), completed(2, REPO_COVE), completed(12, status="abandoned")]
        },
    )
    assert two["merged"]["count"] == 2
    assert [(p["number"], p["title"], p["at"]) for p in two["merged"]["pulls"]] == [
        (8, "Change 8", "2026-03-08T09:00:00Z"),
        (3, "Change 3", "2026-03-03T09:00:00Z"),
    ]
    assert two["merged"]["pulls"][0]["url"] == (
        "https://dev.azure.com/fjord/tide%20pool/_git/quay/pullrequest/8"
    )
    assert none["merged"]["count"] == 0
    # A link that isn't among the latest could be an older one that completed.
    assert "merged" not in old
    assert "merged" not in other


def test_the_count_stands_when_a_pull_request_is_no_longer_among_the_latest(
    az: FakeAz, tmp_path: Path
) -> None:
    state = MeridianState(
        data=tmp_path / "data",
        scanner=lambda _: {"projects": [QUAY, COVE], "tasks": []},
    )
    links = [pr_rel(REPO_QUAY, 3), pr_rel(REPO_QUAY, 5), pr_rel(REPO_QUAY, 8)]

    def read(*pulls: dict) -> tuple[int, list[int]]:
        az.replies[f"fjord/{AREA}/_apis/git/pullrequests"] = {"value": list(pulls)}
        az.write()
        [task] = state.refresh(["quay"])["tasks"]
        return task["merged"]["count"], [p["number"] for p in task["merged"]["pulls"]]

    linked(az, links, pulls={"value": []})
    assert read(completed(3), completed(5)) == (2, [5, 3])
    assert read() == (2, [5, 3])
    assert read(completed(8)) == (3, [8, 5, 3])


def test_the_count_stands_wherever_a_work_item_is_listed(az: FakeAz, tmp_path: Path) -> None:
    (tmp_path / "data").mkdir()
    (tmp_path / "data" / "azure.json").write_text(
        '{"version": 1, "scopes": {"old": null, "odd": {"unassigned": [null]}}}', encoding="utf-8"
    )
    state = MeridianState(
        data=tmp_path / "data",
        scanner=lambda _: {"projects": [QUAY, COVE], "tasks": []},
    )
    state.save(0, {"azure": {"teams": {SCOPE: [TEAM_HARBOR]}}})
    links = [pr_rel(REPO_QUAY, 3), pr_rel(REPO_QUAY, 5)]
    teams = f"fjord/{AREA}/{TEAM_HARBOR}/_apis/wit/wiql::unassigned"
    mine = f"fjord/{AREA}/_apis/wit/wiql::assigned"

    def read(pulls: dict) -> dict[str, tuple[str, int]]:
        az.replies[f"fjord/{AREA}/_apis/git/pullrequests"] = pulls
        az.write()
        seen = state.refresh(["quay"])
        places = {"mine": seen["tasks"], **seen["azure"]}
        return {
            item["id"][-2:]: (place, item.get("merged", {}).get("count"))
            for place in ("mine", "unassigned", "ambiguous")
            for item in places[place]
        }

    # Nobody has taken 80. 81 could belong to either project.
    az.add_items(
        wi(80, "Oil the hinge", relations=links),
        wi(81, "Ring the bell", assigned={"id": ME}, relations=[*links, branch_rel(REPO_COVE)]),
    )
    az.replies[teams] = {"workItems": [{"id": 80}]}
    az.replies[mine] = {"workItems": [{"id": 81}]}
    both = {"80": ("unassigned", 2), "81": ("ambiguous", 2)}
    assert read({"value": [completed(3), completed(5)]}) == both
    assert read({"value": [completed(5)]}) == both
    assert read({"fail": "ERROR: Service unavailable"}) == both

    # The count goes with an item that someone takes.
    az.add_items(wi(80, "Oil the hinge", assigned={"id": ME}, relations=links))
    az.replies[teams] = {"workItems": []}
    az.replies[mine] = {"workItems": [{"id": 80}, {"id": 81}]}
    assert read({"value": [completed(5)]}) == {**both, "80": ("mine", 2)}


def test_unreadable_pull_requests_leave_the_count_unknown(az: FakeAz) -> None:
    item, plain = linked(
        az, [pr_rel(REPO_QUAY, 3)], [], pulls={"fail": "ERROR: Service unavailable"}
    )
    assert "merged" not in item
    assert plain["merged"]["count"] == 0


def test_finished_pull_requests_are_not_read_when_nothing_links_to_one(az: FakeAz) -> None:
    linked(az, [], pulls={"value": []})
    asked = [c for c in az.asked() if "searchCriteria.status=completed" in json.dumps(c)]
    assert asked == []


def test_headings_in_a_description_say_what_done_looks_like_and_what_is_left(az: FakeAz) -> None:
    az.add_items(
        wi(
            70,
            "Ring the bell",
            assigned={"id": ME},
            desc="<h2>Done when</h2><ul><li>It rings</li><li>It is loud</li></ul>"
            "<h2>What&rsquo;s left</h2><ul><li>Hear it from the pier</li></ul><p>Thanks</p>",
            relations=[branch_rel(REPO_QUAY)],
        )
    )
    az.replies[f"fjord/{AREA}/_apis/wit/wiql::assigned"] = {"workItems": [{"id": 70}]}
    az.write()
    [task] = hosts.open_work([QUAY])["tasks"]
    assert task["checklist"] == [
        {"text": "It rings", "done": False},
        {"text": "It is loud", "done": False},
    ]
    assert task["remaining"] == ["Hear it from the pier"]
    assert "#" not in task["notes"]


def test_a_smaller_heading_stays_inside_its_section() -> None:
    boxes = "<ul><li>[x] It rings</li><li>[ ] It is loud</li></ul>"
    nested = f"<h2>Acceptance criteria</h2><h3>Behavior</h3>{boxes}<h2>Notes</h2><ul><li>[ ] No</li></ul>"
    assert azure_work_items.acceptance_checklist("", nested) == [
        {"text": "It rings", "done": True},
        {"text": "It is loud", "done": False},
    ]
    left = "<H1 class='a'>What remains</H1><h4>Sound</h4><ul><li>Hear it</li></ul><h1>Notes</h1><ul><li>No</li></ul>"
    assert inventory.remaining(azure_work_items.outline(left)) == ["Hear it"]


def test_a_long_list_of_criteria_is_kept_whole() -> None:
    criteria = "".join(f"<li>Part {n}</li>" for n in range(30))
    assert len(azure_work_items.acceptance_checklist(f"<ul>{criteria}</ul>")) == 30
