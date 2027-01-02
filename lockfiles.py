"""Pure-stdlib detection of package manifests, lockfiles and local blog sites.

Everything here only reads files on disk.  It never runs package managers,
never modifies checkouts, and caps file reads so large repositories stay fast.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shlex
import tomllib
from collections.abc import Callable
from pathlib import Path
from typing import Any, NamedTuple

if __package__:
    from .gitread import GitError, git
else:
    from gitread import GitError, git

MAX_MANIFEST_BYTES = 256 * 1024
MAX_LOCKFILE_BYTES = 8 * 1024 * 1024
MAX_DEPS_PER_REPO = 5000
DRIFT_SECONDS = 24 * 3600

_REQ_LINE_RE = re.compile(
    r"^\s*([A-Za-z0-9][A-Za-z0-9._-]*)\s*(?:\[[^\]]*\])?\s*\(?\s*={2,3}\s*([A-Za-z0-9][A-Za-z0-9._+!-]*)"
)
_DESC_FIELD_RE = re.compile(r"^([A-Za-z][A-Za-z0-9._-]*)\s*:\s*(.*)$")


def _read_text(path: Path, limit: int) -> str | None:
    try:
        if not path.is_file() or path.is_symlink():
            return None
        if path.stat().st_size > limit:
            return None
        return path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None


class Reader(NamedTuple):
    """Where files come from: the checkout, or a branch whatever is checked out."""

    # A file's text and whether it exists. An existing file without text could
    # not be read.
    text: Callable[[Path], tuple[str | None, bool]]
    # The file a path leads to. A link in the checkout says nothing about a branch.
    place: Callable[[Path], Path]


def _disk_text(path: Path) -> tuple[str | None, bool]:
    text = _read_text(path, MAX_LOCKFILE_BYTES)
    return text, text is not None or path.exists()


_ON_DISK = Reader(_disk_text, Path.resolve)


def _on_branch(root: Path, ref: str) -> Reader:
    folders: dict[str, dict[str, list[str]] | None] = {}

    def listed(folder: str) -> dict[str, list[str]] | None:
        if folder not in folders:
            try:
                raw = git(root, "ls-tree", "-z", "-l", ref, *(["--", folder + "/"] if folder else []))
                rows = (row.partition("\t") for row in raw.split("\0") if row)
                folders[folder] = {name: facts.split() for facts, _, name in rows}
            except GitError:
                folders[folder] = None
        return folders[folder]

    def read(path: Path) -> tuple[str | None, bool]:
        name = path.relative_to(root).as_posix()
        files = listed(name.rpartition("/")[0])
        if files is None:
            return None, True
        if name not in files:
            return None, False
        mode, _, blob, size = files[name]
        if not mode.startswith("100") or int(size) > MAX_LOCKFILE_BYTES:
            return None, True
        try:
            # Reading from disk turns Windows line endings into plain ones too.
            text = git(root, "cat-file", "blob", blob)
            return text.replace("\r\n", "\n").replace("\r", "\n"), True
        except GitError:
            return None, True

    return Reader(read, lambda path: Path(os.path.normpath(path)))


def _parse_description_text(text: str) -> dict[str, str]:
    fields: dict[str, str] = {}
    current = ""
    for line in text.splitlines():
        if line[:1].isspace() and current:
            fields[current] = (fields[current] + " " + line.strip()).strip()
            continue
        match = _DESC_FIELD_RE.match(line)
        if match:
            current = match.group(1)
            fields[current] = match.group(2).strip()
        else:
            current = ""
    return fields


def _read_description(path: Path) -> dict[str, str]:
    text = _read_text(path, MAX_MANIFEST_BYTES)
    if not text:
        return {}
    return _parse_description_text(text)


def _read_manifest(path: Path, kind: str) -> tuple[Any, bool]:
    """Read and parse a root manifest, returning ``(data, unread)``.

    ``unread`` is True only when the file exists on disk (or cannot be stat'd)
    and could not be read or parsed cleanly.
    """
    try:
        exists = path.exists() or path.is_symlink()
    except OSError:
        return None, True
    if not exists:
        return None, False
    text = _read_text(path, MAX_MANIFEST_BYTES)
    if text is None:
        return None, True
    if kind == "description":
        fields = _parse_description_text(text)
        return (fields, False) if fields else (None, True)
    if kind == "toml":
        try:
            data = tomllib.loads(text)
        except tomllib.TOMLDecodeError:
            return None, True
        return (data, False) if isinstance(data, dict) else (None, True)
    if kind == "json":
        try:
            data = json.loads(text)
        except ValueError:
            return None, True
        return (data, False) if isinstance(data, dict) else (None, True)
    return None, False


def detect_packages_checked(root: Path) -> tuple[list[dict[str, Any]], bool]:
    """Return ``(packages, unread)`` inferred from root manifest files."""
    if not root.is_dir():
        return [], True

    found: list[dict[str, Any]] = []
    unread = False

    desc, bad = _read_manifest(root / "DESCRIPTION", "description")
    unread = unread or bad
    if isinstance(desc, dict) and desc.get("Package") and re.fullmatch(
        r"[A-Za-z][A-Za-z0-9.]*[A-Za-z0-9]", desc["Package"]
    ):
        found.append(
            {
                "ecosystem": "CRAN",
                "name": desc["Package"],
                "version": desc.get("Version", ""),
                "private": False,
                "manifest": "DESCRIPTION",
            }
        )

    data, bad = _read_manifest(root / "pyproject.toml", "toml")
    unread = unread or bad
    if isinstance(data, dict):
        project = data.get("project") if isinstance(data.get("project"), dict) else {}
        poetry = (
            data.get("tool", {}).get("poetry")
            if isinstance(data.get("tool"), dict)
            and isinstance(data["tool"].get("poetry"), dict)
            else {}
        )
        name = project.get("name") or poetry.get("name")
        version = project.get("version") or poetry.get("version") or ""
        classifiers = project.get("classifiers") or poetry.get("classifiers") or []
        is_private = isinstance(classifiers, list) and any(
            isinstance(c, str) and c.startswith("Private ::") for c in classifiers
        )
        if isinstance(name, str) and name.strip():
            found.append(
                {
                    "ecosystem": "PyPI",
                    "name": name.strip(),
                    "version": str(version) if isinstance(version, str) else "",
                    "private": is_private,
                    "manifest": "pyproject.toml",
                }
            )

    data, bad = _read_manifest(root / "package.json", "json")
    unread = unread or bad
    if isinstance(data, dict):
        name = data.get("name")
        if isinstance(name, str) and name.strip():
            found.append(
                {
                    "ecosystem": "npm",
                    "name": name.strip(),
                    "version": str(data.get("version") or ""),
                    "private": bool(data.get("private")),
                    "manifest": "package.json",
                }
            )

    data, bad = _read_manifest(root / "Cargo.toml", "toml")
    unread = unread or bad
    if isinstance(data, dict):
        pkg = data.get("package") if isinstance(data.get("package"), dict) else {}
        name = pkg.get("name")
        if isinstance(name, str) and name.strip():
            found.append(
                {
                    "ecosystem": "crates.io",
                    "name": name.strip(),
                    "version": str(pkg.get("version") or "")
                    if isinstance(pkg.get("version"), str)
                    else "",
                    "private": pkg.get("publish") is False,
                    "manifest": "Cargo.toml",
                }
            )

    return found, unread


def detect_packages(root: Path) -> list[dict[str, Any]]:
    """Return package registry metadata inferred from root manifest files."""
    return detect_packages_checked(root)[0]


# Dependency names leave the machine, so only those known to come from a public
# registry are listed. Workspace members, Git dependencies, private registries
# and anything unclear are left out.
_PUBLIC_CRATES = (
    "registry+https://github.com/rust-lang/crates.io-index",
    "sparse+https://index.crates.io/",
)
_PUBLIC_PYPI = ("https://pypi.org/", "https://files.pythonhosted.org/")
_PUBLIC_NPM = ("https://registry.npmjs.org/", "https://registry.yarnpkg.com/")
_PUBLIC_CRAN = (
    "https://cran.r-project.org",
    "https://cloud.r-project.org",
    "https://cran.rstudio.com",
    "https://packagemanager.posit.co/",
    "https://packagemanager.rstudio.com/",
)
# Options in a requirements file that say nothing about where packages come from.
_REQ_PLAIN_OPTIONS = frozenset(
    {"-e", "--editable", "--pre", "--no-binary", "--only-binary", "--prefer-binary", "--require-hashes", "--use-feature"}
)


def _public_toml_source(source: Any, manifest: str) -> bool:
    if manifest == "Cargo.lock":
        return isinstance(source, str) and source.startswith(_PUBLIC_CRATES)
    if manifest == "poetry.lock" and source is None:
        return True  # Poetry only writes a source for packages from outside PyPI.
    if not isinstance(source, dict):
        return False
    return str(source.get("registry") or source.get("url") or "").startswith(_PUBLIC_PYPI)


def _parse_toml_lock(
    text: str, ecosystem: str, manifest: str
) -> list[dict[str, str]]:
    data = tomllib.loads(text)
    packages = data.get("package")
    if not isinstance(packages, list):
        return []
    deps: list[dict[str, str]] = []
    for pkg in packages:
        if not isinstance(pkg, dict):
            continue
        name, version = pkg.get("name"), pkg.get("version")
        if not (isinstance(name, str) and name and isinstance(version, str) and version):
            continue
        if not _public_toml_source(pkg.get("source"), manifest):
            continue
        deps.append(
            {
                "ecosystem": ecosystem,
                "name": name,
                "version": version,
                "manifest": manifest,
            }
        )
    return deps


def _requirement_lines(text: str) -> list[str]:
    return text.replace("\r\n", "\n").replace("\\\n", " ").splitlines()


def _only_public_indexes(text: str, folder: Path, root: Path, seen: dict[Path, str], read: Reader) -> bool:
    """Whether every package here must come from PyPI. Anything unfamiliar is a no.

    Files included along the way are added to ``seen``.
    """

    for raw in _requirement_lines(text):
        line = re.sub(r"(^|\s)#.*$", "", raw).strip()
        if not line.startswith("-"):
            continue
        try:
            words = shlex.split(line)
        except ValueError:
            return False
        while words:
            option = words.pop(0)
            if option.startswith("--"):
                option, equals, value = option.partition("=")
            else:
                option, equals, value = option[:2], option[2:], option[2:].removeprefix("=")
            if option in _REQ_PLAIN_OPTIONS:
                while words and not words[0].startswith("-"):
                    words.pop(0)
                continue
            if not equals:
                value = words.pop(0) if words else ""
            if option in ("-i", "--index-url", "--extra-index-url", "-f", "--find-links"):
                if not value.startswith(_PUBLIC_PYPI):
                    return False
            elif option in ("-r", "--requirement", "-c", "--constraint"):
                # Pip applies an included file's indexes to every package.
                target = read.place(folder / value)
                if target in seen:
                    continue
                included = read.text(target)[0] if target.is_relative_to(root) else None
                if included is None:
                    return False
                seen[target] = included
                if not _only_public_indexes(included, target.parent, root, seen, read):
                    return False
            else:
                return False
    return True


def _parse_requirements(
    text: str, manifest: str, root: Path, read: Reader = _ON_DISK
) -> list[dict[str, str]]:
    root = root.resolve()
    texts = {root / manifest: text}
    if not _only_public_indexes(text, root, root, texts, read):
        # Any pin here could name a private package, so none is looked up.
        raise ValueError("This file may use a private index")
    deps: list[dict[str, str]] = []
    for source, content in texts.items():
        for line in _requirement_lines(content):
            match = _REQ_LINE_RE.match(line)
            if match:
                deps.append(
                    {
                        "ecosystem": "PyPI",
                        "name": match.group(1),
                        "version": match.group(2),
                        "manifest": source.relative_to(root).as_posix(),
                    }
                )
    return deps


def _parse_package_lock(text: str, manifest: str) -> list[dict[str, str]]:
    data = json.loads(text)
    if not isinstance(data, dict):
        return []
    deps: list[dict[str, str]] = []
    packages = data.get("packages")
    if isinstance(packages, dict):
        for key, entry in packages.items():
            if "node_modules/" not in key or not isinstance(entry, dict):
                continue
            if not str(entry.get("resolved") or "").startswith(_PUBLIC_NPM):
                continue
            version = entry.get("version")
            if not isinstance(version, str) or not version:
                continue
            name = entry.get("name")
            if not isinstance(name, str) or not name:
                marker = "node_modules/"
                idx = key.rfind(marker)
                name = key[idx + len(marker) :] if idx >= 0 else ""
            if name:
                deps.append(
                    {
                        "ecosystem": "npm",
                        "name": name,
                        "version": version,
                        "manifest": manifest,
                    }
                )
        return deps

    # Version 1 nests a package's own copies beneath it, to any depth.
    levels = [data.get("dependencies")]
    while levels:
        level = levels.pop()
        if not isinstance(level, dict):
            continue
        for name, entry in level.items():
            if not isinstance(entry, dict):
                continue
            levels.append(entry.get("dependencies"))
            version = entry.get("version")
            if not isinstance(version, str) or not str(entry.get("resolved") or "").startswith(_PUBLIC_NPM):
                continue
            if version.startswith("npm:"):  # An alias: npm:real-name@1.2.3
                name, _, version = version[4:].rpartition("@")
            if name and version:
                deps.append({"ecosystem": "npm", "name": name, "version": version, "manifest": manifest})
    return deps


def _parse_renv_lock(text: str, manifest: str) -> list[dict[str, str]]:
    data = json.loads(text)
    packages = data.get("Packages") if isinstance(data, dict) else None
    if not isinstance(packages, dict):
        return []
    r_info = data.get("R")
    listed = r_info.get("Repositories") if isinstance(r_info, dict) else None
    urls = {
        str(repo.get("Name") or "").upper(): str(repo.get("URL") or "")
        for repo in (listed if isinstance(listed, list) else [])
        if isinstance(repo, dict)
    }
    deps: list[dict[str, str]] = []
    for entry in packages.values():
        if not isinstance(entry, dict):
            continue
        name, version = entry.get("Package"), entry.get("Version")
        source = str(entry.get("Source") or "").upper()
        repo = str(entry.get("Repository") or "").upper()
        if not (isinstance(name, str) and name and isinstance(version, str) and version):
            continue
        public = urls[repo].startswith(_PUBLIC_CRAN) if repo in urls else repo == "CRAN"
        if source in ("REPOSITORY", "CRAN") and public:
            deps.append(
                {
                    "ecosystem": "CRAN",
                    "name": name,
                    "version": version,
                    "manifest": manifest,
                }
            )
    return deps


_LOCKFILE_PARSERS = (
    ("uv.lock", lambda text, *_: _parse_toml_lock(text, "PyPI", "uv.lock")),
    ("poetry.lock", lambda text, *_: _parse_toml_lock(text, "PyPI", "poetry.lock")),
    ("requirements.txt", lambda text, root, read: _parse_requirements(text, "requirements.txt", root, read)),
    ("package-lock.json", lambda text, *_: _parse_package_lock(text, "package-lock.json")),
    ("Cargo.lock", lambda text, *_: _parse_toml_lock(text, "crates.io", "Cargo.lock")),
    ("renv.lock", lambda text, *_: _parse_renv_lock(text, "renv.lock")),
)
LOCKFILES = tuple(name for name, _ in _LOCKFILE_PARSERS)


def read_lockfiles(root: Path, ref: str = "") -> dict[str, Any]:
    """Read supported root lockfiles and return deduplicated dependencies + hash.

    They come from the working tree, or from ``ref`` when one is given.

    ``unread`` says that a lockfile, or the checkout, could not be read, so a
    missing dependency is no proof that it was removed. ``looked`` names every
    file this asked for, including the ones that lockfiles include.
    """

    digest = hashlib.sha256()
    seen: set[tuple[str, str, str]] = set()
    deps: list[dict[str, str]] = []
    files: list[str] = []
    unread = not root.is_dir()
    root = root.resolve()
    source = _on_branch(root, ref) if ref else _ON_DISK
    looked: set[str] = set()

    def text_of(path: Path) -> tuple[str | None, bool]:
        looked.add(path.relative_to(root).as_posix())
        return source.text(path)

    read = Reader(text_of, source.place)

    for filename, parser in _LOCKFILE_PARSERS:
        text, exists = read.text(root / filename)
        if text is None:
            unread = unread or exists
            continue
        files.append(filename)
        digest.update(filename.encode("utf-8"))
        digest.update(b"\0")
        digest.update(text.encode("utf-8", errors="ignore"))
        digest.update(b"\0")
        try:
            found = parser(text, root, read)
        except ValueError:
            unread = True
            continue
        # A lockfile can include others, so the answer counts as well as the text.
        digest.update(json.dumps(found).encode("utf-8"))
        for dep in found:
            key = (dep["ecosystem"], dep["name"].lower(), dep["version"])
            if key in seen:
                continue
            seen.add(key)
            deps.append(dep)
            if len(deps) >= MAX_DEPS_PER_REPO:
                break
        if len(deps) >= MAX_DEPS_PER_REPO:
            unread = True  # What lies past the limit was never looked at.
            break

    return {
        "files": files,
        "fingerprint": digest.hexdigest()[:16] if files else "",
        "dependencies": deps,
        "unread": unread,
        "looked": sorted(looked),
    }


_MANIFEST_LOCKS = (
    ("pyproject.toml", ("uv.lock", "poetry.lock", "pdm.lock", "Pipfile.lock")),
    ("package.json", ("package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lockb", "bun.lock")),
    ("Cargo.toml", ("Cargo.lock",)),
)


def lockfile_drift(root: Path) -> list[str]:
    """Return manifest/lockfile pairs where the manifest was edited after the lockfile."""

    drifted: list[str] = []
    for manifest, locks in _MANIFEST_LOCKS:
        mpath = root / manifest
        try:
            if not mpath.is_file() or mpath.is_symlink():
                continue
            mtime = mpath.stat().st_mtime
        except OSError:
            continue
        existing = []
        for lock in locks:
            lpath = root / lock
            try:
                if lpath.is_file() and not lpath.is_symlink():
                    existing.append((lock, lpath.stat().st_mtime))
            except OSError:
                continue
        if not existing:
            continue
        newest_lock, newest_time = max(existing, key=lambda pair: pair[1])
        if mtime - newest_time >= DRIFT_SECONDS:
            drifted.append(f"{manifest} newer than {newest_lock}")
    return drifted


def detect_blog_posts(root: Path, limit: int = 8) -> list[dict[str, Any]]:
    """Detect recent blog posts in a local Quarto, Hugo, or Jekyll checkout."""

    markers = ("_quarto.yml", "_quarto.yaml", "hugo.toml", "hugo.yaml", "_config.yml")
    if not any((root / marker).is_file() for marker in markers):
        return []

    post_dirs = (
        root / "posts",
        root / "content" / "posts",
        root / "content" / "post",
        root / "_posts",
        root / "blog",
    )
    posts: list[dict[str, Any]] = []
    for folder in post_dirs:
        if not folder.is_dir() or folder.is_symlink() or folder.is_junction():
            continue
        try:
            entries = list(folder.iterdir())
        except OSError:
            continue
        for entry in entries:
            if entry.is_symlink() or entry.is_junction() or entry.name.startswith((".", "_")):
                continue
            target = entry
            if entry.is_dir():
                for candidate in ("index.qmd", "index.md", "index.Rmd"):
                    if (entry / candidate).is_file():
                        target = entry / candidate
                        break
                else:
                    continue
            elif entry.suffix.lower() not in (".qmd", ".md", ".rmd"):
                continue
            text = _read_text(target, 16 * 1024)
            if not text:
                continue
            title = ""
            date = ""
            draft = False
            if text.startswith("---"):
                front = text.split("---", 2)
                if len(front) >= 3:
                    for line in front[1].splitlines():
                        low = line.strip().lower()
                        if low.startswith("title:"):
                            title = line.split(":", 1)[1].strip().strip("\"'")
                        elif low.startswith("date:"):
                            date = line.split(":", 1)[1].strip().strip("\"'")
                        elif low.startswith("draft:") and "true" in low:
                            draft = True
            if draft:
                continue
            if not title:
                title = entry.stem.replace("-", " ").replace("_", " ").strip().title()
            try:
                mtime = int(target.stat().st_mtime)
            except OSError:
                mtime = 0
            posts.append(
                {
                    "title": title[:140],
                    "date": date[:32],
                    "path": target.relative_to(root).as_posix(),
                    "at": mtime,
                }
            )
    posts.sort(key=lambda item: (item["date"], item["at"]), reverse=True)
    return posts[:limit]


# Strictly local manifest dependency parsing for intra-portfolio Supply Lines.
# These names never leave the machine; read_lockfiles() above keeps its own
# public-registry-only filter for OSV.dev queries.
_PY_SPEC_RE = re.compile(
    r"^\s*([A-Za-z0-9][A-Za-z0-9._-]*)(?:\[[^\]]*\])?\s*(.*?)\s*$"
)
_DESC_DEP_RE = re.compile(r"^\s*([A-Za-z][A-Za-z0-9.]*)(?:\s*\(([^)]+)\))?\s*$")
_DESC_REMOTE_RE = re.compile(
    r"^(?:(?:github|gitlab)::)?([A-Za-z0-9._-]+/[A-Za-z0-9._-]+?)(?:[@#].*)?$",
    re.IGNORECASE,
)


def normalize_package_name(ecosystem: str, name: str) -> str:
    clean = name.strip().lower()
    if ecosystem in ("PyPI", "crates.io"):
        return re.sub(r"[-_.]+", "-", clean)
    return clean


_CLAUSE_VER_RE = re.compile(
    r"(\d+(?:\.\d+){0,3}(?:(?:-[A-Za-z0-9.-]+)|(?:\.?(?:a|alpha|b|beta|rc|pre|dev|post)\d*))?(?:\+[A-Za-z0-9.-]+)?)",
    re.IGNORECASE,
)
_NON_VERSION_SPEC_RE = re.compile(
    r"^(?:@|(?:git\+?|github|gitlab|bitbucket|https?|ssh|url|archive|cargo-workspace|remote|source|catalog|file|link|path):)",
    re.IGNORECASE,
)
_ARCHIVE_SUFFIXES = (".whl", ".tar.gz", ".tgz", ".zip", ".crate")


def _table_dep_specs(val: Any) -> list[str]:
    """Extract one or more constraint/source specs from a TOML dependency value."""
    if isinstance(val, str):
        return [val]
    if isinstance(val, list):
        out: list[str] = []
        for item in val:
            out.extend(_table_dep_specs(item))
        return out or ["source:list"]
    if isinstance(val, dict):
        out = []
        ver = val.get("version")
        if isinstance(ver, str) and ver.strip():
            out.append(ver.strip())
        git_url = val.get("git")
        if isinstance(git_url, str) and git_url.strip():
            ref = next(
                (
                    str(val[k]).strip()
                    for k in ("tag", "rev", "branch")
                    if isinstance(val.get(k), str) and str(val[k]).strip()
                ),
                "",
            )
            out.append(f"git:{git_url.strip()}" + (f"#{ref}" if ref else ""))
        direct_url = val.get("url")
        if isinstance(direct_url, str) and direct_url.strip():
            out.append(f"url:{direct_url.strip()}")
        file_ref = val.get("file")
        if isinstance(file_ref, str) and file_ref.strip():
            out.append(f"archive:{file_ref.strip()}")
        if not out:
            path_ref = val.get("path")
            if isinstance(path_ref, str) and path_ref.strip():
                p = path_ref.strip()
                prefix = "archive" if p.lower().endswith(_ARCHIVE_SUFFIXES) else "path"
                out.append(f"{prefix}:{p}")
            elif val.get("workspace") is True:
                out.append("cargo-workspace:true")
            elif val:
                out.append("source:table")
        return out
    return ["source:unknown"] if val is not None else []


def _unwrap_spec(spec: str) -> str:
    """Strip PEP 508 markers, outer parentheses, and supported protocol prefixes."""
    raw = spec.split(";", 1)[0].strip()
    while len(raw) >= 2 and raw.startswith("(") and raw.endswith(")"):
        raw = raw[1:-1].strip()
    low = raw.lower()
    if low.startswith("workspace:"):
        rest = raw[len("workspace:") :].strip()
        return "*" if rest in ("*", "^", "~", "") else rest
    if low.startswith(("npm:", "jsr:")):
        rest = raw.split(":", 1)[1].strip()
        at = rest.rfind("@")
        if at > 0:
            return rest[at + 1 :].strip()
    return raw


def _extract_version_hint(spec: str) -> str:
    """Extract an order-independent lower/exact version hint from a constraint.

    Pure upper or exclusion bounds (``<``, ``<=``, ``!=``) are ignored here so
    reordering ``>=1.0.0,<2.0.0`` to ``<2.0.0,>=1.0.0`` produces the same hint.
    The raw ``spec`` is always preserved for full constraint evaluation.
    """
    raw = _unwrap_spec(spec)
    if not raw or _NON_VERSION_SPEC_RE.match(raw):
        return ""
    normalized = re.sub(r"(===|==|!=|>=|<=|~=|~|\^|>|<|=)\s+", r"\1", raw)
    candidates: list[tuple[tuple[int, ...], int, str]] = []
    saw_bound = False
    for token in re.split(r"[\s,]+", normalized):
        if not token or token == "||" or token == "-":
            continue
        if token.startswith(("<", "!=")):
            saw_bound = True
            continue
        match = _CLAUSE_VER_RE.search(token)
        if not match:
            continue
        ver = match.group(1)
        core = re.match(r"(\d+(?:\.\d+){0,3})", ver)
        if not core:
            continue
        nums = tuple(int(p) for p in core.group(1).split("."))
        rest = ver[core.end() :].split("+", 1)[0]
        # Prereleases sort below the corresponding final release.
        is_final = 0 if (rest and not rest.lower().lstrip(".").startswith("post")) else 1
        candidates.append((nums, is_final, ver))
    if candidates:
        candidates.sort(key=lambda item: (item[0], item[1]))
        return candidates[-1][2]
    return "" if saw_bound else raw[:40]


def detect_manifest_dependencies_checked(
    root: Path,
) -> tuple[list[dict[str, Any]], bool]:
    """Read local manifest files and return ``(dependencies, unread)`` (stays local).

    ``unread`` is True when ``root`` is missing or any present manifest file
    could not be read/parsed cleanly, so downstream Resupply checks will not
    treat omitted edges as verified completion.
    """
    if not root.is_dir():
        return [], True

    found: list[dict[str, Any]] = []
    by_key: dict[tuple[str, str, str], dict[str, Any]] = {}
    unread = False

    def add(
        ecosystem: str,
        name: str,
        spec: str,
        manifest: str,
        *,
        repo: str = "",
    ) -> None:
        nonlocal unread
        clean_name = name.strip()
        clean_repo = repo.strip().lower().removesuffix(".git")
        if not clean_name and not clean_repo:
            return
        clean_spec = _unwrap_spec(spec)
        if len(clean_spec) > 1024:
            unread = True
            clean_spec = clean_spec[:1024]
        ver_hint = _extract_version_hint(spec)
        key = (
            ecosystem,
            normalize_package_name(ecosystem, clean_name) if clean_name else "",
            clean_repo,
        )
        existing = by_key.get(key)
        if existing is not None:
            specs: list[str] = existing.setdefault("specs", [])
            if clean_spec and clean_spec not in specs:
                specs.append(clean_spec)
            if not existing.get("spec") and clean_spec:
                existing["spec"] = clean_spec
            if not existing.get("version") and ver_hint:
                existing["version"] = ver_hint
            return
        entry: dict[str, Any] = {
            "ecosystem": ecosystem,
            "name": clean_name,
            "version": ver_hint,
            "spec": clean_spec,
            "specs": [clean_spec] if clean_spec else [],
            "manifest": manifest,
        }
        if clean_repo:
            entry["repo"] = clean_repo
        by_key[key] = entry
        found.append(entry)

    # R package DESCRIPTION
    desc, bad = _read_manifest(root / "DESCRIPTION", "description")
    unread = unread or bad
    if isinstance(desc, dict):
        for field in ("Depends", "Imports", "LinkingTo", "Suggests"):
            raw = desc.get(field, "")
            if not raw:
                continue
            for token in raw.split(","):
                match = _DESC_DEP_RE.match(token)
                if not match:
                    continue
                pkg, constraint = match.group(1), match.group(2) or ""
                if pkg == "R":
                    continue
                add("CRAN", pkg, constraint, "DESCRIPTION")
        remotes = desc.get("Remotes", "")
        if remotes:
            for token in remotes.split(","):
                cleaned = token.strip()
                match = _DESC_REMOTE_RE.match(cleaned)
                if not match:
                    continue
                slug = match.group(1).lower().removesuffix(".git")
                pkg = slug.split("/")[-1]
                remote_spec = f"remote:{cleaned}" if ("@" in cleaned or "#" in cleaned) else ""
                add("CRAN", pkg, remote_spec, "DESCRIPTION", repo=slug)

    # Python pyproject.toml
    data, bad = _read_manifest(root / "pyproject.toml", "toml")
    unread = unread or bad
    if isinstance(data, dict):
        project = data.get("project") if isinstance(data.get("project"), dict) else {}
        dynamic = project.get("dynamic")
        if dynamic is not None:
            if not isinstance(dynamic, list) or any(
                isinstance(field, str)
                and field.strip().lower() in ("dependencies", "optional-dependencies")
                for field in dynamic
            ):
                unread = True
        specs: list[str] = []
        if isinstance(project.get("dependencies"), list):
            specs.extend(s for s in project["dependencies"] if isinstance(s, str))
        opt = project.get("optional-dependencies")
        if isinstance(opt, dict):
            for group_specs in opt.values():
                if isinstance(group_specs, list):
                    specs.extend(s for s in group_specs if isinstance(s, str))
        dep_groups = data.get("dependency-groups")
        if isinstance(dep_groups, dict):
            for group_specs in dep_groups.values():
                if isinstance(group_specs, list):
                    specs.extend(s for s in group_specs if isinstance(s, str))
        for item in specs:
            match = _PY_SPEC_RE.match(item)
            if match:
                add("PyPI", match.group(1), match.group(2), "pyproject.toml")
        poetry = (
            data.get("tool", {}).get("poetry")
            if isinstance(data.get("tool"), dict)
            and isinstance(data["tool"].get("poetry"), dict)
            else {}
        )
        poetry_tables: list[Any] = [
            poetry.get("dependencies"),
            poetry.get("dev-dependencies"),
        ]
        if isinstance(poetry.get("group"), dict):
            for grp in poetry["group"].values():
                if isinstance(grp, dict):
                    poetry_tables.append(grp.get("dependencies"))
        for table in poetry_tables:
            if not isinstance(table, dict):
                continue
            for pkg, val in table.items():
                if not isinstance(pkg, str) or pkg.lower() == "python":
                    continue
                for spec in _table_dep_specs(val) or [""]:
                    add("PyPI", pkg, spec, "pyproject.toml")

    # JavaScript / TypeScript package.json
    data, bad = _read_manifest(root / "package.json", "json")
    unread = unread or bad
    if isinstance(data, dict):
        for section in (
            "dependencies",
            "devDependencies",
            "peerDependencies",
            "optionalDependencies",
        ):
            table = data.get(section)
            if not isinstance(table, dict):
                continue
            for pkg, val in table.items():
                if isinstance(pkg, str) and isinstance(val, str):
                    target_pkg = pkg
                    stripped = val.strip()
                    if stripped.lower().startswith(("npm:", "jsr:")):
                        rest = stripped.split(":", 1)[1].strip()
                        at = rest.rfind("@")
                        if at > 0:
                            target_pkg = rest[:at].strip() or pkg
                        elif rest:
                            target_pkg = rest
                    add("npm", target_pkg, val, "package.json")

    # Rust Cargo.toml
    data, bad = _read_manifest(root / "Cargo.toml", "toml")
    unread = unread or bad
    if isinstance(data, dict):
        cargo_tables: list[Any] = [
            data.get("dependencies"),
            data.get("dev-dependencies"),
            data.get("build-dependencies"),
        ]
        workspace = data.get("workspace")
        if isinstance(workspace, dict):
            cargo_tables.append(workspace.get("dependencies"))
        target_map = data.get("target")
        if isinstance(target_map, dict):
            for cfg_table in target_map.values():
                if not isinstance(cfg_table, dict):
                    continue
                cargo_tables.extend(
                    (
                        cfg_table.get("dependencies"),
                        cfg_table.get("dev-dependencies"),
                        cfg_table.get("build-dependencies"),
                    )
                )
        for table in cargo_tables:
            if not isinstance(table, dict):
                continue
            for pkg, val in table.items():
                if not isinstance(pkg, str):
                    continue
                real_pkg = (
                    val["package"].strip()
                    if isinstance(val, dict)
                    and isinstance(val.get("package"), str)
                    and val["package"].strip()
                    else pkg
                )
                for spec in _table_dep_specs(val) or [""]:
                    add("crates.io", real_pkg, spec, "Cargo.toml")

    if len(found) > MAX_DEPS_PER_REPO:
        unread = True
        found = found[:MAX_DEPS_PER_REPO]
    return found, unread


def detect_manifest_dependencies(root: Path) -> list[dict[str, str]]:
    """Read local manifest files and return declared dependencies (stays local).

    Each item has ``ecosystem``, ``name``, ``version`` (version hint or empty),
    ``spec`` (raw constraint), ``manifest``, and optional ``repo`` (for R Remotes).
    """
    return detect_manifest_dependencies_checked(root)[0]
