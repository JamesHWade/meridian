from __future__ import annotations

import http.client
import json
import os
import subprocess
import threading
import time
from datetime import datetime, timezone
from pathlib import Path

import pytest

import lockfiles
import github_signals
import signals
from server import MeridianRequestHandler, MeridianServer


def test_lockfiles_detects_manifests_parses_locks_and_detects_drift(tmp_path: Path) -> None:
    (tmp_path / "DESCRIPTION").write_text(
        "Package: tidepool\nVersion: 0.4.0\nTitle: Example\n", encoding="utf-8"
    )
    (tmp_path / "pyproject.toml").write_text(
        '[project]\nname = "tidepool-py"\nversion = "1.2.0"\n', encoding="utf-8"
    )
    (tmp_path / "package.json").write_text(
        json.dumps({"name": "private-web", "version": "0.1.0", "private": True}),
        encoding="utf-8",
    )
    (tmp_path / "uv.lock").write_text(
        '[[package]]\nname = "local-pkg"\nversion = "0.1.0"\nsource = { virtual = "." }\n\n'
        '[[package]]\nname = "urllib3"\nversion = "2.2.0"\nsource = { registry = "https://pypi.org/simple" }\n',
        encoding="utf-8",
    )
    (tmp_path / "renv.lock").write_text(
        json.dumps(
            {
                "Packages": {
                    "rlang": {
                        "Package": "rlang",
                        "Version": "1.1.3",
                        "Source": "Repository",
                        "Repository": "CRAN",
                    }
                }
            }
        ),
        encoding="utf-8",
    )

    pkgs = lockfiles.detect_packages(tmp_path)
    assert [(p["ecosystem"], p["name"], p["private"]) for p in pkgs] == [
        ("CRAN", "tidepool", False),
        ("PyPI", "tidepool-py", False),
        ("npm", "private-web", True),
    ]

    locked = lockfiles.read_lockfiles(tmp_path)
    assert locked["files"] == ["uv.lock", "renv.lock"]
    assert locked["fingerprint"]
    assert [(d["ecosystem"], d["name"], d["version"]) for d in locked["dependencies"]] == [
        ("PyPI", "urllib3", "2.2.0"),
        ("CRAN", "rlang", "1.1.3"),
    ]

    now = time.time()
    os.utime(tmp_path / "uv.lock", (now - 3 * 86400, now - 3 * 86400))
    os.utime(tmp_path / "pyproject.toml", (now, now))
    assert lockfiles.lockfile_drift(tmp_path) == ["pyproject.toml newer than uv.lock"]


def test_detect_blog_posts_reads_quarto_and_skips_drafts(tmp_path: Path) -> None:
    (tmp_path / "_quarto.yml").write_text("project:\n  type: website\n", encoding="utf-8")
    published = tmp_path / "posts" / "meridian-launch"
    published.mkdir(parents=True)
    (published / "index.qmd").write_text(
        '---\ntitle: "Building Meridian"\ndate: "2026-04-01"\n---\nHello.\n',
        encoding="utf-8",
    )
    draft = tmp_path / "posts" / "wip"
    draft.mkdir(parents=True)
    (draft / "index.qmd").write_text(
        '---\ntitle: "Secret Draft"\ndraft: true\n---\n', encoding="utf-8"
    )
    posts = lockfiles.detect_blog_posts(tmp_path)
    assert len(posts) == 1
    assert posts[0]["title"] == "Building Meridian"
    assert posts[0]["date"] == "2026-04-01"
    assert posts[0]["path"] == "posts/meridian-launch/index.qmd"


def test_fetch_github_signals_parses_security_ci_prs_issues_and_community() -> None:
    now = 1_790_000_000
    payload = {
        "data": {
            "viewer": {"login": "alice"},
            "r0": {
                "isPrivate": False,
                "isArchived": False,
                "url": "https://github.com/alice/alpha",
                "stargazerCount": 142,
                "forkCount": 19,
                "watchers": {"totalCount": 8},
                "defaultBranchRef": {
                    "name": "main",
                    "target": {"statusCheckRollup": {"state": "FAILURE"}},
                },
                "vulnerabilityAlerts": {
                    "totalCount": 1,
                    "nodes": [
                        {
                            "id": "VA_1",
                            "createdAt": "2026-09-01T00:00:00Z",
                            "vulnerableManifestPath": "uv.lock",
                            "securityVulnerability": {
                                "severity": "CRITICAL",
                                "package": {"ecosystem": "PIP", "name": "urllib3"},
                                "firstPatchedVersion": {"identifier": "2.2.3"},
                            },
                            "securityAdvisory": {
                                "ghsaId": "GHSA-1111",
                                "summary": "Proxy leak",
                                "permalink": "https://github.com/advisories/GHSA-1111",
                                "identifiers": [{"type": "CVE", "value": "CVE-2026-9999"}],
                            },
                        }
                    ],
                },
                "openPrs": {
                    "totalCount": 1,
                    "nodes": [
                        {
                            "number": 12,
                            "title": "Fix parser",
                            "url": "https://github.com/alice/alpha/pull/12",
                            "updatedAt": "2026-01-01T00:00:00Z",
                            "mergeable": "CONFLICTING",
                            "isDraft": False,
                            "author": {"login": "bob"},
                        }
                    ],
                },
                "mergedPrs": {
                    "nodes": [
                        {"author": {"login": "alice"}},
                        {"author": {"login": "carol"}},
                        {"author": {"login": "dependabot[bot]"}},
                    ]
                },
                "openIssues": {
                    "totalCount": 1,
                    "nodes": [
                        {
                            "number": 7,
                            "title": "Crash on empty file",
                            "url": "https://github.com/alice/alpha/issues/7",
                            "createdAt": "2026-01-01T00:00:00Z",
                            "author": {"login": "dave"},
                            "comments": {"totalCount": 0},
                            "labels": {"nodes": [{"name": "bug"}]},
                        }
                    ],
                },
                "releases": {
                    "totalCount": 2,
                    "nodes": [
                        {
                            "tagName": "v1.4.0",
                            "name": "v1.4.0",
                            "createdAt": "2026-08-10T00:00:00Z",
                            "url": "https://github.com/alice/alpha/releases/tag/v1.4.0",
                            "releaseAssets": {"nodes": [{"downloadCount": 320}]},
                        }
                    ],
                },
            },
        }
    }

    def fake_gh(query, variables):
        return subprocess.CompletedProcess(["gh"], 0, json.dumps(payload), "")

    def fake_rest(endpoint):
        if endpoint.endswith("/community/profile"):
            return 200, {
                "health_percentage": 100,
                "files": {
                    "readme": {},
                    "license": {},
                    "contributing": {},
                    "code_of_conduct": {},
                },
            }
        if "secret-scanning" in endpoint:
            return 200, [{"number": 3, "secret_type_display_name": "GitHub Token", "html_url": "https://github.com/alice/alpha/security/secret-scanning/3", "created_at": "2026-09-01T00:00:00Z"}]
        return 404, None

    res, errors = github_signals.fetch_github_signals(
        [{"id": "alpha", "repo": "alice/alpha"}],
        run_gh=fake_gh,
        run_rest=fake_rest,
        now=now,
    )
    assert errors == []
    alpha = res["alpha"]
    assert alpha["stars"] == 142
    assert alpha["ci"]["state"] == "FAILURE"
    assert alpha["alerts"][0]["id"] == "CVE-2026-9999"
    assert alpha["alerts"][0]["severity"] == "CRITICAL"
    assert alpha["alerts"][0]["fixed"] == "2.2.3"
    assert alpha["secretAlerts"][0]["number"] == 3
    assert alpha["stalePrs"][0]["conflicting"] is True
    assert alpha["staleIssues"][0]["unanswered"] is True
    assert alpha["contributors"] == ["carol"]
    assert alpha["releases"]["downloads"] == 320
    assert alpha["community"]["health"] == 100


def test_osv_batch_and_fingerprint_caching(tmp_path: Path) -> None:
    (tmp_path / "requirements.txt").write_text("requests==2.31.0\n", encoding="utf-8")
    calls: list[str] = []

    def fake_http(url, *, method="GET", payload=None, headers=None, timeout=12):
        calls.append(url)
        if url.endswith("/querybatch"):
            return 200, json.dumps({"results": [{"vulns": [{"id": "GHSA-9999"}]}]}).encode()
        if "/vulns/GHSA-9999" in url:
            return (
                200,
                json.dumps(
                    {
                        "id": "GHSA-9999",
                        "aliases": ["CVE-2026-1234"],
                        "summary": "Header leak",
                        "database_specific": {"severity": "HIGH"},
                        "affected": [
                            {
                                "package": {"name": "requests"},
                                "ranges": [{"events": [{"fixed": "2.32.4"}]}],
                            }
                        ],
                    }
                ).encode(),
            )
        return 404, b""

    first = signals.fetch_osv_for_checkout(tmp_path, http=fake_http, now=1_000_000)
    assert len(first["vulns"]) == 1
    assert first["vulns"][0]["id"] == "CVE-2026-1234"
    assert first["vulns"][0]["fixed"] == "2.32.4"
    assert len(calls) == 2

    # Within TTL and same fingerprint, no network call happens.
    second = signals.fetch_osv_for_checkout(
        tmp_path, previous=first, http=fake_http, now=1_000_100
    )
    assert second == first
    assert len(calls) == 2


