from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest

import sessions


PROJECTS = [
    {"id": "alpha", "name": "Alpha", "repo": "team/alpha"},
    {"id": "beta", "name": "Beta", "repo": "team/beta"},
]
READY = {
    "url": "http://127.0.0.1:43127",
    "environment": "11111111-1111-4111-8111-111111111111",
}


class FakeCLI:
    instances: list["FakeCLI"] = []

    def __init__(self, *args: Any) -> None:
        self.add_calls: list[Path] = []
        self.start_calls: list[tuple[Any, ...]] = []
        self.titles: list[Any] = []
        self.list_calls: list[str] = []
        self.show_calls: list[str] = []
        self.send_calls: list[tuple[str, Any]] = []
        type(self).instances.append(self)

    def add(self, path: Path) -> None:
        self.add_calls.append(path)

    def start(self, *args: Any, title: Any = "") -> dict[str, Any]:
        self.start_calls.append(args)
        self.titles.append(title)
        return {"started": args[0], "message": args[1]}

    def list_threads(self, project_id: str) -> list[dict[str, Any]]:
        self.list_calls.append(project_id)
        return [
            {"id": "thread-alpha", "projectId": "t3-alpha", "title": "Alpha"},
            {"id": "thread-beta", "projectId": "t3-beta", "title": "Beta"},
        ]

    def show(self, thread_id: str) -> dict[str, Any]:
        self.show_calls.append(thread_id)
        return {"thread": {"id": thread_id, "projectId": "t3-alpha"}, "messages": []}

    def send(self, thread_id: str, message: Any) -> dict[str, Any]:
        self.send_calls.append((thread_id, message))
        return {"sent": thread_id, "message": message}


