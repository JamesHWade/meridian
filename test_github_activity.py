import json
import subprocess
import unittest
from unittest.mock import patch

from github_activity import fetch


def completed(payload, *, returncode=0, stderr=""):
    return subprocess.CompletedProcess(
        ["gh"], returncode, stdout=json.dumps(payload), stderr=stderr
    )


class GitHubActivityTests(unittest.TestCase):
    def test_fetch_filters_prs_and_verifies_issue_closers(self):
        fixture = {
            "data": {
                "viewer": {"login": "Someone"},
                "pr0": {
                    "nodes": [
                        {
                            "number": 1,
                            "title": "authored",
                            "url": "https://github.com/Owner/Repo/pull/1",
                            "isDraft": False,
                            "mergedAt": "2026-12-20T01:00:00Z",
                            "author": {"login": "Someone"},
                            "mergedBy": {"login": "other"},
                            "repository": {"nameWithOwner": "Owner/Repo"},
                        },
                        {
                            "number": 2,
                            "title": "unrelated",
                            "isDraft": False,
                            "mergedAt": "2026-12-20T02:00:00Z",
                            "author": {"login": "other"},
                            "mergedBy": {"login": "other"},
                            "repository": {"nameWithOwner": "Owner/Repo"},
                        },
                        {
                            "number": 3,
                            "title": "draft",
                            "isDraft": True,
                            "mergedAt": "2026-12-20T03:00:00Z",
                            "author": {"login": "Someone"},
                            "mergedBy": {"login": "other"},
                            "repository": {"nameWithOwner": "Owner/Repo"},
                        },
                    ],
                    "pageInfo": {"hasNextPage": False},
                },
                "issue0": {
                    "nodes": [
                        {
                            "number": 4,
                            "title": "closed by viewer",
                            "url": "https://github.com/Owner/Repo/issues/4",
                            "closedAt": "2026-12-20T04:00:00Z",
                            "repository": {"nameWithOwner": "Owner/Repo"},
                            "timelineItems": {
                                "nodes": [
                                    {
                                        "createdAt": "2026-12-20T04:00:00Z",
                                        "actor": {"login": "Someone"},
                                    }
                                ]
                            },
                        },
                        {
                            "number": 5,
                            "title": "closed by someone else",
                            "closedAt": "2026-12-20T05:00:00Z",
                            "repository": {"nameWithOwner": "Owner/Repo"},
                            "timelineItems": {
                                "nodes": [
                                    {
                                        "createdAt": "2026-12-20T05:00:00Z",
                                        "actor": {"login": "other"},
                                    }
                                ]
                            },
                        },
                    ],
                    "pageInfo": {"hasNextPage": False},
                },
            }
        }
        with patch(
            "github_activity._run_gh",
            return_value=completed(fixture),
        ) as run:
            result = fetch(
                [{"id": "project", "repo": "Owner/Repo"}],
                "2026-12-20T00:00:00Z",
            )

        self.assertEqual(result["viewer"], "Someone")
        self.assertEqual(
            [
                (event["kind"], event["number"], event["personal"])
                for event in result["events"]
            ],
            [("issue", 5, False), ("issue", 4, True), ("pr", 1, True)],
        )
        self.assertTrue(
            all(event["repo"] == "Owner/Repo" for event in result["events"])
        )
        self.assertEqual(
            [
                (event["kind"], event["number"], event["personal"])
                for event in result["teammates"]
            ],
            [("pr", 2, False)],
        )
        for mate in result["teammates"]:
            self.assertNotIn("author", mate)
            self.assertNotIn("mergedBy", mate)
        self.assertEqual(result["errors"], [])
        request = run.call_args.args
        self.assertIn("Owner/Repo", request[1]["q_pr0"])
        self.assertIn("merged:>=2026-12-20T00:00:00Z", request[1]["q_pr0"])

    def test_partial_response_keeps_events_and_reports_failure(self):
        fixture = {
            "data": {
                "viewer": {"login": "Someone"},
                "pr0": {
                    "nodes": [],
                    "pageInfo": {"hasNextPage": False},
                },
                "issue0": {
                    "nodes": [],
                    "pageInfo": {"hasNextPage": False},
                },
            }
        }
        with patch(
            "github_activity._run_gh",
            return_value=completed(fixture, returncode=1, stderr="rate limited"),
        ):
            result = fetch(
                [{"id": "project", "repo": "Owner/Repo"}],
                "2026-12-20T00:00:00Z",
            )

        self.assertEqual(result["events"], [])
        self.assertTrue(any("partial results" in error for error in result["errors"]))

    def test_invalid_repo_does_not_call_github(self):
        with patch("github_activity._run_gh") as run:
            result = fetch(
                [{"id": "bad", "repo": "https://github.com/Owner/Repo"}],
                "2026-12-20T00:00:00Z",
            )
        run.assert_not_called()
        self.assertEqual(result["events"], [])
        self.assertTrue(
            any("invalid repository" in error for error in result["errors"])
        )


if __name__ == "__main__":
    unittest.main()


def test_latest_close_by_linked_pr_and_subsequent_pages():
    stamp = "2026-12-20T01:15:00Z"
    info = {"hasNextPage": False}
    actor = {"login": "me"}
    merged = {"mergedAt": stamp, "mergedBy": actor}
    node = {
        "number": 9,
        "closedAt": stamp,
        "title": "Task",
        "repository": {"nameWithOwner": "A/B"},
        "timelineItems": {"nodes": [{"closer": merged}]},
    }
    first = {
        "data": {
            "viewer": actor,
            "pr0": {"pageInfo": info, "nodes": []},
            "issue0": {
                "pageInfo": {"hasNextPage": True, "endCursor": "next"},
                "nodes": [node],
            },
        }
    }
    second = {
        "data": {
            "viewer": actor,
            "issue0": {
                "pageInfo": info,
                "nodes": [
                    node,
                    {
                        **node,
                        "number": 8,
                        "repository": {"nameWithOwner": "other/repo"},
                    },
                ],
            },
        }
    }
    with patch(
        "github_activity._run_gh",
        side_effect=[completed(first), completed(second)],
    ) as run:
        result = fetch(
            [{"id": "test", "repo": "a/b"}, {"id": "other", "repo": "c/d"}], stamp
        )
    assert not result["errors"]
    assert len(result["events"]) == 1 and result["events"][0]["personal"]
    assert run.call_args.args[1]["c_issue0"] == "next"
    assert "repo:a/b repo:c/d" in run.call_args.args[1]["q_issue0"]
