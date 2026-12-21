import json
import subprocess
import unittest
from unittest.mock import patch

from meridian.github_tickets import fetch


PROJECTS = [{"id": "parallax", "repo": "JamesHWade/parallax"}]
TASKS = [
    {
        "id": "local:parallax/first-investigation/02",
        "project": "parallax",
        "title": "Start an investigation from an area and reopen it by ID",
        "source": "local",
        "ref": ".scratch/first-investigation/issues/02-start-and-reopen.md",
    }
]
EVENT = {
    "kind": "pr",
    "project": "parallax",
    "repo": "JamesHWade/parallax",
    "number": 7,
    "url": "https://github.com/JamesHWade/parallax/pull/7",
    "at": "2026-12-19T12:00:00Z",
    "personal": True,
}


def completed(payload, *, returncode=0):
    return subprocess.CompletedProcess(
        ["gh"], returncode, stdout=json.dumps(payload), stderr=""
    )


class GitHubTicketsTests(unittest.TestCase):
    def test_batches_changed_files_then_reads_only_matching_ticket(self):
        calls = []
        ticket = """# 02. Start an investigation from an area and reopen it by ID

**Status:** ready-for-agent

## Acceptance criteria

- [x] Start and reopen by ID.
- [ ] Keep the denied reader example.
"""

        def run(query, variables):
            calls.append((query, variables))
            if "pullRequest(number:" in query:
                return completed(
                    {
                        "data": {
                            "pr0": {
                                "pullRequest": {
                                    "mergedAt": "2026-12-19T12:00:00Z",
                                    "files": {
                                        "nodes": [
                                            {
                                                "path": ".scratch/first-investigation/issues/02-start-and-reopen.md"
                                            },
                                            {"path": "src/parallax/worker.py"},
                                        ],
                                        "pageInfo": {
                                            "hasNextPage": False,
                                            "endCursor": None,
                                        },
                                    },
                                }
                            }
                        }
                    }
                )
            return completed({"data": {"file0": {"object": {"text": ticket}}}})

        with patch("meridian.github_tickets._run_gh", side_effect=run):
            snapshots, errors = fetch(PROJECTS, TASKS, [EVENT])

        self.assertEqual(errors, [])
        self.assertEqual(
            snapshots,
            [
                {
                    "id": TASKS[0]["id"],
                    "project": "parallax",
                    "repo": "JamesHWade/parallax",
                    "ref": TASKS[0]["ref"],
                    "pr": 7,
                    "at": "2026-12-19T12:00:00Z",
                    "checklist": [
                        {"text": "Start and reopen by ID.", "done": True},
                        {"text": "Keep the denied reader example.", "done": False},
                    ],
                    "done": False,
                }
            ],
        )
        self.assertEqual(len(calls), 2)
        changed_query, changed_variables = calls[0]
        object_query, object_variables = calls[1]
        for query in (changed_query, object_query):
            self.assertEqual(query.count("{"), query.count("}"))
        self.assertIn("pullRequest(number:", changed_query)
        self.assertIn("files(first: 100)", changed_query)
        self.assertEqual(changed_variables["number0"], 7)
        self.assertIn("object(expression:", object_query)
        self.assertEqual(
            object_variables["expression0"],
            "HEAD:.scratch/first-investigation/issues/02-start-and-reopen.md",
        )
        self.assertNotIn(ticket, object_query)
        self.assertNotIn(ticket, json.dumps(object_variables))

    def test_uses_latest_pr_and_paginates_changed_files(self):
        calls = []
        ticket = """# 02. Start an investigation from an area and reopen it by ID
**Status:** done
## Acceptance criteria
- [x] Finished.
"""
        events = [EVENT, {**EVENT, "number": 9, "at": "2026-12-20T12:00:00Z"}]

        def run(query, variables):
            calls.append((query, variables))
            if "pullRequest(number:" in query:
                number = variables.get("number0")
                if number == 7:
                    return completed(
                        {
                            "data": {
                                "pr0": {
                                    "pullRequest": {
                                        "mergedAt": "2026-12-19T12:00:00Z",
                                        "files": {
                                            "nodes": [],
                                            "pageInfo": {
                                                "hasNextPage": True,
                                                "endCursor": "cursor-7",
                                            },
                                        },
                                    }
                                },
                                "pr1": {
                                    "pullRequest": {
                                        "mergedAt": "2026-12-20T12:00:00Z",
                                        "files": {
                                            "nodes": [{"path": TASKS[0]["ref"]}],
                                            "pageInfo": {"hasNextPage": False},
                                        },
                                    }
                                },
                            }
                        }
                    )
                return completed(
                    {
                        "data": {
                            "pr0": {
                                "pullRequest": {
                                    "mergedAt": "2026-12-19T12:00:00Z",
                                    "files": {
                                        "nodes": [{"path": TASKS[0]["ref"]}],
                                        "pageInfo": {"hasNextPage": False},
                                    },
                                }
                            }
                        }
                    }
                )
            return completed({"data": {"file0": {"object": {"text": ticket}}}})

        # A separate second PR request is not guaranteed to preserve alias order;
        # use a fixture keyed by the requested number/cursor instead.
        def run_with_pagination(query, variables):
            if "pullRequest(number:" not in query:
                calls.append((query, variables))
                return completed({"data": {"file0": {"object": {"text": ticket}}}})
            if variables.get("cursor0") == "cursor-7":
                calls.append((query, variables))
                return completed(
                    {
                        "data": {
                            "pr0": {
                                "pullRequest": {
                                    "mergedAt": "2026-12-19T12:00:00Z",
                                    "files": {
                                        "nodes": [{"path": "unrelated.md"}],
                                        "pageInfo": {"hasNextPage": False},
                                    },
                                }
                            }
                        }
                    }
                )
            return run(query, variables)

        with patch("meridian.github_tickets._run_gh", side_effect=run_with_pagination):
            snapshots, errors = fetch(PROJECTS, TASKS, events)

        self.assertEqual(errors, [])
        self.assertEqual(snapshots[0]["pr"], 9)
        self.assertEqual(len(calls), 3)
        self.assertEqual(calls[1][1]["cursor0"], "cursor-7")

    def test_rejects_unchecked_mismatch_wontfix_and_nonpersonal_events(self):
        ticket = """# 02. Start an investigation from an area and reopen it by ID
**Status:** wontfix
## Acceptance criteria
- [x] This cannot receive credit.
"""
        calls = []

        def run(query, variables):
            calls.append((query, variables))
            if "pullRequest(number:" in query:
                return completed(
                    {
                        "data": {
                            "pr0": {
                                "pullRequest": {
                                    "mergedAt": EVENT["at"],
                                    "files": {
                                        "nodes": [{"path": TASKS[0]["ref"]}],
                                        "pageInfo": {"hasNextPage": False},
                                    },
                                }
                            }
                        }
                    }
                )
            return completed({"data": {"file0": {"object": {"text": ticket}}}})

        with patch("meridian.github_tickets._run_gh", side_effect=run):
            snapshots, errors = fetch(
                PROJECTS,
                TASKS,
                [EVENT, {**EVENT, "number": 8, "personal": False}],
            )

        self.assertEqual(snapshots, [])
        self.assertEqual(errors, [])
        self.assertEqual(len(calls), 2)

    def test_title_mismatch_is_a_conservative_skip_without_an_error(self):
        ticket = """# A different ticket title
**Status:** done
## Acceptance criteria
- [x] A checked item with the wrong stable identity.
"""

        def run(query, variables):
            if "pullRequest(number:" in query:
                return completed(
                    {
                        "data": {
                            "pr0": {
                                "pullRequest": {
                                    "mergedAt": EVENT["at"],
                                    "files": {
                                        "nodes": [{"path": TASKS[0]["ref"]}],
                                        "pageInfo": {"hasNextPage": False},
                                    },
                                }
                            }
                        }
                    }
                )
            return completed({"data": {"file0": {"object": {"text": ticket}}}})

        with patch("meridian.github_tickets._run_gh", side_effect=run):
            snapshots, errors = fetch(PROJECTS, TASKS, [EVENT])

        self.assertEqual(snapshots, [])
        self.assertEqual(errors, [])

    def test_does_not_query_github_without_local_tasks(self):
        with patch("meridian.github_tickets._run_gh") as run:
            snapshots, errors = fetch(PROJECTS, [], [EVENT])

        self.assertEqual((snapshots, errors), ([], []))
        run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