@pytest.mark.parametrize(
    ("ranges", "expected"),
    [
        # The advisory names the last bad release and no good one.
        ([{"type": "ECOSYSTEM", "events": [{"introduced": "0"}, {"last_affected": "2.1.0"}]}], ("", True)),
        # A commit fixes it, but nobody can install a commit from the registry.
        ([{"type": "GIT", "events": [{"introduced": "0"}, {"fixed": "9f2c1e7"}]}], ("", True)),
        # The older line was fixed. The one in use was not.
        (
            [
                {"events": [{"introduced": "0"}, {"fixed": "1.9.4"}]},
                {"events": [{"introduced": "2.0.0"}, {"last_affected": "2.1.0"}]},
            ],
            ("", True),
        ),
        # Both lines were fixed, so name the fix ahead of the version in use.
        (
            [
                {"events": [{"introduced": "0"}, {"fixed": "1.9.4"}]},
                {"events": [{"introduced": "2.0.0"}, {"fixed": "2.1.1"}]},
            ],
            ("2.1.1", False),
        ),
        # A release can fix its own release candidate.
        ([{"events": [{"introduced": "0"}, {"fixed": "2.1.0"}]}], ("2.1.0", False)),
    ],
)
def test_osv_says_when_no_release_fixes_the_version_in_use(ranges, expected) -> None:
    detail = {"affected": [{"package": {"name": "Lamp-Oil"}, "ranges": ranges}]}
    assert signals._osv_fix(detail, "lamp-oil", "2.1.0") == expected


def test_an_advisory_nobody_could_read_is_not_called_unfixed(tmp_path: Path) -> None:
    (tmp_path / "requirements.txt").write_text("lamp-oil==2.1.0\n", encoding="utf-8")
    found = {"id": "GHSA-made-up", "affected": [{"package": {"name": "lamp-oil"}, "ranges": [{"events": [{"last_affected": "2.1.0"}]}]}]}
    answers = {"detail": (503, b"")}

    def fake_http(url, **_):
        if url.endswith("/querybatch"):
            return 200, json.dumps({"results": [{"vulns": [{"id": "GHSA-made-up"}]}]}).encode()
        return answers["detail"]

    unread = signals.fetch_osv_for_checkout(tmp_path, http=fake_http, now=1_000_000)
    assert (unread["vulns"][0]["fixed"], unread["vulns"][0]["unfixed"]) == ("", False)

    # A cache from before this was recorded is asked again, not trusted.
    answers["detail"] = (200, json.dumps(found).encode())
    old = {**unread, "vulns": [{k: v for k, v in unread["vulns"][0].items() if k != "unfixed"}]}
    again = signals.fetch_osv_for_checkout(tmp_path, previous=old, http=fake_http, now=1_000_100)
    assert again["vulns"][0]["unfixed"] is True


def test_github_says_when_an_alert_has_no_patched_version() -> None:
    def alert(vulnerability):
        nodes = [{"securityVulnerability": vulnerability, "securityAdvisory": {"ghsaId": "GHSA-made-up"}}]
        repo = {"vulnerabilityAlerts": {"totalCount": 1, "nodes": nodes}}
        row = github_signals._parse_github_repo(repo, "player/almanac", "player", 1_000_000)["alerts"][0]
        return row["fixed"], row["unfixed"]

    assert alert({"severity": "HIGH", "firstPatchedVersion": None}) == ("", True)
    assert alert({"severity": "HIGH", "firstPatchedVersion": {"identifier": "2.2.0"}}) == ("2.2.0", False)
    assert alert(None) == ("", False)


