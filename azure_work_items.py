"""Read-only Azure DevOps work items through the player's signed-in ``az``.

Work items belong to an Azure DevOps project (which can contain multiple Git
repositories).  This module reads:
- each project's work item types and state categories (Proposed, InProgress,
  Resolved, Completed, Removed), so custom state names work accurately;
- open work items assigned to ``@Me``;
- available teams and, for teams the player chooses, open unassigned work items;
- parent, child, predecessor, and Git artifact links (PRs, branches, commits)
  for campaigns, blockers, and city resolution.

It NEVER edits, assigns, or transitions work items, and NEVER reads comments,
revisions, or attachments.
"""

from __future__ import annotations

import datetime as dt
import re
from collections.abc import Iterable, Mapping
from html.parser import HTMLParser
from typing import Any
from urllib.parse import quote, unquote

if __package__:
    from . import azure_cli, inventory, mentions
    from .azure_cli import Denied, Missing, Unavailable
    from .identity import HostError
else:
    import azure_cli
    import inventory
    import mentions
    from azure_cli import Denied, Missing, Unavailable
    from identity import HostError

LIMIT = 100
BATCH = 100
COMPLETED_PAGE = 100
COMPLETED_MAX_PAGES = 10
MAX_RELATED = 200
MAX_MERGED = 300
_MAX_NOTES = 280
_MAX_CHECKS = 20
_MAX_CHECK_LENGTH = 400

_OPEN_CATEGORIES = frozenset({"Proposed", "InProgress", "Resolved"})
_CLOSED_CATEGORIES = frozenset({"Completed", "Removed"})
_KNOWN_CATEGORIES = _OPEN_CATEGORIES | _CLOSED_CATEGORIES

_FALLBACK_STATES = {
    "closed": "Completed",
    "done": "Completed",
    "completed": "Completed",
    "removed": "Removed",
}

_REL_PARENT = "System.LinkTypes.Hierarchy-Reverse"
_REL_CHILD = "System.LinkTypes.Hierarchy-Forward"
_REL_PREDECESSOR = "System.LinkTypes.Dependency-Reverse"
_REL_ARTIFACT = "ArtifactLink"

_WI_URL_ID = re.compile(r"/_apis/wit/workitems/(\d+)$", re.IGNORECASE)
_FIELD_REF = re.compile(r"^[A-Za-z0-9_.]+$")
_CTRL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_CHECK_LINE_RE = re.compile(r"^(?:[-*+]\s+)?\[(?P<mark>[ xX])\]\s+(?P<text>.+?)\s*$")
_BULLET_LINE_RE = re.compile(r"^(?:[-*+]|\d+[.)])\s+(?P<text>\S.*)$")
_DATE_PREFIX_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})")
_TYPE_REF_RE = re.compile(r"^[\w.-]+$")


class _HtmlExtractor(HTMLParser):
    """Strip HTML safely into plain text lines without trusting markup."""

    _BLOCK_TAGS = frozenset(
        {
            "address",
            "article",
            "aside",
            "blockquote",
            "br",
            "dd",
            "div",
            "dl",
            "dt",
            "figcaption",
            "figure",
            "footer",
            "h1",
            "h2",
            "h3",
            "h4",
            "h5",
            "h6",
            "header",
            "hr",
            "li",
            "main",
            "nav",
            "ol",
            "p",
            "pre",
            "section",
            "table",
            "td",
            "th",
            "tr",
            "ul",
        }
    )
    _SKIP_TAGS = frozenset({"script", "style", "noscript", "template"})

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._skip = 0
        self._lines: list[tuple[bool, bool | None, list[str]]] = []
        self._in_li = False
        self._li_checked: bool | None = None
        self._current: list[str] = []

    def _flush(self) -> None:
        if self._current:
            self._lines.append((self._in_li, self._li_checked, self._current))
            self._current = []
            self._li_checked = None

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        lower = tag.lower()
        if lower in self._SKIP_TAGS:
            self._skip += 1
            return
        if self._skip:
            return
        if lower == "input":
            attr_map = {k.lower(): (v or "") for k, v in attrs}
            if attr_map.get("type", "").lower() == "checkbox":
                checked = "checked" in attr_map
                if self._in_li and not "".join(self._current).strip():
                    self._li_checked = checked
                else:
                    self._current.append("[x] " if checked else "[ ] ")
            return
        if lower == "li":
            self._flush()
            self._in_li = True
            self._li_checked = None
        elif lower in self._BLOCK_TAGS:
            self._flush()

    def handle_endtag(self, tag: str) -> None:
        lower = tag.lower()
        if lower in self._SKIP_TAGS:
            self._skip = max(0, self._skip - 1)
            return
        if self._skip:
            return
        if lower == "li":
            self._flush()
            self._in_li = False
            self._li_checked = None
        elif lower in self._BLOCK_TAGS:
            self._flush()

    def handle_data(self, data: str) -> None:
        if self._skip:
            return
        cleaned = _CTRL_RE.sub("", data)
        if "\n" in cleaned:
            parts = cleaned.splitlines()
            for index, part in enumerate(parts):
                if index:
                    self._flush()
                if part:
                    self._current.append(part)
        else:
            self._current.append(cleaned)

    def items(self) -> list[tuple[bool, bool | None, str]]:
        self._flush()
        out: list[tuple[bool, bool | None, str]] = []
        for is_li, checked, chunks in self._lines:
            text = " ".join("".join(chunks).split())
            if text:
                out.append((is_li, checked, text))
        return out


def html_to_lines(raw: Any) -> list[tuple[bool, bool | None, str]]:
    """Convert untrusted HTML or plain text into clean ``(is_bullet, checked, text)`` rows."""
    if not isinstance(raw, str) or not raw.strip():
        return []
    parser = _HtmlExtractor()
    parser.feed(raw)
    parser.close()
    return parser.items()


def plain_text(raw: Any) -> str:
    """Strip HTML and control characters into clean plain text."""
    return "\n".join(line for _, _, line in html_to_lines(raw))


def outline(raw: Any) -> str:
    """The same text with its headings and lists marked, so they can be found."""
    if not isinstance(raw, str):
        return ""
    marked = re.sub(r"(<h[1-6]\b[^>]*>)", r"\1## ", raw, flags=re.IGNORECASE)
    # A blank line keeps the words after a list out of its last item.
    return "\n".join(
        "\n" + line
        if not is_li
        else f"- [{'x' if checked else ' '}] {line}"
        if checked is not None
        else f"- {line}"
        for is_li, checked, line in html_to_lines(marked)
    )


