"""Find a checkout's roadmap and quote what it says about where the work goes.

This looks for the parts a roadmap needs. It can't tell whether the plan is a
good one, so it reports evidence and leaves the verdict to the player.
"""

from __future__ import annotations

import hashlib
import re
from pathlib import Path, PurePosixPath
from typing import Any, Iterable

if __package__:
    from .inventory import _HEADING_RE, _section_lines
else:
    from inventory import _HEADING_RE, _section_lines

# Git matches these, so ignored build output never counts as a roadmap.
PATHSPECS = (":(icase)*roadmap*", ":(icase,glob)readme.md")
_SUFFIXES = {".md", ".markdown", ".qmd", ".rmd"}
_MAX_BYTES = 256 * 1024
_MAX_QUOTE = 160
_MAX_LINKS = 200

_FENCE_RE = re.compile(r"^\s{0,3}(```|~~~)")
_ITEM_RE = re.compile(r"^\s*(?:[-*+]|\d+[.)])\s+")
_SENTENCE_RE = re.compile(r"(?<=[.!?])\s+(?=[A-Z\[*_`])")
_RULE_RE = re.compile(r"^[\s|:=_*-]*$")

# Each part is looked for in the headings first, then in the text. Text needs
# firmer wording, because a passing mention answers nothing.
_PARTS = {
    "goal": (
        r"\b(?:vision|mission|purpose|destination|direction|north star|audience"
        r"|outcomes?|(?<!non-)(?<!non )goals?|objectives?|why|who (?:it|this) is for"
        r"|where (?:we|this|it))\b",
        r"^\W*(?:(?:the|our|its) )?(?:goal|aim|purpose|vision|mission|destination"
        r"|objective)\b\W*(?:is\b|:)|\bso that (?:a|an|the|every|any|people|users?)\b",
    ),
    "next": (
        r"\b(?:now|next|milestones?|current|in progress|sequence|increments?"
        r"|(?:phase|stage|step|tier|priority) [01]|stages?|phases?|p[01]|q[1-4]"
        r"|v\d+(?:\.\d+)*|this (?:week|month|quarter|release)"
        r"|(?:critical|high) priority)\b",
        r"^\W*(?:the )?next (?:step|milestone|release|gate)\b|^\W*(?:now|next)\W*:",
    ),
    "proof": (
        r"\b(?:(?:exit|completion|success|release|acceptance) criteri(?:a|on)"
        r"|acceptance|done when|finish line|definition of done|how we(?:.ll| will) know)\b",
        r"\b(?:(?:exit|completion|success|release|acceptance) (?:criteri(?:a|on)|evidence|gate)"
        r"|(?:done|complete|finished|succeeds?) when|finish line"
        r"|we(?:.ll| will) know (?:it|this|that|we))\b",
    ),
    "later": (
        r"\b(?:later|future|someday|backlog|parked|deferred|long[- ]term|non[- ]goals?"
        r"|out of scope|not (?:doing|now|yet|taking|planned)|skip|won.t"
        r"|(?:phase|stage|tier|priority) [3-9]|p[2-9]|low priority)\b",
        r"\b(?:out of scope|non[- ]goals?|not planned|we (?:will not|won.t)"
        r"|deferred until|remains? roadmap work)\b|^\W*later\W*:",
    ),
}
_PARTS = {
    name: tuple(re.compile(pattern, re.IGNORECASE) for pattern in patterns)
    for name, patterns in _PARTS.items()
}


def choose(names: Iterable[str]) -> list[str]:
    """Order the files that could be the roadmap, best first."""

    ranked = []
    for name in names:
        path = PurePosixPath(name)
        stem = path.stem.lower()
        if (
            path.suffix.lower() not in _SUFFIXES
            or len(path.parts) > 3
            or any(part.startswith(".") for part in path.parts)
        ):
            continue
        if "roadmap" in stem:
            ranked.append((stem != "roadmap", len(path.parts), len(stem), name))
        elif stem == "readme" and len(path.parts) == 1:
            ranked.append((True, 9, 0, name))
    return [row[-1] for row in sorted(ranked)]


