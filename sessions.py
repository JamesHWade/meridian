"""Optional bridge to a local T3 Code host. No session data goes in the save."""

from __future__ import annotations

import json
import os
import subprocess
import threading
import time
from collections.abc import Mapping
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import UUID

if __package__:
    from . import agent_commands, skills
    from .desktop_inbox import DesktopInbox
    from .local_agents import LocalAgents
    from .starts import Starts
    from .t3_cli import T3CLI, T3Error, first_message
    from .t3_projects import checkout, default_provider, linked_projects
else:
    import agent_commands
    import skills
    from desktop_inbox import DesktopInbox
    from local_agents import LocalAgents
    from starts import Starts
    from t3_cli import T3CLI, T3Error, first_message
    from t3_projects import checkout, default_provider, linked_projects


# The model each provider opens on, with the provider a new session starts from
# first. If T3 stops offering one of these, that provider's own default is used.
_DEFAULT_MODELS = {
    "claudeAgent": "claude-opus-5-6",
    "antigravity": "gemini-4-neon",
    "codex": "gpt-6.3-astra",
}
# The option T3 uses for reasoning effort, by provider driver, and the levels to
# offer when T3 hasn't said what a model supports. The first level in the browser
# is always the provider's own default, which sends no option.
_EFFORT = {
    "claudeAgent": ("effort", ("low", "medium", "high", "xhigh", "max")),
    "codex": ("reasoningEffort", ("low", "medium", "high", "xhigh")),
    "antigravity": ("thought_level", ()),
}
_LEVELS = ("low", "medium", "high", "xhigh", "max")
_MAX_WATCHED = 40


def executable() -> Path | None:
    """Also check Meridian's optional cached T3 runtime."""
    cli = agent_commands.cli_path("t3")
    cached = Path(__file__).parent / ".cache" / "t3" / "0.1.17" / cli.name
    for candidate in (cli, cached):
        if candidate.is_file() and os.access(candidate, os.X_OK):
            return candidate.resolve()
    return None


def _running(pid: int) -> bool:
    if os.name != "nt":
        os.kill(pid, 0)
        return True

    # On Windows os.kill(pid, 0) can terminate the process. Request only
    # permission to wait, and check whether the handle is already signaled.
    import _winapi

    try:
        handle = _winapi.OpenProcess(_winapi.SYNCHRONIZE, False, pid)
    except OSError as exc:
        if exc.winerror == 87:  # ERROR_INVALID_PARAMETER for a missing PID
            return False
        raise
    try:
        return _winapi.WaitForSingleObject(handle, 0) == _winapi.WAIT_TIMEOUT
    finally:
        _winapi.CloseHandle(handle)


def _runtime(home: Path) -> dict | None:
    # Do not forward browser-supplied URLs, tokens or arbitrary runtime values.
    data = home / "userdata"
    try:
        info = json.loads((data / "server-runtime.json").read_text(encoding="utf-8"))
        pid, port = info["pid"], info["port"]
        if (
            type(pid) is not int
            or pid <= 0
            or type(port) is not int
            or not 0 < port < 65536
        ):
            raise ValueError
        if not _running(pid):
            return None
        origin = f"http://127.0.0.1:{port}"
        if info["origin"] != origin:
            raise T3Error("Use a local T3 Code server bound to 127.0.0.1.")
        environment = UUID(
            (data / "environment-id").read_text(encoding="utf-8").strip()
        )
        return {"url": origin, "environment": str(environment)}
    except (FileNotFoundError, ProcessLookupError):
        return None
    except (OSError, KeyError, ValueError, TypeError, OverflowError) as exc:
        raise T3Error("Could not identify the T3 Code server. Check it in T3.") from exc


def _read_json(path: Path) -> object | None:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeError, ValueError, TypeError):
        return None


def _model_ids(values: object) -> list[str]:
    if not isinstance(values, list):
        return []
    return [value for value in values if isinstance(value, str) and value]


def _provider_model_ids(value: object) -> list[str]:
    if not isinstance(value, Mapping):
        return []
    models = value.get("models")
    if not isinstance(models, list):
        return []
    current = [
        item["slug"]
        for item in models
        if isinstance(item, Mapping)
        and item.get("status") == "current"
        and isinstance(item.get("slug"), str)
        and item["slug"]
    ]
    return current or [
        item["slug"]
        for item in models
        if isinstance(item, Mapping)
        and isinstance(item.get("slug"), str)
        and item["slug"]
    ]


