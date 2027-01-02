"""Verify that docs/using-meridian-at-work.md matches every network and storage boundary in code."""

from __future__ import annotations

import ast
import re
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
GUIDE_PATH = ROOT / "docs" / "using-meridian-at-work.md"
README_PATH = ROOT / "README.md"

# Local asset-mastering helper that is never imported by the running server.
_OFFLINE_HELPER_SCRIPTS = frozenset({"master_music.py"})

_NETWORK_IMPORTS = frozenset(
    {
        "urllib.request",
        "http.client",
        "socket",
        "ftplib",
        "smtplib",
        "requests",
        "httpx",
        "aiohttp",
    }
)
_HTTP_CALL_NAMES = frozenset(
    {
        "urlopen",
        "Request",
        "_http_json",
        "http",
        "HTTPSConnection",
        "HTTPConnection",
    }
)
_SUBPROCESS_CALL_NAMES = frozenset({"run", "Popen", "check_output", "check_call", "call"})
_EXPECTED_SUBPROCESS_MODULES = {
    "advisor.py": {"claude", "codex", "copilot"},
    "agent_commands.py": {"claude", "codex", "copilot"},
    "azure_cli.py": {"az"},
    "bearing.py": {"claude", "codex"},
    "drafter.py": {"claude", "gh"},
    "github_issues.py": {"gh"},
    "github_pulls.py": {"gh"},
    "github_signals.py": {"gh"},
    "gitread.py": {"git"},
    "local_agents.py": {"claude", "codex", "copilot"},
    "reviews.py": {"git"},
    "sessions.py": {"t3"},
    "skills.py": {"git"},
    "t3_cli.py": {"t3"},
    "tailnet.py": {"tailscale"},
    "themes.py": {"claude"},
}
# Verified literal executable tokens when subprocess is invoked with a list literal.
_LITERAL_SUBPROCESS_EXECUTABLES = frozenset(
    {"gh", "git", "az", "tailscale", "claude", "codex", "copilot", "t3"}
)
_URL_SCHEME_RE = re.compile(r"^https?://", re.IGNORECASE)
_HOST_TOKEN_RE = re.compile(
    r"^(?:\*\.)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$"
)
_FILE_EXTS = frozenset(
    {
        "py",
        "mjs",
        "js",
        "json",
        "bak",
        "md",
        "qmd",
        "rmd",
        "toml",
        "yaml",
        "yml",
        "lock",
        "txt",
        "log",
        "sh",
        "cmd",
        "command",
        "env",
        "pem",
        "key",
        "p12",
        "pfx",
        "sqlite",
        "html",
        "css",
        "webp",
        "png",
        "jpg",
        "jpeg",
        "local",
    }
)


def _runtime_python_files() -> list[Path]:
    return sorted(
        path
        for path in ROOT.glob("*.py")
        if not path.name.startswith("test_") and path.name not in _OFFLINE_HELPER_SCRIPTS
    )


def _imported_modules(tree: ast.AST) -> set[str]:
    names: set[str] = set()
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                names.add(alias.name)
        elif isinstance(node, ast.ImportFrom) and node.module:
            names.add(node.module)
            for alias in node.names:
                names.add(f"{node.module}.{alias.name}")
    return names


def _template_from_expr(expr: ast.AST, locals_map: dict[str, list[ast.AST]]) -> list[str]:
    """Turn a string constant, f-string, or local variable into URL template(s)."""
    if isinstance(expr, ast.Constant) and isinstance(expr.value, str):
        return [expr.value]
    if isinstance(expr, ast.JoinedStr):
        parts: list[str] = []
        for value in expr.values:
            if isinstance(value, ast.Constant) and isinstance(value.value, str):
                parts.append(value.value)
            else:
                parts.append("{VAR}")
        return ["".join(parts)]
    if isinstance(expr, ast.Name) and expr.id in locals_map:
        out: list[str] = []
        for assigned in locals_map[expr.id]:
            out.extend(_template_from_expr(assigned, {}))
        return out
    return []


