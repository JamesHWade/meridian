from __future__ import annotations

import json
import shutil
from pathlib import Path

import pytest

import github_activity
import github_issues
import github_signals
import hosts
import inventory
import reviews
import signals
from activity import Watch
from identity import identify
from server import MeridianState
from test_inventory import _git_project, _ticket

QUAY = "https://dev.azure.com/Fjord/Tide%20Pool/_git/Quay"
QUAY_KEY = "dev.azure.com/fjord/tide%20pool/quay"


@pytest.mark.parametrize(
    "url",
    [
        QUAY,
        "https://Fjord@dev.azure.com/Fjord/Tide%20Pool/_git/Quay/",
        "https://dev.azure.com/Fjord/Tide Pool/_git/Quay",
        "https://dev.azure.com/Fjord/Tide%20Pool/_git/_full/Quay",
        "https://fjord.visualstudio.com/Tide%20Pool/_git/Quay",
        "https://fjord.visualstudio.com/DefaultCollection/Tide%20Pool/_git/Quay",
        "git@ssh.dev.azure.com:v3/Fjord/Tide%20Pool/Quay",
        "git@ssh.dev.azure.com:v3/Fjord/Tide Pool/Quay",
        "ssh://git@ssh.dev.azure.com/v3/Fjord/Tide%20Pool/Quay",
        "Fjord@vs-ssh.visualstudio.com:v3/Fjord/Tide%20Pool/Quay",
        "ssh://fjord@vs-ssh.visualstudio.com:22/DefaultCollection/Tide%20Pool/_ssh/Quay",
    ],
)
def test_every_azure_address_names_the_same_repository(url: str) -> None:
    found = identify(url)
    assert found and (found.kind, found.key, found.repo) == ("azure", QUAY_KEY, "")
    assert found.public()["name"] == "Azure DevOps"


def test_an_azure_repository_named_like_its_project_can_leave_it_out() -> None:
    for url in (
        "https://dev.azure.com/fjord/_git/My%20Port",
        "https://fjord.visualstudio.com/_git/My%20Port",
        "https://dev.azure.com/fjord/My%20Port/_git/My%20Port",
    ):
        assert identify(url).key == "dev.azure.com/fjord/my%20port/my%20port"


@pytest.mark.parametrize(
    ("url", "kind", "key", "repo"),
    [
        ("https://github.com/Me/Port.git", "github", "github.com/me/port", "me/port"),
        ("git@github.com:Me/Port.git", "github", "github.com/me/port", "me/port"),
        ("https://x:secret@gitlab.com/me/port.git", "other", "gitlab.com/me/port", ""),
        ("https://dev.azure.com/fjord", "other", "dev.azure.com/fjord", ""),
        (
            "https://dev.azure.com.evil.example/a/b/_git/c",
            "other",
            "dev.azure.com.evil.example/a/b/_git/c",
            "",
        ),
    ],
)
def test_other_addresses(url: str, kind: str, key: str, repo: str) -> None:
    found = identify(url)
    assert found and (found.kind, found.key, found.repo) == (kind, key, repo)


def test_addresses_that_name_no_host() -> None:
    for url in ("", "../port", "/srv/port.git", "file:///srv/port", "https://[bad/x"):
        assert identify(url) is None


def ids(state: MeridianState) -> dict[str, str]:
    state._scan()
    return {p["path"]: p["id"] for p in state.inventory_response()["projects"]}


def realm(tmp_path: Path) -> tuple[Path, Path]:
    data = tmp_path / "data"
    data.mkdir()
    (data / "portfolio.json").write_text(
        '{"groups": ["azure", "lab"]}', encoding="utf-8"
    )
    return tmp_path / "Projects", data


def test_a_same_named_project_on_another_host_never_takes_an_id(tmp_path: Path) -> None:
    root, data = realm(tmp_path)
    port = _git_project(root, "lab/port", remote="https://github.com/me/port.git")
    _ticket(port, "loop", "01-step.md", "# Step\n\nStatus: ready-for-agent\n")
    # A save from before this file existed gets the ids it already had.
    assert ids(MeridianState(root=root, data=data)) == {"lab/port": "port"}

    # The new checkout sorts first, which used to give it the id.
    other = _git_project(root, "azure/port", remote=QUAY)
    _ticket(other, "loop", "01-step.md", "# Step\n\nStatus: ready-for-agent\n")
    both = {"azure/port": "port-2", "lab/port": "port"}
    state = MeridianState(root=root, data=data)
    assert ids(state) == both
    tasks = {t["id"]: t["project"] for t in state.inventory_response()["tasks"]}
    assert set(tasks.values()) == {"port", "port-2"} and len(tasks) == 2

    # Not even when the first one is away, and it gets its own back.
    shutil.move(port, tmp_path / "away")
    assert ids(MeridianState(root=root, data=data)) == {"azure/port": "port-2"}
    shutil.move(tmp_path / "away", port)
    assert ids(MeridianState(root=root, data=data)) == both


