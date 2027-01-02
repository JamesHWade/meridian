import json
import subprocess
import unittest
from unittest.mock import patch

from github_issues import fetch
from inventory import finish_line


def completed(payload, *, returncode=0, stderr=""):
    return subprocess.CompletedProcess(
        ["gh"], returncode, stdout=json.dumps(payload), stderr=stderr
    )


class GitHubIssuesTests(unittest.TestCase):
    def test_only_open_closing_links_hold_builds_including_other_repositories(self):
        def links(*states):
            return {
                "nodes": [
                    {
                        "number": n,
                        "state": state,
                        "repository": {"nameWithOwner": "team/web"},
                    }
                    for n, state in enumerate(states, 10)
                ]
            }

        nodes = [
            {"number": 1, "subIssuesSummary": {"total": 51, "completed": 50}},
            {
                "number": 2,
                "closedByPullRequestsReferences": links("CLOSED", "OPEN", "OPEN"),
            },
            {"number": 3, "closedByPullRequestsReferences": links("MERGED", "CLOSED")},
            {
                "number": 4,
                "body": "See PR #10",
                "subIssuesSummary": {"total": 1, "completed": 1},
            },
        ]
        fixture = {"data": {"repo0": {"issues": {"nodes": nodes}}}}
        with patch(
            "github_issues.subprocess.run", return_value=completed(fixture)
        ) as run:
            result = fetch([{"id": "app", "repo": "team/app"}])
        query = json.loads(run.call_args.kwargs["input"])["query"]
        self.assertIn("closedByPullRequestsReferences", query)
        self.assertIn("subIssuesSummary", query)
        parent, covered, closed, mention = result["tasks"]
        self.assertTrue(parent["hasOpenChildren"])
        self.assertFalse(mention.get("hasOpenChildren"))
        self.assertEqual(
            covered["openPulls"],
            [
                {"repo": "team/web", "number": 11},
                {"repo": "team/web", "number": 12},
            ],
        )
        self.assertEqual(covered["status"], "todo")
        self.assertFalse(closed.get("openPulls"))
        self.assertFalse(mention.get("openPulls"))

    def test_finish_lines_survive_import_as_boxes_bullets_or_a_sentence(self):
        read = lambda body: [  # noqa: E731
            (check["text"], check["done"]) for check in finish_line(body)
        ]
        self.assertEqual(
            read("Intro\n\n## Acceptance\n- [ ] One\n- [x] Two\n\n## Later\n- [ ] No"),
            [("One", False), ("Two", True)],
        )
        self.assertEqual(
            read("- context\n## Done when\n- Tests pass\n  on CI\n1. Docs match\n"),
            [("Tests pass on CI", False), ("Docs match", False)],
        )
        self.assertEqual(
            read("## Definition of done\nThe export\nopens in Excel."),
            [("The export opens in Excel.", False)],
        )
        self.assertEqual(
            read("Steps\n- [ ] Parse\n- [ ] Write"),
            [("Parse", False), ("Write", False)],
        )
        self.assertEqual(read("Just a description.\n- a bullet"), [])
        self.assertEqual(read(None), [])
        long = finish_line(
            "## Checklist\n" + "- [ ] " + "x" * 900 + "\n" + "- [ ] y\n" * 40
        )
        self.assertEqual((len(long), len(long[0]["text"])), (20, 400))

    def test_fetch_uses_one_read_only_graphql_request_and_maps_issue_tasks(self):
        long_body = "A useful description. " * 30
        fixture = {
            "data": {
                "repo0": {
                    "issues": {
                        "nodes": [
                            {
                                "number": 99,
                                "title": "Pull request masquerading as an issue",
                                "body": "ignored",
                                "isPullRequest": True,
                            },
                            {
                                "number": 98,
                                "title": "Closed issue",
                                "body": "ignored",
                                "state": "CLOSED",
                            },
                            {
                                "number": 42,
                                "title": "Add the adapter",
                                "body": long_body,
                                "url": "https://github.com/Someone/foxglove/issues/42",
                                "labels": {
                                    "nodes": [
                                        {"name": "bug"},
                                        {"name": "ready-for-agent"},
                                        {"name": "blocked"},
                                    ]
                                },
                            },
                        ],
                        "pageInfo": {"hasNextPage": True},
                    }
                }
            }
        }
        with patch(
            "github_issues.subprocess.run", return_value=completed(fixture)
        ) as run:
            result = fetch([{"id": "foxglove", "repo": "Someone/foxglove"}])

        run.assert_called_once()
        command = run.call_args.args[0]
        options = run.call_args.kwargs
        self.assertEqual(
            command, ["gh", "api", "graphql", "--method", "POST", "--input", "-"]
        )
        self.assertFalse(options["shell"])
        self.assertEqual(options["timeout"], 20)
        self.assertEqual(options["env"]["GH_PROMPT_DISABLED"], "1")
        request = json.loads(options["input"])
        self.assertIn("issues(first: 100, states: OPEN", request["query"])
        self.assertEqual(
            request["variables"], {"owner0": "Someone", "name0": "foxglove"}
        )

        (task,) = result["tasks"]
        self.assertEqual(task["id"], "gh:Someone/foxglove#42")
        self.assertEqual(task["project"], "foxglove")
        self.assertEqual(task["role"], "ready-for-agent")
        self.assertEqual(task["status"], "blocked")
        self.assertLessEqual(len(task["notes"]), 281)
        self.assertTrue(task["notes"].endswith("…"))
        self.assertEqual(result["fetched"], ["foxglove"])
        self.assertEqual(result["truncated"], ["foxglove"])
        self.assertEqual(result["errors"], {})

    def test_issues_say_what_they_belong_to_wait_for_and_have_finished(self):
        here = {"nameWithOwner": "Me/App"}
        there = {"nameWithOwner": "Me/Service"}
        issue = lambda number, **more: {  # noqa: E731
            "number": number,
            "title": f"Issue {number}",
            "body": "",
            "labels": {"nodes": []},
            **more,
        }
        nodes = [
            issue(
                1,
                body="## Goal\nReaders trust it.",
                createdAt="2026-11-01T00:00:00Z",
                subIssues={
                    "nodes": [
                        {"number": 2, "title": "Two", "state": "OPEN"},
                        {
                            "number": 3,
                            "title": "Three",
                            "state": "CLOSED",
                            "stateReason": "COMPLETED",
                            "closedAt": "2026-11-05T00:00:00Z",
                            "repository": there,
                        },
                        {
                            "number": 4,
                            "title": "Four",
                            "state": "CLOSED",
                            "stateReason": "NOT_PLANNED",
                            "closedAt": "2026-11-06T00:00:00Z",
                            "repository": here,
                        },
                        None,
                    ]
                },
            ),
            issue(
                2,
                parent={"number": 1, "repository": here},
                blockedBy={
                    "nodes": [
                        {"number": 7, "state": "OPEN", "repository": there},
                        {"number": 8, "state": "CLOSED", "repository": here},
                    ]
                },
            ),
            issue(5, body="Part of Me/Service#9.\n\nWords."),
            issue(6, body="This is not part of #1 at all."),
            issue(10, labels={"nodes": [{"name": "blocked"}]}, parent="odd"),
        ]
        fixture = {"data": {"repo0": {"issues": {"nodes": nodes, "pageInfo": {}}}}}
        with patch("github_issues.subprocess.run", return_value=completed(fixture)):
            result = fetch([{"id": "app", "repo": "me/app"}])

        tasks = {task["ref"]: task for task in result["tasks"]}
        self.assertEqual(
            {ref: task["parent"] for ref, task in tasks.items()},
            {
                "#1": "",
                "#2": "gh:me/app#1",
                "#5": "gh:me/service#9",
                "#6": "",
                "#10": "",
            },
        )
        self.assertEqual(tasks["#2"]["blockedBy"], ["gh:me/service#7"])
        # An open blocker lifts by itself. A label waits for the player.
        self.assertEqual(
            [(tasks[ref]["status"], tasks[ref]["sourceBlocked"]) for ref in tasks],
            [
                ("todo", False),
                ("blocked", False),
                ("todo", False),
                ("todo", False),
                ("blocked", True),
            ],
        )
        self.assertEqual(
            result["efforts"],
            [
                {
                    "id": "gh:me/app#1",
                    "project": "app",
                    "began": "2026-11-01T00:00:00Z",
                    "goal": "Readers trust it.",
                    "finished": [
                        {
                            "id": "gh:me/service#3",
                            "title": "Three",
                            "at": "2026-11-05T00:00:00Z",
                        },
                        {
                            "id": "gh:me/app#4",
                            "title": "Four",
                            "at": "2026-11-06T00:00:00Z",
                            "dropped": True,
                        },
                    ],
                }
            ],
        )

    def test_invalid_repositories_are_reported_without_running_gh(self):
        with patch("github_issues.subprocess.run") as run:
            result = fetch(
                [
                    {"id": "bad-url", "repo": "https://github.com/owner/repo"},
                    {"id": "bad-path", "repo": "owner/repo/issues"},
                ]
            )

        run.assert_not_called()
        self.assertEqual(result["tasks"], [])
        self.assertEqual(result["fetched"], [])
        self.assertEqual(
            result["errors"],
            {
                "bad-url": "invalid repository; expected owner/name",
                "bad-path": "invalid repository; expected owner/name",
            },
        )

    def test_repository_errors_do_not_hide_a_successful_repository(self):
        fixture = {
            "data": {
                "repo0": None,
                "repo1": {"issues": {"nodes": [], "pageInfo": {"hasNextPage": False}}},
            },
            "errors": [
                {"message": "Could not resolve to a Repository", "path": ["repo0"]}
            ],
        }
        with patch(
            "github_issues.subprocess.run",
            return_value=completed(fixture, returncode=1),
        ):
            result = fetch(
                [
                    {"id": "missing", "repo": "Someone/missing"},
                    {"id": "foxglove", "repo": "Someone/foxglove"},
                ]
            )

        self.assertEqual(result["fetched"], ["foxglove"])
        self.assertEqual(
            result["errors"], {"missing": "Could not resolve to a Repository"}
        )
        self.assertEqual(result["tasks"], [])

    def test_timeout_is_a_project_error(self):
        with patch(
            "github_issues.subprocess.run",
            side_effect=subprocess.TimeoutExpired("gh", 20),
        ):
            result = fetch([{"id": "foxglove", "repo": "Someone/foxglove"}])

        self.assertEqual(result["errors"], {"foxglove": "GitHub CLI request timed out"})
        self.assertEqual(result["fetched"], [])


if __name__ == "__main__":
    unittest.main()