def _host_from_template(template: str, *, allow_bare_host: bool = False) -> str | None:
    """Extract a normalized external hostname, or ``'<dynamic>'`` for user-configured URLs."""
    if _URL_SCHEME_RE.match(template):
        safe = template.replace("{VAR}", "placeholder")
        parsed = urlsplit(safe)
        host = (parsed.hostname or "").lower()
    elif allow_bare_host:
        host = template.replace("{VAR}", "placeholder").strip().lower()
    else:
        return None
    if not host or host in ("127.0.0.1", "localhost", "::1"):
        return None
    if host == "placeholder":
        return "<dynamic>"
    if host.startswith("placeholder."):
        return "*" + host[len("placeholder") :]
    if "placeholder" in host:
        return "<dynamic>"
    return host


def _call_name(call: ast.Call) -> str:
    if isinstance(call.func, ast.Attribute):
        return call.func.attr
    if isinstance(call.func, ast.Name):
        return call.func.id
    return ""


def _is_wrapped_request_of_param(
    expr: ast.AST, locals_map: dict[str, list[ast.AST]], param_names: set[str]
) -> bool:
    if isinstance(expr, ast.Name) and expr.id in param_names:
        return True
    if isinstance(expr, ast.Name) and expr.id in locals_map:
        for assigned in locals_map[expr.id]:
            if (
                isinstance(assigned, ast.Call)
                and _call_name(assigned) == "Request"
                and assigned.args
                and isinstance(assigned.args[0], ast.Name)
                and assigned.args[0].id in param_names
            ):
                return True
    return False


def _scan_scope(
    path: Path,
    scope: ast.AST,
    scope_name: str,
    param_names: set[str],
    *,
    uses_http: bool,
    hosts: set[str],
    dynamic_sources: set[str],
) -> bool:
    locals_map: dict[str, list[ast.AST]] = {}
    for node in ast.walk(scope):
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name):
                    locals_map.setdefault(target.id, []).append(node.value)

    has_subprocess = False
    for node in ast.walk(scope):
        if not isinstance(node, ast.Call):
            continue
        name = _call_name(node)

        if uses_http and name in _HTTP_CALL_NAMES:
            # _http_json(http, url, ...) passes url as arg[1]; others as arg[0].
            url_arg: ast.AST | None = None
            if name == "_http_json" and len(node.args) >= 2:
                url_arg = node.args[1]
            elif node.args:
                url_arg = node.args[0]
            for kw in node.keywords:
                if kw.arg in ("url", "host"):
                    url_arg = kw.value
            if url_arg is None or _is_wrapped_request_of_param(url_arg, locals_map, param_names):
                continue
            templates = _template_from_expr(url_arg, locals_map)
            if not templates:
                dynamic_sources.add(f"{path.name}:{scope_name}:{ast.unparse(url_arg)}")
                continue
            bare_ok = name in ("HTTPSConnection", "HTTPConnection")
            for tmpl in templates:
                host = _host_from_template(tmpl, allow_bare_host=bare_ok)
                if host == "<dynamic>":
                    dynamic_sources.add(f"{path.name}:{scope_name}:{tmpl}")
                elif host:
                    hosts.add(host)

        # Detect subprocess invocations (only actual subprocess.* calls).
        if (
            isinstance(node.func, ast.Attribute)
            and isinstance(node.func.value, ast.Name)
            and node.func.value.id == "subprocess"
            and name in _SUBPROCESS_CALL_NAMES
        ):
            has_subprocess = True
            if node.args and isinstance(node.args[0], (ast.List, ast.Tuple)) and node.args[0].elts:
                first = node.args[0].elts[0]
                if isinstance(first, ast.Constant) and isinstance(first.value, str):
                    exe = Path(first.value).name.lower().removesuffix(".exe")
                    assert exe in _LITERAL_SUBPROCESS_EXECUTABLES, (
                        f"Unexpected literal executable {first.value!r} in {path.name}:{node.lineno}"
                    )

        # Detect CLI-proxied URLs such as `az rest --method get/post --url https://dev.azure.com/...`.
        if path.name == "azure_cli.py" and name == "_read" and node.args:
            for item in ast.walk(node.args[0]):
                if isinstance(item, (ast.Constant, ast.JoinedStr)):
                    for tmpl in _template_from_expr(item, locals_map):
                        host = _host_from_template(tmpl)
                        if host and host != "<dynamic>":
                            hosts.add(host)

    return has_subprocess