def clean_inline(value: Any, limit: int = 300) -> str:
    if not isinstance(value, str):
        return ""
    text = " ".join(_CTRL_RE.sub(" ", value).split())
    return text[:limit]


def excerpt(raw: Any) -> str:
    text = " ".join(plain_text(raw).split())
    if len(text) > _MAX_NOTES:
        return text[:_MAX_NOTES].rstrip() + "…"
    return text


def acceptance_checklist(raw_ac: Any, raw_desc: Any = "") -> list[dict[str, Any]]:
    """Extract acceptance criteria checks from HTML or plain text."""
    checks: list[dict[str, Any]] = []
    rows = html_to_lines(raw_ac)
    for is_li, checked, line in rows:
        if checked is not None:
            checks.append({"text": line, "done": checked})
            continue
        match = _CHECK_LINE_RE.match(line)
        if match:
            checks.append(
                {
                    "text": match.group("text").strip(),
                    "done": match.group("mark").lower() == "x",
                }
            )
            continue
        bullet = _BULLET_LINE_RE.match(line)
        if bullet:
            checks.append({"text": bullet.group("text").strip(), "done": False})
            continue
        if is_li or line:
            checks.append({"text": line, "done": False})
    if not checks and raw_desc:
        checks = inventory.finish_line(outline(raw_desc))
    return [
        {"text": item["text"][:_MAX_CHECK_LENGTH], "done": bool(item["done"])}
        for item in checks[:_MAX_CHECKS]
        if item.get("text")
    ]


def work_item_id(org: str, number: int) -> str:
    return f"ado:{org.lower()}#{number}"


def work_item_url(org: str, area_name: str, number: int) -> str:
    return f"https://dev.azure.com/{quote(org, safe='')}/{quote(area_name, safe='')}/_workitems/edit/{number}"


def scope_key(org: str, area_id: str) -> str:
    return f"{org.lower()}/{area_id.lower()}"


def parse_priority(raw: Any) -> tuple[str, int | None]:
    """Map Azure DevOps Priority 1..4 to Meridian priority + numeric level.

    Azure DevOps defaults new work items to Priority 2, so only Priority 1
    escalates to Meridian's ``high`` priority while 4 maps to ``low``.
    """
    if isinstance(raw, bool) or not isinstance(raw, int) or raw < 1 or raw > 4:
        return "normal", None
    if raw == 1:
        return "high", 1
    if raw == 4:
        return "low", 4
    return "normal", raw


def parse_due(fields: Mapping[str, Any]) -> str:
    for key in ("Microsoft.VSTS.Scheduling.DueDate", "Microsoft.VSTS.Scheduling.TargetDate"):
        raw = fields.get(key)
        if isinstance(raw, str):
            match = _DATE_PREFIX_RE.match(raw.strip())
            if match:
                return match.group(1)
    return ""


def parse_tags(raw: Any) -> list[str]:
    if not isinstance(raw, str) or not raw.strip():
        return []
    return [part.strip().casefold() for part in raw.split(";") if part.strip()]


def is_source_blocked(fields: Mapping[str, Any]) -> bool:
    tags = parse_tags(fields.get("System.Tags"))
    if any(tag == "blocked" or tag.endswith("/blocked") for tag in tags):
        return True
    cmmi = fields.get("Microsoft.VSTS.CMMI.Blocked")
    return isinstance(cmmi, str) and cmmi.strip().casefold() == "yes"


def state_categories(
    org: str, area_id: str
) -> tuple[dict[tuple[str, str], str], list[str], list[str]]:
    """Read every work item type's states and categories for one project.

    Returns ``(by_type_and_state, closed_only_states, completed_states)``:
    - ``by_type_and_state`` maps ``(type_casefold, state_casefold) -> category``
    - ``closed_only_states`` lists state names that are ``Completed`` or
      ``Removed`` in every type that defines them (safe to exclude in WIQL)
    - ``completed_states`` lists state names that map to ``Completed``
    """
    answer = azure_cli.get(org, f"{area_id}/_apis/wit/workitemtypes")
    types = azure_cli.rows(answer)
    by_pair: dict[tuple[str, str], str] = {}
    state_cats: dict[str, set[str]] = {}
    original_names: dict[str, str] = {}

    for row in types:
        type_name = row.get("name")
        if not isinstance(type_name, str) or not type_name.strip():
            continue
        states = row.get("states")
        if not isinstance(states, list):
            ref = row.get("referenceName")
            if isinstance(ref, str) and _TYPE_REF_RE.fullmatch(ref):
                try:
                    states = azure_cli.rows(
                        azure_cli.get(org, f"{area_id}/_apis/wit/workitemtypes/{ref}/states")
                    )
                except HostError:
                    states = []
            else:
                states = []
        type_key = type_name.strip().casefold()
        for entry in states:
            if not isinstance(entry, Mapping):
                continue
            name = entry.get("name")
            category = entry.get("category")
            if (
                not isinstance(name, str)
                or not name.strip()
                or category not in _KNOWN_CATEGORIES
            ):
                continue
            clean = name.strip()
            skey = clean.casefold()
            by_pair[(type_key, skey)] = category
            state_cats.setdefault(skey, set()).add(category)
            original_names.setdefault(skey, clean)

    closed_only = sorted(
        original_names[skey]
        for skey, cats in state_cats.items()
        if cats <= _CLOSED_CATEGORIES
    )
    completed = sorted(
        original_names[skey]
        for skey, cats in state_cats.items()
        if "Completed" in cats
    )
    return by_pair, closed_only, completed


def classify_state(
    categories: Mapping[tuple[str, str], str], wi_type: str, state: str
) -> str:
    """Resolve one work item's state to its Azure DevOps state category."""
    tkey = wi_type.strip().casefold()
    skey = state.strip().casefold()
    if (tkey, skey) in categories:
        return categories[(tkey, skey)]
    matches = {cat for (_, s), cat in categories.items() if s == skey}
    if len(matches) == 1:
        return next(iter(matches))
    return _FALLBACK_STATES.get(skey, "Proposed")