def test_a_folder_keeps_its_progress_unless_it_moves_to_another_host(
    tmp_path: Path,
) -> None:
    root, data = realm(tmp_path)

    def remote(url: str) -> dict[str, str]:
        shutil.rmtree(root, ignore_errors=True)
        _git_project(root, "port", remote=url)
        return ids(MeridianState(root=root, data=data))

    assert remote("") == {"port": "port"}
    assert remote("https://github.com/me/port.git") == {"port": "port"}
    assert remote("https://github.com/team/harbor.git") == {"port": "port"}
    assert remote("") == {"port": "port"}
    assert remote(QUAY) == {"port": "port-2"}
    # Losing the remote says nothing new, so the latest owner stays.
    assert remote("") == {"port": "port-2"}
    assert remote(QUAY) == {"port": "port-2"}
    assert remote("https://github.com/team/harbor.git") == {"port": "port"}
    assert remote("") == {"port": "port"}


def test_a_damaged_record_is_left_alone(tmp_path: Path) -> None:
    root, data = realm(tmp_path)
    _git_project(root, "port", remote=QUAY)
    (data / "projects.json").write_text("broken", encoding="utf-8")
    assert ids(MeridianState(root=root, data=data)) == {"port": "port"}
    assert (data / "projects.json").read_text(encoding="utf-8") == "broken"


def test_an_unread_host_is_a_local_project_that_says_so(tmp_path: Path) -> None:
    root, data = realm(tmp_path)
    _git_project(root, "quay", remote=QUAY)
    _git_project(root, "reef", remote="https://gitlab.com/team/reef.git")
    _git_project(root, "port", remote="https://github.com/me/port.git")
    _git_project(root, "cove")
    state = MeridianState(root=root, data=data, fetcher=pytest.fail)
    projects = {p["id"]: p for p in state.inventory_response()["projects"]}
    assert projects["quay"]["repo"] == "" and projects["cove"]["host"] is None
    assert projects["quay"]["host"] == {
        "kind": "azure",
        "name": "Azure DevOps",
        "key": QUAY_KEY,
        "reads": False,
        # Its completed pull requests and work items are read all the same.
        "merges": True,
        "work": True,
    }
    assert projects["reef"]["host"] == {
        "kind": "other",
        "name": "gitlab.com",
        "key": "gitlab.com/team/reef",
        "reads": False,
        "merges": False,
        "work": False,
    }
    assert projects["port"]["host"]["reads"] is True
    assert state.refresh(["reef", "cove"])["errors"] == {}


def test_cached_issues_stay_with_the_project_they_came_from(tmp_path: Path) -> None:
    project = {"id": "port", "name": "Port", "repo": "me/port"}
    row = {"synced": "2026-12-01", "tasks": [{"id": "gh:me/port#1"}]}

    def tasks(cached: dict, project: dict) -> list:
        (tmp_path / "github.json").write_text(
            json.dumps({"projects": {"port": {**row, **cached}}}), encoding="utf-8"
        )
        state = MeridianState(
            data=tmp_path, scanner=lambda _: {"projects": [project], "tasks": []}
        )
        return state.inventory_response()["tasks"]

    host = {"kind": "github", "name": "GitHub", "key": "github.com/me/port"}
    assert tasks({"repo": "me/port"}, {**project, "host": host})
    assert tasks({"repo": "me/port"}, project)
    assert tasks({"repo": "me/port", "key": "github.com/me/port"}, project)
    assert not tasks({"repo": "me/port", "key": "gitlab.com/me/port"}, project)
    assert not tasks({"repo": "me/port"}, {**project, "repo": ""})