def _scan_runtime_services() -> tuple[set[str], set[str], set[str]]:
    """Scan all runtime Python modules for contacted hosts, network CLIs, and dynamic URLs."""
    hosts: set[str] = set()
    clis: set[str] = set()
    dynamic_sources: set[str] = set()

    for path in _runtime_python_files():
        src = path.read_text(encoding="utf-8")
        tree = ast.parse(src, filename=path.name)
        imports = _imported_modules(tree)

        uses_http = bool(imports & _NETWORK_IMPORTS) or "urllib" in imports
        has_subprocess = False

        # Scan top-level statements outside function bodies, then each function body.
        top_body = ast.Module(
            body=[
                stmt
                for stmt in tree.body
                if not isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
            ],
            type_ignores=[],
        )
        has_subprocess |= _scan_scope(
            path,
            top_body,
            "<module>",
            set(),
            uses_http=uses_http,
            hosts=hosts,
            dynamic_sources=dynamic_sources,
        )
        for fn in [n for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))]:
            param_names = {arg.arg for arg in fn.args.args + fn.args.kwonlyargs}
            has_subprocess |= _scan_scope(
                path,
                fn,
                fn.name,
                param_names,
                uses_http=uses_http,
                hosts=hosts,
                dynamic_sources=dynamic_sources,
            )

        if has_subprocess:
            assert path.name in _EXPECTED_SUBPROCESS_MODULES, (
                f"{path.name} invokes subprocess unexpectedly; audit its network/CLI boundary "
                "and document it in docs/using-meridian-at-work.md"
            )
            found_clis = _EXPECTED_SUBPROCESS_MODULES[path.name]
            clis.update(found_clis)
            if "gh" in found_clis:
                hosts.add("api.github.com")

        if uses_http:
            assert path.name in {"signals.py", "cloudflare.py"}, (
                f"{path.name} imports a network module unexpectedly; audit what it contacts "
                "and document it in docs/using-meridian-at-work.md"
            )

    return hosts, clis, dynamic_sources


def _section(markdown: str, heading: str) -> str:
    pattern = rf"^## {re.escape(heading)}\s*$(.*?)(?=^## |\Z)"
    match = re.search(pattern, markdown, flags=re.MULTILINE | re.DOTALL)
    assert match is not None, f"Missing '## {heading}' section in {GUIDE_PATH.name}"
    return match.group(1)


def _documented_external_hosts(markdown: str) -> set[str]:
    """Extract every backticked DNS hostname from the External services table."""
    section = _section(markdown, "External services Meridian can contact")
    hosts: set[str] = set()
    for line in section.splitlines():
        if not line.startswith("|"):
            continue
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        if len(cells) < 2 or set(cells[0]) <= {"-", " ", ":"}:
            continue
        if cells[0].lower() == "service":
            continue
        host_col = cells[1]
        for token in re.findall(r"`([^`]+)`", host_col):
            candidate = token.strip().lower()
            if not _HOST_TOKEN_RE.fullmatch(candidate):
                continue
            tld = candidate.rsplit(".", 1)[-1]
            if tld in _FILE_EXTS:
                continue
            hosts.add(candidate)
    return hosts


def _scan_private_data_filenames() -> set[str]:
    """Discover JSON filenames and folders stored in Meridian's private data directory."""
    found: set[str] = set()
    data_const_re = re.compile(
        r'^(?:SAVE_NAME|SAVE_BACKUP_NAME|GITHUB_CACHE_NAME|AZURE_CACHE_NAME|PROJECTS_NAME|'
        r'SIGNALS_NAME|CORRESPONDENTS_CACHE|PORTFOLIO|CONFIG_NAME)\s*=\s*"([^"]+)"',
        re.MULTILINE,
    )
    data_join_re = re.compile(
        r'(?:Path\(\s*(?:state\.data|data|data_dir)\s*\)|self\.data|self\.data_dir)\s*/\s*"([^"]+)"'
    )
    for path in _runtime_python_files():
        text = path.read_text(encoding="utf-8")
        found.update(data_const_re.findall(text))
        found.update(data_join_re.findall(text))
    if (ROOT / "story_packs.py").is_file():
        m = re.search(
            r'^PACKS_DIRNAME\s*=\s*"([^"]+)"',
            (ROOT / "story_packs.py").read_text(encoding="utf-8"),
            re.M,
        )
        if m:
            found.add(m.group(1) + "/")
    mac_launcher = (ROOT / "Play Meridian.command").read_text(encoding="utf-8")
    found.update(re.findall(r"\.private/([A-Za-z0-9._-]+)", mac_launcher))
    return found