def test_cvss3_vector_scoring_and_github_batch_chunking() -> None:
    # CVSS 3.1 vector with network/no-privs/high CIA -> 9.8 -> CRITICAL
    assert signals._osv_severity(
        {"severity": [{"type": "CVSS_V3", "score": "CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H"}]}
    ) == "CRITICAL"
    # Medium vector -> MODERATE
    assert signals._osv_severity(
        {"severity": [{"type": "CVSS_V3", "score": "CVSS:3.1/AV:N/AC:H/PR:L/UI:R/S:U/C:H/I:N/A:N"}]}
    ) == "MODERATE"

    # 10 repos should split into 2 GraphQL calls (batch size 8).
    gh_calls = []

    def fake_gh(query, variables):
        gh_calls.append(len(variables) // 2)
        data = {"viewer": {"login": "alice"}}
        for idx in range(len(variables) // 2):
            data[f"r{idx}"] = {"isPrivate": True, "stargazerCount": idx}
        return subprocess.CompletedProcess(["gh"], 0, json.dumps({"data": data}), "")

    projects = [{"id": f"p{i}", "repo": f"alice/p{i}"} for i in range(10)]
    res, errors = github_signals.fetch_github_signals(
        projects, run_gh=fake_gh, run_rest=lambda _: (404, None), now=1_000_000
    )
    assert errors == []
    assert gh_calls == [8, 2]
    assert len(res) == 10


def test_package_metrics_and_feed_parsing() -> None:
    def fake_http(url, **kwargs):
        if "cran.r-universe.dev" in url:
            return 200, json.dumps({"Version": "0.5.0", "_check": "WARN", "_revdeps": 4}).encode()
        if "cranlogs.r-pkg.org" in url:
            return 200, json.dumps([{"downloads": 2450}]).encode()
        if "pypi.org/pypi" in url:
            return 200, json.dumps({"info": {"version": "1.0.2"}}).encode()
        if "pypistats.org" in url:
            return 200, json.dumps({"data": {"last_month": 8100, "last_week": 2000}}).encode()
        return 404, b""

    cran = signals.fetch_package_metrics({"ecosystem": "CRAN", "name": "tidepool"}, http=fake_http)
    assert cran["downloadsMonth"] == 2450
    assert cran["revdeps"] == 4
    assert cran["checkStatus"] == "WARN"

    pypi = signals.fetch_package_metrics({"ecosystem": "PyPI", "name": "tidepool"}, http=fake_http)
    assert pypi["version"] == "1.0.2"
    assert pypi["downloadsMonth"] == 8100

    rss = b"""<rss><channel><item><title>Shipping Tidepool 0.5</title><link>https://example.com/tidepool</link><pubDate>2026-04-01</pubDate></item></channel></rss>"""
    posts = signals.parse_feed(rss, [{"id": "tidepool", "name": "Tidepool", "repo": "me/tidepool"}])
    assert len(posts) == 1
    assert posts[0]["project"] == "tidepool"


def test_signal_monitor_never_queries_public_registries_for_private_repos(tmp_path: Path) -> None:
    root = tmp_path / "Projects"
    (root / "secret-proj").mkdir(parents=True)
    (root / "secret-proj" / "pyproject.toml").write_text(
        '[project]\nname = "internal-secret-pkg"\nversion = "0.1.0"\n', encoding="utf-8"
    )
    (root / "public-proj").mkdir(parents=True)
    (root / "public-proj" / "pyproject.toml").write_text(
        '[project]\nname = "open-pkg"\nversion = "0.1.0"\n', encoding="utf-8"
    )

    queried_packages: list[str] = []

    def fake_gh(projects, now=None):
        return (
            {
                "secret-proj": {"isPrivate": True, "stars": 0, "checkedAt": int(now or 0)},
                "public-proj": {"isPrivate": False, "stars": 12, "checkedAt": int(now or 0)},
            },
            [],
        )

    def fake_pkg(pkg):
        queried_packages.append(pkg["name"])
        return {"ecosystem": pkg["ecosystem"], "name": pkg["name"], "downloadsMonth": 500}

    static = tmp_path / "public"
    static.mkdir()
    (static / "index.html").write_text("ok", encoding="utf-8")
    server = MeridianServer(
        ("127.0.0.1", 0),
        MeridianRequestHandler,
        root=root,
        data=tmp_path / ".private",
        static_root=static,
        scanner=lambda _: {
            "projects": [
                {"id": "secret-proj", "name": "Secret", "path": "secret-proj", "repo": "me/secret-proj"},
                {"id": "public-proj", "name": "Public", "path": "public-proj", "repo": "me/public-proj"},
            ],
            "tasks": [],
        },
    )
    server.signals = signals.SignalMonitor(
        server.state,
        health_fetcher=fake_gh,
        osv_fetcher=lambda *a, **k: {"fingerprint": "", "files": [], "vulns": [], "checkedAt": 0},
        package_fetcher=fake_pkg,
        outreach_fetcher=lambda *a, **k: {"posts": [], "social": [], "citations": {"total": 0, "works": 0, "byProject": {}}, "checkedAt": 1},
    )
    res = server.signals.check(force=True)
    assert queried_packages == ["open-pkg"]
    assert res["cities"]["public-proj"]["packages"][0]["downloadsMonth"] == 500
    assert "packages" not in res["cities"]["secret-proj"]

    # Verify HTTP GET / POST /api/signals works and enforces same-origin.
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    try:
        host, port = server.server_address
        conn = http.client.HTTPConnection(host, port, timeout=2)
        conn.request("GET", "/api/signals")
        resp = conn.getresponse()
        body = json.loads(resp.read().decode("utf-8"))
        assert resp.status == 200
        assert body["cities"]["public-proj"]["github"]["stars"] == 12

        conn.request(
            "POST",
            "/api/signals",
            body=json.dumps({"action": "check"}),
            headers={"Content-Type": "application/json", "Origin": "https://evil.example"},
        )
        assert conn.getresponse().status == 403
        conn.close()
    finally:
        server.shutdown()
        thread.join(timeout=2)
        server.server_close()


def test_checking_while_a_check_runs_does_not_hang(tmp_path: Path) -> None:
    class State:
        data = tmp_path

    monitor = signals.SignalMonitor(State())
    monitor.running = True
    answers: list[dict] = []

    def ask() -> None:
        answers.append(monitor.check())
        answers.append(monitor.configure("check"))
        answers.append(monitor.status())

    thread = threading.Thread(target=ask, daemon=True)
    thread.start()
    thread.join(timeout=5)
    assert not thread.is_alive()
    assert [a["running"] for a in answers] == [True, True, True]


def test_unread_github_alerts_keep_the_last_answer() -> None:
    data = {"viewer": {"login": "alice"}, "r0": {"isPrivate": True, "vulnerabilityAlerts": None}}

    def fetch(previous):
        res, _ = github_signals.fetch_github_signals(
            [{"id": "alpha", "repo": "alice/alpha"}],
            run_gh=lambda *_: subprocess.CompletedProcess(["gh"], 1, json.dumps({"data": data}), ""),
            run_rest=lambda _: (403, None),
            previous=previous,
            now=1_000_000,
        )
        return res["alpha"]

    known = {"alerts": [{"id": "CVE-1"}], "secretAlerts": [{"number": 3}], "stalePrs": [{"number": 1}]}
    kept = fetch({"alpha": {"github": known}})
    assert {key: kept[key] for key in known} == known
    assert "stalePrs" in kept["unread"]
    unknown = fetch(None)
    assert unknown["alerts"] is unknown["secretAlerts"] is unknown["stalePrs"] is None


def test_an_osv_outage_after_a_lockfile_change_clears_nothing(tmp_path: Path) -> None:
    lock = tmp_path / "requirements.txt"
    lock.write_text("requests==2.32.0\n", encoding="utf-8")
    previous = {"fingerprint": "old", "files": ["requirements.txt"], "vulns": [{"id": "CVE-1"}], "checkedAt": 1}

    def down(url, **_):
        return 0, b""

    def up(url, **_):
        return 200, json.dumps({"results": [{}]}).encode()

    assert signals.fetch_osv_for_checkout(tmp_path, previous=previous, http=down, now=100) == previous
    first = signals.fetch_osv_for_checkout(tmp_path, http=down, now=100)
    assert first["vulns"] is None
    # An outage is not cached as an answer.
    assert signals.fetch_osv_for_checkout(tmp_path, previous=first, http=up, now=101)["vulns"] == []


def test_lockfiles_list_only_public_packages(tmp_path: Path) -> None:
    def names(filename: str, text: str) -> list[str]:
        folder = tmp_path / filename
        folder.mkdir(exist_ok=True)
        (folder / filename).write_text(text, encoding="utf-8")
        return [d["name"] for d in lockfiles.read_lockfiles(folder)["dependencies"]]

    def toml(name: str, source: str = "") -> str:
        return f'[[package]]\nname = "{name}"\nversion = "1.0.0"\n{source}\n\n'

    assert names(
        "Cargo.lock",
        toml("my-crate")
        + toml("git-crate", 'source = "git+https://github.com/me/private#abc"')
        + toml("serde", 'source = "registry+https://github.com/rust-lang/crates.io-index"'),
    ) == ["serde"]
    assert names(
        "uv.lock",
        toml("mine", 'source = { editable = "." }')
        + toml("internal", 'source = { registry = "https://pypi.corp.example/simple" }')
        + toml("urllib3", 'source = { registry = "https://pypi.org/simple" }'),
    ) == ["urllib3"]
    assert names(
        "poetry.lock",
        toml("requests") + toml("internal", '[package.source]\ntype = "directory"\nurl = "../internal"'),
    ) == ["requests"]
    assert names(
        "package-lock.json",
        json.dumps(
            {
                "packages": {
                    "": {"name": "root", "version": "1.0.0"},
                    "packages/secret": {"name": "@me/secret", "version": "1.0.0"},
                    "node_modules/@me/secret": {"resolved": "packages/secret", "link": True},
                    "node_modules/@corp/kit": {
                        "version": "1.0.0",
                        "resolved": "https://npm.corp.example/kit.tgz",
                    },
                    "node_modules/left-pad": {
                        "version": "1.3.0",
                        "resolved": "https://registry.npmjs.org/left-pad/-/left-pad-1.3.0.tgz",
                    },
                }
            }
        ),
    ) == ["left-pad"]
    assert names("requirements.txt", "--index-url https://pypi.corp.example/simple\ninternal==1.0\n") == []
    assert names(
        "renv.lock",
        json.dumps(
            {
                "R": {
                    "Repositories": [
                        {"Name": "CRAN", "URL": "https://packagemanager.posit.co/cran/latest"},
                        {"Name": "Internal", "URL": "https://r.corp.example"},
                    ]
                },
                "Packages": {
                    "rlang": {"Package": "rlang", "Version": "1.1.3", "Source": "Repository", "Repository": "CRAN"},
                    "inhouse": {"Package": "inhouse", "Version": "1.0", "Source": "Repository", "Repository": "Internal"},
                },
            }
        ),
    ) == ["rlang"]


def test_removed_dependencies_replace_old_advisories_but_unreadable_ones_do_not(tmp_path: Path) -> None:
    old = {"fingerprint": "old", "files": ["uv.lock"], "vulns": [{"id": "CVE-1"}], "checkedAt": 1}
    projects = tmp_path / "Projects"
    city = projects / "alpha"
    city.mkdir(parents=True)

    class State:
        data = tmp_path
        root = projects

        def inventory_response(self):
            return {"projects": [{"id": "alpha", "path": "alpha"}]}

        def _write_json_atomic(self, path, data):
            pass

    def vulns() -> list:
        monitor = signals.SignalMonitor(State())
        monitor.data["cities"] = {"alpha": {"osv": old}}
        return monitor.check()["cities"]["alpha"]["osv"]["vulns"]

    (city / "uv.lock").write_text("<<<<<<< not toml", encoding="utf-8")
    assert vulns() == old["vulns"]
    (city / "uv.lock").unlink()
    assert vulns() == []


BILLING = (
    "The job was not started because recent account payments have failed or your "
    "spending limit needs to be increased."
)


def _check(name: str, conclusion: str | None = "FAILURE", *notes: str, hour: int = 1) -> dict:
    return {
        "__typename": "CheckRun",
        "name": name,
        "conclusion": conclusion,
        "completedAt": f"2030-01-01T{hour:02}:00:00Z",
        "annotations": {"nodes": [{"message": note} for note in notes]},
    }


def _ci(contexts: object, *, state: str = "FAILURE", previous: dict | None = None) -> tuple[dict, int]:
    asked = []

    def run_gh(query, variables):
        if "contexts(" not in query:
            repo = {"defaultBranchRef": {"name": "main", "target": {"statusCheckRollup": {"state": state}}}}
            data = {"viewer": {"login": "player"}, "r0": repo}
        else:
            asked.append(variables)
            if contexts is None:
                raise subprocess.TimeoutExpired("gh", 1)
            rollup = {"contexts": {"nodes": contexts}}
            data = {"repository": {"defaultBranchRef": {"target": {"statusCheckRollup": rollup}}}}
        return subprocess.CompletedProcess([], 0, json.dumps({"data": data}), "")

    found, _ = github_signals.fetch_github_signals(
        [{"id": "alpha", "repo": "player/alpha"}],
        run_gh=run_gh,
        run_rest=lambda endpoint: (404, None),
        previous={"alpha": {"github": {"ci": previous}}} if previous else None,
        now=1_000_000,
    )
    return found["alpha"]["ci"], len(asked)


def test_failing_checks_are_named_and_ones_that_never_started_are_not_failures() -> None:
    status = {"__typename": "StatusContext", "context": "deploy/site", "state": "ERROR"}
    passed, skipped = _check("lint", "SUCCESS"), _check("docs", "SKIPPED")
    old_node = "Node.js 20 is deprecated."
    found, _ = _ci([passed, _check("macos", "FAILURE", old_node), skipped, status, _check("slow", "TIMED_OUT")])
    assert found == {"state": "FAILURE", "branch": "main", "failing": ["macos", "deploy/site", "slow"]}

    # GitHub reports a job it refused to run as a failure of the code.
    found, _ = _ci([passed, _check("unit", "FAILURE", BILLING, hour=3), _check("lint", "FAILURE", BILLING, hour=2)])
    assert (found["state"], found["reason"]) == ("UNSTARTED", BILLING)
    # An errand posted before the last refusal may have been about a real failure.
    assert found["refusedAt"] == datetime(2030, 1, 1, 3, tzinfo=timezone.utc).timestamp()
    # Jobs that were waiting for one of those are cancelled with it.
    found, _ = _ci([_check("unit", "FAILURE", BILLING), _check("deploy", "CANCELLED")])
    assert found["state"] == "UNSTARTED"
    found, _ = _ci([_check("deploy", "CANCELLED")])
    assert (found["state"], found["failing"]) == ("FAILURE", ["deploy"])
    # One that did run still counts.
    found, _ = _ci([_check("unit", "FAILURE", BILLING), _check("macos")])
    assert (found["state"], found["failing"]) == ("FAILURE", ["macos"])


def test_ci_details_are_read_only_for_a_failure_and_silence_changes_nothing() -> None:
    assert _ci([], state="SUCCESS") == ({"state": "SUCCESS", "branch": "main"}, 0)
    # Without an answer this is still a failure, just one without names.
    assert _ci(None) == ({"state": "FAILURE", "branch": "main"}, 1)
    assert _ci([]) == ({"state": "FAILURE", "branch": "main"}, 1)
    unstarted = {"state": "UNSTARTED", "branch": "main", "reason": BILLING}
    assert _ci(None, previous=unstarted)[0] == unstarted
    named = {"state": "FAILURE", "branch": "main", "failing": ["macos"]}
    assert _ci(None, previous=named)[0] == {"state": "FAILURE", "branch": "main"}


def _git(path: Path, *args: str, at: int | None = None) -> None:
    when = {} if at is None else {"GIT_AUTHOR_DATE": f"@{at} +0000", "GIT_COMMITTER_DATE": f"@{at} +0000"}
    subprocess.run(
        ["git", "-C", str(path), "-c", "user.name=Someone", "-c", "user.email=player@example.com", *args],
        check=True,
        capture_output=True,
        env={**os.environ, "GIT_CONFIG_GLOBAL": os.devnull, "GIT_CONFIG_SYSTEM": os.devnull, **when},
    )


def _lock(version: str) -> str:
    source = '{ registry = "https://pypi.org/simple" }'
    return f'[[package]]\nname = "filelock"\nversion = "{version}"\nsource = {source}\n'


def test_advisories_come_from_the_default_branch_not_an_old_checkout(tmp_path: Path) -> None:
    city, remote = tmp_path / "city", tmp_path / "remote.git"
    city.mkdir()
    remote.mkdir()
    _git(remote, "init", "--bare", "-b", "main")
    _git(city, "init", "-b", "main")
    _git(city, "remote", "add", "origin", str(remote))
    (city / "uv.lock").write_text(_lock("1.0"), encoding="utf-8")
    (city / "requirements.txt").write_text("-r more.txt\nflask==1.0\n", encoding="utf-8")
    (city / "more.txt").write_text("jinja2==2.0\n", encoding="utf-8")
    _git(city, "add", "-A")
    _git(city, "commit", "-m", "Start")
    _git(city, "branch", "old-idea")
    (city / "uv.lock").write_text(_lock("2.0"), encoding="utf-8")
    _git(city, "commit", "-am", "Patch")
    _git(city, "push", "-u", "origin", "main")

    def osv(url, method="GET", headers=None, payload=None, timeout=15):
        if url.endswith("/querybatch"):
            bad = [q["package"]["name"] == "filelock" and q["version"] == "1.0" for q in payload["queries"]]
            return 200, json.dumps({"results": [{"vulns": [{"id": "GHSA-1"}]} if b else {} for b in bad]}).encode()
        return 200, b"{}"

    def look(previous=None, now=100) -> dict:
        return signals.fetch_osv_for_checkout(city, http=osv, previous=previous, now=now)

    same = look()
    assert (same["vulns"], same["ref"]) == ([], "origin/main")
    _git(city, "checkout", "old-idea")
    assert look() == same
    # A saved answer about the same lockfile learns where it came from.
    older = {k: v for k, v in same.items() if k != "ref"}
    assert look(previous=older, now=200) == same
    # Files a requirements file includes come from that branch too.
    (city / "more.txt").write_text("private-thing==1\n", encoding="utf-8")
    read = lockfiles.read_lockfiles(city, "refs/remotes/origin/main")
    assert [d["name"] for d in read["dependencies"]] == ["filelock", "flask", "jinja2"]
    assert (read["files"], read["unread"]) == (["uv.lock", "requirements.txt"], False)

    # With no remote branch to read, the checkout is all there is.
    _git(city, "remote", "remove", "origin")
    alone = look()
    assert ([v["id"] for v in alone["vulns"]], alone["ref"]) == (["GHSA-1"], "")


def test_an_answer_from_an_older_version_learns_when_main_dropped_each_advisory(tmp_path: Path) -> None:
    city, remote = tmp_path / "city", tmp_path / "remote.git"
    for path in (city, remote):
        path.mkdir()
    _git(remote, "init", "--bare", "-b", "main")
    _git(city, "init", "-b", "main")
    _git(city, "remote", "add", "origin", str(remote))
    for day, lock in enumerate((_lock("1.0"), _lock("2.0"), _lock("3.0"), _lock("4.0"), _lock("4.0") + "# Tidy\n"), 1):
        (city / "uv.lock").write_text(lock, encoding="utf-8")
        _git(city, "add", "-A")
        _git(city, "commit", "-m", f"Day {day}", at=day * 86400)
    _git(city, "push", "-u", "origin", "main")

    def look(previous, now) -> dict:
        return signals.fetch_osv_for_checkout(
            city, http=lambda *_, **__: (200, b'{"results": [{}]}'), previous=previous, now=now
        )

    def row(name: str, version: str) -> dict:
        return {"id": name, "package": "FileLock", "version": version, "unfixed": False}

    # Nothing says whether 2.0 and 3.0 were safe, so only the move to 4.0 proves that
    # main had left the others. It still has 4.0, so that one went for another reason.
    vulns = [row("CVE-1", "1.0"), row("CVE-3", "3.0"), row("CVE-0", "0.9"), row("CVE-4", "4.0")]
    older = {"fingerprint": "old", "vulns": vulns, "checkedAt": 50}
    found = look(older, 100)
    assert (found["vulns"], found["ref"]) == ([], "origin/main")
    assert {s["id"]: s["left"] // 86400 for s in found["strays"]} == {"CVE-1": 4, "CVE-3": 4, "CVE-0": 4}
    # The game may not look until after another reading.
    assert look(found, 200)["strays"] == look(found, 100 + 7 * 3600)["strays"] == found["strays"]
    # An answer about the same branch has nothing to explain.
    assert "strays" not in look({**older, "ref": "origin/main"}, 100)


def test_the_history_of_an_included_requirements_file_counts(tmp_path: Path) -> None:
    city, remote = tmp_path / "city", tmp_path / "remote.git"
    for path in (city, remote):
        path.mkdir()
    _git(remote, "init", "--bare", "-b", "main")
    _git(city, "init", "-b", "main")
    _git(city, "remote", "add", "origin", str(remote))
    # Each later day changes one included file, and never requirements.txt.
    days = (
        {"requirements.txt": "-r pins.txt\n", "pins.txt": "flask==1.0\njinja2==1.0\n"},
        {"pins.txt": "-r deep[1].txt\njinja2==1.0\n", "deep[1].txt": "flask==2.0\n"},
        {"deep[1].txt": "flask==3.0\n"},
        {"pins.txt": "-r deep[1].txt\njinja2==2.0\n"},
    )
    for day, files in enumerate(days, 1):
        for name, text in files.items():
            (city / name).write_text(text, encoding="utf-8")
        _git(city, "add", "-A")
        _git(city, "commit", "-m", f"Day {day}", at=day * 86400)
    _git(city, "push", "-u", "origin", "main")

    gone = {"CVE-1": ("flask", "1.0"), "CVE-2": ("flask", "2.0"), "CVE-3": ("jinja2", "1.0"), "CVE-4": ("flask", "3.0")}
    vulns = [{"id": i, "package": name, "version": v, "unfixed": False} for i, (name, v) in gone.items()]
    found = signals.fetch_osv_for_checkout(
        city,
        http=lambda *_, **__: (200, b'{"results": [{}, {}]}'),
        previous={"fingerprint": "old", "vulns": vulns, "checkedAt": 50},
        now=100,
    )
    # Main still has flask 3.0, so that advisory went away for another reason.
    assert {s["id"]: s["left"] // 86400 for s in found["strays"]} == {"CVE-1": 3, "CVE-2": 3, "CVE-3": 4}


def test_a_lockfile_nobody_could_read_does_not_date_an_advisory(tmp_path: Path) -> None:
    city, remote = tmp_path / "city", tmp_path / "remote.git"
    for path in (city, remote):
        path.mkdir()
    _git(remote, "init", "--bare", "-b", "main")
    _git(city, "init", "-b", "main")
    _git(city, "remote", "add", "origin", str(remote))
    private = "--index-url https://packages.example.com/simple\n"

    def strays(*texts: str) -> dict:
        for text in texts:
            days.append(text)
            (city / "requirements.txt").write_text(text, encoding="utf-8")
            _git(city, "add", "-A")
            _git(city, "commit", "-m", "Another day", at=len(days) * 86400)
        _git(city, "push", "-u", "origin", "main")
        older = {"fingerprint": "old", "vulns": [{"id": "CVE-1", "package": "flask", "version": "1.0"}]}
        found = signals._strays(city, "refs/remotes/origin/main", older, [])
        return {s["id"]: s["left"] // 86400 for s in found["strays"]}

    days: list[str] = []
    assert strays(private) == {}
    # Main could still have had it on the third day, so it left on the fourth.
    assert strays("flask==1.0\n", private + "flask==1.0\n", "flask==2.0\n") == {"CVE-1": 4}
    # It was safe on the fourth, but nobody knows what the fifth day brought back.
    assert strays(private + "flask==1.0\n", "flask==2.0\n# Safe again\n") == {"CVE-1": 6}


def test_a_branch_is_read_without_following_links_in_the_checkout(tmp_path: Path) -> None:
    _git(tmp_path, "init", "-b", "main")
    (tmp_path / "pins.txt").write_text("--index-url https://packages.example.com/simple\n", encoding="utf-8")
    (tmp_path / "other.txt").write_text("flask==1.0\n", encoding="utf-8")
    (tmp_path / "requirements.txt").write_text("-r ./pins.txt\nsecret-thing==1.0\n", encoding="utf-8")
    _git(tmp_path, "add", "-A")
    _git(tmp_path, "commit", "-m", "Start")
    (tmp_path / "pins.txt").unlink()
    (tmp_path / "pins.txt").symlink_to("other.txt")
    # The branch names a private index, whatever the checkout links to now.
    read = lockfiles.read_lockfiles(tmp_path, "HEAD")
    assert (read["dependencies"], read["unread"]) == ([], True)
    assert "pins.txt" in read["looked"]


def test_line_endings_do_not_make_two_lockfiles_differ(tmp_path: Path) -> None:
    _git(tmp_path, "init", "-b", "main")
    (tmp_path / "uv.lock").write_bytes(_lock("1.0").replace("\n", "\r\n").encode())
    _git(tmp_path, "add", "-A")
    _git(tmp_path, "commit", "-m", "Start")
    assert lockfiles.read_lockfiles(tmp_path, "HEAD") == lockfiles.read_lockfiles(tmp_path)


def test_a_lockfile_git_cannot_read_is_unread_rather_than_empty(tmp_path: Path) -> None:
    _git(tmp_path, "init", "-b", "main")
    assert lockfiles.read_lockfiles(tmp_path, "refs/remotes/origin/main")["unread"] is True
    (tmp_path / "real.lock").write_text(_lock("1.0"), encoding="utf-8")
    (tmp_path / "uv.lock").symlink_to("real.lock")
    _git(tmp_path, "add", "-A")
    _git(tmp_path, "commit", "-m", "Link")
    read = lockfiles.read_lockfiles(tmp_path, "refs/heads/main")
    assert (read["dependencies"], read["unread"]) == ([], True)


def test_every_advisory_is_named_when_there_are_many(tmp_path: Path) -> None:
    (tmp_path / "uv.lock").write_text(_lock("1.0"), encoding="utf-8")

    def osv(url, method="GET", headers=None, payload=None, timeout=15):
        if url.endswith("/querybatch"):
            return 200, json.dumps({"results": [{"vulns": [{"id": f"GHSA-{n}"} for n in range(40)]}]}).encode()
        n = url.rpartition("-")[2]
        severity = "CRITICAL" if n == "39" else "LOW"
        return 200, json.dumps({"aliases": [f"CVE-2026-{n}"], "database_specific": {"severity": severity}}).encode()

    found = signals.fetch_osv_for_checkout(tmp_path, http=osv, now=100)
    assert found["total"] == 40
    assert found["vulns"][0]["id"] == "CVE-2026-39"
    assert all(v["cve"] for v in found["vulns"])


def test_a_lockfile_past_the_limit_is_marked_unread(tmp_path: Path, monkeypatch) -> None:
    (tmp_path / "requirements.txt").write_text("a==1\nb==1\nc==1\n", encoding="utf-8")
    assert lockfiles.read_lockfiles(tmp_path)["unread"] is False
    monkeypatch.setattr(lockfiles, "MAX_DEPS_PER_REPO", 2)
    assert lockfiles.read_lockfiles(tmp_path)["unread"] is True


def test_nested_packages_in_an_old_npm_lockfile_are_listed() -> None:
    public = "https://registry.npmjs.org/x.tgz"
    lock = {
        "lockfileVersion": 1,
        "dependencies": {
            "outer": {
                "version": "2.0.0",
                "resolved": public,
                "dependencies": {
                    "lodash": {"version": "4.17.0", "resolved": public},
                    "alias": {"version": "npm:@scope/real@1.2.3", "resolved": public},
                },
            },
            "@corp/kit": {
                "version": "1.0.0",
                "resolved": "https://npm.corp.example/kit.tgz",
                "dependencies": {"ms": {"version": "0.7.0", "resolved": public}},
            },
        },
    }
    found = lockfiles._parse_package_lock(json.dumps(lock), "package-lock.json")
    assert {(dep["name"], dep["version"]) for dep in found} == {
        ("outer", "2.0.0"),
        ("lodash", "4.17.0"),
        ("@scope/real", "1.2.3"),
        ("ms", "0.7.0"),
    }


def _long_lists(pages: dict[str, list[dict]], previous=None, broken: bool = False):
    """Fetch one repository whose lists come a page at a time."""

    asked: list[str] = []

    def page(source: str, at: int) -> dict:
        more = at + 1 < len(pages[source])
        return {
            "totalCount": 99,
            "pageInfo": {"hasNextPage": more, "endCursor": str(at + 1)},
            "nodes": [pages[source][at]],
        }

    def run_gh(query, variables):
        if "after" not in variables:
            data = {"viewer": {"login": "alice"}, "r0": {"isPrivate": True, **{s: page(s, 0) for s in pages}}}
        elif broken:
            return subprocess.CompletedProcess(["gh"], 1, "", "")
        else:
            source = "openPrs" if "pullRequests" in query else "openIssues"
            asked.append(source)
            data = {"repository": {"page": page(source, int(variables["after"]))}}
        return subprocess.CompletedProcess(["gh"], 0, json.dumps({"data": data}), "")

    res, _ = github_signals.fetch_github_signals(
        [{"id": "alpha", "repo": "alice/alpha"}],
        run_gh=run_gh,
        run_rest=lambda _: (404, None),
        previous={"alpha": {"github": previous or {}}},
        now=1_790_000_000,
    )
    return res["alpha"], asked


def test_stale_issues_past_the_first_page_are_found() -> None:
    def issue(number: int, comments: int, at: str = "2026-01-01T00:00:00Z") -> dict:
        return {"number": number, "createdAt": at, "author": {"login": "dave"}, "comments": {"totalCount": comments}}

    pages = {"openIssues": [issue(1, 3), issue(2, 1), issue(3, 0)]}
    found, asked = _long_lists(pages)
    assert [i["number"] for i in found["staleIssues"]] == [3]
    assert len(asked) == 2
    # Without the rest of the list, an empty first page is not an all clear.
    assert _long_lists(pages, broken=True)[0]["staleIssues"] is None
    assert _long_lists(pages, {"staleIssues": [{"number": 3}]}, broken=True)[0]["staleIssues"] == [{"number": 3}]
    # Everything after a new issue is newer still, so there is nothing to read.
    young = "2026-09-20T00:00:00Z"
    found, asked = _long_lists({"openIssues": [issue(4, 0, young), issue(5, 0, young)]})
    assert (found["staleIssues"], asked) == ([], [])


def test_conflicting_pull_requests_are_not_missed() -> None:
    def pull(number: int, mergeable: str) -> dict:
        return {"number": number, "updatedAt": "2026-09-20T00:00:00Z", "mergeable": mergeable}

    found, _ = _long_lists({"openPrs": [pull(1, "MERGEABLE"), pull(2, "CONFLICTING")]})
    assert [p["number"] for p in found["stalePrs"]] == [2]
    assert _long_lists({"openPrs": [pull(1, "MERGEABLE")]})[0]["stalePrs"] == []
    # GitHub has not worked this one out yet.
    waiting = {"openPrs": [pull(2, "UNKNOWN")]}
    assert _long_lists(waiting)[0]["stalePrs"] is None
    assert _long_lists(waiting, {"stalePrs": [{"number": 2}]})[0]["stalePrs"] == [{"number": 2}]


def test_requirements_are_listed_only_when_every_index_is_public(tmp_path: Path) -> None:
    def names(text: str) -> list[str]:
        (tmp_path / "requirements.txt").write_text(text, encoding="utf-8")
        return [dep["name"] for dep in lockfiles.read_lockfiles(tmp_path)["dependencies"]]

    private = "https://pypi.corp.example/simple"
    for option in (
        f"-i{private}",
        f"-i {private}",
        f"--index-url={private}",
        f"--extra-index-url \\\n  {private}",
        f"--index-url https://pypi.org/simple --extra-index-url {private}",
        f"--extra-index {private}",  # Pip accepts shortened names.
        "-f./wheels",
        "--no-index",
        "-r missing.txt",
        "-r ../outside.txt",
    ):
        assert names(f"{option}\nkit==1.0.0\n") == [], option

    (tmp_path / "base.txt").write_text("-r requirements.txt\nms==1.0\n", encoding="utf-8")
    text = """# -i https://example.com
--index-url https://pypi.org/simple/  # public
--no-binary :all: --pre
-r base.txt
-e .
requests==2.31.0 \\
    --hash=sha256:abc
"""
    assert names(text) == ["requests", "ms"]
    before = lockfiles.read_lockfiles(tmp_path)
    assert before["dependencies"][1]["manifest"] == "base.txt"
    (tmp_path / "base.txt").write_text("ms==2.0\n", encoding="utf-8")
    assert lockfiles.read_lockfiles(tmp_path)["fingerprint"] != before["fingerprint"]
    (tmp_path / "base.txt").write_text(f"-i{private}\n", encoding="utf-8")
    assert names(text) == []
    pins = "requests[socks,use_chardet_on_py3] == 2.0.0\nrich [jupyter]===13.0\nms (==1.0)\nflask>=2\n"
    assert names(pins) == ["requests", "rich", "ms"]
    (tmp_path / "requirements.txt").write_text(text, encoding="utf-8")
    # Not looking is no proof that a known vulnerability is gone.
    known = {"fingerprint": "old", "vulns": [{"id": "CVE-1"}], "checkedAt": 1}
    assert signals.fetch_osv_for_checkout(tmp_path, previous=known, http=None, now=100) == known


def test_targeted_check_during_patrol_runs_after_it(tmp_path: Path) -> None:
    class State:
        data = tmp_path

        def inventory_response(self):
            return {"projects": [{"id": p, "repo": "me/" + p} for p in ("alpha", "beta")]}

        def _write_json_atomic(self, path, data):
            pass

    calls = []
    refreshed = threading.Event()

    def github(projects, **kwargs):
        calls.append([p["id"] for p in projects])
        if len(calls) == 1:
            # The agent returns after this patrol has already read GitHub.
            monitor.configure("check", ["alpha"])
            monitor.configure("check", ["alpha"])
        else:
            refreshed.set()
        return {}, []

    monitor = signals.SignalMonitor(State(), health_fetcher=github)
    monitor.check()
    assert refreshed.wait(2)
    assert calls == [["alpha", "beta"], ["alpha"]]


def test_parse_github_repo_extracts_allied_duties_and_waiting_at_court() -> None:
    now = 1_750_000_000.0
    old_iso = github_signals._now_iso(now - 10 * 86400)
    recent_iso = github_signals._now_iso(now - 2 * 86400)
    repo_data = {
        "isPrivate": False,
        "isArchived": False,
        "url": "https://github.com/org/shared",
        "openPrs": {
            "totalCount": 3,
            "nodes": [
                {
                    "number": 10,
                    "title": "Teammate PR requesting viewer review",
                    "url": "https://github.com/org/shared/pull/10",
                    "updatedAt": recent_iso,
                    "mergeable": "MERGEABLE",
                    "isDraft": False,
                    "reviewDecision": "REVIEW_REQUIRED",
                    "author": {"login": "teammate"},
                    "reviewRequests": {"nodes": [{"requestedReviewer": {"login": "me"}}]},
                    "comments": {"nodes": []},
                },
                {
                    "number": 11,
                    "title": "Viewer PR awaiting maintainer quietly",
                    "url": "https://github.com/org/shared/pull/11",
                    "updatedAt": recent_iso,
                    "mergeable": "MERGEABLE",
                    "isDraft": False,
                    "reviewDecision": "REVIEW_REQUIRED",
                    "author": {"login": "me"},
                    "reviewRequests": {"nodes": []},
                    "comments": {"nodes": [{"author": {"login": "me"}, "createdAt": recent_iso}]},
                },
                {
                    "number": 12,
                    "title": "Viewer PR with maintainer changes requested",
                    "url": "https://github.com/org/shared/pull/12",
                    "updatedAt": recent_iso,
                    "mergeable": "MERGEABLE",
                    "isDraft": False,
                    "reviewDecision": "CHANGES_REQUESTED",
                    "author": {"login": "me"},
                    "reviewRequests": {"nodes": []},
                    "comments": {"nodes": [{"author": {"login": "maintainer"}, "createdAt": recent_iso}]},
                },
            ],
        },
        "openIssues": {
            "totalCount": 1,
            "nodes": [
                {
                    "number": 21,
                    "title": "Assigned aging issue",
                    "url": "https://github.com/org/shared/issues/21",
                    "createdAt": old_iso,
                    "author": {"login": "pm"},
                    "assignees": {"nodes": [{"login": "me"}]},
                    "comments": {"totalCount": 1},
                    "labels": {"nodes": []},
                }
            ],
        },
        "releases": {"totalCount": 0, "nodes": []},
    }
    parsed = github_signals._parse_github_repo(repo_data, "org/shared", "me", now)
    assert [p["number"] for p in parsed["reviewDuties"]] == [10]
    assert [i["number"] for i in parsed["assignedDuties"]] == [21]
    assert [p["number"] for p in parsed["ownPrFeedback"]] == [12]
    assert [(p["number"], p["needsReply"]) for p in parsed["waitingAtCourt"]] == [
        (12, True),
        (11, False),
    ]
    assert parsed["waitingAtCourtNeedsReply"] == 1


def test_read_further_paginates_duties_and_preserves_previous_on_pagination_failure() -> None:
    now = 1_750_000_000.0
    recent = github_signals._now_iso(now - 2 * 86400)
    stale = github_signals._now_iso(now - 30 * 86400)
    first_page = {
        "openPrs": {
            "totalCount": 25,
            "pageInfo": {"hasNextPage": True, "endCursor": "c1"},
            "nodes": [
                {
                    "number": 1,
                    "title": "Old stale PR",
                    "url": "https://github.com/org/shared/pull/1",
                    "updatedAt": stale,
                    "mergeable": "MERGEABLE",
                    "isDraft": False,
                    "reviewDecision": "",
                    "author": {"login": "other"},
                    "reviewRequests": {"nodes": []},
                    "comments": {"nodes": []},
                }
            ],
        },
        "openIssues": {"totalCount": 0, "pageInfo": {"hasNextPage": False}, "nodes": []},
        "releases": {"totalCount": 0, "nodes": []},
    }
    second_page = {
        "data": {
            "repository": {
                "page": {
                    "pageInfo": {"hasNextPage": False, "endCursor": "c2"},
                    "nodes": [
                        {
                            "number": 25,
                            "title": "Later-page review request",
                            "url": "https://github.com/org/shared/pull/25",
                            "updatedAt": recent,
                            "mergeable": "MERGEABLE",
                            "isDraft": False,
                            "reviewDecision": "REVIEW_REQUIRED",
                            "author": {"login": "teammate"},
                            "reviewRequests": {"nodes": [{"requestedReviewer": {"login": "me"}}]},
                            "comments": {"nodes": []},
                        }
                    ],
                }
            }
        }
    }

    class Resp:
        stdout = json.dumps(second_page)

    parsed = github_signals._parse_github_repo(first_page, "org/shared", "me", now)
    assert parsed["reviewDuties"] == []
    github_signals._read_further(parsed, first_page, "org/shared", "me", {}, lambda q, v: Resp(), now)
    assert [p["number"] for p in parsed["reviewDuties"]] == [25]

    # When pagination fails, prior duties are preserved rather than falsely cleared.
    def fail_gh(q, v):
        raise OSError("offline")

    parsed_fail = github_signals._parse_github_repo(first_page, "org/shared", "me", now)
    prev = {"reviewDuties": [{"number": 99, "title": "Prior duty"}]}
    github_signals._read_further(parsed_fail, first_page, "org/shared", "me", prev, fail_gh, now)
    assert parsed_fail["reviewDuties"] == prev["reviewDuties"]
    assert "reviewDuties" in parsed_fail["unread"]


def test_waiting_at_court_preserves_reply_needed_prs_past_twelve() -> None:
    now = 1_750_000_000.0
    recent = github_signals._now_iso(now - 2 * 86400)
    calm_prs = [
        {
            "number": n,
            "title": f"Calm PR {n}",
            "url": f"https://github.com/org/ext/pull/{n}",
            "updatedAt": recent,
            "mergeable": "MERGEABLE",
            "isDraft": False,
            "reviewDecision": "",
            "author": {"login": "me"},
            "reviewRequests": {"nodes": []},
            "comments": {"nodes": [{"author": {"login": "me"}, "createdAt": recent}]},
        }
        for n in range(1, 14)
    ]
    reply_pr = {
        "number": 99,
        "title": "Needs reply after 13 calm PRs",
        "url": "https://github.com/org/ext/pull/99",
        "updatedAt": recent,
        "mergeable": "MERGEABLE",
        "isDraft": False,
        "reviewDecision": "CHANGES_REQUESTED",
        "author": {"login": "me"},
        "reviewRequests": {"nodes": []},
        "comments": {"nodes": [{"author": {"login": "maintainer"}, "createdAt": recent}]},
    }
    parsed = github_signals._parse_github_repo(
        {"openPrs": {"totalCount": 14, "nodes": calm_prs + [reply_pr]}},
        "org/ext",
        "me",
        now,
    )
    assert parsed["waitingAtCourtNeedsReply"] == 1
    assert parsed["waitingAtCourt"][0]["number"] == 99
    assert parsed["waitingAtCourt"][0]["needsReply"] is True

    # Also preserved when the reply-needed PR arrives on a later page.
    page1 = {
        "openPrs": {
            "totalCount": 14,
            "pageInfo": {"hasNextPage": True, "endCursor": "c1"},
            "nodes": calm_prs,
        }
    }
    page2 = {
        "data": {
            "repository": {
                "page": {
                    "pageInfo": {"hasNextPage": False, "endCursor": "c2"},
                    "nodes": [reply_pr],
                }
            }
        }
    }

    class Resp:
        stdout = json.dumps(page2)

    paged = github_signals._parse_github_repo(page1, "org/ext", "me", now)
    assert paged["waitingAtCourtNeedsReply"] == 0
    github_signals._read_further(paged, page1, "org/ext", "me", {}, lambda q, v: Resp(), now)
    assert paged["waitingAtCourtNeedsReply"] == 1
    assert paged["waitingAtCourt"][0]["number"] == 99
    assert paged["waitingAtCourt"][0]["needsReply"] is True


def test_bot_comments_do_not_hide_unanswered_maintainer_feedback() -> None:
    now = 1_750_000_000.0
    recent = github_signals._now_iso(now - 2 * 86400)
    pr_with_bot_tail = {
        "number": 42,
        "title": "PR with maintainer feedback followed by bot comment",
        "url": "https://github.com/org/ext/pull/42",
        "updatedAt": recent,
        "mergeable": "MERGEABLE",
        "isDraft": False,
        "reviewDecision": "",
        "author": {"login": "me"},
        "reviewRequests": {"nodes": []},
        "comments": {
            "totalCount": 2,
            "nodes": [
                {"author": {"__typename": "User", "login": "maintainer"}, "createdAt": recent},
                {"author": {"__typename": "Bot", "login": "codecov"}, "createdAt": recent},
            ],
        },
    }
    parsed = github_signals._parse_github_repo(
        {"openPrs": {"totalCount": 1, "nodes": [pr_with_bot_tail]}},
        "org/ext",
        "me",
        now,
    )
    assert parsed["waitingAtCourt"][0]["maintainerReplied"] is True
    assert parsed["waitingAtCourt"][0]["needsReply"] is True
    assert parsed["waitingAtCourtNeedsReply"] == 1
    assert [p["number"] for p in parsed["ownPrFeedback"]] == [42]

    # When 10+ bot comments push the last human comment out of the window,
    # preserve prior feedback instead of treating it as answered.
    bot_flood_pr = {
        **pr_with_bot_tail,
        "comments": {
            "totalCount": 15,
            "nodes": [
                {"author": {"__typename": "Bot", "login": "github-actions"}, "createdAt": recent}
                for _ in range(10)
            ],
        },
    }
    repo_data = {
        "openPrs": {
            "totalCount": 1,
            "pageInfo": {"hasNextPage": False},
            "nodes": [bot_flood_pr],
        }
    }
    flooded = github_signals._parse_github_repo(repo_data, "org/ext", "me", now)
    prev = {
        "ownPrFeedback": [{"number": 42, "needsReply": True}],
        "waitingAtCourt": [{"number": 42, "needsReply": True}],
        "waitingAtCourtNeedsReply": 1,
    }
    github_signals._read_further(flooded, repo_data, "org/ext", "me", prev, lambda q, v: None, now)
    assert flooded["ownPrFeedback"] == prev["ownPrFeedback"]
    assert flooded["waitingAtCourt"] == prev["waitingAtCourt"]
    assert flooded["waitingAtCourtNeedsReply"] == 1
    assert "ownPrFeedback" in flooded["unread"]
    assert "waitingAtCourt" in flooded["unread"]


def test_truncated_review_requests_and_assignees_preserve_prior_duties() -> None:
    now = 1_750_000_000.0
    recent = github_signals._now_iso(now - 2 * 86400)
    old = github_signals._now_iso(now - 20 * 86400)
    repo_data = {
        "openPrs": {
            "totalCount": 1,
            "pageInfo": {"hasNextPage": False},
            "nodes": [
                {
                    "number": 7,
                    "title": "Large team PR",
                    "url": "https://github.com/org/shared/pull/7",
                    "updatedAt": recent,
                    "mergeable": "MERGEABLE",
                    "isDraft": False,
                    "reviewDecision": "REVIEW_REQUIRED",
                    "author": {"login": "teammate"},
                    "reviewRequests": {
                        "totalCount": 60,
                        "pageInfo": {"hasNextPage": True},
                        "nodes": [{"requestedReviewer": {"login": "someone-else"}}],
                    },
                    "comments": {"totalCount": 0, "nodes": []},
                }
            ],
        },
        "openIssues": {
            "totalCount": 1,
            "pageInfo": {"hasNextPage": False},
            "nodes": [
                {
                    "number": 8,
                    "title": "Crowded issue",
                    "url": "https://github.com/org/shared/issues/8",
                    "createdAt": old,
                    "author": {"login": "pm"},
                    "assignees": {
                        "totalCount": 60,
                        "pageInfo": {"hasNextPage": True},
                        "nodes": [{"login": "someone-else"}],
                    },
                    "comments": {"totalCount": 1},
                    "labels": {"nodes": []},
                }
            ],
        },
    }
    parsed = github_signals._parse_github_repo(repo_data, "org/shared", "me", now)
    prev = {
        "reviewDuties": [{"number": 7, "title": "Large team PR"}],
        "assignedDuties": [{"number": 8, "title": "Crowded issue"}],
    }
    github_signals._read_further(parsed, repo_data, "org/shared", "me", prev, lambda q, v: None, now)
    assert parsed["reviewDuties"] == prev["reviewDuties"]
    assert parsed["assignedDuties"] == prev["assignedDuties"]
    assert "reviewDuties" in parsed["unread"]
    assert "assignedDuties" in parsed["unread"]


def test_commented_reviews_and_inline_review_threads_require_reply() -> None:
    now = 1_750_000_000.0
    t1 = github_signals._now_iso(now - 3 * 86400)
    t2 = github_signals._now_iso(now - 2 * 86400)
    base_pr = {
        "number": 55,
        "title": "PR with inline feedback",
        "url": "https://github.com/org/ext/pull/55",
        "updatedAt": t2,
        "mergeable": "MERGEABLE",
        "isDraft": False,
        "reviewDecision": "",
        "author": {"login": "me"},
        "reviewRequests": {"nodes": []},
        "comments": {"totalCount": 0, "nodes": []},
    }

    # Unresolved inline review thread from maintainer sets needsReply=True.
    pr_inline = {
        **base_pr,
        "reviewThreads": {
            "totalCount": 1,
            "pageInfo": {"hasNextPage": False},
            "nodes": [
                {
                    "isResolved": False,
                    "comments": {
                        "totalCount": 1,
                        "nodes": [
                            {"author": {"__typename": "User", "login": "maintainer"}, "createdAt": t1}
                        ],
                    },
                }
            ],
        },
    }
    parsed = github_signals._parse_github_repo({"openPrs": {"totalCount": 1, "nodes": [pr_inline]}}, "org/ext", "me", now)
    assert parsed["waitingAtCourt"][0]["needsReply"] is True
    assert parsed["waitingAtCourtNeedsReply"] == 1

    # COMMENTED review without CHANGES_REQUESTED also sets needsReply=True until viewer replies.
    pr_commented = {
        **base_pr,
        "reviews": {
            "totalCount": 1,
            "nodes": [
                {"author": {"__typename": "User", "login": "maintainer"}, "state": "COMMENTED", "submittedAt": t1}
            ],
        },
    }
    parsed2 = github_signals._parse_github_repo({"openPrs": {"totalCount": 1, "nodes": [pr_commented]}}, "org/ext", "me", now)
    assert parsed2["waitingAtCourt"][0]["needsReply"] is True

    # Viewer reply after the COMMENTED review clears needsReply.
    pr_answered = {
        **pr_commented,
        "comments": {
            "totalCount": 1,
            "nodes": [{"author": {"__typename": "User", "login": "me"}, "createdAt": t2}],
        },
    }
    parsed3 = github_signals._parse_github_repo({"openPrs": {"totalCount": 1, "nodes": [pr_answered]}}, "org/ext", "me", now)
    assert parsed3["waitingAtCourt"][0]["needsReply"] is False
    assert parsed3["waitingAtCourtNeedsReply"] == 0

    # Answering a maintainer's inline review comment inside the review thread
    # clears the accompanying COMMENTED review without needing a conversation comment.
    pr_inline_answered = {
        **base_pr,
        "reviews": {
            "totalCount": 1,
            "nodes": [
                {
                    "author": {"__typename": "User", "login": "maintainer"},
                    "state": "COMMENTED",
                    "submittedAt": t1,
                    "body": "",
                    "comments": {"totalCount": 1},
                }
            ],
        },
        "reviewThreads": {
            "totalCount": 1,
            "pageInfo": {"hasNextPage": False},
            "nodes": [
                {
                    "isResolved": True,
                    "comments": {
                        "totalCount": 2,
                        "nodes": [
                            {"author": {"__typename": "User", "login": "maintainer"}, "createdAt": t1},
                            {"author": {"__typename": "User", "login": "me"}, "createdAt": t2},
                        ],
                    },
                }
            ],
        },
    }
    parsed4 = github_signals._parse_github_repo({"openPrs": {"totalCount": 1, "nodes": [pr_inline_answered]}}, "org/ext", "me", now)
    assert parsed4["waitingAtCourt"][0]["needsReply"] is False

    # Replying to reviewer B's inline thread must NOT clear reviewer A's nonempty
    # review-body feedback.
    pr_mixed_reviewers = {
        **base_pr,
        "reviews": {
            "totalCount": 3,
            "nodes": [
                {
                    "author": {"__typename": "User", "login": "reviewer-a"},
                    "state": "COMMENTED",
                    "submittedAt": t1,
                    "body": "Please clarify the API contract.",
                    "comments": {"totalCount": 0},
                },
                {
                    "author": {"__typename": "User", "login": "reviewer-b"},
                    "state": "COMMENTED",
                    "submittedAt": t1,
                    "body": "",
                    "comments": {"totalCount": 1},
                },
                {
                    "author": {"__typename": "User", "login": "me"},
                    "state": "COMMENTED",
                    "submittedAt": t2,
                    "body": "",
                    "comments": {"totalCount": 1},
                },
            ],
        },
        "reviewThreads": {
            "totalCount": 1,
            "pageInfo": {"hasNextPage": False},
            "nodes": [
                {
                    "isResolved": True,
                    "comments": {
                        "totalCount": 2,
                        "nodes": [
                            {"author": {"__typename": "User", "login": "reviewer-b"}, "createdAt": t1},
                            {"author": {"__typename": "User", "login": "me"}, "createdAt": t2},
                        ],
                    },
                }
            ],
        },
    }
    parsed_mixed = github_signals._parse_github_repo({"openPrs": {"totalCount": 1, "nodes": [pr_mixed_reviewers]}}, "org/ext", "me", now)
    assert parsed_mixed["waitingAtCourt"][0]["needsReply"] is True
    assert parsed_mixed["waitingAtCourtNeedsReply"] == 1

    # Truncated reviews containing a human APPROVED + bots (with no viewer reply)
    # stay uncertain so prior review-feedback duties are preserved.
    pr_trunc_reviews = {
        **base_pr,
        "reviews": {
            "totalCount": 15,
            "nodes": [
                {"author": {"__typename": "User", "login": "approver"}, "state": "APPROVED", "submittedAt": t2},
                *[
                    {"author": {"__typename": "Bot", "login": "bot"}, "state": "COMMENTED", "submittedAt": t2}
                    for _ in range(9)
                ],
            ],
        },
    }
    repo_trunc = {"openPrs": {"totalCount": 1, "pageInfo": {"hasNextPage": False}, "nodes": [pr_trunc_reviews]}}
    parsed_trunc = github_signals._parse_github_repo(repo_trunc, "org/ext", "me", now)
    prev = {
        "ownPrFeedback": [{"number": 55, "needsReply": True}],
        "waitingAtCourt": [{"number": 55, "needsReply": True}],
        "waitingAtCourtNeedsReply": 1,
    }
    github_signals._read_further(parsed_trunc, repo_trunc, "org/ext", "me", prev, lambda q, v: None, now)
    assert parsed_trunc["ownPrFeedback"] == prev["ownPrFeedback"]
    assert parsed_trunc["waitingAtCourt"] == prev["waitingAtCourt"]
    assert "ownPrFeedback" in parsed_trunc["unread"]
    assert "waitingAtCourt" in parsed_trunc["unread"]


def test_assigned_duty_clears_when_issue_has_recent_activity() -> None:
    now = 1_750_000_000.0
    old = github_signals._now_iso(now - 30 * 86400)
    recent = github_signals._now_iso(now - 1 * 86400)
    issue = {
        "number": 31,
        "title": "Long-running assigned issue",
        "url": "https://github.com/org/shared/issues/31",
        "createdAt": old,
        "updatedAt": old,
        "author": {"login": "pm"},
        "assignees": {"nodes": [{"login": "me"}]},
        "comments": {"totalCount": 1},
        "labels": {"nodes": []},
    }
    quiet = github_signals._parse_github_repo({"openIssues": {"totalCount": 1, "nodes": [issue]}}, "org/shared", "me", now)
    assert [i["number"] for i in quiet["assignedDuties"]] == [31]

    # Posting a fresh status update advances updatedAt and clears assignedDuties.
    tended = github_signals._parse_github_repo(
        {"openIssues": {"totalCount": 1, "nodes": [{**issue, "updatedAt": recent}]}},
        "org/shared",
        "me",
        now,
    )
    assert tended["assignedDuties"] == []


def test_unreadable_nested_review_connections_preserve_prior_feedback() -> None:
    now = 1_750_000_000.0
    recent = github_signals._now_iso(now - 2 * 86400)
    pr_null_reviews = {
        "number": 71,
        "title": "PR with partial GraphQL null reviews",
        "url": "https://github.com/org/ext/pull/71",
        "updatedAt": recent,
        "mergeable": "MERGEABLE",
        "isDraft": False,
        "reviewDecision": "",
        "author": {"login": "me"},
        "reviewRequests": {"totalCount": 0, "nodes": []},
        "comments": {"totalCount": 0, "nodes": []},
        "reviews": None,
        "reviewThreads": {"totalCount": 0, "pageInfo": {"hasNextPage": False}, "nodes": []},
    }
    repo_data = {
        "openPrs": {
            "totalCount": 1,
            "pageInfo": {"hasNextPage": False},
            "nodes": [pr_null_reviews],
        }
    }
    parsed = github_signals._parse_github_repo(repo_data, "org/ext", "me", now)
    prev = {
        "ownPrFeedback": [{"number": 71, "needsReply": True}],
        "waitingAtCourt": [{"number": 71, "needsReply": True}],
        "waitingAtCourtNeedsReply": 1,
    }
    github_signals._read_further(parsed, repo_data, "org/ext", "me", prev, lambda q, v: None, now)
    assert parsed["ownPrFeedback"] == prev["ownPrFeedback"]
    assert parsed["waitingAtCourt"] == prev["waitingAtCourt"]
    assert parsed["waitingAtCourtNeedsReply"] == 1
    assert "ownPrFeedback" in parsed["unread"]
    assert "waitingAtCourt" in parsed["unread"]

    # Null reviewRequests on a teammate PR also preserves prior reviewDuties.
    pr_null_reqs = {
        **pr_null_reviews,
        "number": 72,
        "author": {"login": "teammate"},
        "reviewRequests": None,
        "reviews": {"totalCount": 0, "nodes": []},
    }
    repo_reqs = {
        "openPrs": {"totalCount": 1, "pageInfo": {"hasNextPage": False}, "nodes": [pr_null_reqs]}
    }
    parsed_reqs = github_signals._parse_github_repo(repo_reqs, "org/ext", "me", now)
    prev_reqs = {"reviewDuties": [{"number": 72}]}
    github_signals._read_further(parsed_reqs, repo_reqs, "org/ext", "me", prev_reqs, lambda q, v: None, now)
    assert parsed_reqs["reviewDuties"] == prev_reqs["reviewDuties"]
    assert "reviewDuties" in parsed_reqs["unread"]