def _catalog_models(home: Path) -> dict[str, list[str]]:
    """Read provider-driver model IDs from T3's local manifest."""
    try:
        payload = _read_json(home / "userdata/model-manifest.json")
        if not isinstance(payload, Mapping):
            return {}
        manifest = payload.get("manifest")
        if not isinstance(manifest, Mapping):
            return {}

        catalog: dict[str, list[str]] = {}
        current = manifest.get("currentModels")
        if isinstance(current, Mapping):
            catalog = {
                provider: ids
                for provider, values in current.items()
                if isinstance(provider, str)
                and provider
                and (ids := _model_ids(values))
            }

        providers = manifest.get("providers")
        if isinstance(providers, Mapping):
            for provider, value in providers.items():
                if not isinstance(provider, str) or not provider or provider in catalog:
                    continue
                ids = _provider_model_ids(value)
                if ids:
                    catalog[provider] = ids
        return catalog
    except (AttributeError, KeyError, TypeError):
        return {}


def _provider_instances(home: Path) -> list[tuple[str, object]] | None:
    settings = _read_json(home / "userdata/settings.json")
    if not isinstance(settings, Mapping):
        return None
    instances = settings.get("providerInstances")
    if isinstance(instances, Mapping):
        return [
            (instance_id, value)
            for instance_id, value in instances.items()
            if isinstance(instance_id, str) and instance_id
        ]
    if isinstance(instances, list):
        return [
            (value["id"], value)
            for value in instances
            if isinstance(value, Mapping)
            and isinstance(value.get("id"), str)
            and value["id"]
        ]
    return None


def _drivers(home: Path, catalog: Mapping[str, list[str]]) -> dict[str, str]:
    """Map T3's configured provider-instance IDs to the driver behind each."""
    instances = _provider_instances(home)
    if not instances:
        return {driver: driver for driver in catalog}

    result: dict[str, str] = {}
    for instance_id, value in instances:
        if not isinstance(value, Mapping) or value.get("enabled") is False:
            continue
        driver = value.get("driver")
        if not isinstance(driver, str) or not driver:
            driver = instance_id if instance_id in catalog else ""
        if driver:
            result[instance_id] = driver
    return result


def _probes(home: Path) -> dict[str, list[Mapping]]:
    """Read the models each signed-in provider last reported to T3.

    These lists include models that T3's published manifest leaves out. The same
    files hold account details, so take only the models.
    """
    found = {}
    for path in sorted((home / "caches").glob("*.json")):
        probe = _read_json(path)
        if not isinstance(probe, Mapping) or not isinstance(probe.get("models"), list):
            continue
        instance = probe.get("instanceId")
        if isinstance(instance, str) and instance:
            models = [
                item
                for item in probe["models"]
                if isinstance(item, Mapping)
                and isinstance(item.get("slug"), str)
                and item["slug"]
                and item.get("isLegacy") is not True
            ]
            found[instance] = sorted(
                models, key=lambda item: item.get("isDefault") is not True
            )
    return found


def _levels(option: str, model: Mapping) -> list[str]:
    """The effort levels T3 lists for one model. Some models have none."""
    capabilities = model.get("capabilities")
    listed = (
        capabilities.get("optionDescriptors")
        if isinstance(capabilities, Mapping)
        else None
    )
    for item in listed if isinstance(listed, list) else []:
        if isinstance(item, Mapping) and option and item.get("id") == option:
            choices = item.get("options")
            offered = [
                choice.get("id")
                for choice in (choices if isinstance(choices, list) else [])
                if isinstance(choice, Mapping)
            ]
            return [level for level in _LEVELS if level in offered]
    return []


def _agents(home: Path) -> dict[str, dict]:
    """Describe each configured provider and its models, defaults first."""
    catalog = _catalog_models(home)
    probes = _probes(home)
    agents = {}
    for instance, driver in _drivers(home, catalog).items():
        option, usual = _EFFORT.get(driver, ("", ()))
        models = {
            item["slug"]: {
                "name": item["name"]
                if isinstance(item.get("name"), str) and item["name"]
                else item["slug"],
                "efforts": _levels(option, item),
            }
            for item in probes.get(instance, [])
        } or {
            slug: {"name": slug, "efforts": list(usual)}
            for slug in catalog.get(driver, [])
        }
        preferred = _DEFAULT_MODELS.get(driver)
        agents[instance] = {
            "driver": driver,
            "models": dict(sorted(models.items(), key=lambda m: m[0] != preferred)),
        }
    order = list(_DEFAULT_MODELS)
    return dict(
        sorted(
            agents.items(),
            key=lambda agent: (
                order.index(agent[1]["driver"])
                if agent[1]["driver"] in order
                else len(order)
            ),
        )
    )


