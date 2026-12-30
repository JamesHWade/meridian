"""Read Azure DevOps through the player's own signed-in ``az``.

Every request is ``az rest --method get`` (or an explicitly allowlisted
read-only WIQL query via ``POST /_apis/wit/wiql``) to ``https://dev.azure.com``.
The tool adds the sign-in itself, so Meridian never sees or stores a token.
``az rest`` is part of the tool, so players need no extension.
"""

from __future__ import annotations

import json
import locale
import os
import re
import shutil
import subprocess
import tempfile
from collections.abc import Mapping
from typing import Any

if __package__:
    from .identity import HostError
else:
    from identity import HostError

TIMEOUT = 60  # The tool alone can take several seconds to start on Windows.
API = "7.1"
# Azure DevOps's own id, the same for everyone. It asks for a sign-in that
# works there and nowhere else.
_RESOURCE = "499b84ac-1321-427f-aa17-267ca6975798"
_ORG = re.compile(r"[a-z0-9](?:[a-z0-9-]*[a-z0-9])?", re.IGNORECASE)
_ID = re.compile(r"[0-9a-fA-F-]{36}")
_NOBODY = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"  # A visitor who isn't signed in.
# On Windows ``az`` is a batch file, and these would mean something to it.
_SPECIAL = re.compile(r'[&|<>^%"!\r\n]')
# Only Azure DevOps's read-only WIQL query endpoint may ever use POST.
_READ_ONLY_POST = re.compile(
    r"^[0-9a-fA-F-]{36}(?:/[0-9a-fA-F-]{36})?/_apis/wit/wiql$"
)
# Comments, history revisions, and attachments are never read.
_FORBIDDEN_GET = re.compile(
    r"/_apis/wit/(?:workitems(?:/\d+)?/(?:comments|revisions|updates)|attachments)",
    re.IGNORECASE,
)

_SIGN_IN = "Your Azure sign-in is missing or has expired. Run az login in a terminal, then check again."


class Unavailable(HostError):
    """Nothing on Azure DevOps can be read until the player or network acts."""


class Denied(HostError):
    """This sign-in works, but not for what was asked."""


class Missing(HostError):
    """It isn't there, or this sign-in isn't allowed to know that it is."""


def account() -> str:
    """The name ``az`` is signed in with. This asks the tool, not the network."""

    user = _mapping(_read(["account", "show"])).get("user")
    name = _mapping(user).get("name")
    if not isinstance(name, str) or not name.strip():
        raise Unavailable(_SIGN_IN)
    return name.strip()


def get(org: str, path: str, version: str = API, /, **query: str) -> Mapping[str, Any]:
    """Read one address in an organization.

    ``path`` holds only fixed words and ids, never a name someone chose.
    """

    if not _ORG.fullmatch(org) or not re.fullmatch(r"[\w./-]+", path) or ".." in path:
        raise Missing("Meridian can’t read this Azure DevOps address.")
    if _FORBIDDEN_GET.search(path):
        raise Denied("Meridian does not read work item comments or attachments.")
    answer = _read(
        [
            "rest",
            "--method",
            "get",
            "--url",
            f"https://dev.azure.com/{org}/{path}",
            "--resource",
            _RESOURCE,
            # Without this, a refused request answers with a sign-in web page.
            "--headers",
            "X-TFS-FedAuthRedirect=Suppress",
            "--url-parameters",
            f"api-version={version}",
            *(f"{name}={value}" for name, value in query.items()),
        ]
    )
    if not isinstance(answer, Mapping):
        raise HostError("Azure DevOps sent an answer Meridian could not read.")
    return answer