def test_guide_exists_is_compact_and_linked_from_readme() -> None:
    assert GUIDE_PATH.is_file(), "Missing docs/using-meridian-at-work.md"
    guide = GUIDE_PATH.read_text(encoding="utf-8")
    readme = README_PATH.read_text(encoding="utf-8")

    assert "docs/using-meridian-at-work.md" in readme
    # Keep the guide to one concise, forwardable page without personal paths.
    words = guide.split()
    assert 400 <= len(words) <= 1850, f"Guide should stay roughly one page (got {len(words)} words)"
    assert "/Users/" not in guide and "C:\\Users\\" not in guide


def test_offline_helpers_are_not_imported_by_server_or_networked() -> None:
    server_tree = ast.parse((ROOT / "server.py").read_text(encoding="utf-8"), filename="server.py")
    server_imports = _imported_modules(server_tree)
    for helper in _OFFLINE_HELPER_SCRIPTS:
        mod = helper.removesuffix(".py")
        assert mod not in server_imports
        tree = ast.parse((ROOT / helper).read_text(encoding="utf-8"), filename=helper)
        assert not (_imported_modules(tree) & _NETWORK_IMPORTS)


def test_every_contacted_external_service_matches_work_guide() -> None:
    guide = GUIDE_PATH.read_text(encoding="utf-8")
    code_hosts, code_clis, dynamic_sources = _scan_runtime_services()
    doc_hosts = _documented_external_hosts(guide)

    missing_from_doc = sorted(code_hosts - doc_hosts)
    stale_in_doc = sorted(doc_hosts - code_hosts)
    assert not missing_from_doc, (
        f"External host(s) contacted in Python code are missing from {GUIDE_PATH.name}: {missing_from_doc}"
    )
    assert not stale_in_doc, (
        f"External host(s) listed in {GUIDE_PATH.name} are not contacted in code: {stale_in_doc}"
    )

    # Dynamic user-configured outreach URLs (RSS/Atom/JSON feeds and Mastodon RSS).
    assert any("feed_url" in s for s in dynamic_sources), "Expected dynamic feed URL call in signals.py"
    assert any("@{VAR}.rss" in s for s in dynamic_sources), "Expected dynamic Mastodon RSS call in signals.py"
    services_section = _section(guide, "External services Meridian can contact")
    assert "`feeds`" in services_section and "`mastodon`" in services_section

    # Every non-git CLI boundary in code must be documented in the guide.
    external_clis = code_clis - {"git"}
    assert external_clis == {"gh", "az", "tailscale", "claude", "codex", "copilot", "t3"}
    for cli in sorted(external_clis):
        assert f"`{cli}`" in guide, f"CLI `{cli}` is invoked in code but not documented in {GUIDE_PATH.name}"

    # Verify custom agent config, in-house wrapper, and MCP bridge are covered too.
    assert "~/.config/meridian/agents.json" in guide
    assert "integrations/inhouse_agent.py" in guide
    assert "integrations/meridian-mcp.mjs" in guide


