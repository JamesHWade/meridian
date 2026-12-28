"""Read-only security, package registry, and community signals monitor.

Keeps its own cache in ``.private/signals.json``, separate from the game save
and GitHub activity journal.  Uses only the Python standard library and the
user's existing ``gh`` CLI.

Privacy guarantees:
- Never sends private repository names to public package registries or HN.
- Only GitHub projects are named to GitHub, a registry or HN.
- Never stores secret values or file contents.
- Respects per-source TTLs so external services are queried politely.
"""

from __future__ import annotations

import datetime as dt
import json
import re
import subprocess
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
    from . import github_issues, lockfiles
    from .identity import on_github
else:
    import github_issues
    import lockfiles
    from identity import on_github


SIGNALS_NAME = "signals.json"
USER_AGENT = "Meridian/1 (+https://github.com/jameshwade/meridian)"
HTTP_TIMEOUT = 12
GH_BATCH_SIZE = 8
MAX_GITHUB_PAGES = 10
GH_TTL = 3600
COMMUNITY_TTL = 24 * 3600
OSV_TTL = 6 * 3600
OSV_BATCH = 1000  # The most queries OSV.dev takes at once.
PACKAGE_TTL = 24 * 3600
OUTREACH_TTL = 4 * 3600
STALE_PR_DAYS = 21
UNANSWERED_ISSUE_DAYS = 7
STALE_BUG_DAYS = 60

_SEVERITY_ORDER = {"CRITICAL": 4, "HIGH": 3, "MODERATE": 2, "MEDIUM": 2, "LOW": 1}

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


def _now_iso(now: float | None = None) -> str:
    stamp = dt.datetime.fromtimestamp(time.time() if now is None else now, dt.UTC)
    return stamp.isoformat(timespec="seconds").replace("+00:00", "Z")


def _parse_iso(value: Any) -> float:
    if not isinstance(value, str) or not value:
        return 0.0
    try:
        parsed = dt.datetime.fromisoformat(value)
        if parsed.tzinfo is None:
            parsed = parsed.replace(tzinfo=dt.UTC)
        return parsed.timestamp()
    except ValueError:
        return 0.0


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


def _run_gh_rest(endpoint: str) -> tuple[int, Any]:
    try:
        completed = subprocess.run(
            ["gh", "api", endpoint],
            encoding="utf-8",
            errors="replace",
            capture_output=True,
            check=False,
            timeout=15,
        )
    except (OSError, subprocess.TimeoutExpired):
        return 0, None
    if completed.returncode != 0 or not completed.stdout.strip():
        return 404 if "404" in completed.stderr else 403, None
    try:
        return 200, json.loads(completed.stdout)
    except ValueError:
        return 0, None