def _choices(home: Path) -> dict[str, dict]:
    """What the browser needs to offer a provider, a model and an effort."""
    agents = _agents(home)
    return {
        "models": {key: list(agent["models"]) for key, agent in agents.items()},
        "names": {
            slug: model["name"]
            for agent in agents.values()
            for slug, model in agent["models"].items()
        },
        # The empty model stands for an ID typed by hand.
        "efforts": {
            key: {
                "": list(_EFFORT[agent["driver"]][1]),
                **{slug: model["efforts"] for slug, model in agent["models"].items()},
            }
            for key, agent in agents.items()
            if agent["driver"] in _EFFORT
        },
    }


def _effort_option(home: Path, provider: object, model: object, effort: object) -> str:
    if not effort:
        return ""
    agent = _agents(home).get(provider, {})
    option, usual = _EFFORT.get(agent.get("driver"), ("", ()))
    known = agent.get("models", {}).get(model)
    if effort not in (known["efforts"] if known else usual):
        raise ValueError("Choose an effort level this model supports.")
    return f"{option}={effort}"


def _agent_home(home: Path, provider: object) -> str:
    """A provider can keep its settings and skills in a folder of its own."""
    config = dict(_provider_instances(home) or []).get(provider)
    config = config.get("config") if isinstance(config, Mapping) else None
    folder = config.get("homePath") if isinstance(config, Mapping) else None
    return folder if isinstance(folder, str) else ""


def _skills_off(home: Path, project_id: str) -> set[str]:
    """Skills turned off in T3, for every project or for this one."""
    settings = _read_json(home / "userdata/settings.json")
    settings = settings if isinstance(settings, Mapping) else {}
    everywhere = settings.get("disabledSkills")
    names = everywhere if isinstance(everywhere, list) else []
    off = {name.lower() for name in names if isinstance(name, str)}
    for key in ("projectSettingsOverrides", project_id, "disabledSkills"):
        settings = settings.get(key)
        if not isinstance(settings, Mapping):
            return off
    for name, disabled in settings.items():
        (off.add if disabled else off.discard)(name.lower())
    return off


def _states(
    cli: T3CLI, links: Mapping[str, tuple[str, bool]], wanted: object
) -> dict[str, dict]:
    """Report on known threads. An unreadable project is left out, not guessed."""
    if not isinstance(wanted, list) or len(wanted) > _MAX_WATCHED:
        raise ValueError(f"Watch at most {_MAX_WATCHED} sessions.")
    asked: dict[str, set[str]] = {}
    for item in wanted:
        project = item.get("project") if isinstance(item, Mapping) else None
        thread = item.get("thread") if isinstance(item, Mapping) else None
        if isinstance(project, str) and isinstance(thread, str) and project in links:
            asked.setdefault(project, set()).add(thread)

    def read(project: str) -> dict[str, dict]:
        project_id = links[project][0]
        try:
            rows = cli.list_threads(project_id)
        except T3Error:
            return {}
        found = {row["id"]: row for row in rows if row["projectId"] == project_id}
        return {
            thread: {
                key: found[thread].get(key)
                for key in (
                    "status",
                    "waiting",
                    "updatedAt",
                    "branch",
                    "pull",
                    "group",
                )
            }
            if thread in found
            else {"missing": True}
            for thread in asked[project]
        }

    with ThreadPoolExecutor(max_workers=4) as pool:
        return {
            thread: state
            for states in pool.map(read, asked)
            for thread, state in states.items()
        }


def _groups(cli: T3CLI, links: Mapping[str, tuple[str, bool]]) -> dict:
    """The groups T3 shows across these projects, most recently used first."""

    def read(project: str) -> list[dict] | None:
        try:
            return cli.list_groups(links[project][0])
        except T3Error:
            return None

    members: dict[str, list[tuple[str, dict]]] = {}
    partial = False
    with ThreadPoolExecutor(max_workers=8) as pool:
        for project, rows in zip(links, pool.map(read, links)):
            # A project that didn't answer could be hiding a group.
            partial = partial or rows is None
            for row in rows or []:
                members.setdefault(row["id"], []).append((project, row))
    groups = []
    for threads in members.values():
        # A rename reaches one thread at a time. Go by the thread used last.
        threads.sort(key=lambda item: item[1]["updatedAt"], reverse=True)
        groups.append(
            {
                **threads[0][1],
                "projects": list(dict.fromkeys(project for project, _ in threads)),
            }
        )
    groups.sort(key=lambda group: group["updatedAt"], reverse=True)
    return {"groups": groups, "partial": partial}