def parse_relations(relations: Any) -> dict[str, Any]:
    """Extract only parent, child, predecessor, and Git artifact links.

    Attachments (``AttachedFile``), hyperlinks, and comments are ignored.
    """
    parent: int | None = None
    children: list[int] = []
    predecessors: list[int] = []
    repo_ids: set[str] = set()
    pr_refs: list[tuple[str, int]] = []

    if not isinstance(relations, list):
        return {
            "parent": None,
            "children": [],
            "predecessors": [],
            "repo_ids": set(),
            "pr_refs": [],
        }

    for rel in relations:
        if not isinstance(rel, Mapping):
            continue
        kind = rel.get("rel")
        url = rel.get("url")
        if not isinstance(kind, str) or not isinstance(url, str):
            continue
        if kind == _REL_PARENT:
            if (wid := _work_item_num_from_url(url)) is not None and parent is None:
                parent = wid
        elif kind == _REL_CHILD:
            if (wid := _work_item_num_from_url(url)) is not None and wid not in children:
                children.append(wid)
        elif kind == _REL_PREDECESSOR:
            if (
                wid := _work_item_num_from_url(url)
            ) is not None and wid not in predecessors:
                predecessors.append(wid)
        elif kind == _REL_ARTIFACT:
            _parse_artifact_link(url, repo_ids, pr_refs)

    return {
        "parent": parent,
        "children": children,
        "predecessors": predecessors,
        "repo_ids": repo_ids,
        "pr_refs": pr_refs,
    }


def _work_item_num_from_url(url: str) -> int | None:
    match = _WI_URL_ID.search(url.split("?", 1)[0].rstrip("/"))
    if not match:
        return None
    num = int(match.group(1))
    return num if num > 0 else None


def _parse_artifact_link(
    url: str, repo_ids: set[str], pr_refs: list[tuple[str, int]]
) -> None:
    low = url.lower()
    if not low.startswith("vstfs:///git/"):
        return
    rest = url[len("vstfs:///git/") :]
    kind, sep, tail = rest.partition("/")
    if not sep or not tail:
        return
    parts = [part for part in unquote(tail).split("/") if part]
    kind_low = kind.lower()
    if kind_low == "pullrequestid" and len(parts) >= 3:
        _, repo_id, pr_raw = parts[0], parts[1], parts[2]
        if azure_cli.is_id(repo_id):
            repo_ids.add(repo_id.lower())
            if pr_raw.isdigit() and int(pr_raw) > 0:
                ref = (repo_id.lower(), int(pr_raw))
                if ref not in pr_refs:
                    pr_refs.append(ref)
    elif kind_low == "ref" and len(parts) >= 3:
        _, repo_id, ref_name = parts[0], parts[1], parts[2]
        if azure_cli.is_id(repo_id) and ref_name.startswith("GB"):
            repo_ids.add(repo_id.lower())
    elif kind_low == "commit" and len(parts) >= 3:
        _, repo_id, _ = parts[0], parts[1], parts[2]
        if azure_cli.is_id(repo_id):
            repo_ids.add(repo_id.lower())


def resolve_city(
    wi_id: str,
    repo_ids: set[str],
    area_projects: list[tuple[Any, dict]],
    saved_cities: Mapping[str, str],
) -> tuple[str, list[str]]:
    """Determine which Meridian city owns a work item, or return candidates if unclear."""
    candidates = sorted(p["id"] for _, p in area_projects)
    candidate_set = set(candidates)

    chosen = saved_cities.get(wi_id)
    if isinstance(chosen, str) and chosen in candidate_set:
        return chosen, candidates

    by_repo = {repo.id.lower(): project["id"] for repo, project in area_projects}
    matched = sorted({by_repo[rid] for rid in repo_ids if rid in by_repo})
    if len(matched) == 1:
        return matched[0], candidates

    if len(candidates) == 1:
        return candidates[0], candidates

    return "", candidates


def _wiql_literal(value: str) -> str | None:
    if not isinstance(value, str) or not value or _CTRL_RE.search(value) or "\n" in value or "\r" in value:
        return None
    return "'" + value.replace("'", "''") + "'"


def _wiql_ids(org: str, path: str, query_text: str, limit: int = LIMIT) -> tuple[list[int], bool]:
    answer = azure_cli.post(
        org, path, {"query": query_text}, **{"$top": str(limit)}
    )
    items = answer.get("workItems")
    if not isinstance(items, list):
        raise HostError("Azure DevOps sent an incomplete work item query answer.")
    ids: list[int] = []
    seen: set[int] = set()
    for row in items:
        if not isinstance(row, Mapping):
            continue
        num = row.get("id")
        if type(num) is int and num > 0 and num not in seen:
            seen.add(num)
            ids.append(num)
    return ids, len(items) >= limit


def _fetch_work_items(
    org: str,
    area_id: str,
    ids: list[int],
    *,
    omit_missing: bool = False,
) -> dict[int, Mapping[str, Any]]:
    found: dict[int, Mapping[str, Any]] = {}
    unique = list(dict.fromkeys(num for num in ids if type(num) is int and num > 0))
    for offset in range(0, len(unique), BATCH):
        chunk = unique[offset : offset + BATCH]
        params: dict[str, str] = {
            "ids": ",".join(str(num) for num in chunk),
            "$expand": "relations",
        }
        if omit_missing:
            params["errorPolicy"] = "Omit"
        answer = azure_cli.get(
            org,
            f"{area_id}/_apis/wit/workitems",
            **params,
        )
        raw_rows = answer.get("value")
        if not isinstance(raw_rows, list) or not all(
            isinstance(r, Mapping) or (omit_missing and r is None) for r in raw_rows
        ):
            raise HostError("Azure DevOps sent an incomplete answer.")
        for row in raw_rows:
            if not isinstance(row, Mapping):
                continue
            num = row.get("id")
            if type(num) is int and num > 0:
                found[num] = row
    return found


def _teams(org: str, area_id: str) -> list[dict[str, str]]:
    answer = azure_cli.get(org, f"_apis/projects/{area_id}/teams", **{"$top": "100"})
    teams: list[dict[str, str]] = []
    seen: set[str] = set()
    for row in azure_cli.rows(answer):
        tid = row.get("id")
        name = row.get("name")
        if (
            azure_cli.is_id(tid)
            and isinstance(name, str)
            and name.strip()
            and tid.lower() not in seen
        ):
            seen.add(tid.lower())
            teams.append({"id": tid.lower(), "name": clean_inline(name, 160)})
    return sorted(teams, key=lambda item: item["name"].casefold())


