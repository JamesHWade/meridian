from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from t3_projects import T3Error, checkout, default_provider, linked_projects


def _git_checkout(root: Path, relative: str) -> Path:
    path = root.joinpath(*relative.split("/"))
    path.mkdir(parents=True)
    (path / ".git").mkdir()
    return path


def _t3_db(home: Path, rows: list[tuple[object, ...]]) -> Path:
    database = home / "userdata" / "statev2.sqlite"
    database.parent.mkdir(parents=True)
    connection = sqlite3.connect(database)
    connection.executescript(
        """
        CREATE TABLE projection_projects (
          project_id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          workspace_root TEXT NOT NULL,
          scripts_json TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          deleted_at TEXT,
          archived_at TEXT,
          default_model_selection_json TEXT
        );
        """
    )
    for project_id, workspace_root, deleted_at, archived_at, *default in rows:
        connection.execute(
            """
            INSERT INTO projection_projects
              (project_id, title, workspace_root, scripts_json,
               created_at, updated_at, deleted_at, archived_at,
               default_model_selection_json)
            VALUES (?, 'synthetic', ?, '{}', 'now', 'now', ?, ?, ?)
            """,
            (
                project_id,
                workspace_root,
                deleted_at,
                archived_at,
                default[0] if default else None,
            ),
        )
    connection.commit()
    connection.close()
    return database


def test_checkout_accepts_only_direct_non_symlinked_git_checkouts(
    tmp_path: Path,
) -> None:
    _git_checkout(tmp_path, "tidepool")
    _git_checkout(tmp_path, "lab/inkwell")

    assert (
        checkout(tmp_path, [{"id": "tidepool", "path": "tidepool"}], "tidepool")
        == tmp_path / "tidepool"
    )
    assert (
        checkout(
            tmp_path,
            [{"id": "inkwell", "path": "lab/inkwell", "group": "lab"}],
            "inkwell",
        )
        == tmp_path / "lab" / "inkwell"
    )
    # Only a folder the scanner calls a group may hold a checkout.
    for group in (None, "Projects", "other"):
        with pytest.raises(ValueError):
            checkout(
                tmp_path,
                [{"id": "inkwell", "path": "lab/inkwell", "group": group}],
                "inkwell",
            )


@pytest.mark.parametrize("key", ["", " ", ".", "..", "a/b", "a\\b"])
def test_checkout_rejects_invalid_keys(tmp_path: Path, key: str) -> None:
    with pytest.raises(ValueError):
        checkout(tmp_path, [{"id": "tidepool", "path": "tidepool"}], key)


@pytest.mark.parametrize(
    "relative",
    ["", ".", "../tidepool", "tidepool/child", "lab/../tidepool"],
)
def test_checkout_rejects_stale_or_traversal_paths(
    tmp_path: Path, relative: str
) -> None:
    with pytest.raises(ValueError):
        checkout(tmp_path, [{"id": "bad", "path": relative}], "bad")


def test_checkout_rejects_symlinked_checkout_and_git_marker(tmp_path: Path) -> None:
    target = _git_checkout(tmp_path, "real")
    (tmp_path / "linked").symlink_to(target, target_is_directory=True)
    with pytest.raises(ValueError):
        checkout(tmp_path, [{"id": "linked", "path": "linked"}], "linked")

    marker_target = tmp_path / "git-marker"
    marker_target.mkdir()
    checkout_path = tmp_path / "marker-link"
    checkout_path.mkdir()
    (checkout_path / ".git").symlink_to(marker_target, target_is_directory=True)
    with pytest.raises(ValueError):
        checkout(tmp_path, [{"id": "marker", "path": "marker-link"}], "marker")


def test_linked_projects_matches_exact_active_workspace_only(tmp_path: Path) -> None:
    tidepool = _git_checkout(tmp_path, "tidepool")
    inkwell = _git_checkout(tmp_path, "lab/inkwell")
    _git_checkout(tmp_path, "stale")
    home = tmp_path / "t3-home"
    _t3_db(
        home,
        [
            ("t3-tidepool", str(tidepool), None, None, '{"model":"x"}'),
            ("t3-inkwell", str(inkwell), None, None),
            ("t3-stale", str(tmp_path / "missing"), None, None),
            ("t3-archived", str(tmp_path / "stale"), None, "2026-01-01"),
            ("t3-deleted", str(tmp_path / "stale"), "2026-01-01", None),
            ("t3-parent", str(tmp_path), None, None),
        ],
    )

    assert linked_projects(
        home,
        tmp_path,
        [
            {"id": "tidepool", "path": "tidepool"},
            {"id": "inkwell", "path": "lab/inkwell", "group": "lab"},
            {"id": "stale", "path": "stale"},
        ],
    ) == {"tidepool": ("t3-tidepool", True), "inkwell": ("t3-inkwell", False)}


def test_linked_projects_fails_closed_on_duplicate_t3_rows(tmp_path: Path) -> None:
    project = _git_checkout(tmp_path, "tidepool")
    home = tmp_path / "t3-home"
    database = home / "userdata" / "statev2.sqlite"
    database.parent.mkdir(parents=True)
    connection = sqlite3.connect(database)
    connection.execute(
        """
        CREATE TABLE projection_projects (
          project_id TEXT NOT NULL, title TEXT NOT NULL,
          workspace_root TEXT NOT NULL, scripts_json TEXT NOT NULL,
          created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
          deleted_at TEXT, archived_at TEXT,
          default_model_selection_json TEXT
        )
        """
    )
    connection.executemany(
        """
        INSERT INTO projection_projects
          (project_id, title, workspace_root, scripts_json,
           created_at, updated_at, deleted_at, archived_at,
           default_model_selection_json)
        VALUES (?, 'synthetic', ?, '{}', 'now', 'now', NULL, NULL, NULL)
        """,
        [
            ("t3-one", str(project)),
            ("t3-two", str(project)),
            ("t3-same", str(tmp_path / "other")),
            ("t3-same", str(project)),
        ],
    )
    connection.commit()
    connection.close()

    assert (
        linked_projects(home, tmp_path, [{"id": "tidepool", "path": "tidepool"}]) == {}
    )


def test_linked_projects_raises_friendly_error_for_missing_or_incompatible_db(
    tmp_path: Path,
) -> None:
    _git_checkout(tmp_path, "tidepool")
    with pytest.raises(T3Error, match="^T3 project metadata is unavailable\\.$"):
        linked_projects(
            tmp_path / "missing-home",
            tmp_path,
            [{"id": "tidepool", "path": "tidepool"}],
        )

    home = tmp_path / "broken-home"
    database = home / "userdata" / "statev2.sqlite"
    database.parent.mkdir(parents=True)
    database.write_text("not sqlite", encoding="utf-8")
    with pytest.raises(T3Error, match="^T3 project metadata is unavailable\\.$"):
        linked_projects(home, tmp_path, [{"id": "tidepool", "path": "tidepool"}])


def test_default_provider_is_empty_unless_the_project_names_one(
    tmp_path: Path,
) -> None:
    home = tmp_path / "t3"
    assert default_provider(home, "one") == ""
    _t3_db(
        home,
        [
            ("one", "/one", None, None, '{"instanceId": "codex"}'),
            ("two", "/two", None, None, None),
            ("three", "/three", None, None, "not json"),
            ("four", "/four", None, None, '{"instanceId": 4}'),
        ],
    )
    assert default_provider(home, "one") == "codex"
    for project in ("two", "three", "four", "missing"):
        assert default_provider(home, project) == ""
