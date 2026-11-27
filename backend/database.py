import json
import os
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4


def timestamp():
    return datetime.now(timezone.utc).isoformat()


def new_id():
    return uuid4().hex


def dumps(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False)


@contextmanager
def database(write=False):
    path = Path(os.environ.get("BIO_BENCH_DB", Path(__file__).parent / "data" / "bio-bench.sqlite3"))
    path.parent.mkdir(exist_ok=True, parents=True)
    connection = sqlite3.connect(path, timeout=10)
    connection.row_factory = sqlite3.Row
    try:
        connection.executescript("""
            CREATE TABLE IF NOT EXISTS projects (
                id TEXT PRIMARY KEY, name TEXT NOT NULL, current_revision_id TEXT,
                next_atom INTEGER NOT NULL DEFAULT 1, protein TEXT
            );
            CREATE TABLE IF NOT EXISTS revisions (
                id TEXT PRIMARY KEY, project_id TEXT NOT NULL, parent_id TEXT,
                action TEXT NOT NULL, created_at TEXT NOT NULL, molecule TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS revisions_project ON revisions(project_id);
            CREATE TABLE IF NOT EXISTS previews (
                id TEXT PRIMARY KEY, project_id TEXT NOT NULL, base_revision_id TEXT NOT NULL,
                next_atom INTEGER NOT NULL, molecule TEXT NOT NULL, warnings TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS annotations (
                id TEXT PRIMARY KEY, project_id TEXT NOT NULL, annotation TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS messages (
                project_id TEXT NOT NULL, revision_id TEXT, role TEXT NOT NULL,
                content TEXT NOT NULL, created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS messages_project_revision ON messages(project_id, revision_id);
            CREATE TABLE IF NOT EXISTS protein_messages (
                protein_id TEXT NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS protein_messages_protein ON protein_messages(protein_id);
        """)
        connection.execute("BEGIN IMMEDIATE" if write else "BEGIN")
        yield connection
        connection.commit()
    finally:
        connection.close()