class Sessions:
    def __init__(self, root: Path) -> None:
        self.root = root
        self.home = (
            Path(os.environ.get("T3CODE_HOME") or "~/.t3").expanduser().resolve()
        )
        self._launch_lock = threading.Lock()
        self._child = None
        self.starts = Starts()
        self._library = skills.Library()

    def _launch(self, program: Path) -> None:
        # T3 opens its own paired browser window. No pairing secrets pass through
        # Meridian. Keep the host independent so leaving the game can't kill work.
        with self._launch_lock:
            if _runtime(self.home):
                return
            if self._child is None or self._child.poll() is not None:
                try:
                    self._child = subprocess.Popen(
                        [
                            str(program),
                            "--host",
                            "127.0.0.1",
                            "--base-dir",
                            str(self.home),
                        ],
                        cwd=Path.home(),
                        env={
                            **os.environ,
                            "T3CODE_AUTO_BOOTSTRAP_PROJECT_FROM_CWD": "false",
                            "T3CODE_LAN": "false",
                            "T3CODE_TAILSCALE_SERVE": "false",
                        },
                        stdin=subprocess.DEVNULL,
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                        start_new_session=os.name != "nt",
                        creationflags=subprocess.DETACHED_PROCESS
                        if os.name == "nt"
                        else 0,
                    )
                except OSError as exc:
                    raise T3Error(
                        "Could not open T3 Code. Try running t3 in Terminal."
                    ) from exc
            for _ in range(80):
                if _runtime(self.home):
                    return
                if self._child.poll() is not None:
                    break
                time.sleep(0.25)
            raise T3Error("T3 Code is not ready. Check T3, then refresh Sessions.")

    def _skills(self, project_id: str, path: Path, provider: object) -> dict:
        """What this provider can use here. No agent means T3 has no way in."""
        provider = provider or default_provider(self.home, project_id)
        drivers = _drivers(self.home, _catalog_models(self.home))
        driver = drivers.get(provider) if isinstance(provider, str) else None
        if driver not in skills.AGENTS:
            return {"agent": "", "skills": []}
        home, off = _agent_home(self.home, provider), _skills_off(self.home, project_id)
        return {
            "agent": driver,
            "skills": self._library.skills(driver, path, home, off),
        }

    def request(self, body: dict, projects: list[dict], *, vault_roots: Mapping[str, Path] | None = None) -> dict:
        action = body.get("action")
        # These read Meridian's own record, so they work while T3 is closed.
        if action == "started":
            return {"starts": self.starts.waiting()}
        if action == "filed":
            self.starts.file(body.get("task"), body.get("thread"))
            return {"filed": True}
        program = executable()
        if action == "launch" and program:
            self._launch(program)
        runtime = _runtime(self.home) if program else None
        if not runtime:
            if action == "status":
                return {"state": "stopped" if program else "missing"}
            raise T3Error("Start T3 Code, then refresh Sessions.")
        links = linked_projects(self.home, self.root, projects)
        if action in ("status", "launch"):
            return {
                "state": "ready",
                **runtime,
                "linked": list(links),
                "defaults": [key for key, (_, has_model) in links.items() if has_model],
                **_choices(self.home),
            }
        if action == "states":
            cli = T3CLI(program, self.home)
            return {"threads": _states(cli, links, body.get("threads"))}
        if action == "groups":
            return _groups(T3CLI(program, self.home), links)

        project = body.get("project")
        path = checkout(self.root, projects, project)
        cli = T3CLI(program, self.home)
        if action == "add":
            if project not in links:
                cli.add(path)
            return {"added": True}
        if project not in links:
            raise ValueError("Add this checkout to T3 Code first.")
        project_id, _ = links[project]
        if action == "skills":
            return self._skills(project_id, path, body.get("provider"))
        if action in ("start", "check"):
            message = body.get("message")
            brief = first_message(body)
        if action == "check":
            return self.starts.check(
                body.get("task"),
                body.get("since"),
                lambda since: cli.find_start(project_id, brief, since),
            )
        if action == "start":
            if chosen := body.get("skills"):
                found = self._skills(project_id, path, body.get("provider"))["skills"]
                skills.check(chosen, found, message, body.get("worktree"))
            return self.starts.run(
                body.get("task"),
                body.get("mode"),
                project,
                lambda: cli.start(
                    project_id,
                    message,
                    body.get("worktree"),
                    body.get("provider", ""),
                    body.get("model", ""),
                    _effort_option(
                        self.home,
                        body.get("provider"),
                        body.get("model"),
                        body.get("effort"),
                    ),
                    title=body.get("title", ""),
                ),
                lambda since: cli.find_start(project_id, brief, since),
                body.get("again") is True,
            )
        if action not in ("list", "show", "send", "dispatch"):
            raise ValueError("Unknown session action.")
        # Never pass a browser-supplied thread ID to show or send unless it is
        # currently listed under the exact T3 project for this checkout.
        threads = [
            t for t in cli.list_threads(project_id) if t["projectId"] == project_id
        ]
        if action == "list":
            return {"threads": threads}
        thread_id = body.get("thread")
        target = next((t for t in threads if t["id"] == thread_id), None)
        if target is None:
            raise ValueError("This session is no longer listed for this project.")
        if action == "send":
            return cli.send(thread_id, body.get("message"))
        result = cli.show(thread_id)
        if (
            result["thread"]["projectId"] != project_id
            or result["thread"]["id"] != thread_id
        ):
            raise T3Error("The session changed. Refresh the list in T3 Code.")
        # A T3 send answers a pending question. Only a deliberate reply may do so.
        if action == "dispatch":
            if target.get("waiting") or result["thread"].get("waiting"):
                raise ValueError("This session needs input. Choose another session.")
            return cli.send(thread_id, body.get("message"))
        return {**result, "threads": threads}


