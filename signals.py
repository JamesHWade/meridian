"""Read-only security, package registry, and community signals monitor.

Keeps its own cache in ``.private/signals.json``, separate from the game save
and GitHub activity journal.  Uses only the Python standard library and the
user's own sign-in to each code host.

Privacy guarantees:
- Never sends private repository names to public package registries or HN.
- Only GitHub projects are named to GitHub, a registry or HN.
- Never stores secret values or file contents.
- Respects per-source TTLs so external services are queried politely.
"""

from __future__ import annotations

import json
import re
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

if __package__:
    from . import hosts, lockfiles
    from .github_signals import _SEVERITY_ORDER, _now_iso
    from .gitread import GitError, default_ref, git
    from .identity import on_github
else:
    import hosts
    import lockfiles
    from github_signals import _SEVERITY_ORDER, _now_iso
    from gitread import GitError, default_ref, git
    from identity import on_github


SIGNALS_NAME = "signals.json"
USER_AGENT = "Meridian/1 (+https://github.com/jameshwade/meridian)"
HTTP_TIMEOUT = 12
HOST_TTL = 3600
OSV_TTL = 6 * 3600
OSV_BATCH = 1000  # The most queries OSV.dev takes at once.
# An advisory without details has no CVE name, severity or fix to show.
OSV_DETAILS = 100
OSV_SILENCES = 3  # Stop asking when it stops answering.
OSV_HISTORY = 40  # Lockfile changes to look back through.
PACKAGE_TTL = 24 * 3600
OUTREACH_TTL = 4 * 3600


# FIRST.org CVSS v3.0 / v3.1 base metric weights for parsing OSV vector strings.
_CVSS3_AV = {"N": 0.85, "A": 0.62, "L": 0.55, "P": 0.20}
_CVSS3_AC = {"L": 0.77, "H": 0.44}
_CVSS3_PR_U = {"N": 0.85, "L": 0.62, "H": 0.27}
_CVSS3_PR_C = {"N": 0.85, "L": 0.68, "H": 0.50}
_CVSS3_UI = {"N": 0.85, "R": 0.62}
_CVSS3_CIA = {"H": 0.56, "L": 0.22, "N": 0.0}