def _team_area_clause(org: str, area_id: str, team_id: str) -> str:
    answer = azure_cli.get(
        org, f"{area_id}/{team_id}/_apis/work/teamsettings/teamfieldvalues"
    )
    field_info = answer.get("field")
    field_ref = (
        field_info.get("referenceName")
        if isinstance(field_info, Mapping)
        else None
    )
    if not isinstance(field_ref, str) or not _FIELD_REF.fullmatch(field_ref):
        field_ref = "System.AreaPath"
    values = answer.get("values")
    if not isinstance(values, list) or not values:
        return ""
    clauses: list[str] = []
    for entry in values:
        if not isinstance(entry, Mapping):
            continue
        raw = entry.get("value")
        lit = _wiql_literal(raw) if isinstance(raw, str) else None
        if not lit:
            continue
        op = "UNDER" if entry.get("includeChildren") else "="
        clauses.append(f"[{field_ref}] {op} {lit}")
    return "(" + " OR ".join(clauses) + ")" if clauses else ""


def _active_pulls(
    org: str, area_id: str, area_projects: list[tuple[Any, dict]]
) -> dict[tuple[str, int], dict[str, Any]]:
    by_repo = {repo.id.lower(): repo for repo, _ in area_projects}
    found: dict[tuple[str, int], dict[str, Any]] = {}
    try:
        answer = azure_cli.get(
            org,
            f"{area_id}/_apis/git/pullrequests",
            **{"searchCriteria.status": "active", "$top": "100"},
        )
        rows = azure_cli.rows(answer)
    except HostError:
        return found
    for row in rows:
        num = row.get("pullRequestId")
        repo_info = row.get("repository")
        rid = repo_info.get("id") if isinstance(repo_info, Mapping) else None
        if type(num) is not int or num < 1 or not azure_cli.is_id(rid):
            continue
        repo = by_repo.get(rid.lower())
        # As below, an answer may hold more than the ones asked for.
        if not repo or row.get("status", "active") != "active":
            continue
        parts = repo.key.split("/")
        if len(parts) != 4:
            continue
        _, org_seg, area_seg, repo_seg = parts
        found[(rid.lower(), num)] = {
            "repo": repo.key,
            "number": num,
            "url": f"https://dev.azure.com/{org_seg}/{area_seg}/_git/{repo_seg}/pullrequest/{num}",
        }
    return found


def _merged_pulls(
    org: str, area_id: str, area_projects: list[tuple[Any, dict]]
) -> dict[tuple[str, int], dict[str, Any]] | None:
    """Pull requests that completed lately, or ``None`` if they can't be read."""
    by_repo = {repo.id.lower(): repo for repo, _ in area_projects}
    try:
        rows = azure_cli.rows(
            azure_cli.get(
                org,
                f"{area_id}/_apis/git/pullrequests",
                **{"searchCriteria.status": "completed", "$top": str(MAX_MERGED)},
            )
        )
    except HostError:
        return None
    found: dict[tuple[str, int], dict[str, Any]] = {}
    for row in rows:
        num = row.get("pullRequestId")
        repo_info = row.get("repository")
        rid = repo_info.get("id") if isinstance(repo_info, Mapping) else None
        if type(num) is not int or num < 1 or not azure_cli.is_id(rid):
            continue
        repo = by_repo.get(rid.lower())
        parts = repo.key.split("/") if repo else []
        # An older server could ignore the filter, so look at each answer.
        if len(parts) != 4 or row.get("status") != "completed":
            continue
        _, org_seg, area_seg, repo_seg = parts
        at = _time(row.get("closedDate"))
        found[rid.lower(), num] = {
            "repo": repo.key,
            "number": num,
            "title": clean_inline(row.get("title"), 300),
            "url": f"https://dev.azure.com/{org_seg}/{area_seg}/_git/{repo_seg}/pullrequest/{num}",
            "at": _stamp(at) if at else "",
        }
    return found


def _merged_links(
    refs: list[tuple[str, int]],
    active_pulls: Mapping[tuple[str, int], dict[str, Any]],
    merged_pulls: Mapping[tuple[str, int], dict[str, Any]] | None,
) -> dict[str, Any] | None:
    """The completed pull requests linked to a work item, if that is known."""
    if not refs:
        return mentions.merged([])
    if merged_pulls is None:
        return None
    pulls = [merged_pulls[ref] for ref in dict.fromkeys(refs) if ref in merged_pulls]
    # A link that wasn't in either list may be old. Don't call that none.
    if not pulls and any(ref not in active_pulls for ref in refs):
        return None
    return mentions.merged(pulls)


def _identity_matches(person: Any, me: str, viewer: str) -> bool:
    if not isinstance(person, Mapping):
        return False
    who = person.get("id")
    if azure_cli.is_id(who):
        return who.lower() == me.lower()
    unique = person.get("uniqueName")
    if isinstance(unique, str) and viewer:
        return unique.strip().lower() == viewer.strip().lower()
    return False


def _time(value: Any) -> dt.datetime | None:
    try:
        at = dt.datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return None
    return at.astimezone(dt.UTC) if at.tzinfo else None


def _stamp(at: dt.datetime) -> str:
    return at.astimezone(dt.UTC).isoformat(timespec="seconds").replace("+00:00", "Z")


def _not_in_clause(closed_states: list[str]) -> str:
    lits = [lit for s in closed_states if (lit := _wiql_literal(s))]
    return f" AND [System.State] NOT IN ({', '.join(lits)})" if lits else ""


def _in_clause(states: list[str]) -> str:
    lits = [lit for s in states if (lit := _wiql_literal(s))]
    return f" AND [System.State] IN ({', '.join(lits)})" if lits else ""


