import json
import subprocess
import unittest
from unittest.mock import patch

from meridian.github_issues import fetch


def completed(payload, *, returncode=0, stderr=""):
    return subprocess.CompletedProcess(
        ["gh"], returncode, stdout=json.dumps(payload), stderr=stderr
    )


class GitHubIssuesTests(unittest.TestCase):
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
                                "url": "https://github.com/JamesHWade/deputy/issues/42",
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
            "meridian.github_issues.subprocess.run", return_value=completed(fixture)
        ) as run:
            result = fetch([{"id": "deputy", "repo": "JamesHWade/deputy"}])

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
            request["variables"], {"owner0": "JamesHWade", "name0": "deputy"}
        )

        (task,) = result["tasks"]
        self.assertEqual(task["id"], "gh:JamesHWade/deputy#42")
        self.assertEqual(task["project"], "deputy")
        self.assertEqual(task["role"], "ready-for-agent")
        self.assertEqual(task["status"], "blocked")
        self.assertLessEqual(len(task["notes"]), 281)
        self.assertTrue(task["notes"].endswith("…"))
        self.assertEqual(result["fetched"], ["deputy"])
        self.assertEqual(result["truncated"], ["deputy"])
        self.assertEqual(result["errors"], {})

    def test_invalid_repositories_are_reported_without_running_gh(self):
        with patch("meridian.github_issues.subprocess.run") as run:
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
            "meridian.github_issues.subprocess.run",
            return_value=completed(fixture, returncode=1),
        ):
            result = fetch(
                [
                    {"id": "missing", "repo": "JamesHWade/missing"},
                    {"id": "deputy", "repo": "JamesHWade/deputy"},
                ]
            )

        self.assertEqual(result["fetched"], ["deputy"])
        self.assertEqual(
            result["errors"], {"missing": "Could not resolve to a Repository"}
        )
        self.assertEqual(result["tasks"], [])

    def test_timeout_is_a_project_error(self):
        with patch(
            "meridian.github_issues.subprocess.run",
            side_effect=subprocess.TimeoutExpired("gh", 20),
        ):
            result = fetch([{"id": "deputy", "repo": "JamesHWade/deputy"}])

        self.assertEqual(result["errors"], {"deputy": "GitHub CLI request timed out"})
        self.assertEqual(result["fetched"], [])


if __name__ == "__main__":
    unittest.main()