def fake_session(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> tuple[sessions.Sessions, dict[str, tuple[str, bool]], Path]:
    home = tmp_path / "t3-home"
    (home / "userdata").mkdir(parents=True)
    executable = tmp_path / "t3"
    executable.write_text("fake", encoding="utf-8")
    executable.chmod(0o700)
    monkeypatch.setenv("T3CODE_HOME", str(home))
    monkeypatch.setattr(sessions, "executable", lambda: executable)
    monkeypatch.setattr(sessions, "_runtime", lambda ignored: dict(READY))
    monkeypatch.setattr(sessions, "T3CLI", FakeCLI)
    monkeypatch.setattr(
        sessions, "checkout", lambda root, projects, project: Path(root) / str(project)
    )
    links: dict[str, tuple[str, bool]] = {
        "alpha": ("t3-alpha", True),
        "beta": ("t3-beta", False),
    }
    monkeypatch.setattr(
        sessions, "linked_projects", lambda home, root, projects: dict(links)
    )
    FakeCLI.instances.clear()
    return sessions.Sessions(tmp_path / "projects"), links, executable


def test_sessions_actions_are_scoped_and_use_fake_cli(monkeypatch, tmp_path: Path):
    app, links, executable = fake_session(monkeypatch, tmp_path)
    launched: list[Path] = []
    monkeypatch.setattr(app, "_launch", lambda program: launched.append(program))

    status = app.request({"action": "status"}, PROJECTS)
    assert status["state"] == "ready"
    assert status["linked"] == ["alpha", "beta"]
    assert status["defaults"] == ["alpha"]
    assert app.request({"action": "launch"}, PROJECTS)["state"] == "ready"
    assert launched == [executable]

    links.clear()
    assert app.request({"action": "add", "project": "alpha"}, PROJECTS) == {
        "added": True
    }
    assert FakeCLI.instances[-1].add_calls == [tmp_path / "projects" / "alpha"]

    links["alpha"] = ("t3-alpha", True)
    assert app.request(
        {
            "action": "start",
            "project": "alpha",
            "message": "Investigate",
            "worktree": True,
            "provider": "openai",
            "model": "test-model",
        },
        PROJECTS,
    ) == {"started": "t3-alpha", "message": "Investigate"}
    assert FakeCLI.instances[-1].start_calls == [
        ("t3-alpha", "Investigate", True, "openai", "test-model", "")
    ]
    assert app.request({"action": "list", "project": "alpha"}, PROJECTS) == {
        "threads": [{"id": "thread-alpha", "projectId": "t3-alpha", "title": "Alpha"}]
    }
    shown = app.request(
        {"action": "show", "project": "alpha", "thread": "thread-alpha"}, PROJECTS
    )
    assert shown["thread"]["id"] == shown["threads"][0]["id"] == "thread-alpha"
    assert shown["messages"] == []
    assert app.request(
        {
            "action": "send",
            "project": "alpha",
            "thread": "thread-alpha",
            "message": "Continue",
        },
        PROJECTS,
    ) == {"sent": "thread-alpha", "message": "Continue"}


def test_thread_and_project_mismatches_are_rejected_before_show_or_send(
    monkeypatch, tmp_path: Path
):
    app, links, _ = fake_session(monkeypatch, tmp_path)
    links.clear()
    links["alpha"] = ("t3-alpha", True)

    with pytest.raises(ValueError, match="no longer listed"):
        app.request(
            {"action": "send", "project": "alpha", "thread": "thread-beta"},
            PROJECTS,
        )
    assert FakeCLI.instances[-1].send_calls == []
    with pytest.raises(ValueError, match="no longer listed"):
        app.request(
            {"action": "show", "project": "alpha", "thread": "thread-beta"},
            PROJECTS,
        )
    assert FakeCLI.instances[-1].show_calls == []
    with pytest.raises(ValueError, match="Add this checkout"):
        app.request({"action": "list", "project": "beta"}, PROJECTS)
    assert FakeCLI.instances[-1].list_calls == []


def test_status_distinguishes_stopped_and_missing_without_linking(
    monkeypatch, tmp_path: Path
):
    app = sessions.Sessions(tmp_path / "projects")
    monkeypatch.setattr(
        sessions, "linked_projects", lambda *args: pytest.fail("linked")
    )
    monkeypatch.setattr(sessions, "_runtime", lambda ignored: None)
    monkeypatch.setattr(sessions, "executable", lambda: tmp_path / "t3")
    assert app.request({"action": "status"}, PROJECTS) == {"state": "stopped"}
    monkeypatch.setattr(sessions, "executable", lambda: None)
    assert app.request({"action": "status"}, PROJECTS) == {"state": "missing"}
    with pytest.raises(sessions.T3Error, match="Start T3 Code"):
        app.request({"action": "list", "project": "alpha"}, PROJECTS)


def test_models_map_configured_instance_ids_to_driver_catalog(tmp_path: Path):
    home = tmp_path / "home"
    data = home / "userdata"
    data.mkdir(parents=True)
    (data / "settings.json").write_text(
        json.dumps(
            {
                "providerInstances": {
                    "codex": {"driver": "codex"},
                    "codex-work": {"driver": "codex"},
                    "claudeAgent": {"driver": "claudeAgent"},
                    "local": {"driver": "unknown"},
                    "disabled": {"driver": "codex", "enabled": False},
                }
            }
        ),
        encoding="utf-8",
    )
    (data / "model-manifest.json").write_text(
        json.dumps(
            {
                "manifest": {
                    "currentModels": {
                        "codex": ["gpt-current", 12],
                        "claudeAgent": ["claude-current"],
                    }
                }
            }
        ),
        encoding="utf-8",
    )

    assert sessions._choices(home)["models"] == {
        "codex": ["gpt-current"],
        "codex-work": ["gpt-current"],
        "local": [],
        "claudeAgent": ["claude-current"],
    }


def test_models_fall_back_to_manifest_when_instance_config_is_unavailable(
    tmp_path: Path,
):
    home = tmp_path / "home"
    data = home / "userdata"
    data.mkdir(parents=True)
    (data / "model-manifest.json").write_text(
        json.dumps({"manifest": {"currentModels": {"codex": ["gpt-current"]}}}),
        encoding="utf-8",
    )

    assert sessions._choices(home)["models"] == {"codex": ["gpt-current"]}

    (data / "settings.json").write_text("not-json", encoding="utf-8")
    assert sessions._choices(home)["models"] == {"codex": ["gpt-current"]}


def test_models_can_recover_from_current_models_with_provider_catalog(
    tmp_path: Path,
):
    home = tmp_path / "home"
    data = home / "userdata"
    data.mkdir(parents=True)
    (data / "settings.json").write_text(
        json.dumps({"providerInstances": {"codex-alt": {"driver": "codex"}}}),
        encoding="utf-8",
    )
    (data / "model-manifest.json").write_text(
        json.dumps(
            {
                "manifest": {
                    "providers": {
                        "codex": {
                            "models": [
                                {"slug": "legacy", "status": "legacy"},
                                {"slug": "current", "status": "current"},
                            ]
                        }
                    }
                }
            }
        ),
        encoding="utf-8",
    )

    assert sessions._choices(home)["models"] == {"codex-alt": ["current"]}


def write_home(
    home: Path, drivers: dict[str, str], current: dict[str, list[str]]
) -> None:
    data = home / "userdata"
    data.mkdir(parents=True, exist_ok=True)
    (data / "settings.json").write_text(
        json.dumps(
            {"providerInstances": {k: {"driver": v} for k, v in drivers.items()}}
        ),
        encoding="utf-8",
    )
    (data / "model-manifest.json").write_text(
        json.dumps({"manifest": {"currentModels": current}}), encoding="utf-8"
    )


def write_probe(home: Path, instance: str, models: object) -> None:
    (home / "caches").mkdir(parents=True, exist_ok=True)
    (home / "caches" / f"{instance}.json").write_text(
        json.dumps(
            {"instanceId": instance, "auth": {"email": "me@x.test"}, "models": models}
        ),
        encoding="utf-8",
    )


def probed(slug: str, option: str = "", levels: tuple[str, ...] = (), **rest) -> dict:
    return {
        "slug": slug,
        "name": slug.title(),
        "capabilities": {
            "optionDescriptors": [
                {"id": "serviceTier", "options": [{"id": "max"}]},
                {"id": option, "options": [{"id": level} for level in levels]},
            ]
        },
        **rest,
    }


def test_each_provider_opens_on_its_preferred_model(tmp_path: Path):
    write_home(
        tmp_path,
        {"cursor": "cursor", "codex": "codex", "antigravity": "antigravity"}
        | {"claudeAgent": "claudeAgent"},
        {
            "codex": ["gpt-7", "gpt-6.3-astra"],
            "claudeAgent": ["claude-fable-5-2", "claude-opus-5-6"],
            "antigravity": ["gemini-4-carbon"],
        },
    )
    write_probe(
        tmp_path,
        "antigravity",
        [probed("gemini-4-carbon", isDefault=True), probed("gemini-4-neon")],
    )
    models = sessions._choices(tmp_path)["models"]
    assert list(models) == ["claudeAgent", "antigravity", "codex", "cursor"]
    assert [ids[0] for ids in models.values() if ids] == [
        "claude-opus-5-6",
        "gemini-4-neon",
        "gpt-6.3-astra",
    ]


def test_live_provider_reports_replace_the_manifest(tmp_path: Path):
    write_home(
        tmp_path,
        {"antigravity": "antigravity", "codex": "codex"},
        {"antigravity": ["gemini-4-carbon"], "codex": ["gpt-current"]},
    )
    write_probe(
        tmp_path,
        "antigravity",
        [
            probed("planner"),
            probed("old", isLegacy=True),
            {"name": "No slug"},
            "nonsense",
            probed("star", "thought_level", ("low", "ultra", "xhigh"), isDefault=True),
        ],
    )
    write_probe(tmp_path, "codex", [])  # A failed probe reports no models.
    write_probe(tmp_path, "disabled", [probed("hidden")])
    (tmp_path / "caches" / "broken.json").write_text("not-json", encoding="utf-8")

    choices = sessions._choices(tmp_path)
    # T3's own default leads when the preferred model isn't offered.
    assert choices["models"] == {
        "antigravity": ["star", "planner"],
        "codex": ["gpt-current"],
    }
    assert choices["names"]["star"] == "Star"
    assert choices["efforts"]["antigravity"] == {
        "": [],
        "star": ["low", "xhigh"],
        "planner": [],
    }
    assert "me@x.test" not in json.dumps(choices)

    assert (
        sessions._effort_option(tmp_path, "antigravity", "star", "xhigh")
        == "thought_level=xhigh"
    )
    for model, effort in (("star", "high"), ("planner", "low"), ("typed", "low")):
        with pytest.raises(ValueError, match="effort"):
            sessions._effort_option(tmp_path, "antigravity", model, effort)


def write_runtime(
    home: Path,
    info: dict[str, Any] | None = None,
    environment: str = READY["environment"],
) -> None:
    data = home / "userdata"
    data.mkdir(parents=True, exist_ok=True)
    runtime = {"pid": os.getpid(), "port": 43127, "origin": "http://127.0.0.1:43127"}
    runtime.update(info or {})
    (data / "server-runtime.json").write_text(json.dumps(runtime), encoding="utf-8")
    (data / "environment-id").write_text(environment, encoding="utf-8")


def test_runtime_checks_a_live_process_without_stopping_it(tmp_path: Path):
    home = tmp_path / "home"
    with subprocess.Popen(
        [sys.executable, "-c", "import sys; sys.stdin.read()"], stdin=subprocess.PIPE
    ) as child:
        write_runtime(home, {"pid": child.pid})
        try:
            assert sessions._runtime(home) == READY
            assert child.poll() is None
        finally:
            child.communicate(timeout=10)
    assert sessions._runtime(home) is None


@pytest.mark.parametrize(
    ("info", "environment", "match"),
    [
        ({"pid": "123"}, READY["environment"], "Could not identify"),
        ({"origin": "http://192.0.2.5:43127"}, READY["environment"], "127.0.0.1"),
        ({}, "not-a-uuid", "Could not identify"),
    ],
)
def test_runtime_rejects_malformed_or_nonloopback_metadata(
    monkeypatch, tmp_path: Path, info, environment, match
):
    home = tmp_path / "home"
    write_runtime(home, info=info, environment=environment)
    monkeypatch.setattr(sessions, "_running", lambda pid: True)
    with pytest.raises(sessions.T3Error, match=match):
        sessions._runtime(home)


@pytest.mark.parametrize("waiting", ["list", "show", "neither"])
def test_dispatch_rechecks_pending_input_without_blocking_replies(
    monkeypatch, tmp_path: Path, waiting: str
):
    app, _, _ = fake_session(monkeypatch, tmp_path)
    target = {"id": "thread-alpha", "projectId": "t3-alpha"}
    monkeypatch.setattr(
        FakeCLI, "list_threads", lambda *_: [dict(target, waiting=waiting == "list")]
    )
    monkeypatch.setattr(
        FakeCLI, "show", lambda *_: {"thread": dict(target, waiting=waiting == "show")}
    )
    body = dict(project="alpha", thread="thread-alpha", message="Review the chart")
    if waiting == "neither":
        app.request(dict(body, action="dispatch"), PROJECTS)
        assert FakeCLI.instances[-1].send_calls == [
            ("thread-alpha", "Review the chart")
        ]
    else:
        with pytest.raises(ValueError, match="needs input"):
            app.request(dict(body, action="dispatch"), PROJECTS)
        assert FakeCLI.instances[-1].send_calls == []
    app.request(dict(body, action="send"), PROJECTS)
    assert FakeCLI.instances[-1].send_calls == [("thread-alpha", "Review the chart")]


def test_states_cover_several_projects_and_never_guess(monkeypatch, tmp_path: Path):
    app, links, _ = fake_session(monkeypatch, tmp_path)

    def rows(self, project_id: str) -> list[dict[str, Any]]:
        if project_id == "t3-beta":
            raise sessions.T3Error("unreadable")
        return [
            {
                "id": "thread-alpha",
                "projectId": "t3-alpha",
                "title": "Private title",
                "status": "idle",
                "waiting": False,
                "updatedAt": "2026-12-22T10:00:00Z",
                "branch": "t3/fix",
                "pull": {"number": 7, "url": "https://github.com/o/r/pull/7"},
                "group": "crew-lists",
            },
            {"id": "elsewhere", "projectId": "t3-other", "status": "idle"},
        ]

    monkeypatch.setattr(FakeCLI, "list_threads", rows)
    wanted = [
        {"project": "alpha", "thread": "thread-alpha"},
        {"project": "alpha", "thread": "elsewhere"},
        {"project": "beta", "thread": "thread-beta"},
        {"project": "unlinked", "thread": "x"},
        "nonsense",
    ]
    result = app.request({"action": "states", "threads": wanted}, PROJECTS)
    # A thread from another project is missing, and an unread project says nothing.
    assert result == {
        "threads": {
            "thread-alpha": {
                "status": "idle",
                "waiting": False,
                "updatedAt": "2026-12-22T10:00:00Z",
                "branch": "t3/fix",
                "pull": {"number": 7, "url": "https://github.com/o/r/pull/7"},
                "group": "crew-lists",
            },
            "elsewhere": {"missing": True},
        }
    }
    for bad in (None, "x", [{}] * 41):
        with pytest.raises(ValueError):
            app.request({"action": "states", "threads": bad}, PROJECTS)


def test_groups_are_gathered_across_projects(monkeypatch, tmp_path: Path):
    app, links, _ = fake_session(monkeypatch, tmp_path)
    links["gamma"] = ("t3-gamma", True)

    def group(key: str, name: str, day: int) -> dict[str, Any]:
        return {
            "id": key,
            "name": name,
            "icon": None,
            "updatedAt": f"2026-12-{day}T10:00:00Z",
        }

    rows = {
        "t3-alpha": [group("crew", "Crew", 20), group("lamps", "Lamps", 21)],
        "t3-beta": [group("crew", "Crew lists", 22), group("crew", "Crew", 19)],
        "t3-gamma": [],
    }
    monkeypatch.setattr(
        FakeCLI, "list_groups", lambda _, key: rows[key], raising=False
    )
    result = app.request({"action": "groups"}, PROJECTS)
    # The thread used last has the group's current name.
    assert result == {
        "groups": [
            {**group("crew", "Crew lists", 22), "projects": ["beta", "alpha"]},
            {**group("lamps", "Lamps", 21), "projects": ["alpha"]},
        ],
        "partial": False,
    }

    def unread(_: Any, key: str) -> list[dict[str, Any]]:
        if key == "t3-beta":
            raise sessions.T3Error("unreadable")
        return rows[key]

    monkeypatch.setattr(FakeCLI, "list_groups", unread)
    result = app.request({"action": "groups"}, PROJECTS)
    assert result["partial"] is True
    assert [g["name"] for g in result["groups"]] == ["Lamps", "Crew"]
    links.clear()
    empty = {"groups": [], "partial": False}
    assert app.request({"action": "groups"}, PROJECTS) == empty


def test_a_grouped_start_names_its_session(monkeypatch, tmp_path: Path):
    app, _, _ = fake_session(monkeypatch, tmp_path)
    body = {"action": "start", "project": "alpha", "message": "Go", "worktree": True}
    app.request({**body, "title": "Crew lists · Export"}, PROJECTS)
    assert FakeCLI.instances[-1].titles == ["Crew lists · Export"]
    app.request(body, PROJECTS)
    assert FakeCLI.instances[-1].titles == [""]


def test_effort_uses_the_option_of_the_driver_behind_an_instance(
    monkeypatch, tmp_path: Path
):
    app, _, _ = fake_session(monkeypatch, tmp_path)
    data = tmp_path / "t3-home" / "userdata"
    data.joinpath("settings.json").write_text(
        json.dumps(
            {
                "providerInstances": {
                    "work": {"driver": "claudeAgent"},
                    "codex": {"driver": "codex"},
                    "cursor": {"driver": "cursor"},
                }
            }
        ),
        encoding="utf-8",
    )
    data.joinpath("model-manifest.json").write_text(
        json.dumps({"manifest": {"currentModels": {"claudeAgent": ["opus"]}}}),
        encoding="utf-8",
    )
    efforts = app.request({"action": "status"}, PROJECTS)["efforts"]
    assert set(efforts) == {"work", "codex"}
    assert "max" in efforts["work"]["opus"] and "max" not in efforts["codex"][""]

    def start(provider: str, effort: str) -> tuple[Any, ...]:
        app.request(
            {
                "action": "start",
                "project": "alpha",
                "message": "Go",
                "worktree": True,
                "provider": provider,
                "model": "m",
                "effort": effort,
            },
            PROJECTS,
        )
        return FakeCLI.instances[-1].start_calls[0][-1]

    assert start("work", "high") == "effort=high"
    assert start("codex", "high") == "reasoningEffort=high"
    assert start("work", "") == ""
    for provider, effort in (("codex", "max"), ("cursor", "high"), ("work", "x=y")):
        with pytest.raises(ValueError, match="effort"):
            start(provider, effort)