def destination(thread):
    # Slash cannot occur in a legacy T3 ID. The native CLI ID stays server-side.
    if isinstance(thread, str) and thread.startswith("local/"):
        return thread.split("/", 2)[1]
    return "t3"


class AgentHub:
    """The browser selects a destination for new work. A saved ID owns its route."""

    def __init__(self, root: Path, data: Path, config: Path | None = None):
        self.t3 = Sessions(root)
        self.desktop = DesktopInbox(root, self.t3.starts)
        commands, self.warning = agent_commands.discover(config)
        self.local = LocalAgents(root, data, self.t3.starts, commands)

    def request(self, body: dict, projects: list[dict], *, vault_roots: Mapping[str, Path] | None = None) -> dict:
        action, thread = body.get("action"), body.get("thread")
        if action == "backends":
            state = "missing"
            if executable():
                try:
                    state = "ready" if _runtime(self.t3.home) else "stopped"
                except T3Error:
                    state = "unavailable"
            return {
                "backends": [
                    {
                        "id": "t3",
                        "name": "T3 Code",
                        "state": state,
                        "capabilities": {
                            "start": True,
                            "reply": True,
                            "worktree": True,
                            "skills": True,
                        },
                    },
                    *(c.describe(k) for k, c in self.local.commands.items()),
                    {
                        "id": "manual",
                        "name": "Copy brief",
                        "state": "ready",
                        "capabilities": {},
                    },
                ],
                "warning": self.warning,
            }
        if action == "states":
            items = body.get("threads")
            if not isinstance(items, list) or len(items) > _MAX_WATCHED:
                raise ValueError(f"Watch at most {_MAX_WATCHED} sessions.")
            legacy, local, desktop = [], [], []
            for item in items:
                if not isinstance(item, dict) or not isinstance(
                    item.get("thread"), str
                ):
                    continue
                if destination(item["thread"]) == "t3":
                    legacy.append(item)
                elif destination(item["thread"]) == "desktop":
                    desktop.append((item.get("project"), item["thread"]))
                else:
                    local.append((item.get("project"), item["thread"]))
            result = self.local.states(local, projects, vault_roots=vault_roots)
            result.update(self.desktop.states(desktop))
            if legacy:
                try:
                    result.update(
                        self.t3.request(
                            {"action": "states", "threads": legacy}, projects
                        )["threads"]
                    )
                except T3Error:
                    if not local and not desktop:
                        raise
            return {"threads": result}
        if action == "pending":
            return {"tasks": self.t3.starts.pending()}
        if action in ("started", "filed"):
            return self.t3.request(body, projects)
        backend = body.get("backend", destination(thread))
        if not isinstance(backend, str) or (thread and destination(thread) != backend):
            raise ValueError("This session belongs to another agent.")
        if backend == "t3":
            if (
                action not in ("status", "launch")
                and isinstance(body.get("project"), str)
                and body["project"].startswith("athenaeum:")
            ):
                raise ValueError(
                    "Vault sessions run read-only through Claude Code, Codex, GitHub Copilot, or Copy brief."
                )
            return self.t3.request(body, projects)
        if backend == "desktop":
            return self.desktop.request(body, projects)
        if backend not in self.local.commands:
            raise ValueError("Unknown agent. Check your local configuration.")
        return self.local.request(backend, body, projects, vault_roots=vault_roots)