def test_git_and_azure_commands_remain_read_only() -> None:
    gitread = (ROOT / "gitread.py").read_text(encoding="utf-8")
    assert '"GIT_NO_LAZY_FETCH": "1"' in gitread
    assert '"GIT_TERMINAL_PROMPT": "0"' in gitread
    assert '"GIT_OPTIONAL_LOCKS": "0"' in gitread
    assert "core.fsmonitor=false" in gitread

    forbidden = re.compile(r'["\'](?:fetch|pull|push|clone|ls-remote)["\']')
    for name in ("gitread.py", "survey.py", "tickets.py", "reviews.py", "skills.py"):
        tree = ast.parse((ROOT / name).read_text(encoding="utf-8"), filename=name)
        for node in ast.walk(tree):
            if isinstance(node, ast.Call) and _call_name(node) in {"git", "git_bytes", "_git", "git_command"}:
                call_src = ast.unparse(node)
                assert not forbidden.search(call_src), f"Network Git command found in {name}: {call_src}"

    # Azure DevOps POST is restricted strictly to read-only WIQL queries, and
    # comments/revisions/attachments remain blocked.
    azure_cli = (ROOT / "azure_cli.py").read_text(encoding="utf-8")
    assert "/_apis/wit/wiql$" in azure_cli
    assert "comments|revisions|updates" in azure_cli
    assert "attachments" in azure_cli
    guide = GUIDE_PATH.read_text(encoding="utf-8")
    assert "/_apis/wit/wiql" in guide
    assert "comments, revisions, or attachments" in guide


def test_browser_assets_and_fetch_stay_local() -> None:
    public = ROOT / "public"
    for asset in [*sorted(public.rglob("*.html")), *sorted(public.rglob("*.css"))]:
        text = asset.read_text(encoding="utf-8")
        assert not re.search(r"https?://", text), f"Unexpected external URL in {asset.relative_to(ROOT)}"

    for module in sorted(public.rglob("*.mjs")):
        text = module.read_text(encoding="utf-8")
        for match in re.finditer(r"\bfetch\s*\(\s*(['\"`])([^'\"`]+)\1", text):
            target = match.group(2)
            assert target.startswith("/api/"), f"Unexpected fetch target in {module.relative_to(ROOT)}: {target}"

    server_src = (ROOT / "server.py").read_text(encoding="utf-8")
    assert "default-src 'self'" in server_src


def test_saved_files_live_features_and_caveats_are_documented() -> None:
    guide = GUIDE_PATH.read_text(encoding="utf-8")

    discovered_private = _scan_private_data_filenames()
    assert discovered_private >= {
        "save.json",
        "save.json.bak",
        "activity.json",
        "projects.json",
        "github.json",
        "azure.json",
        "signals.json",
        "correspondents.json",
        "portfolio.json",
        "agent-sessions.json",
        "cloudflare.json",
        "story-packs/",
        "server.log",
        "server-error.log",
    }
    assert ".private/" in guide
    for item in sorted(discovered_private):
        assert f"`{item}`" in guide, f"Saved file or folder `{item}` missing from {GUIDE_PATH.name}"

    # Every browser localStorage key uses the meridian.* namespace.
    keys: set[str] = set()
    for module in sorted((ROOT / "public").rglob("*.mjs")):
        text = module.read_text(encoding="utf-8")
        keys.update(re.findall(r"['\"](meridian\.[a-zA-Z0-9._-]+)['\"]", text))
    assert keys, "Expected meridian.* localStorage keys in public/**/*.mjs"
    assert all(k.startswith("meridian.") for k in keys)
    assert "localStorage" in guide and "`meridian.*`" in guide

    # Daily agent is live on main (imported by server.py), not planned.
    server_imports = _imported_modules(
        ast.parse((ROOT / "server.py").read_text(encoding="utf-8"), filename="server.py")
    )
    assert "daily_agent" in server_imports
    assert "not yet in this version" not in guide.lower()

    # Concrete offline/opt-out, caveats, live features, and cleanup guidance.
    for required in (
        "--watch",
        "--no-watch",
        "--tailscale",
        "--cloudflare",
        "tailscale serve --https=7842 off",
        "launchctl remove com.jameshwade.meridian.local",
        '"osv": false',
        '"hn": false',
        "Practice",
        "Daily agent",
        "12, 24, or 36",
        "playReport",
        "teammates",
        "conflict-marker scan",
        "outbound secret filter",
        "public package registries",
    ):
        assert required in guide, f"Expected guidance covering `{required}` in {GUIDE_PATH.name}"
    assert "Secret file contents are never saved, sent over the network" not in guide
