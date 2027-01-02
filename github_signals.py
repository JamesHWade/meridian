"""Read how a GitHub project is doing through the player's own ``gh``.

Security alerts, checks on the main branch, waiting pull requests and issues,
releases and community numbers. Every request here only reads, and secret
values are never kept.
"""

from __future__ import annotations

import datetime as dt
import json
import re
import subprocess
import time
from collections.abc import Mapping
from typing import Any

if __package__:
    from . import github_issues
else:
    import github_issues

GH_BATCH_SIZE = 8
MAX_GITHUB_PAGES = 10
COMMUNITY_TTL = 24 * 3600
STALE_PR_DAYS = 21
UNANSWERED_ISSUE_DAYS = 7
STALE_BUG_DAYS = 60

_SEVERITY_ORDER = {"CRITICAL": 4, "HIGH": 3, "MODERATE": 2, "MEDIUM": 2, "LOW": 1}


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
                # GitHub answers null when no release fixes it. A missing answer isn't one.
                "unfixed": "firstPatchedVersion" in sv and not sv["firstPatchedVersion"],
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


_CHECKS_QUERY = """query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    defaultBranchRef { target { ... on Commit { statusCheckRollup { contexts(first: 100) {
      totalCount
      nodes {
        __typename
        ... on CheckRun { name conclusion completedAt annotations(first: 5) { nodes { message } } }
        ... on StatusContext { context state }
      }
    } } } } }
  }
}"""
_CHECK_FAILED = frozenset({"FAILURE", "ERROR", "TIMED_OUT", "STARTUP_FAILURE", "ACTION_REQUIRED"})
_NEVER_STARTED = re.compile(r"\bjob was not started\b", re.IGNORECASE)


def _read_checks(ci: dict[str, Any], repo: str, previous: Mapping[str, Any], run_gh) -> None:
    """Name the failing checks, and tell them from jobs GitHub never started.

    When an account runs out of Actions minutes, GitHub fails every job without
    running it. That says nothing about the code.
    """

    owner, name = repo.split("/", 1)
    try:
        completed = run_gh(_CHECKS_QUERY, {"owner": owner, "name": name})
        target = json.loads(completed.stdout)["data"]["repository"]["defaultBranchRef"]["target"]
        contexts = target["statusCheckRollup"]["contexts"]
        nodes = [node for node in contexts["nodes"] if isinstance(node, Mapping)]
    except (subprocess.TimeoutExpired, OSError, ValueError, KeyError, TypeError):
        if previous.get("state") == "UNSTARTED":
            ci.update(previous)
        return
    failing: list[str] = []
    cancelled: list[str] = []
    reason = ""
    refused_at = 0.0
    for node in nodes:
        label = str(node.get("name") or node.get("context") or "")
        outcome = node.get("conclusion") or node.get("state")
        notes = [
            str(note.get("message") or "")
            for note in (node.get("annotations") or {}).get("nodes") or []
            if isinstance(note, Mapping)
        ]
        refused = next((note for note in notes if _NEVER_STARTED.search(note)), "")
        if refused:
            reason = reason or refused
            refused_at = max(refused_at, _parse_iso(node.get("completedAt")))
        elif outcome in _CHECK_FAILED:
            failing.append(label)
        elif outcome == "CANCELLED":
            cancelled.append(label)
    unseen = int(contexts.get("totalCount") or 0) > len(nodes)
    if reason and not failing and not unseen:
        ci.update(state="UNSTARTED", reason=reason[:200], refusedAt=int(refused_at))
    elif names := failing or cancelled:
        ci["failing"] = names[:12]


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
            if parsed["ci"]["state"] in ("FAILURE", "ERROR"):
                _read_checks(parsed["ci"], repo, prev_gh.get("ci") or {}, run_gh)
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