def _extract_config(
    projects: list[dict],
    saved_cities: Mapping[str, str] | None,
    chosen_teams: Mapping[str, list[str]] | None,
) -> tuple[dict[str, str], dict[str, list[str]]]:
    cities: dict[str, str] = {}
    teams: dict[str, list[str]] = {}
    for project in projects:
        raw_cities = project.get("azureCities")
        if isinstance(raw_cities, Mapping):
            for k, v in raw_cities.items():
                if isinstance(k, str) and isinstance(v, str) and k and v:
                    cities[k.lower()] = v
        raw_teams = project.get("azureTeams")
        if isinstance(raw_teams, Mapping):
            for scope, tids in raw_teams.items():
                if isinstance(scope, str) and isinstance(tids, list):
                    teams[scope.lower()] = [
                        t.lower() for t in tids if azure_cli.is_id(t)
                    ]
    if isinstance(saved_cities, Mapping):
        for k, v in saved_cities.items():
            if isinstance(k, str) and isinstance(v, str) and k and v:
                cities[k.lower()] = v
    if isinstance(chosen_teams, Mapping):
        for scope, tids in chosen_teams.items():
            if isinstance(scope, str) and isinstance(tids, list):
                teams[scope.lower()] = [t.lower() for t in tids if azure_cli.is_id(t)]
    return cities, teams


def _build_task(
    row: Mapping[str, Any],
    *,
    org: str,
    area_id: str,
    area_name: str,
    area_projects: list[tuple[Any, dict]],
    saved_cities: Mapping[str, str],
    categories: Mapping[tuple[str, str], str],
    all_items: Mapping[int, Mapping[str, Any]],
    active_pulls: Mapping[tuple[str, int], dict[str, Any]],
    merged_pulls: Mapping[tuple[str, int], dict[str, Any]] | None = None,
    unassigned: bool = False,
    team: Mapping[str, str] | None = None,
) -> tuple[dict[str, Any] | None, list[str], dict[str, Any]]:
    num = row.get("id")
    fields = row.get("fields")
    if type(num) is not int or num < 1 or not isinstance(fields, Mapping):
        return None, [], {}
    wi_type = clean_inline(fields.get("System.WorkItemType"), 80)
    state = clean_inline(fields.get("System.State"), 80)
    category = classify_state(categories, wi_type, state)
    if category not in _OPEN_CATEGORIES:
        return None, [], {}

    wi_id = work_item_id(org, num)
    rels = parse_relations(row.get("relations"))
    city, candidates = resolve_city(wi_id, rels["repo_ids"], area_projects, saved_cities)

    open_predecessors: list[str] = []
    for pred_num in rels["predecessors"]:
        pred_row = all_items.get(pred_num)
        if isinstance(pred_row, Mapping) and isinstance(pred_row.get("fields"), Mapping):
            pfields = pred_row["fields"]
            pcat = classify_state(
                categories,
                clean_inline(pfields.get("System.WorkItemType"), 80),
                clean_inline(pfields.get("System.State"), 80),
            )
            if pcat in _CLOSED_CATEGORIES:
                continue
        open_predecessors.append(work_item_id(org, pred_num))

    has_open_children = False
    for child_num in rels["children"]:
        child_row = all_items.get(child_num)
        if isinstance(child_row, Mapping) and isinstance(child_row.get("fields"), Mapping):
            cfields = child_row["fields"]
            ccat = classify_state(
                categories,
                clean_inline(cfields.get("System.WorkItemType"), 80),
                clean_inline(cfields.get("System.State"), 80),
            )
            if ccat in _OPEN_CATEGORIES:
                has_open_children = True
                break
        else:
            has_open_children = True
            break

    open_pulls = [
        active_pulls[ref] for ref in rels["pr_refs"] if ref in active_pulls
    ]

    merged = _merged_links(rels["pr_refs"], active_pulls, merged_pulls)
    checklist = acceptance_checklist(
        fields.get("Microsoft.VSTS.Common.AcceptanceCriteria"),
        fields.get("System.Description"),
    )
    remaining = inventory.remaining(outline(fields.get("System.Description")), checklist)

    source_blocked = is_source_blocked(fields)
    if open_predecessors or source_blocked:
        status = "blocked"
    elif category in ("InProgress", "Resolved"):
        status = "doing"
    else:
        status = "todo"

    priority, source_priority = parse_priority(
        fields.get("Microsoft.VSTS.Common.Priority")
    )
    title = clean_inline(fields.get("System.Title"), 320) or f"Work item #{num}"
    parent_id = work_item_id(org, rels["parent"]) if rels["parent"] else ""

    task: dict[str, Any] = {
        "id": wi_id,
        "project": city,
        "title": title,
        "notes": excerpt(fields.get("System.Description")),
        "source": "azure",
        "ref": f"#{num}",
        "url": work_item_url(org, area_name, num),
        "role": "",
        "parent": parent_id,
        "workItemType": wi_type,
        "sourceState": state,
        "stateCategory": category,
        "priority": priority,
        **({"sourcePriority": source_priority} if source_priority is not None else {}),
        "due": parse_due(fields),
        **({"openPulls": open_pulls} if open_pulls else {}),
        **({"hasOpenChildren": True} if has_open_children else {}),
        "blockedBy": open_predecessors,
        "requires": "",
        "status": status,
        "sourceBlocked": source_blocked,
        "checklist": checklist,
        **({"remaining": remaining} if remaining else {}),
        **({"merged": merged} if merged else {}),
        "org": org.lower(),
        "areaId": area_id.lower(),
        "areaName": area_name,
    }
    if unassigned:
        task["unassigned"] = True
        if team:
            task["teamId"] = team["id"]
            task["teamName"] = team["name"]
    if not city:
        task["candidates"] = candidates
    return task, candidates, rels


