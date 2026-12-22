"""Optional bridge to a local T3 Code host. No session data goes in the save."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import threading
import time
from collections.abc import Mapping
from pathlib import Path
from uuid import UUID

if __package__:
    from .t3_cli import T3CLI, T3Error
    from .t3_projects import checkout, linked_projects
else:
    from t3_cli import T3CLI, T3Error
    from t3_projects import checkout, linked_projects


# The model each provider opens on, with the provider a new session starts from
# first. If T3 stops offering one of these, that provider's own default is used.
_DEFAULT_MODELS = {
    "claudeAgent": "claude-opus-5-6",
    "antigravity": "gemini-4-neon",
    "codex": "gpt-6.3-astra",
}


def executable() -> Path | None:
    """The Finder launcher has a narrower PATH than a login shell."""
    cached = Path(__file__).parent / ".cache" / "t3" / "0.1.17" / "t3"
    for candidate in (shutil.which("t3"), Path.home() / ".local/bin/t3", cached):
        if candidate and Path(candidate).is_file() and os.access(candidate, os.X_OK):
            return Path(candidate).resolve()
    return None


def _runtime(home: Path) -> dict | None:
    # Do not forward browser-supplied URLs, tokens or arbitrary runtime values.
    data = home / "userdata"
    try:
        info = json.loads((data / "server-runtime.json").read_text())
        pid, port = info["pid"], info["port"]
        if (
            type(pid) is not int
            or pid <= 0
            or type(port) is not int
            or not 0 < port < 65536
        ):
            raise ValueError
        os.kill(pid, 0)
        origin = f"http://127.0.0.1:{port}"
        if info["origin"] != origin:
            raise T3Error("Use a local T3 Code server bound to 127.0.0.1.")
        environment = UUID((data / "environment-id").read_text().strip())
        return {"url": origin, "environment": str(environment)}
    except (FileNotFoundError, ProcessLookupError):
        return None
    except (OSError, KeyError, ValueError, TypeError, OverflowError) as exc:
        raise T3Error("Could not identify the T3 Code server. Check it in T3.") from exc


def _read_json(path: Path) -> object | None:
    try:
        return json.loads(path.read_text())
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


def _agents(home: Path) -> dict[str, dict]:
    """Describe each configured provider and its models, defaults first."""
    catalog = _catalog_models(home)
    probes = _probes(home)
    agents = {}
    for instance, driver in _drivers(home, catalog).items():
        models = {
            item["slug"]: {
                "name": item["name"]
                if isinstance(item.get("name"), str) and item["name"]
                else item["slug"],
            }
            for item in probes.get(instance, [])
        } or {slug: {"name": slug} for slug in catalog.get(driver, [])}
        preferred = _DEFAULT_MODELS.get(driver)
        agents[instance] = {
            "driver": driver,
            "models": dict(sorted(models.items(), key=lambda m: m[0] != preferred)),
        }
    order = list(_DEFAULT_MODELS)
    return dict(
        sorted(
            agents.items(),
            key=lambda agent: order.index(agent[1]["driver"])
            if agent[1]["driver"] in order
            else len(order),
        )
    )


def _choices(home: Path) -> dict[str, dict]:
    """What the browser needs to offer a provider and a model."""
    agents = _agents(home)
    return {
        "models": {key: list(agent["models"]) for key, agent in agents.items()},
        "names": {
            slug: model["name"]
            for agent in agents.values()
            for slug, model in agent["models"].items()
        },
    }


class Sessions:
    def __init__(self, root: Path) -> None:
        self.root = root
        self.home = (
            Path(os.environ.get("T3CODE_HOME") or "~/.t3").expanduser().resolve()
        )
        self._launch_lock = threading.Lock()
        self._child = None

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
                        start_new_session=True,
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

    def request(self, body: dict, projects: list[dict]) -> dict:
        action = body.get("action")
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
        if action == "start":
            return cli.start(
                project_id,
                body.get("message"),
                body.get("worktree"),
                body.get("provider", ""),
                body.get("model", ""),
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