def post(
    org: str,
    path: str,
    body: Mapping[str, Any],
    version: str = API,
    /,
    **query: str,
) -> Mapping[str, Any]:
    """Run an allowlisted read-only WIQL query.

    Only ``{projectId}/_apis/wit/wiql`` and ``{projectId}/{teamId}/_apis/wit/wiql``
    with a ``{"query": ...}`` payload are accepted; every mutation endpoint is
    refused before ``az`` is ever started.
    """

    if not _ORG.fullmatch(org) or ".." in path or not _READ_ONLY_POST.fullmatch(path):
        raise Denied("Meridian only uses read-only Azure DevOps queries.")
    if (
        not isinstance(body, Mapping)
        or set(body.keys()) != {"query"}
        or not isinstance(body["query"], str)
        or not body["query"].strip()
    ):
        raise Denied("Meridian only sends read-only WIQL queries.")

    payload = json.dumps({"query": body["query"]}, ensure_ascii=False)
    fd, tmp_path = tempfile.mkstemp(prefix="meridian-wiql-", suffix=".json")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            stream.write(payload)
        answer = _read(
            [
                "rest",
                "--method",
                "post",
                "--url",
                f"https://dev.azure.com/{org}/{path}",
                "--resource",
                _RESOURCE,
                "--headers",
                "X-TFS-FedAuthRedirect=Suppress",
                "Content-Type=application/json",
                "--url-parameters",
                f"api-version={version}",
                *(f"{name}={value}" for name, value in query.items()),
                "--body",
                f"@{tmp_path}",
            ]
        )
    finally:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass
    if not isinstance(answer, Mapping):
        raise HostError("Azure DevOps sent an answer Meridian could not read.")
    return answer


def rows(answer: Mapping[str, Any], name: str = "value") -> list[Mapping[str, Any]]:
    """A list from an answer. One that isn't there is a failure, not an empty list."""

    found = answer.get(name)
    if not isinstance(found, list) or not all(isinstance(r, Mapping) for r in found):
        raise HostError("Azure DevOps sent an incomplete answer.")
    return found


def is_id(value: Any) -> bool:
    return isinstance(value, str) and bool(_ID.fullmatch(value)) and value != _NOBODY


def passable(value: str) -> bool:
    """Whether every system would hand this text to ``az`` unchanged."""

    return not _SPECIAL.search(value)


def _read(args: list[str]) -> Any:
    tool = shutil.which("az")
    if not tool:
        raise Unavailable(
            "The Azure command-line tool (az) is not installed. Install it, run az login, then restart Meridian."
        )
    if not all(map(passable, args)):
        raise HostError("Meridian can’t ask Azure DevOps about a name with these symbols.")
    try:
        done = subprocess.run(
            [tool, *args, "--output", "json", "--only-show-errors"],
            stdin=subprocess.DEVNULL,
            capture_output=True,
            check=False,
            shell=False,
            timeout=TIMEOUT,
        )
    except subprocess.TimeoutExpired as exc:
        raise Unavailable("Azure DevOps took too long to answer.") from exc
    except OSError as exc:
        raise Unavailable("Could not run the Azure command-line tool (az).") from exc
    if done.returncode:
        raise _problem(_text(done.stderr))
    try:
        return json.loads(_text(done.stdout))
    except ValueError as exc:
        raise HostError("Azure DevOps sent an answer Meridian could not read.") from exc


def _problem(detail: str) -> HostError:
    """Put a failure in the player's words. The tool's own can name private work."""

    def said(*words: str) -> bool:
        return any(word.lower() in detail.lower() for word in words)

    if said(
        "Max retries exceeded",
        "Failed to resolve",
        "ConnectionError",
        "Connection aborted",
        "ProxyError",
        "timed out",
    ):
        return Unavailable("Azure DevOps can’t be reached. Check your connection.")
    if said("Too Many Requests"):
        return Unavailable("Azure DevOps is limiting requests. Meridian will try again.")
    # The tool suggests signing in after any refusal, so look for a refusal of
    # someone it recognized first.
    if said("Forbidden(") or said("TF400813", "TF401019") and _NOBODY not in detail:
        return Denied("Your Azure sign-in isn’t allowed to read this.")
    if said("Not Found("):
        return Missing("Azure DevOps could not find this.")
    if said("Unauthorized(", "AADSTS", "az login"):
        return Unavailable(_SIGN_IN)
    return HostError("Azure DevOps did not answer. Meridian will try again.")


def _text(raw: bytes) -> str:
    # On Windows the tool can write in the system's own encoding.
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        return raw.decode(locale.getpreferredencoding(False), "replace")


def _mapping(value: Any) -> Mapping[str, Any]:
    return value if isinstance(value, Mapping) else {}