def _cvss3_base_score(vector: str) -> float | None:
    """Compute FIRST CVSS v3.x base score from a vector string, or None."""

    if not vector.startswith(("CVSS:3.0/", "CVSS:3.1/")):
        return None
    metrics: dict[str, str] = {}
    for part in vector.split("/")[1:]:
        k, _, v = part.partition(":")
        if k and v:
            metrics[k] = v
    scope = metrics.get("S")
    if scope not in ("U", "C"):
        return None
    try:
        av = _CVSS3_AV[metrics["AV"]]
        ac = _CVSS3_AC[metrics["AC"]]
        pr = (_CVSS3_PR_C if scope == "C" else _CVSS3_PR_U)[metrics["PR"]]
        ui = _CVSS3_UI[metrics["UI"]]
        c = _CVSS3_CIA[metrics["C"]]
        i = _CVSS3_CIA[metrics["I"]]
        a = _CVSS3_CIA[metrics["A"]]
    except KeyError:
        return None
    iss = 1.0 - ((1.0 - c) * (1.0 - i) * (1.0 - a))
    if iss <= 0:
        return 0.0
    if scope == "U":
        impact = 6.42 * iss
    else:
        impact = 7.52 * (iss - 0.029) - 3.25 * ((iss - 0.02) ** 15)
    if impact <= 0:
        return 0.0
    exploitability = 8.22 * av * ac * pr * ui
    raw = impact + exploitability if scope == "U" else 1.08 * (impact + exploitability)
    # Round up to nearest 0.1 per CVSS v3.1 specification.
    capped = min(10.0, raw)
    return int(-(-capped * 10 // 1)) / 10.0


def _http_fetch(
    url: str,
    *,
    method: str = "GET",
    payload: Any | None = None,
    headers: Mapping[str, str] | None = None,
    timeout: int = HTTP_TIMEOUT,
) -> tuple[int, bytes]:
    req_headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    if headers:
        req_headers.update(headers)
    data = None
    if payload is not None:
        data = json.dumps(payload, separators=(",", ":")).encode("utf-8")
        req_headers["Content-Type"] = "application/json"
    request = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as resp:
            return resp.status, resp.read(2 * 1024 * 1024)
    except urllib.error.HTTPError as err:
        return err.code, b""
    except (urllib.error.URLError, TimeoutError, OSError):
        return 0, b""


def _http_json(
    http: Callable[..., tuple[int, bytes]],
    url: str,
    *,
    method: str = "GET",
    payload: Any | None = None,
    headers: Mapping[str, str] | None = None,
) -> tuple[int, Any]:
    status, raw = http(url, method=method, payload=payload, headers=headers)
    if status != 200 or not raw:
        return status, None
    try:
        return status, json.loads(raw.decode("utf-8", errors="replace"))
    except ValueError:
        return status, None


def _outreach_config(data_dir: Path) -> dict[str, Any]:
    try:
        raw = json.loads((Path(data_dir) / "portfolio.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    outreach = raw.get("outreach") if isinstance(raw, dict) else None
    return outreach if isinstance(outreach, dict) else {}


def _osv_severity(vuln: Mapping[str, Any]) -> str:
    db = vuln.get("database_specific")
    if isinstance(db, Mapping):
        sev = str(db.get("severity") or "").upper()
        if sev in _SEVERITY_ORDER:
            return "MODERATE" if sev == "MEDIUM" else sev
    best = -1.0
    for entry in vuln.get("severity") or []:
        if not isinstance(entry, Mapping):
            continue
        score_str = str(entry.get("score") or "").strip()
        score: float | None = None
        try:
            score = float(score_str)
        except ValueError:
            score = _cvss3_base_score(score_str)
        if score is not None and score > best:
            best = score
    if best >= 9.0:
        return "CRITICAL"
    if best >= 7.0:
        return "HIGH"
    if best >= 4.0:
        return "MODERATE"
    if best >= 0.0:
        return "LOW"
    return "MODERATE"


def _release(version: str) -> tuple[int, ...] | None:
    found = re.match(r"v?(\d+(?:\.\d+)*)", version.strip())
    if not found:
        return None
    parts = [int(n) for n in found[1].split(".")]
    while parts and not parts[-1]:
        parts.pop()
    return tuple(parts)


def _osv_fix(vuln: Mapping[str, Any], pkg_name: str, version: str) -> tuple[str, bool]:
    """The release that fixes the version in use, and whether OSV lists none."""

    here = _release(version)
    read = False
    ahead: list[tuple[tuple[int, ...], str]] = []
    for affected in vuln.get("affected") or []:
        if not isinstance(affected, Mapping):
            continue
        pkg = affected.get("package") or {}
        if str(pkg.get("name") or "").lower() != pkg_name.lower():
            continue
        read = True
        for rng in affected.get("ranges") or []:
            # A commit is a fix nobody can install yet.
            if not isinstance(rng, Mapping) or rng.get("type") == "GIT":
                continue
            for ev in rng.get("events") or []:
                if not isinstance(ev, Mapping) or not ev.get("fixed"):
                    continue
                fixed = str(ev["fixed"])
                there = _release(fixed)
                # Each release line has its own fix. One behind this version is no help.
                if here is None or there is None or there >= here:
                    ahead.append((there or (), fixed))
    return (min(ahead)[1], False) if ahead else ("", read)


def _strays(
    root: Path, ref: str, previous: Mapping[str, Any] | None, vulns: list[dict[str, Any]]
) -> dict[str, Any]:
    """Advisories that only an older version's answer has, and when ``ref`` left each.

    That version read whatever was checked out. If the branch had already moved on
    when an errand asked for a patch, nobody was ever going to patch it.
    """

    if not previous or "ref" in previous or not ref:
        return {"strays": previous["strays"]} if previous and previous.get("strays") else {}
    here = {(v["id"], v["package"].lower()) for v in vulns}
    gone = [v for v in previous.get("vulns") or [] if (v["id"], v["package"].lower()) not in here]
    if not gone:
        return {}
    # A lockfile can include others, and only reading it says which. So look again
    # until the history covers every file that was read along the way.
    names: set[str] = set()
    looked = set(lockfiles.LOCKFILES)
    reads: dict[str, dict[str, Any]] = {}
    while not looked <= names:
        names |= looked
        paths = [f":(literal){name}" for name in sorted(names)]
        try:
            lines = git(root, "log", "--first-parent", f"-{OSV_HISTORY}", "--format=%H %ct", ref, "--", *paths)
        except GitError:
            return {}
        log = [line.split() for line in lines.splitlines()]
        for commit, _ in log:
            if commit not in reads:
                reads[commit] = lockfiles.read_lockfiles(root, commit)
            looked |= set(reads[commit]["looked"])
    # Nothing says whether the versions in between were safe. Only the move to what
    # main has now proves that it had left them, and any doubt leaves the errand paid.
    wanted = {v["package"].lower() for v in gone}
    steps: list[tuple[int, bool, dict[str, set[str]]]] = []
    for commit, at in log:
        had: dict[str, set[str]] = {name: set() for name in wanted}
        for d in reads[commit]["dependencies"]:
            if d["name"].lower() in wanted:
                had[d["name"].lower()].add(d["version"])
        steps.append((int(at), reads[commit]["unread"], had))
    rows = []
    for v in gone:
        name = v["package"].lower()
        now = steps[0][2][name] if steps else set()
        if v.get("version") in now:
            continue  # Main still has it, so it went away for another reason.
        left = 0
        for at, unread, had in steps:
            if had[name] - now:
                break
            # A file that can't be read is no proof that a version was gone by then.
            left = left if unread else at
        if left or not steps:
            rows.append({"id": v["id"], "package": v["package"], "left": left})
    return {"strays": rows}


def fetch_osv_for_checkout(
    root: Path,
    *,
    previous: Mapping[str, Any] | None = None,
    http=_http_fetch,
    now: float | None = None,
) -> dict[str, Any]:
    """Query OSV.dev querybatch for a project's lockfile dependencies (cached by lockfile hash).

    Dependabot reads the default branch, so this does too. A checkout left on an
    old branch would list advisories that were patched long ago.
    """

    ts = time.time() if now is None else now
    try:
        ref = default_ref(root)
    except GitError:
        ref = ""  # Not a repository Git can read, so the files are all there is.
    locked = lockfiles.read_lockfiles(root, ref)
    source = {"ref": ref.removeprefix("refs/remotes/")}
    if locked["unread"] and previous and previous.get("vulns"):
        return dict(previous)
    if not locked["dependencies"]:
        strays = _strays(root, ref, previous, [])
        return {"fingerprint": "", "files": [], "vulns": [], "checkedAt": int(ts), **source, **strays}
    if (
        previous
        and not previous.get("error")
        and previous.get("fingerprint") == locked["fingerprint"]
        and ts - float(previous.get("checkedAt") or 0) < OSV_TTL
        and all("unfixed" in v for v in previous.get("vulns") or [])
    ):
        return {**previous, **source}

    deps = locked["dependencies"]
    queries = [
        {
            "package": {"ecosystem": d["ecosystem"], "name": d["name"]},
            "version": d["version"],
        }
        for d in deps
    ]
    results: list[Any] = []
    for start in range(0, len(queries), OSV_BATCH):
        status, data = _http_json(
            http,
            "https://api.osv.dev/v1/querybatch",
            method="POST",
            payload={"queries": queries[start : start + OSV_BATCH]},
        )
        batch = data.get("results") if isinstance(data, Mapping) else None
        if status != 200 or not isinstance(batch, list):
            break
        results += batch
    if len(results) != len(deps):
        # Keep the last real answer. With none, the advisories are unknown, not zero.
        if previous and not previous.get("error"):
            return dict(previous)
        return {
            "fingerprint": locked["fingerprint"],
            "files": locked["files"],
            "vulns": None,
            "checkedAt": int(ts),
            "error": "OSV.dev unavailable",
            **source,
        }

    detail_cache: dict[str, Mapping[str, Any]] = {}
    silences = 0
    vulns: list[dict[str, Any]] = []
    seen_ids: set[tuple[str, str]] = set()
    for dep, entry in zip(deps, results):
        for hit in (entry or {}).get("vulns") or []:
            vid = str((hit or {}).get("id") or "")
            if not vid or (vid, dep["name"].lower()) in seen_ids:
                continue
            seen_ids.add((vid, dep["name"].lower()))
            if vid not in detail_cache and len(detail_cache) < OSV_DETAILS and silences < OSV_SILENCES:
                st, detail = _http_json(
                    http, f"https://api.osv.dev/v1/vulns/{urllib.parse.quote(vid)}"
                )
                silences += st == 0
                detail_cache[vid] = detail if st == 200 and isinstance(detail, Mapping) else {}
            detail = detail_cache.get(vid) or {}
            aliases = [str(a) for a in (detail.get("aliases") or []) if isinstance(a, str)]
            cve = next((a for a in aliases if a.startswith("CVE-")), "")
            fixed, unfixed = _osv_fix(detail, dep["name"], dep["version"])
            vulns.append(
                {
                    "id": cve or vid,
                    "osv": vid,
                    "cve": cve,
                    "severity": _osv_severity(detail),
                    "package": dep["name"],
                    "ecosystem": dep["ecosystem"],
                    "version": dep["version"],
                    "manifest": dep["manifest"],
                    "fixed": fixed,
                    "unfixed": unfixed,
                    "summary": str(detail.get("summary") or f"Vulnerability {vid}")[:180],
                    "url": f"https://osv.dev/vulnerability/{vid}",
                    "source": "osv",
                }
            )
    vulns.sort(
        key=lambda v: (-_SEVERITY_ORDER.get(v["severity"], 0), v["package"], v["id"])
    )
    return {
        "fingerprint": locked["fingerprint"],
        "files": locked["files"],
        "vulns": vulns[:30],
        "total": len(vulns),
        "checkedAt": int(ts),
        **source,
        **_strays(root, ref, previous, vulns),
    }


def fetch_package_metrics(
    pkg: Mapping[str, Any], *, http=_http_fetch
) -> dict[str, Any] | None:
    """Fetch public registry stats (CRAN/R-universe, PyPI, npm, crates.io)."""

    eco = str(pkg.get("ecosystem") or "")
    name = str(pkg.get("name") or "").strip()
    if not eco or not name:
        return None
    qname = urllib.parse.quote(name, safe="@/")

    if eco == "CRAN":
        st_ru, ru = _http_json(http, f"https://cran.r-universe.dev/api/packages/{qname}")
        st_dl, dl = _http_json(
            http, f"https://cranlogs.r-pkg.org/downloads/total/last-month/{qname}"
        )
        if st_ru != 200 and st_dl != 200:
            return None
        downloads_month = 0
        if isinstance(dl, list) and dl and isinstance(dl[0], Mapping):
            downloads_month = int(dl[0].get("downloads") or 0)
        elif isinstance(ru, Mapping):
            dl_obj = ru.get("_downloads")
            if isinstance(dl_obj, Mapping):
                downloads_month = int(dl_obj.get("count") or 0)
        version = str((ru or {}).get("Version") or pkg.get("version") or "")
        revdeps = 0
        if isinstance(ru, Mapping):
            rd = ru.get("_revdeps") or ru.get("revdeps")
            if isinstance(rd, int):
                revdeps = rd
            elif isinstance(rd, list):
                revdeps = len(rd)
        check_status = ""
        if isinstance(ru, Mapping):
            raw_check = str(ru.get("_check") or "").upper()
            if raw_check in ("OK", "NOTE", "WARN", "WARNING", "ERROR", "FAIL"):
                check_status = "WARN" if raw_check == "WARNING" else "ERROR" if raw_check == "FAIL" else raw_check
        if not check_status:
            st_chk, chk = _http_json(http, f"https://cranchecks.info/pkgs/{qname}")
            if st_chk == 200 and isinstance(chk, Mapping):
                summary = (chk.get("data") or {}).get("summary") or {}
                if summary.get("error"):
                    check_status = "ERROR"
                elif summary.get("warn"):
                    check_status = "WARN"
                elif summary.get("ok") or summary.get("note"):
                    check_status = "OK"
        return {
            "ecosystem": "CRAN",
            "name": name,
            "version": version,
            "downloadsMonth": downloads_month,
            "revdeps": revdeps,
            "checkStatus": check_status,
            "url": f"https://cran.r-project.org/package={qname}",
        }

    if eco == "PyPI":
        st_meta, meta = _http_json(http, f"https://pypi.org/pypi/{qname}/json")
        if st_meta != 200 or not isinstance(meta, Mapping):
            return None
        info = meta.get("info") if isinstance(meta.get("info"), Mapping) else {}
        st_dl, dl = _http_json(
            http, f"https://pypistats.org/api/packages/{urllib.parse.quote(name.lower())}/recent"
        )
        dl_data = (dl.get("data") or {}) if st_dl == 200 and isinstance(dl, Mapping) else {}
        return {
            "ecosystem": "PyPI",
            "name": name,
            "version": str(info.get("version") or pkg.get("version") or ""),
            "downloadsMonth": int(dl_data.get("last_month") or 0),
            "downloadsWeek": int(dl_data.get("last_week") or 0),
            "url": f"https://pypi.org/project/{qname}/",
        }

    if eco == "npm":
        st_dl, dl = _http_json(
            http, f"https://api.npmjs.org/downloads/point/last-month/{qname}"
        )
        if st_dl != 200 or not isinstance(dl, Mapping):
            return None
        return {
            "ecosystem": "npm",
            "name": name,
            "version": str(pkg.get("version") or ""),
            "downloadsMonth": int(dl.get("downloads") or 0),
            "url": f"https://www.npmjs.com/package/{qname}",
        }

    if eco == "crates.io":
        st_cr, cr = _http_json(http, f"https://crates.io/api/v1/crates/{qname}")
        if st_cr != 200 or not isinstance(cr, Mapping):
            return None
        crate = cr.get("crate") if isinstance(cr.get("crate"), Mapping) else {}
        return {
            "ecosystem": "crates.io",
            "name": name,
            "version": str(crate.get("newest_version") or pkg.get("version") or ""),
            "downloadsMonth": int(crate.get("recent_downloads") or 0),
            "downloadsTotal": int(crate.get("downloads") or 0),
            "url": f"https://crates.io/crates/{qname}",
        }

    return None


def _match_project(text: str, projects: list[dict[str, Any]]) -> str:
    low = (text or "").lower()
    if not low:
        return ""
    for p in projects:
        repo = str(p.get("repo") or "").lower()
        if repo and repo in low:
            return p["id"]
    for p in projects:
        pid = str(p.get("id") or "").lower()
        name = str(p.get("name") or "").lower()
        for token in (pid, name):
            if len(token) >= 4 and re.search(rf"\b{re.escape(token)}\b", low):
                return p["id"]
    return ""


def parse_feed(raw: bytes, projects: list[dict[str, Any]], limit: int = 10) -> list[dict[str, Any]]:
    """Parse RSS 2.0, Atom, or JSON Feed with Python stdlib only."""

    text = raw.decode("utf-8", errors="replace").strip()
    if not text:
        return []
    posts: list[dict[str, Any]] = []
    if text.startswith("{"):
        try:
            data = json.loads(text)
        except ValueError:
            return []
        for item in (data.get("items") or [])[:limit]:
            if not isinstance(item, Mapping):
                continue
            title = str(item.get("title") or "").strip()
            url = str(item.get("url") or item.get("external_url") or "")
            at = str(item.get("date_published") or item.get("date_modified") or "")
            body = f"{title} {url} {item.get('summary') or ''}"
            if title or url:
                posts.append(
                    {
                        "source": "rss",
                        "title": title[:140] or url,
                        "url": url,
                        "at": at,
                        "project": _match_project(body, projects),
                    }
                )
        return posts

    try:
        root = ET.fromstring(text)
    except ET.ParseError:
        return []

    def child_text(elem: ET.Element, *names: str) -> str:
        for child in elem:
            tag = child.tag.rsplit("}", 1)[-1].lower()
            if tag in names and child.text:
                return child.text.strip()
        return ""

    root_tag = root.tag.rsplit("}", 1)[-1].lower()
    if root_tag == "feed":
        entries = [el for el in root if el.tag.rsplit("}", 1)[-1].lower() == "entry"]
        for entry in entries[:limit]:
            title = child_text(entry, "title")
            url = ""
            for child in entry:
                if child.tag.rsplit("}", 1)[-1].lower() == "link":
                    href = child.attrib.get("href", "")
                    if href and (child.attrib.get("rel", "alternate") == "alternate" or not url):
                        url = href
            at = child_text(entry, "published", "updated")
            summary = child_text(entry, "summary", "content")
            if title or url:
                posts.append(
                    {
                        "source": "rss",
                        "title": title[:140] or url,
                        "url": url,
                        "at": at,
                        "project": _match_project(f"{title} {url} {summary}", projects),
                    }
                )
    else:
        items = [el for el in root.iter() if el.tag.rsplit("}", 1)[-1].lower() == "item"]
        for item in items[:limit]:
            title = child_text(item, "title")
            url = child_text(item, "link")
            at = child_text(item, "pubdate", "date", "updated")
            desc = child_text(item, "description")
            if title or url:
                posts.append(
                    {
                        "source": "rss",
                        "title": title[:140] or url,
                        "url": url,
                        "at": at,
                        "project": _match_project(f"{title} {url} {desc}", projects),
                    }
                )
    return posts


def fetch_outreach(
    config: Mapping[str, Any],
    projects: list[dict[str, Any]],
    public_repos: list[dict[str, Any]],
    *,
    http=_http_fetch,
) -> dict[str, Any]:
    """Fetch opt-in blog feeds, Bluesky, Mastodon, Hacker News mentions, and citations."""

    posts: list[dict[str, Any]] = []
    social: list[dict[str, Any]] = []

    for feed_url in (config.get("feeds") or [])[:5]:
        if not isinstance(feed_url, str) or not feed_url.startswith(("https://", "http://")):
            continue
        status, raw = http(feed_url, headers={"Accept": "application/rss+xml, application/atom+xml, application/json, text/xml"})
        if status == 200 and raw:
            posts.extend(parse_feed(raw, projects))

    bsky = config.get("bluesky")
    if isinstance(bsky, str) and bsky.strip():
        actor = urllib.parse.quote(bsky.strip().lstrip("@"))
        status, data = _http_json(
            http,
            f"https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor={actor}&limit=10&filter=posts_no_replies",
        )
        if status == 200 and isinstance(data, Mapping):
            for item in (data.get("feed") or [])[:10]:
                post = (item or {}).get("post") or {}
                rec = post.get("record") or {}
                text = str(rec.get("text") or "").strip()
                uri = str(post.get("uri") or "")
                handle = str((post.get("author") or {}).get("handle") or actor)
                rkey = uri.rsplit("/", 1)[-1] if "/" in uri else ""
                url = f"https://bsky.app/profile/{handle}/post/{rkey}" if rkey else ""
                if text:
                    social.append(
                        {
                            "source": "bluesky",
                            "text": text[:180],
                            "url": url,
                            "at": str(rec.get("createdAt") or ""),
                            "likes": int(post.get("likeCount") or 0),
                            "reposts": int(post.get("repostCount") or 0),
                            "project": _match_project(text, projects),
                        }
                    )

    masto = config.get("mastodon")
    if isinstance(masto, str) and masto.strip():
        raw_m = masto.strip()
        rss_url = ""
        if raw_m.startswith(("https://", "http://")):
            rss_url = raw_m if raw_m.endswith(".rss") else raw_m.rstrip("/") + ".rss"
        elif "@" in raw_m.lstrip("@"):
            user, host = raw_m.lstrip("@").split("@", 1)
            rss_url = f"https://{host}/@{user}.rss"
        if rss_url:
            status, raw = http(rss_url, headers={"Accept": "application/rss+xml, text/xml"})
            if status == 200 and raw:
                for entry in parse_feed(raw, projects, limit=8):
                    social.append(
                        {
                            "source": "mastodon",
                            "text": entry["title"],
                            "url": entry["url"],
                            "at": entry["at"],
                            "likes": 0,
                            "reposts": 0,
                            "project": entry["project"],
                        }
                    )

    # Check Hacker News mentions for explicitly configured queries or up to 4 public repos.
    hn_targets = list(config.get("hnQueries") or [])
    if not hn_targets and config.get("hn", True):
        hn_targets = [
            f"github.com/{p['repo']}" for p in public_repos[:4] if p.get("repo")
        ]
    seen_hn: set[str] = set()
    for term in hn_targets[:4]:
        if not isinstance(term, str) or not term.strip():
            continue
        q = urllib.parse.quote(term.strip())
        status, data = _http_json(
            http,
            f"https://hn.algolia.com/api/v1/search_by_date?query={q}&tags=story&hitsPerPage=3",
        )
        if status == 200 and isinstance(data, Mapping):
            for hit in (data.get("hits") or [])[:3]:
                oid = str(hit.get("objectID") or "")
                if not oid or oid in seen_hn:
                    continue
                seen_hn.add(oid)
                title = str(hit.get("title") or "")
                story_url = str(hit.get("url") or "")
                social.append(
                    {
                        "source": "hn",
                        "text": title[:160],
                        "url": f"https://news.ycombinator.com/item?id={oid}",
                        "at": str(hit.get("created_at") or ""),
                        "likes": int(hit.get("points") or 0),
                        "reposts": int(hit.get("num_comments") or 0),
                        "project": _match_project(f"{title} {story_url} {term}", projects),
                    }
                )

    citations = {"total": 0, "works": 0, "byProject": {}}
    orcid = config.get("orcid")
    if isinstance(orcid, str) and re.fullmatch(r"\d{4}-\d{4}-\d{4}-\d{3}[\dX]", orcid.strip()):
        status, data = _http_json(
            http, f"https://api.openalex.org/authors/https://orcid.org/{orcid.strip()}"
        )
        if status == 200 and isinstance(data, Mapping):
            citations["total"] = int(data.get("cited_by_count") or 0)
            citations["works"] = int(data.get("works_count") or 0)
    dois = config.get("dois") if isinstance(config.get("dois"), Mapping) else {}
    for pid, doi in list(dois.items())[:8]:
        if not isinstance(doi, str) or not doi.strip():
            continue
        clean = doi.strip().removeprefix("https://doi.org/")
        status, data = _http_json(
            http, f"https://api.openalex.org/works/https://doi.org/{urllib.parse.quote(clean, safe='/')}"
        )
        if status == 200 and isinstance(data, Mapping):
            citations["byProject"][pid] = {
                "doi": clean,
                "count": int(data.get("cited_by_count") or 0),
                "url": f"https://doi.org/{clean}",
            }

    return {
        "posts": posts[:15],
        "social": social[:20],
        "citations": citations,
        "checkedAt": int(time.time()),
    }


class SignalMonitor:
    """Caches and refreshes security, package, and outreach signals."""

    def __init__(
        self,
        state,
        *,
        health_fetcher=hosts.health,
        osv_fetcher=fetch_osv_for_checkout,
        package_fetcher=fetch_package_metrics,
        outreach_fetcher=fetch_outreach,
    ) -> None:
        self.state = state
        self.path = Path(state.data) / SIGNALS_NAME
        self._health = health_fetcher
        self._osv = osv_fetcher
        self._package = package_fetcher
        self._outreach = outreach_fetcher
        # Re-entrant, because configure() and check() call status() while holding it.
        self.lock = threading.RLock()
        self.wake = threading.Event()
        self.enabled = False
        self.running = False
        self.pending: set[str] = set()
        self.errors: list[str] = []
        self.data = self._load()

    def _load(self) -> dict[str, Any]:
        try:
            stored = json.loads(self.path.read_text(encoding="utf-8"))
            if isinstance(stored, dict) and isinstance(stored.get("cities"), dict):
                return stored
        except (OSError, ValueError):
            pass
        return {
            "version": 1,
            "checked": None,
            "cities": {},
            "outreach": {"posts": [], "social": [], "citations": {"total": 0, "works": 0, "byProject": {}}, "checkedAt": 0},
        }

    def start(self) -> None:
        self.enabled = True
        threading.Thread(target=self._loop, name="meridian-signals", daemon=True).start()

    def _loop(self) -> None:
        # Let startup settle before hitting external APIs.
        self.wake.wait(25)
        while True:
            self.wake.clear()
            self.check()
            self.wake.wait(1800)

    def status(self) -> dict[str, Any]:
        with self.lock:
            return {
                **self.data,
                "enabled": self.enabled,
                "running": self.running,
                "errors": list(self.errors),
            }

    def configure(self, action: Any, ids: list[str] | None = None) -> dict[str, Any]:
        if action != "check":
            raise ValueError("signals action unavailable")
        with self.lock:
            if self.running:
                # A patrol may already have read this city before the agent finished.
                self.pending.update(ids or [])
            else:
                threading.Thread(
                    target=self.check,
                    kwargs={"ids": ids, "force": True},
                    name="meridian-signals-once",
                    daemon=True,
                ).start()
                self.running = True
        return self.status()

    def _store(self, data: dict[str, Any]) -> None:
        self.state._write_json_atomic(self.path, data)
        self.data = data

    def check(self, *, ids: list[str] | None = None, force: bool = False) -> dict[str, Any]:
        with self.lock:
            if self.running and not force:
                return self.status()
            self.running = True
        now = time.time()
        errors: list[str] = []
        try:
            inv = self.state.inventory_response()
            all_projects = list(inv.get("projects") or [])
            cloned_repos = {
                str(p.get("repo") or "").lower() for p in all_projects if p.get("repo")
            }
            for wp in (inv.get("portfolio") or {}).get("watchports") or []:
                repo = str(wp.get("repo") or "").lower()
                if not repo or repo in cloned_repos:
                    continue
                all_projects.append(
                    {
                        "id": f"watchport:{repo}",
                        "name": wp.get("name") or repo.split("/")[-1],
                        "repo": repo,
                        "watchport": True,
                    }
                )
            wanted = (
                [p for p in all_projects if p["id"] in ids]
                if ids
                else all_projects
            )
            config = _outreach_config(self.state.data)
            with self.lock:
                cities = {k: dict(v) for k, v in (self.data.get("cities") or {}).items()}
                outreach = dict(self.data.get("outreach") or {})

            # 1. Security, checks, PRs and releases from each project's own host.
            # The cache and the game call this answer "github", whichever host
            # gave it. A project has only one, and saved answers use that name.
            targets = [
                p
                for p in wanted
                if hosts.reader(p)
                and (
                    force
                    or now - float(((cities.get(p["id"]) or {}).get("github") or {}).get("checkedAt") or 0)
                    >= HOST_TTL
                )
            ]
            if targets:
                try:
                    results, problems = self._health(targets, previous=cities, now=now)
                except TypeError:
                    results, problems = self._health(targets, now=now)
                errors.extend(problems)
                for pid, gh_data in results.items():
                    cities.setdefault(pid, {})["github"] = gh_data

            # 2. Local lockfile OSV.dev CVE scanning (privacy-safe: only third-party dep versions).
            osv_enabled = config.get("osv", True) is not False
            if osv_enabled:
                for p in wanted:
                    if not p.get("path"):
                        continue
                    prev_osv = (cities.get(p["id"]) or {}).get("osv")
                    osv_res = self._osv(
                        self.state.root / p["path"], previous=prev_osv, now=now
                    )
                    # An empty result still replaces an old one: the packages are gone.
                    if osv_res.get("files") or osv_res.get("vulns") or prev_osv:
                        cities.setdefault(p["id"], {})["osv"] = osv_res

            # 3. Public package registries (CRAN / R-universe, PyPI, npm, crates.io).
            # Strictly skip private GitHub repos unless explicitly configured in outreach.packages.
            pkg_overrides = (
                config.get("packages") if isinstance(config.get("packages"), Mapping) else {}
            )
            for p in wanted:
                pid = p["id"]
                city_entry = cities.setdefault(pid, {})
                prev_pkgs = city_entry.get("packagesCheckedAt") or 0
                if not force and now - float(prev_pkgs) < PACKAGE_TTL:
                    continue
                gh_info = city_entry.get("github") or {}
                override = pkg_overrides.get(pid)
                is_public = (
                    (on_github(p) and gh_info.get("isPrivate") is False)
                    or isinstance(override, Mapping)
                )
                if not is_public:
                    continue
                candidates: list[dict[str, Any]] = []
                if isinstance(override, Mapping):
                    candidates.append(dict(override))
                elif p.get("path"):
                    candidates.extend(
                        pkg
                        for pkg in lockfiles.detect_packages(self.state.root / p["path"])
                        if not pkg.get("private")
                    )
                metrics = []
                for cand in candidates[:2]:
                    found = self._package(cand)
                    if found:
                        metrics.append(found)
                if metrics or override:
                    city_entry["packages"] = metrics
                    city_entry["packagesCheckedAt"] = int(now)

            # 4. Outreach: RSS/Atom feeds, Bluesky, Mastodon, HN, OpenAlex citations.
            public_repos = [
                p
                for p in all_projects
                if on_github(p) and ((cities.get(p["id"]) or {}).get("github") or {}).get("isPrivate") is False
            ]
            has_outreach = bool(
                config.get("feeds")
                or config.get("bluesky")
                or config.get("mastodon")
                or config.get("orcid")
                or config.get("dois")
                or (public_repos and config.get("hn", True))
            )
            if has_outreach and (
                force or now - float(outreach.get("checkedAt") or 0) >= OUTREACH_TTL
            ):
                outreach = self._outreach(config, all_projects, public_repos)

            payload = {
                "version": 1,
                "checked": _now_iso(now),
                "lastSuccess": self.data.get("lastSuccess") if errors else _now_iso(now),
                "cities": cities,
                "outreach": outreach,
            }
            with self.lock:
                self.errors = errors
                self._store(payload)
        except Exception:  # noqa: BLE001 - background thread must never crash server
            with self.lock:
                self.errors = ["Could not refresh signals right now. Retrying later."]
        finally:
            with self.lock:
                self.running = False
                if self.pending:
                    ids = sorted(self.pending)
                    self.pending.clear()
                    self.configure("check", ids)
        return self.status()