def fetch(
    projects: list[dict],
    *,
    saved_cities: Mapping[str, str] | None = None,
    chosen_teams: Mapping[str, list[str]] | None = None,
) -> dict[str, Any]:
    """Fetch open Azure DevOps work items, teams, and unassigned team items."""
    if __package__:
        from . import azure_activity
    else:
        import azure_activity

    result: dict[str, Any] = {
        "tasks": [],
        "efforts": [],
        "errors": {},
        "fetched": [],
        "mentionsUnread": [],
        "truncated": [],
        "azure": {
            "scopes": [],
            "teams": [],
            "unassigned": [],
            "ambiguous": [],
        },
    }
    if not projects:
        return result

    cities_map, teams_map = _extract_config(projects, saved_cities, chosen_teams)

    try:
        viewer = azure_cli.account()
    except HostError as exc:
        result["errors"].update({p["id"]: str(exc) for p in projects})
        return result

    by_org = azure_activity._by_org(projects)
    for org, org_projects in by_org.items():
        try:
            azure_activity._me(org)
            repos = azure_activity._repositories(org)
        except HostError as exc:
            message = azure_activity._about(org, exc)
            result["errors"].update({p["id"]: message for p in org_projects})
            continue

        by_area: dict[str, list[tuple[Any, dict]]] = {}
        for project in org_projects:
            key = project["host"]["key"]
            repo = repos.get(key)
            if repo is None:
                result["errors"][project["id"]] = azure_activity._missing(
                    [azure_activity._name(key)], viewer
                )
                continue
            by_area.setdefault(repo.area.lower(), []).append((repo, project))

        for area_id, area_projects in by_area.items():
            area_name = (
                area_projects[0][0].area_name
                or unquote(area_projects[0][0].key.split("/")[2])
            )
            pids = [p["id"] for _, p in area_projects]
            scope = scope_key(org, area_id)
            try:
                categories, closed_only, _ = state_categories(org, area_id)
                assigned_wiql = (
                    "SELECT [System.Id] FROM WorkItems "
                    "WHERE [System.TeamProject] = @project "
                    "AND [System.AssignedTo] = @Me"
                    + _not_in_clause(closed_only)
                    + " ORDER BY [Microsoft.VSTS.Common.Priority] ASC, [System.ChangedDate] DESC"
                )
                assigned_ids, is_truncated = _wiql_ids(
                    org, f"{area_id}/_apis/wit/wiql", assigned_wiql
                )
            except HostError as exc:
                for pid in pids:
                    result["errors"][pid] = str(exc)
                continue

            # Discover teams in this project (soft failure keeps assigned work items working).
            discovered_teams: list[dict[str, str]] = []
            try:
                discovered_teams = _teams(org, area_id)
            except HostError:
                discovered_teams = []

            valid_team_by_id = {t["id"]: t for t in discovered_teams}
            for team in discovered_teams:
                result["azure"]["teams"].append(
                    {
                        "id": team["id"],
                        "name": team["name"],
                        "org": org.lower(),
                        "areaId": area_id,
                        "areaName": area_name,
                        "scope": scope,
                        "projects": sorted(pids),
                    }
                )

            # Query unassigned work items for teams the player chose.
            unassigned_by_team: list[tuple[dict[str, str], list[int]]] = []
            unassigned_id_set: set[int] = set()
            for tid in teams_map.get(scope, []):
                team = valid_team_by_id.get(tid.lower())
                if not team:
                    continue
                try:
                    area_clause = _team_area_clause(org, area_id, team["id"])
                    team_wiql = (
                        "SELECT [System.Id] FROM WorkItems "
                        "WHERE [System.TeamProject] = @project "
                        "AND [System.AssignedTo] = ''"
                        + (f" AND {area_clause}" if area_clause else "")
                        + _not_in_clause(closed_only)
                        + " ORDER BY [Microsoft.VSTS.Common.Priority] ASC, [System.ChangedDate] DESC"
                    )
                    team_ids, _ = _wiql_ids(
                        org, f"{area_id}/{team['id']}/_apis/wit/wiql", team_wiql
                    )
                except HostError:
                    continue
                unassigned_by_team.append((team, team_ids))
                unassigned_id_set.update(team_ids)

            primary_ids = list(dict.fromkeys([*assigned_ids, *unassigned_id_set]))
            try:
                all_items = (
                    _fetch_work_items(org, area_id, primary_ids) if primary_ids else {}
                )
            except HostError as exc:
                for pid in pids:
                    result["errors"][pid] = str(exc)
                continue

            # Fetch immediate parents, children, and predecessors for campaigns & blockers
            # across both assigned and unassigned team work items so completed
            # predecessors on team items are recognized instead of staying blocked.
            assigned_set = set(assigned_ids)
            related_ids: list[int] = []
            related_seen: set[int] = set()
            parent_ids: set[int] = set()
            for wid in primary_ids:
                row = all_items.get(wid)
                if not row:
                    continue
                rels = parse_relations(row.get("relations"))
                if wid in assigned_set and rels["parent"]:
                    parent_ids.add(rels["parent"])
                    if rels["parent"] not in all_items and rels["parent"] not in related_seen:
                        related_seen.add(rels["parent"])
                        related_ids.append(rels["parent"])
                for ref_id in (*rels["children"], *rels["predecessors"]):
                    if ref_id not in all_items and ref_id not in related_seen:
                        related_seen.add(ref_id)
                        related_ids.append(ref_id)
            if related_ids:
                try:
                    all_items.update(
                        _fetch_work_items(org, area_id, related_ids[:MAX_RELATED])
                    )
                except HostError:
                    pass

            # Also fetch closed/removed sibling children of parents for campaign progress.
            sibling_ids: list[int] = []
            for pid_num in parent_ids:
                prow = all_items.get(pid_num)
                if not prow:
                    continue
                prels = parse_relations(prow.get("relations"))
                for child_num in prels["children"]:
                    if child_num not in all_items:
                        sibling_ids.append(child_num)
            if sibling_ids:
                try:
                    remaining = max(0, MAX_RELATED - len(related_ids))
                    if remaining:
                        all_items.update(
                            _fetch_work_items(org, area_id, sibling_ids[:remaining])
                        )
                except HostError:
                    pass

            active_pulls = _active_pulls(org, area_id, area_projects)
            # Ask about finished pull requests only when a link may be one.
            linked = {
                ref
                for wid in primary_ids
                if (row := all_items.get(wid))
                for ref in parse_relations(row.get("relations"))["pr_refs"]
            }
            merged_pulls = (
                _merged_pulls(org, area_id, area_projects)
                if linked - active_pulls.keys()
                else {}
            )
            if merged_pulls is None:
                result["mentionsUnread"].extend(pids)

            area_tasks: list[dict[str, Any]] = []
            area_ambiguous: list[dict[str, Any]] = []
            area_unassigned: list[dict[str, Any]] = []
            children_by_parent: dict[str, list[dict[str, Any]]] = {}

            for wid in assigned_ids:
                row = all_items.get(wid)
                if not row:
                    continue
                task, _, _ = _build_task(
                    row,
                    org=org,
                    area_id=area_id,
                    area_name=area_name,
                    area_projects=area_projects,
                    saved_cities=cities_map,
                    categories=categories,
                    all_items=all_items,
                    active_pulls=active_pulls,
                    merged_pulls=merged_pulls,
                )
                if not task:
                    continue
                if task["project"]:
                    area_tasks.append(task)
                    if task["parent"]:
                        children_by_parent.setdefault(task["parent"], []).append(task)
                else:
                    area_ambiguous.append(task)

            seen_unassigned: set[str] = set()
            assigned_set = set(assigned_ids)
            for team, team_ids in unassigned_by_team:
                for wid in team_ids:
                    if wid in assigned_set:
                        continue
                    row = all_items.get(wid)
                    if not row:
                        continue
                    fields = row.get("fields")
                    # Double-check the item is still unassigned in the fetched details.
                    if isinstance(fields, Mapping) and fields.get("System.AssignedTo"):
                        continue
                    task, _, _ = _build_task(
                        row,
                        org=org,
                        area_id=area_id,
                        area_name=area_name,
                        area_projects=area_projects,
                        saved_cities=cities_map,
                        categories=categories,
                        all_items=all_items,
                        active_pulls=active_pulls,
                        merged_pulls=merged_pulls,
                        unassigned=True,
                        team=team,
                    )
                    if task and task["id"] not in seen_unassigned:
                        seen_unassigned.add(task["id"])
                        area_unassigned.append(task)

            # Build campaign efforts for parents (assigned or team/PM-owned).
            effort_parent_nums = set(parent_ids)
            for wid in assigned_ids:
                row = all_items.get(wid)
                if row and parse_relations(row.get("relations"))["children"]:
                    effort_parent_nums.add(wid)

            area_efforts: list[dict[str, Any]] = []
            for pnum in sorted(effort_parent_nums):
                prow = all_items.get(pnum)
                if not prow or not isinstance(prow.get("fields"), Mapping):
                    continue
                pfields = prow["fields"]
                p_wi_id = work_item_id(org, pnum)
                prels = parse_relations(prow.get("relations"))
                p_city, _ = resolve_city(
                    p_wi_id, prels["repo_ids"], area_projects, cities_map
                )
                if not p_city:
                    child_projects = [
                        t["project"] for t in children_by_parent.get(p_wi_id, []) if t["project"]
                    ]
                    if child_projects:
                        p_city = child_projects[0]
                    elif len(pids) == 1:
                        p_city = pids[0]
                if not p_city:
                    continue
                finished_children: list[dict[str, Any]] = []
                for cnum in prels["children"]:
                    crow = all_items.get(cnum)
                    if not crow or not isinstance(crow.get("fields"), Mapping):
                        continue
                    cfields = crow["fields"]
                    ccat = classify_state(
                        categories,
                        clean_inline(cfields.get("System.WorkItemType"), 80),
                        clean_inline(cfields.get("System.State"), 80),
                    )
                    if ccat not in _CLOSED_CATEGORIES:
                        continue
                    crels = parse_relations(crow.get("relations"))
                    c_wi_id = work_item_id(org, cnum)
                    c_city, _ = resolve_city(
                        c_wi_id, crels["repo_ids"], area_projects, cities_map
                    )
                    at_raw = (
                        cfields.get("Microsoft.VSTS.Common.ClosedDate")
                        or cfields.get("System.ChangedDate")
                        or ""
                    )
                    entry: dict[str, Any] = {
                        "id": c_wi_id,
                        "title": clean_inline(cfields.get("System.Title"), 320)
                        or f"Work item #{cnum}",
                        "at": at_raw if isinstance(at_raw, str) else "",
                        "project": c_city or p_city,
                    }
                    if ccat == "Removed":
                        entry["dropped"] = True
                    finished_children.append(entry)
                if finished_children or p_wi_id in children_by_parent:
                    desc_plain = re.sub(
                        r"^(goal|outcome)\s*:\s*",
                        r"**\1:** ",
                        plain_text(pfields.get("System.Description")),
                        count=1,
                        flags=re.IGNORECASE,
                    )
                    created = pfields.get("System.CreatedDate")
                    area_efforts.append(
                        {
                            "id": p_wi_id,
                            "project": p_city,
                            "title": clean_inline(pfields.get("System.Title"), 320)
                            or f"Work item #{pnum}",
                            "began": created if isinstance(created, str) else "",
                            "goal": inventory.purpose(desc_plain),
                            "finished": finished_children,
                        }
                    )

            result["tasks"].extend(area_tasks)
            result["efforts"].extend(area_efforts)
            result["azure"]["scopes"].append(scope)
            result["azure"]["ambiguous"].extend(area_ambiguous)
            result["azure"]["unassigned"].extend(area_unassigned)
            result["fetched"].extend(pids)
            if is_truncated:
                result["truncated"].extend(pids)

    return result