def test_azure_names_reach_no_public_service(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    root, data = realm(tmp_path)
    quay = _git_project(root, "quay", remote=QUAY)
    (quay / "package.json").write_text(
        '{"name": "@fjord/quay", "version": "1.0.0"}', encoding="utf-8"
    )
    (quay / "package-lock.json").write_text(
        json.dumps(
            {
                "lockfileVersion": 3,
                "packages": {
                    "node_modules/left-pad": {
                        "version": "1.3.0",
                        "resolved": "https://registry.npmjs.org/left-pad.tgz",
                    },
                    "node_modules/@fjord/tide": {
                        "version": "1.0.0",
                        "resolved": "https://pkgs.dev.azure.com/fjord/tide.tgz",
                    },
                },
            }
        ),
        encoding="utf-8",
    )
    state = MeridianState(root=root, data=data)
    sent: list[str] = []

    def http(url: str, **options: object) -> tuple[int, bytes]:
        sent.append(url + repr(options))
        return 200, b"{}"

    def gh(*args: object, **_: object) -> None:
        sent.append(repr(args))
        raise OSError("offline")

    for module in (github_issues, github_activity):
        monkeypatch.setattr(module, "_run_gh", gh)
    monitor = signals.SignalMonitor(
        state,
        health_fetcher=lambda targets, **_: github_signals.fetch_github_signals(
            targets, run_gh=gh, run_rest=gh
        ),
        osv_fetcher=lambda path, **k: signals.fetch_osv_for_checkout(
            path, http=http, **k
        ),
        package_fetcher=lambda pkg: signals.fetch_package_metrics(pkg, http=http),
        outreach_fetcher=lambda *a: signals.fetch_outreach(*a, http=http),
    )
    # An answer left from when this folder was a public GitHub project.
    monitor.data["cities"]["quay"] = {"github": {"isPrivate": False}}
    monitor.check(force=True)
    assert monitor.data["checked"] and not monitor.errors
    state.refresh(["quay"])
    Watch(state).check()
    assert "left-pad" in sent[0], "the fake network was really in use"
    said = " ".join(sent).lower()
    assert not any(name in said for name in ("fjord", "tide", "quay"))


def test_github_is_never_asked_about_another_host(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(github_issues, "_run_gh", pytest.fail)
    azure = {"id": "a", "repo": "fjord/quay", "host": {"kind": "azure", "key": QUAY_KEY}}
    # A portfolio written by hand could follow an address on another host.
    port = inventory._parse_watchports([{"repo": "dev.azure.com/fjord"}])[0]
    result = github_issues.fetch([azure, {"id": "b", "repo": port["repo"]}])
    assert set(result["errors"]) == {"a", "b"} and hosts.reader(azure) is None


def test_a_second_host_needs_only_the_interface(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    class Azure:
        kind, name, page = "azure", "Azure DevOps", 100

        def owns(self, project):
            return (project.get("host") or {}).get("kind") == self.kind

        def pull(self, url):
            return hosts.Pull(QUAY_KEY, 7) if url == "https://azure/7" else None

        def open_work(self, projects):
            assert [p["id"] for p in projects] == ["quay"]
            task = {"id": "azure:1", "project": "quay", "title": "Moor"}
            return {
                "tasks": [task],
                "efforts": [],
                "errors": {},
                "fetched": ["quay"],
                "truncated": [],
            }

        def checks(self, pull):
            return {"title": "Moor the ferry"}, {"state": "passed"}

        def changes(self, pull, page):
            return []

    monkeypatch.setattr(hosts, "HOSTS", (*hosts.HOSTS, Azure()))
    root, data = realm(tmp_path)
    quay = _git_project(root, "quay", remote=QUAY)
    state = MeridianState(root=root, data=data)
    assert [t["id"] for t in state.refresh(["quay"])["tasks"]] == ["azure:1"]
    again = MeridianState(root=root, data=data).inventory_response()
    assert [t["id"] for t in again["tasks"]] == ["azure:1"]
    project = again["projects"][0]
    assert project["host"]["reads"] is True

    pull = {"number": 7, "url": "https://azure/7"}
    result = reviews.pull_request(pull, reviews.own_repos(quay, project))
    assert result["pull"]["title"] == "Moor the ferry" and not result["problems"]


def test_each_host_reports_on_its_own_projects_without_making_them_public(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    class Host:
        def __init__(self, kind: str) -> None:
            self.kind = kind

        def owns(self, project):
            return (project.get("host") or {}).get("kind") == self.kind

        def health(self, projects, *, previous=None, now=None):
            # Even a host that calls a project public can't have it looked up.
            answer = {"isPrivate": False, "ci": {"state": self.kind}, "checkedAt": now}
            return {p["id"]: answer for p in projects}, [self.kind + " was slow"]

    monkeypatch.setattr(hosts, "HOSTS", (Host("github"), Host("azure")))
    root, data = realm(tmp_path)
    for name, url in (("quay", QUAY), ("port", "https://github.com/me/port.git")):
        folder = _git_project(root, name, remote=url)
        (folder / "package.json").write_text(
            json.dumps({"name": name, "version": "1.0.0"}), encoding="utf-8"
        )
    _git_project(root, "cove")
    looked_up: list[str] = []
    outreach: list[str] = []
    monitor = signals.SignalMonitor(
        MeridianState(root=root, data=data),
        osv_fetcher=lambda *a, **k: {},
        package_fetcher=lambda pkg: looked_up.append(pkg["name"]),
        outreach_fetcher=lambda config, projects, public: (
            outreach.extend(p["id"] for p in public) or {}
        ),
    )
    result = monitor.check(force=True)
    states = {
        name: (city.get("github") or {}).get("ci", {}).get("state")
        for name, city in result["cities"].items()
    }
    assert states == {"quay": "azure", "port": "github", "cove": None}
    assert result["errors"] == ["github was slow", "azure was slow"]
    assert looked_up == outreach == ["port"]