def _quote(line: str) -> str:
    text = re.sub(r"!?\[([^]]*)\]\([^)]*\)", r"\1", line)
    text = re.sub(r"<[^>]+>|[*_`~]+", "", text)
    # A table row reads as its cells.
    text = " · ".join(cell.strip() for cell in text.split("|") if cell.strip())
    text = re.sub(r"^\s*(?:#+|[-+>]|\d+[.)])\s+", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text if len(text) <= _MAX_QUOTE else text[: _MAX_QUOTE - 1].rstrip() + "…"


def _prose(text: str) -> list[str]:
    """Drop fenced code, whose comments can look like headings."""

    lines, fenced = [], False
    for line in text.splitlines():
        if _FENCE_RE.match(line):
            fenced = not fenced
        elif not fenced:
            lines.append(line)
    return lines


def _sentences(lines: list[str]) -> list[str]:
    """Rejoin wrapped lines, so a quote is a whole thought. Rows stand alone."""

    blocks: list[str] = []
    fresh = True
    for line in lines:
        if not line.strip() or _HEADING_RE.match(line) or _RULE_RE.match(line):
            fresh = True
        elif fresh or _ITEM_RE.match(line) or line.lstrip().startswith("|"):
            blocks.append(line.strip())
            fresh = line.lstrip().startswith("|")
        else:
            blocks[-1] += " " + line.strip()
    return [part for block in blocks for part in _SENTENCE_RE.split(block)]


def _spoken(lines: list[str]) -> list[str]:
    """Sentences only. A table's first row is its column names."""

    return _sentences([line for line in lines if not line.lstrip().startswith("|")])


def _sections(lines: list[str]) -> list[tuple[str, list[str]]]:
    """Pair each heading with the lines directly under it."""

    sections: list[tuple[str, list[str]]] = []
    for line in lines:
        match = _HEADING_RE.match(line)
        if match:
            sections.append((match.group("text"), []))
        elif sections:
            sections[-1][1].append(line)
    return sections


def _links(text: str) -> list[str]:
    """Issues and ticket folders the roadmap points to.

    A bare "#4" is left out. In a file it often means a row or another repository.
    """

    issues = re.findall(
        r"github\.com/([\w.-]+/[\w.-]+)/issues/(\d+)", text, re.IGNORECASE
    )
    tickets = re.findall(r"\.scratch/[\w.-]+(?:/issues/[\w.-]+\.md)?", text)
    found = [f"{repo.lower()}#{number}" for repo, number in issues]
    return list(dict.fromkeys(found + [t.rstrip(".") for t in tickets]))[:_MAX_LINKS]


def read(text: str, titled: bool = True) -> dict[str, Any]:
    """Quote the line that answers each part, or nothing."""

    lines = _prose(text)
    sections = _sections(lines)
    headings = [heading for heading, _ in sections if "~~" not in heading]
    # The title names the document. It doesn't answer anything.
    answering = sections[1:] if titled else sections
    body = _sentences(lines)
    parts = {}
    for name, (heading, firm) in _PARTS.items():
        # A heading alone is a label. Quote the first thing said under it too.
        line = next(
            (
                " · ".join(map(_quote, [title, *_spoken(under)[:1]]))
                for title, under in answering
                if "~~" not in title and heading.search(title)
            ),
            None,
        ) or next((b for b in body if firm.search(b)), None)
        if line:
            parts[name] = _quote(line)
    outline = "\n".join(_quote(h).casefold() for h in headings) or text
    return {
        "parts": parts,
        "links": _links(text),
        # A verdict holds while the headings do. Ticking off an item keeps it.
        "outline": hashlib.sha256(outline.encode()).hexdigest()[:12],
    }


def find(root: Path, names: Iterable[str]) -> dict[str, Any] | None:
    """Read the checkout's roadmap, or the section of its README that holds one."""

    for name in choose(names):
        path = root / name
        try:
            if path.is_symlink() or not path.is_file():
                continue
            with path.open("r", encoding="utf-8", errors="replace") as stream:
                text = stream.read(_MAX_BYTES)
        except OSError:
            continue
        section = ""
        if "roadmap" not in PurePosixPath(name).stem.lower():
            section = "Roadmap"
            text = "\n".join(_section_lines("\n".join(_prose(text)), ("roadmap",)))
        if text.strip():
            return {"path": name, "section": section, **read(text, titled=not section)}
    return None