def completed_events(
    org: str,
    area_id: str,
    area_name: str,
    area_projects: list[tuple[Any, dict]],
    starts: Mapping[Any, dt.datetime],
    me: str,
    viewer: str,
    saved_cities: Mapping[str, str],
    watched_ids: Iterable[int] = (),
    pending_ids: Iterable[int] = (),
) -> tuple[list[dict[str, Any]], list[str], list[dict[str, Any]]]:
    """Completed work items in one Azure DevOps project since the earliest window.

    Queries the player's own completions with keyset pagination by work item ID
    so teammates' updates cannot crowd them out, and checks tracked/watched/pending
    work items directly. Returns ``(events, errors, unresolved)`` where:
    - ``unresolved`` retains multi-repository completions that have no city yet
      so advancing the watch cursor never drops them;
    - previously completed items whose ``ChangedDate`` falls inside the window
      and that carry linked PRs emit ``linkOnly`` events so PR deduplication can
      reconcile late PR links without treating old completions as newly earned.
    """
    try:
        categories, _, completed_states = state_categories(org, area_id)
    except Missing:
        # Azure Boards may be disabled on a Repos-only project.
        return [], [], []
    except Unavailable:
        raise
    except HostError as exc:
        return [], [str(exc)], []

    if not completed_states:
        return [], [], []

    min_start = min(starts.values())
    since_day = (min_start - dt.timedelta(days=1)).date().isoformat()
    state_clause = _in_clause(completed_states)
    watched_set = {num for num in watched_ids if type(num) is int and num > 0}
    pending_set = {num for num in pending_ids if type(num) is int and num > 0}
    ids: list[int] = []
    seen_ids: set[int] = set()
    last_id = 0
    errors: list[str] = []
    try:
        for page in range(COMPLETED_MAX_PAGES + 1):
            cursor_clause = f" AND [System.Id] > {last_id}" if last_id else ""
            wiql = (
                "SELECT [System.Id] FROM WorkItems "
                "WHERE [System.TeamProject] = @project "
                f"AND [System.ChangedDate] >= '{since_day}'"
                " AND ([System.AssignedTo] = @Me OR [Microsoft.VSTS.Common.ClosedBy] = @Me)"
                + state_clause
                + cursor_clause
                + " ORDER BY [System.Id] ASC"
            )
            page_ids, page_truncated = _wiql_ids(
                org, f"{area_id}/_apis/wit/wiql", wiql, limit=COMPLETED_PAGE
            )
            if not page_ids:
                break
            if page == COMPLETED_MAX_PAGES:
                errors.append(
                    "too many completed work items to read at once. Some may be missing."
                )
                break
            max_id = max(page_ids)
            if max_id <= last_id:
                errors.append(
                    "too many completed work items to read at once. Some may be missing."
                )
                break
            for num in page_ids:
                if num not in seen_ids:
                    seen_ids.add(num)
                    ids.append(num)
            last_id = max_id
            if not page_truncated:
                break
        items = _fetch_work_items(org, area_id, ids) if ids else {}
        extra_direct = [
            num
            for num in dict.fromkeys([*watched_ids, *pending_ids])
            if type(num) is int and num > 0 and num not in seen_ids
        ]
        if extra_direct:
            direct_items = _fetch_work_items(
                org, area_id, extra_direct, omit_missing=True
            )
            for num in extra_direct:
                if num in direct_items:
                    items[num] = direct_items[num]
                    ids.append(num)
    except Unavailable:
        raise
    except HostError as exc:
        return [], [str(exc)], []

    repo_by_project = {project["id"]: repo for repo, project in area_projects}
    events: list[dict[str, Any]] = []
    unresolved: list[dict[str, Any]] = []
    for num in ids:
        row = items.get(num)
        if not row or not isinstance(row.get("fields"), Mapping):
            continue
        fields = row["fields"]
        team_project = fields.get("System.TeamProject")
        if (
            isinstance(team_project, str)
            and team_project.strip()
            and area_name
            and team_project.strip().casefold() != area_name.strip().casefold()
        ):
            continue
        wi_type = clean_inline(fields.get("System.WorkItemType"), 80)
        state = clean_inline(fields.get("System.State"), 80)
        if classify_state(categories, wi_type, state) != "Completed":
            continue
        changed_at = _time(fields.get("System.ChangedDate"))
        closed_at = _time(fields.get("Microsoft.VSTS.Common.ClosedDate")) or changed_at
        if closed_at is None:
            continue
        rels = parse_relations(row.get("relations"))
        wi_id = work_item_id(org, num)
        personal = _identity_matches(
            fields.get("Microsoft.VSTS.Common.ClosedBy"), me, viewer
        ) or _identity_matches(fields.get("System.AssignedTo"), me, viewer)
        linked_prs = sorted({pr_num for _, pr_num in rels["pr_refs"] if pr_num > 0})
        title = clean_inline(fields.get("System.Title"), 320) or f"Work item #{num}"
        url = work_item_url(org, area_name, num)
        city, candidates = resolve_city(
            wi_id, rels["repo_ids"], area_projects, saved_cities
        )
        if not city or city not in repo_by_project:
            if len(candidates) <= 1:
                continue
            if closed_at >= min_start or num in pending_set:
                if personal or num in watched_set or num in pending_set:
                    unresolved.append(
                        {
                            "id": wi_id,
                            "org": org,
                            "areaId": area_id,
                            "areaName": area_name,
                            "number": num,
                            "ref": f"#{num}",
                            "source": "azure",
                            "title": title,
                            "url": url,
                            "at": _stamp(closed_at),
                            "personal": personal,
                            "candidates": candidates,
                            "completed": True,
                            "sourceState": state,
                            "stateCategory": "Completed",
                            "workItemType": wi_type,
                            **({"linkedPrs": linked_prs} if linked_prs else {}),
                        }
                    )
            elif changed_at is not None and changed_at >= min_start and linked_prs:
                # Preserve linkage-only semantics when an older completion gains
                # multi-repo PR links after its original completion window.
                unresolved.append(
                    {
                        "id": wi_id,
                        "org": org,
                        "areaId": area_id,
                        "areaName": area_name,
                        "number": num,
                        "ref": f"#{num}",
                        "source": "azure",
                        "title": title,
                        "url": url,
                        "at": _stamp(closed_at),
                        "personal": False,
                        "linkOnly": True,
                        "candidates": candidates,
                        "completed": True,
                        "sourceState": state,
                        "stateCategory": "Completed",
                        "workItemType": wi_type,
                        "linkedPrs": linked_prs,
                    }
                )
            continue
        repo = repo_by_project[city]
        if closed_at >= starts[repo] or num in pending_set:
            events.append(
                {
                    "kind": "workitem",
                    "project": city,
                    "repo": repo.key,
                    "number": num,
                    "title": title,
                    "url": url,
                    "at": _stamp(closed_at),
                    "personal": personal,
                    **({"linkedPrs": linked_prs} if linked_prs else {}),
                }
            )
        elif changed_at is not None and changed_at >= starts[repo] and linked_prs:
            events.append(
                {
                    "kind": "workitem",
                    "project": city,
                    "repo": repo.key,
                    "number": num,
                    "title": title,
                    "url": url,
                    "at": _stamp(closed_at),
                    "personal": False,
                    "linkOnly": True,
                    "linkedPrs": linked_prs,
                }
            )
    return events, errors, unresolved


__all__ = [
    "acceptance_checklist",
    "classify_state",
    "completed_events",
    "fetch",
    "html_to_lines",
    "parse_relations",
    "resolve_city",
    "scope_key",
    "state_categories",
    "work_item_id",
    "work_item_url",
]