def _outreach_config(data_dir: Path) -> dict[str, Any]:
    try:
        raw = json.loads((Path(data_dir) / "portfolio.json").read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    outreach = raw.get("outreach") if isinstance(raw, dict) else None
    return outreach if isinstance(outreach, dict) else {}


_PR_FIELDS = (
    "number title url updatedAt mergeable isDraft reviewDecision author { login } "
    "reviewRequests(first: 50) { totalCount pageInfo { hasNextPage } nodes { requestedReviewer { ... on User { login } } } } "
    "comments(last: 10) { totalCount nodes { author { __typename login } createdAt } } "
    "reviews(last: 10) { totalCount nodes { author { __typename login } state submittedAt body comments { totalCount } } } "
    "reviewThreads(first: 20) { totalCount pageInfo { hasNextPage } nodes { isResolved comments(last: 10) { totalCount nodes { author { __typename login } createdAt } } } }"
)
_KNOWN_BOTS = frozenset(
    {"dependabot", "renovate", "github-actions", "codecov", "coveralls", "netlify", "vercel"}
)


def _is_bot_author(author: Any) -> bool:
    if not isinstance(author, Mapping):
        return False
    if str(author.get("__typename") or "") == "Bot":
        return True
    login = str(author.get("login") or "").lower()
    return login.endswith("[bot]") or login in _KNOWN_BOTS


def _invalid_conn(parent: Mapping[str, Any], key: str) -> bool:
    """True when a present GraphQL connection is null, malformed, or contains null nodes."""
    if key not in parent:
        return False
    conn = parent.get(key)
    if not isinstance(conn, Mapping):
        return True
    nodes = conn.get("nodes")
    return not isinstance(nodes, list) or any(not isinstance(n, Mapping) for n in nodes)


def _pr_comment_state(pr: Mapping[str, Any], viewer_low: str) -> tuple[bool, bool]:
    """Return ``(maintainer_replied, uncertain)`` for a viewer-authored PR.

    Inline review threads are evaluated per thread so replying to reviewer B's
    thread never marks reviewer A's review-body feedback as answered. PR-level
    conversation comments and review bodies are compared against PR-level viewer
    replies only. If a truncated or unreadable connection could hide feedback
    newer than the latest verified PR-level viewer reply, ``uncertain`` is True.
    """
    uncertain = False
    latest_viewer_ts = 0.0
    latest_maintainer_ts = 0.0

    # 1. Inline review threads: evaluate each unresolved thread independently.
    threads_invalid = _invalid_conn(pr, "reviewThreads")
    threads_conn = pr.get("reviewThreads") if isinstance(pr.get("reviewThreads"), Mapping) else {}
    thread_nodes = [
        n for n in (threads_conn.get("nodes") or []) if isinstance(n, Mapping)
    ]
    threads_truncated = (
        threads_invalid
        or bool((threads_conn.get("pageInfo") or {}).get("hasNextPage"))
        or (int(threads_conn.get("totalCount") or len(thread_nodes)) > len(thread_nodes))
    )
    for thread in thread_nodes:
        if thread.get("isResolved"):
            continue
        if _invalid_conn(thread, "comments"):
            uncertain = True
            continue
        t_conn = thread.get("comments") or {}
        t_nodes = [n for n in (t_conn.get("nodes") or []) if isinstance(n, Mapping)]
        t_total = int(t_conn.get("totalCount") or len(t_nodes))
        t_human = ""
        for comment in reversed(t_nodes):
            author = comment.get("author")
            if _is_bot_author(author):
                continue
            login = (
                str((author or {}).get("login") or "").lower()
                if isinstance(author, Mapping)
                else ""
            )
            if login:
                t_human = login
                break
        if t_human and t_human != viewer_low:
            return (True, False)
        if not t_human and t_total > len(t_nodes):
            uncertain = True
    if threads_truncated:
        uncertain = True

    # 2. Top-level PR conversation comments.
    if _invalid_conn(pr, "comments"):
        uncertain = True
    comments_conn = pr.get("comments") if isinstance(pr.get("comments"), Mapping) else {}
    c_nodes = [n for n in (comments_conn.get("nodes") or []) if isinstance(n, Mapping)]
    c_total = int(comments_conn.get("totalCount") or len(c_nodes))
    last_comment_human = ""
    viewer_in_comments = False
    earliest_c_ts = 0.0
    for comment in c_nodes:
        ts = _parse_iso(comment.get("createdAt"))
        if ts and (earliest_c_ts == 0.0 or ts < earliest_c_ts):
            earliest_c_ts = ts
        author = comment.get("author")
        if _is_bot_author(author):
            continue
        login = (
            str((author or {}).get("login") or "").lower()
            if isinstance(author, Mapping)
            else ""
        )
        if not login:
            continue
        last_comment_human = login
        if login == viewer_low:
            viewer_in_comments = True
            latest_viewer_ts = max(latest_viewer_ts, ts)
        else:
            latest_maintainer_ts = max(latest_maintainer_ts, ts)

    # 3. Submitted PR reviews: empty-body inline-only wrappers are governed by
    #    Step 1's per-thread check (when threads are complete); review-body
    #    feedback requires a PR-level reply.
    if _invalid_conn(pr, "reviews"):
        uncertain = True
    reviews_conn = pr.get("reviews") if isinstance(pr.get("reviews"), Mapping) else {}
    r_nodes = [n for n in (reviews_conn.get("nodes") or []) if isinstance(n, Mapping)]
    r_total = int(reviews_conn.get("totalCount") or len(r_nodes))
    viewer_in_reviews = False
    saw_maintainer_review = False
    earliest_r_ts = 0.0
    for review in r_nodes:
        ts = _parse_iso(review.get("submittedAt"))
        if ts and (earliest_r_ts == 0.0 or ts < earliest_r_ts):
            earliest_r_ts = ts
        state = str(review.get("state") or "").upper()
        if state == "PENDING":
            continue
        author = review.get("author")
        if _is_bot_author(author):
            continue
        login = (
            str((author or {}).get("login") or "").lower()
            if isinstance(author, Mapping)
            else ""
        )
        if not login:
            continue
        review_comments = review.get("comments")
        inline_known = "comments" not in review or isinstance(review_comments, Mapping)
        inline_count = int((review_comments or {}).get("totalCount") or 0) if inline_known else 0
        has_body = "body" not in review or bool(str(review.get("body") or "").strip())
        inline_only = inline_known and state == "COMMENTED" and inline_count > 0 and not has_body
        if login == viewer_low:
            if not inline_only:
                viewer_in_reviews = True
                latest_viewer_ts = max(latest_viewer_ts, ts)
        elif state in ("COMMENTED", "CHANGES_REQUESTED"):
            if inline_only and not threads_truncated:
                continue
            saw_maintainer_review = True
            latest_maintainer_ts = max(latest_maintainer_ts, ts)

    if latest_maintainer_ts > latest_viewer_ts:
        return (True, False)
    if latest_maintainer_ts == latest_viewer_ts:
        if last_comment_human and last_comment_human != viewer_low:
            return (True, False)
        if saw_maintainer_review and last_comment_human != viewer_low:
            return (True, False)

    # 4. Truncated comment/review windows stay uncertain unless a verified
    #    PR-level viewer reply falls at or after the window start.
    if c_total > len(c_nodes) and not (
        viewer_in_comments
        or (latest_viewer_ts > 0 and earliest_c_ts > 0 and latest_viewer_ts >= earliest_c_ts)
    ):
        uncertain = True
    if r_total > len(r_nodes) and not (
        viewer_in_reviews
        or (latest_viewer_ts > 0 and earliest_r_ts > 0 and latest_viewer_ts >= earliest_r_ts)
    ):
        uncertain = True

    return (False, uncertain)
_ISSUE_FIELDS = (
    "number title url createdAt updatedAt author { login } "
    "assignees(first: 50) { totalCount pageInfo { hasNextPage } nodes { login } } "
    "comments { totalCount } labels(first: 10) { nodes { name } }"
)
# How to ask for more of a list, oldest first, and which finding it feeds.
_GITHUB_LISTS = {
    "openPrs": ("pullRequests", "UPDATED_AT", _PR_FIELDS, "stalePrs"),
    "openIssues": ("issues", "CREATED_AT", _ISSUE_FIELDS, "staleIssues"),
}


def _github_signal_query(
    projects: list[tuple[str, str]],
) -> tuple[str, dict[str, str], dict[str, str]]:
    definitions: list[str] = []
    selections: list[str] = ["viewer { login }"]
    variables: dict[str, str] = {}
    aliases: dict[str, str] = {}
    for idx, (pid, repo) in enumerate(projects):
        alias = f"r{idx}"
        owner, name = repo.split("/", 1)
        ov, nv = f"o{idx}", f"n{idx}"
        definitions.extend((f"${ov}: String!", f"${nv}: String!"))
        variables[ov], variables[nv] = owner, name
        aliases[pid] = alias
        selections.append(
            f"""{alias}: repository(owner: ${ov}, name: ${nv}) {{
  isPrivate
  isArchived
  url
  stargazerCount
  forkCount
  watchers {{ totalCount }}
  defaultBranchRef {{
    name
    target {{
      ... on Commit {{
        statusCheckRollup {{ state }}
      }}
    }}
  }}
  vulnerabilityAlerts(first: 25, states: OPEN) {{
    totalCount
    nodes {{
      id
      createdAt
      vulnerableManifestPath
      securityVulnerability {{
        severity
        package {{ ecosystem name }}
        firstPatchedVersion {{ identifier }}
      }}
      securityAdvisory {{
        ghsaId
        summary
        permalink
        identifiers {{ type value }}
      }}
    }}
  }}
  openPrs: pullRequests(first: 20, states: OPEN, orderBy: {{field: UPDATED_AT, direction: ASC}}) {{
    totalCount
    pageInfo {{ hasNextPage endCursor }}
    nodes {{ {_PR_FIELDS} }}
  }}
  mergedPrs: pullRequests(first: 30, states: MERGED, orderBy: {{field: UPDATED_AT, direction: DESC}}) {{
    nodes {{
      author {{ login }}
    }}
  }}
  openIssues: issues(first: 30, states: OPEN, orderBy: {{field: CREATED_AT, direction: ASC}}) {{
    totalCount
    pageInfo {{ hasNextPage endCursor }}
    nodes {{ {_ISSUE_FIELDS} }}
  }}
  releases(first: 10, orderBy: {{field: CREATED_AT, direction: DESC}}) {{
    totalCount
    nodes {{
      tagName
      name
      createdAt
      url
      releaseAssets(first: 15) {{
        nodes {{ downloadCount }}
      }}
    }}
  }}
}}"""
        )
    query = "query(" + ", ".join(definitions) + ") {\n" + "\n".join(selections) + "\n}"
    return query, variables, aliases


def _parse_github_repo(
    repo_data: Mapping[str, Any], repo: str, viewer: str, now: float
) -> dict[str, Any]:
    owner = repo.split("/", 1)[0].lower()
    me = {owner, viewer.lower()} - {""}

    branch_ref = repo_data.get("defaultBranchRef") or {}
    target = branch_ref.get("target") if isinstance(branch_ref, Mapping) else {}
    rollup = target.get("statusCheckRollup") if isinstance(target, Mapping) else None
    ci_state = (rollup.get("state") or "") if isinstance(rollup, Mapping) else ""

    alerts: list[dict[str, Any]] = []
    vuln_conn = repo_data.get("vulnerabilityAlerts") or {}
    for node in vuln_conn.get("nodes") or []:
        if not isinstance(node, Mapping):
            continue
        sv = node.get("securityVulnerability") or {}
        adv = node.get("securityAdvisory") or {}
        pkg = sv.get("package") or {}
        cve = ""
        for ident in adv.get("identifiers") or []:
            if isinstance(ident, Mapping) and ident.get("type") == "CVE":
                cve = str(ident.get("value") or "")
                break
        severity = str(sv.get("severity") or "MODERATE").upper()
        if severity == "MEDIUM":
            severity = "MODERATE"
        alerts.append(
            {
                "id": str(cve or adv.get("ghsaId") or node.get("id") or ""),
                "ghsa": str(adv.get("ghsaId") or ""),
                "cve": cve,
                "severity": severity,
                "package": str(pkg.get("name") or ""),
                "ecosystem": str(pkg.get("ecosystem") or ""),
                "manifest": str(node.get("vulnerableManifestPath") or ""),
                "fixed": str(
                    (sv.get("firstPatchedVersion") or {}).get("identifier") or ""
                ),
                "summary": str(adv.get("summary") or "")[:180],
                "url": str(adv.get("permalink") or ""),
                "at": str(node.get("createdAt") or ""),
                "source": "dependabot",
            }
        )
    alerts.sort(
        key=lambda a: (-_SEVERITY_ORDER.get(a["severity"], 0), a["package"], a["id"])
    )

    stale_prs: list[dict[str, Any]] = []
    review_duties: list[dict[str, Any]] = []
    own_pr_feedback: list[dict[str, Any]] = []
    waiting_at_court: list[dict[str, Any]] = []
    viewer_low = viewer.lower()
    open_prs = repo_data.get("openPrs") or {}
    for pr in open_prs.get("nodes") or []:
        if not isinstance(pr, Mapping):
            continue
        updated = _parse_iso(pr.get("updatedAt"))
        age_days = (now - updated) / 86400 if updated else 0
        conflicting = pr.get("mergeable") == "CONFLICTING"
        author = str((pr.get("author") or {}).get("login") or "")
        author_low = author.lower()
        external = bool(author) and author_low not in me and not author.endswith("[bot]")
        review_decision = str(pr.get("reviewDecision") or "")
        if age_days >= STALE_PR_DAYS or conflicting:
            stale_prs.append(
                {
                    "number": pr.get("number"),
                    "title": str(pr.get("title") or "")[:120],
                    "url": str(pr.get("url") or ""),
                    "days": int(age_days),
                    "conflicting": conflicting,
                    "external": external,
                    "author": author,
                }
            )
        if viewer_low:
            req_nodes = (pr.get("reviewRequests") or {}).get("nodes") or []
            requested = any(
                str(((n or {}).get("requestedReviewer") or {}).get("login") or "").lower()
                == viewer_low
                for n in req_nodes
                if isinstance(n, Mapping)
            )
            if requested and author_low != viewer_low:
                review_duties.append(
                    {
                        "number": pr.get("number"),
                        "title": str(pr.get("title") or "")[:120],
                        "url": str(pr.get("url") or ""),
                        "days": int(age_days),
                        "author": author,
                        "draft": bool(pr.get("isDraft")),
                    }
                )
            if author_low == viewer_low:
                maintainer_replied, _ = _pr_comment_state(pr, viewer_low)
                changes_requested = review_decision == "CHANGES_REQUESTED"
                needs_reply = conflicting or changes_requested or maintainer_replied
                court_item = {
                    "number": pr.get("number"),
                    "title": str(pr.get("title") or "")[:120],
                    "url": str(pr.get("url") or ""),
                    "days": int(age_days),
                    "conflicting": conflicting,
                    "reviewDecision": review_decision,
                    "maintainerReplied": maintainer_replied,
                    "needsReply": needs_reply,
                }
                waiting_at_court.append(court_item)
                if needs_reply:
                    own_pr_feedback.append(court_item)

    stale_issues: list[dict[str, Any]] = []
    assigned_duties: list[dict[str, Any]] = []
    open_issues = repo_data.get("openIssues") or {}
    for issue in open_issues.get("nodes") or []:
        if not isinstance(issue, Mapping):
            continue
        created = _parse_iso(issue.get("createdAt"))
        updated = _parse_iso(issue.get("updatedAt")) or created
        age_days = (now - created) / 86400 if created else 0
        quiet_days = (now - updated) / 86400 if updated else age_days
        author = str((issue.get("author") or {}).get("login") or "")
        external = bool(author) and author.lower() not in me and not author.endswith("[bot]")
        comments = int((issue.get("comments") or {}).get("totalCount") or 0)
        labels = [
            str(n.get("name") or "").lower()
            for n in (issue.get("labels") or {}).get("nodes") or []
            if isinstance(n, Mapping)
        ]
        is_bug = any("bug" in lbl or "security" in lbl for lbl in labels)
        unanswered = external and comments == 0 and age_days >= UNANSWERED_ISSUE_DAYS
        old_bug = is_bug and age_days >= STALE_BUG_DAYS
        if unanswered or old_bug:
            stale_issues.append(
                {
                    "number": issue.get("number"),
                    "title": str(issue.get("title") or "")[:120],
                    "url": str(issue.get("url") or ""),
                    "days": int(age_days),
                    "external": external,
                    "unanswered": unanswered,
                    "bug": is_bug,
                    "author": author,
                }
            )
        if viewer_low and quiet_days >= UNANSWERED_ISSUE_DAYS:
            assignees = (issue.get("assignees") or {}).get("nodes") or []
            assigned_to_me = any(
                str((a or {}).get("login") or "").lower() == viewer_low
                for a in assignees
                if isinstance(a, Mapping)
            )
            if assigned_to_me:
                assigned_duties.append(
                    {
                        "number": issue.get("number"),
                        "title": str(issue.get("title") or "")[:120],
                        "url": str(issue.get("url") or ""),
                        "days": int(quiet_days),
                        "author": author,
                    }
                )

    contributors: list[str] = []
    seen_c: set[str] = set()
    for pr in (repo_data.get("mergedPrs") or {}).get("nodes") or []:
        login = str(((pr or {}).get("author") or {}).get("login") or "")
        low = login.lower()
        if (
            login
            and low not in me
            and low not in seen_c
            and not low.endswith("[bot]")
            and low not in ("dependabot", "renovate", "github-actions")
        ):
            seen_c.add(low)
            contributors.append(login)

    rel_conn = repo_data.get("releases") or {}
    rel_nodes = [n for n in (rel_conn.get("nodes") or []) if isinstance(n, Mapping)]
    asset_downloads = sum(
        int(asset.get("downloadCount") or 0)
        for rel in rel_nodes
        for asset in ((rel.get("releaseAssets") or {}).get("nodes") or [])
        if isinstance(asset, Mapping)
    )
    latest_rel = None
    if rel_nodes:
        first = rel_nodes[0]
        latest_rel = {
            "tag": str(first.get("tagName") or ""),
            "name": str(first.get("name") or first.get("tagName") or ""),
            "at": str(first.get("createdAt") or ""),
            "url": str(first.get("url") or ""),
        }

    waiting_at_court.sort(key=lambda pr: not pr.get("needsReply"))
    waiting_needs_reply = sum(1 for pr in waiting_at_court if pr.get("needsReply"))

    return {
        "isPrivate": bool(repo_data.get("isPrivate")),
        "isArchived": bool(repo_data.get("isArchived")),
        "url": str(repo_data.get("url") or f"https://github.com/{repo}"),
        "stars": int(repo_data.get("stargazerCount") or 0),
        "forks": int(repo_data.get("forkCount") or 0),
        "watchers": int((repo_data.get("watchers") or {}).get("totalCount") or 0),
        "ci": {"state": ci_state, "branch": str(branch_ref.get("name") or "")},
        "alerts": alerts,
        "alertsTotal": int(vuln_conn.get("totalCount") or len(alerts)),
        "openPrs": int(open_prs.get("totalCount") or 0),
        "stalePrs": stale_prs[:12],
        "reviewDuties": review_duties[:12],
        "ownPrFeedback": own_pr_feedback[:12],
        "waitingAtCourt": waiting_at_court[:12],
        "waitingAtCourtNeedsReply": waiting_needs_reply,
        "openIssues": int(open_issues.get("totalCount") or 0),
        "staleIssues": stale_issues[:12],
        "assignedDuties": assigned_duties[:12],
        "releases": {
            "count": int(rel_conn.get("totalCount") or len(rel_nodes)),
            "latest": latest_rel,
            "downloads": asset_downloads,
        },
        "contributors": contributors[:20],
        "checkedAt": int(now),
    }


# Which parsed fields each GitHub connection feeds.
_GITHUB_SOURCES = {
    "vulnerabilityAlerts": ("alerts", "alertsTotal"),
    "openPrs": (
        "openPrs",
        "stalePrs",
        "reviewDuties",
        "ownPrFeedback",
        "waitingAtCourt",
        "waitingAtCourtNeedsReply",
    ),
    "openIssues": ("openIssues", "staleIssues", "assignedDuties"),
}


def _keep_unread(
    parsed: dict[str, Any], repo_data: Mapping[str, Any], previous: Mapping[str, Any]
) -> None:
    """Carry forward what GitHub did not return, so silence never reads as "none left"."""

    for source, fields in _GITHUB_SOURCES.items():
        if not isinstance(repo_data.get(source), Mapping):
            parsed.setdefault("unread", []).extend(fields)
            for field in fields:
                parsed[field] = previous.get(field)


def _next_page(run_gh, repo: str, source: str, cursor: str) -> Mapping[str, Any] | None:
    field, order, fields, _ = _GITHUB_LISTS[source]
    query = f"""query($owner: String!, $name: String!, $after: String!) {{
  repository(owner: $owner, name: $name) {{
    page: {field}(first: 50, after: $after, states: OPEN, orderBy: {{field: {order}, direction: ASC}}) {{
      pageInfo {{ hasNextPage endCursor }}
      nodes {{ {fields} }}
    }}
  }}
}}"""
    owner, name = repo.split("/", 1)
    try:
        completed = run_gh(query, {"owner": owner, "name": name, "after": cursor})
        page = json.loads(completed.stdout)["data"]["repository"]["page"]
    except (subprocess.TimeoutExpired, OSError, ValueError, KeyError, TypeError):
        return None
    return page if isinstance(page, Mapping) and isinstance(page.get("nodes"), list) else None


_GITHUB_DUTY_FIELDS = {
    "openPrs": ("stalePrs", "reviewDuties", "ownPrFeedback", "waitingAtCourt"),
    "openIssues": ("staleIssues", "assignedDuties"),
}
_MERGEABLE_SENSITIVE = frozenset({"stalePrs", "ownPrFeedback", "waitingAtCourt"})
_COMMENT_SENSITIVE = frozenset({"ownPrFeedback", "waitingAtCourt"})


def _merge_numbered(
    existing: list[dict[str, Any]],
    incoming: list[dict[str, Any]],
    limit: int = 12,
    *,
    prioritize: Any = None,
) -> list[dict[str, Any]]:
    seen = {item.get("number") for item in existing}
    merged = list(existing)
    for item in incoming:
        num = item.get("number")
        if num in seen:
            continue
        seen.add(num)
        merged.append(item)
        if prioritize is None and len(merged) >= limit:
            break
    if prioritize is not None:
        merged.sort(key=prioritize)
    return merged[:limit]


def _read_further(
    parsed: dict[str, Any],
    repo_data: Mapping[str, Any],
    repo: str,
    viewer: str,
    previous: Mapping[str, Any],
    run_gh,
    now: float,
) -> None:
    """Paginate PRs and issues before treating missing stale items or duties as resolved."""

    viewer_low = viewer.lower()
    for source, (_, _, _, _primary) in _GITHUB_LISTS.items():
        page = repo_data.get(source)
        if not isinstance(page, Mapping):
            continue  # _keep_unread handles a list GitHub did not return.
        fields = _GITHUB_DUTY_FIELDS[source]
        pages_complete = True
        mergeable_unknown = False
        comments_uncertain = False
        review_requests_truncated = False
        assignees_truncated = False
        for turn in range(MAX_GITHUB_PAGES):
            raw_nodes = page.get("nodes")
            if not isinstance(raw_nodes, list) or any(
                not isinstance(node, Mapping) for node in raw_nodes
            ):
                pages_complete = False
                break
            nodes = raw_nodes
            # GitHub works out conflicts in the background and says UNKNOWN until then.
            if any(node.get("mergeable") == "UNKNOWN" for node in nodes):
                mergeable_unknown = True
            if source == "openPrs" and viewer_low:
                for node in nodes:
                    author_low = str((node.get("author") or {}).get("login") or "").lower()
                    if author_low != viewer_low:
                        if _invalid_conn(node, "reviewRequests"):
                            review_requests_truncated = True
                            continue
                        req_conn = node.get("reviewRequests") or {}
                        req_nodes = [
                            n for n in (req_conn.get("nodes") or []) if isinstance(n, Mapping)
                        ]
                        req_has_more = bool((req_conn.get("pageInfo") or {}).get("hasNextPage")) or (
                            int(req_conn.get("totalCount") or len(req_nodes)) > len(req_nodes)
                        )
                        if req_has_more and not any(
                            str(((n.get("requestedReviewer") or {}).get("login") or "")).lower()
                            == viewer_low
                            for n in req_nodes
                        ):
                            review_requests_truncated = True
                        continue
                    if node.get("mergeable") == "CONFLICTING" or node.get("reviewDecision") == "CHANGES_REQUESTED":
                        continue
                    replied, uncertain = _pr_comment_state(node, viewer_low)
                    if not replied and uncertain:
                        comments_uncertain = True
            if source == "openIssues" and viewer_low:
                for node in nodes:
                    created = _parse_iso(node.get("createdAt"))
                    updated = _parse_iso(node.get("updatedAt")) or created
                    quiet_days = (now - updated) / 86400 if updated else 0
                    if quiet_days < UNANSWERED_ISSUE_DAYS:
                        continue
                    if _invalid_conn(node, "assignees"):
                        assignees_truncated = True
                        continue
                    ass_conn = node.get("assignees") or {}
                    ass_nodes = [
                        n for n in (ass_conn.get("nodes") or []) if isinstance(n, Mapping)
                    ]
                    ass_has_more = bool((ass_conn.get("pageInfo") or {}).get("hasNextPage")) or (
                        int(ass_conn.get("totalCount") or len(ass_nodes)) > len(ass_nodes)
                    )
                    if ass_has_more and not any(
                        str(n.get("login") or "").lower() == viewer_low for n in ass_nodes
                    ):
                        assignees_truncated = True
            info = page.get("pageInfo") or {}
            if not info.get("hasNextPage"):
                break
            # Issues come oldest first, so once createdAt is younger than UNANSWERED_ISSUE_DAYS
            # neither staleIssues nor assignedDuties can match on later pages.
            newest = _parse_iso(nodes[-1].get("createdAt")) if source == "openIssues" and nodes else 0
            if newest and (now - newest) / 86400 < min(UNANSWERED_ISSUE_DAYS, STALE_BUG_DAYS):
                break
            more = None
            if turn + 1 < MAX_GITHUB_PAGES:
                more = _next_page(run_gh, repo, source, str(info.get("endCursor") or ""))
            if more is None:
                pages_complete = False
                break
            page = more
            chunk = _parse_github_repo({source: page}, repo, viewer, now)
            for field in fields:
                prioritize = (
                    (lambda pr: not pr.get("needsReply"))
                    if field == "waitingAtCourt"
                    else None
                )
                parsed[field] = _merge_numbered(
                    parsed.get(field) or [],
                    chunk.get(field) or [],
                    prioritize=prioritize,
                )
            if source == "openPrs":
                parsed["waitingAtCourtNeedsReply"] = int(
                    parsed.get("waitingAtCourtNeedsReply") or 0
                ) + int(chunk.get("waitingAtCourtNeedsReply") or 0)

        for field in fields:
            settled = (
                pages_complete
                and (not mergeable_unknown or field not in _MERGEABLE_SENSITIVE)
                and (not comments_uncertain or field not in _COMMENT_SENSITIVE)
                and (not review_requests_truncated or field != "reviewDuties")
                and (not assignees_truncated or field != "assignedDuties")
            )
            if settled:
                continue
            empty = (
                not (
                    int(parsed.get("waitingAtCourtNeedsReply") or 0) > 0
                    or any(pr.get("needsReply") for pr in (parsed.get(field) or []))
                )
                if field == "waitingAtCourt"
                else not parsed.get(field)
            )
            if empty:
                parsed.setdefault("unread", []).append(field)
                parsed[field] = previous.get(field)
                if field == "waitingAtCourt":
                    parsed["waitingAtCourtNeedsReply"] = previous.get(
                        "waitingAtCourtNeedsReply"
                    )


def fetch_github_signals(
    projects: list[dict[str, Any]],
    *,
    run_gh=github_issues._run_gh,
    run_rest=_run_gh_rest,
    previous: Mapping[str, Mapping[str, Any]] | None = None,
    now: float | None = None,
) -> tuple[dict[str, dict[str, Any]], list[str]]:
    """Fetch batched GitHub security, CI, PR, issue, release, and community signals."""

    ts = time.time() if now is None else now
    valid, invalid = github_issues._validated_projects(projects)
    errors = list(invalid.values())
    if not valid:
        return {}, errors

    out: dict[str, dict[str, Any]] = {}
    for start in range(0, len(valid), GH_BATCH_SIZE):
        chunk = valid[start : start + GH_BATCH_SIZE]
        query, variables, aliases = _github_signal_query(chunk)
        try:
            completed = run_gh(query, variables)
            payload = json.loads(completed.stdout) if completed.stdout.strip() else {}
        except (subprocess.TimeoutExpired, OSError, ValueError):
            errors.append("GitHub signals unavailable. Check your connection and gh login.")
            continue

        data = payload.get("data") if isinstance(payload, Mapping) else None
        if not isinstance(data, Mapping):
            errors.append("GitHub returned no signal data.")
            continue
        viewer = str((data.get("viewer") or {}).get("login") or "")

        for pid, repo in chunk:
            repo_data = data.get(aliases[pid])
            if not isinstance(repo_data, Mapping):
                continue
            parsed = _parse_github_repo(repo_data, repo, viewer, ts)
            prev_gh = ((previous or {}).get(pid) or {}).get("github") or {}
            _keep_unread(parsed, repo_data, prev_gh)
            _read_further(parsed, repo_data, repo, viewer, prev_gh, run_gh, ts)
            # Cache community profile for 24h to avoid redundant REST calls.
            if not parsed["isPrivate"]:
                prev_comm = prev_gh.get("community")
                if (
                    isinstance(prev_comm, Mapping)
                    and ts - float(prev_comm.get("checkedAt") or 0) < COMMUNITY_TTL
                ):
                    parsed["community"] = dict(prev_comm)
                else:
                    code, profile = run_rest(f"repos/{repo}/community/profile")
                    if code == 200 and isinstance(profile, Mapping):
                        files = profile.get("files") if isinstance(profile.get("files"), Mapping) else {}
                        missing = [
                            name
                            for name in ("readme", "license", "contributing", "code_of_conduct")
                            if not files.get(name)
                        ]
                        parsed["community"] = {
                            "health": int(profile.get("health_percentage") or 0),
                            "missing": missing,
                            "checkedAt": int(ts),
                        }
            code, secrets = run_rest(f"repos/{repo}/secret-scanning/alerts?state=open&per_page=10")
            if code == 200 and isinstance(secrets, list):
                parsed["secretAlerts"] = [
                    {
                        "number": item.get("number"),
                        "type": str(item.get("secret_type_display_name") or item.get("secret_type") or "secret"),
                        "url": str(item.get("html_url") or ""),
                        "at": str(item.get("created_at") or ""),
                    }
                    for item in secrets
                    if isinstance(item, Mapping)
                ]
            else:
                parsed["secretAlerts"] = prev_gh.get("secretAlerts")
            out[pid] = parsed
    return out, errors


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


def _osv_fixed(vuln: Mapping[str, Any], pkg_name: str) -> str:
    for affected in vuln.get("affected") or []:
        if not isinstance(affected, Mapping):
            continue
        pkg = affected.get("package") or {}
        if str(pkg.get("name") or "").lower() != pkg_name.lower():
            continue
        for rng in affected.get("ranges") or []:
            for ev in (rng or {}).get("events") or []:
                if isinstance(ev, Mapping) and ev.get("fixed"):
                    return str(ev["fixed"])
    return ""


def fetch_osv_for_checkout(
    root: Path,
    *,
    previous: Mapping[str, Any] | None = None,
    http=_http_fetch,
    now: float | None = None,
) -> dict[str, Any]:
    """Query OSV.dev querybatch for local lockfile dependencies (cached by lockfile hash)."""

    ts = time.time() if now is None else now
    locked = lockfiles.read_lockfiles(root)
    if locked["unread"] and previous and previous.get("vulns"):
        return dict(previous)
    if not locked["dependencies"]:
        return {"fingerprint": "", "files": [], "vulns": [], "checkedAt": int(ts)}
    if (
        previous
        and not previous.get("error")
        and previous.get("fingerprint") == locked["fingerprint"]
        and ts - float(previous.get("checkedAt") or 0) < OSV_TTL
    ):
        return dict(previous)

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
        }

    detail_cache: dict[str, Mapping[str, Any]] = {}
    vulns: list[dict[str, Any]] = []
    seen_ids: set[tuple[str, str]] = set()
    for dep, entry in zip(deps, results):
        for hit in (entry or {}).get("vulns") or []:
            vid = str((hit or {}).get("id") or "")
            if not vid or (vid, dep["name"].lower()) in seen_ids:
                continue
            seen_ids.add((vid, dep["name"].lower()))
            if vid not in detail_cache and len(detail_cache) < 25:
                st, detail = _http_json(
                    http, f"https://api.osv.dev/v1/vulns/{urllib.parse.quote(vid)}"
                )
                detail_cache[vid] = detail if st == 200 and isinstance(detail, Mapping) else {}
            detail = detail_cache.get(vid) or {}
            aliases = [str(a) for a in (detail.get("aliases") or []) if isinstance(a, str)]
            cve = next((a for a in aliases if a.startswith("CVE-")), "")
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
                    "fixed": _osv_fixed(detail, dep["name"]),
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
        github_fetcher=fetch_github_signals,
        osv_fetcher=fetch_osv_for_checkout,
        package_fetcher=fetch_package_metrics,
        outreach_fetcher=fetch_outreach,
    ) -> None:
        self.state = state
        self.path = Path(state.data) / SIGNALS_NAME
        self._github = github_fetcher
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

            # 1. Batched GitHub security + CI + PRs + stars + releases.
            gh_targets = [
                p
                for p in wanted
                if on_github(p)
                and (
                    force
                    or now - float(((cities.get(p["id"]) or {}).get("github") or {}).get("checkedAt") or 0)
                    >= GH_TTL
                )
            ]
            if gh_targets:
                try:
                    gh_results, gh_errors = self._github(gh_targets, previous=cities, now=now)
                except TypeError:
                    gh_results, gh_errors = self._github(gh_targets, now=now)
                errors.extend(gh_errors)
                for pid, gh_data in gh_results.items():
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
