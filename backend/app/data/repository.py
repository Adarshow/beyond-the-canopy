import sqlite3
from contextlib import contextmanager
from pathlib import Path

from app.data.schemas import AnalysisResponse, Evidence, Observation, Species

SCHEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS preferences (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS species (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS observations (
    id TEXT PRIMARY KEY,
    event_id TEXT REFERENCES events(id),
    payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS observations_event ON observations(event_id);
CREATE TABLE IF NOT EXISTS media_files (
    observation_id TEXT NOT NULL REFERENCES observations(id) ON DELETE CASCADE,
    modality TEXT NOT NULL,
    path TEXT NOT NULL,
    digest TEXT,
    PRIMARY KEY (observation_id, modality)
);
CREATE UNIQUE INDEX IF NOT EXISTS imported_files ON media_files(digest) WHERE digest IS NOT NULL;
CREATE TABLE IF NOT EXISTS analyses (
    observation_id TEXT PRIMARY KEY REFERENCES observations(id) ON DELETE CASCADE,
    payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS embeddings (
    observation_id TEXT NOT NULL REFERENCES analyses(observation_id) ON DELETE CASCADE,
    modality TEXT NOT NULL,
    evidence TEXT NOT NULL,
    PRIMARY KEY (observation_id, modality)
);
CREATE TABLE IF NOT EXISTS clusters (
    id TEXT PRIMARY KEY,
    payload TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cluster_members (
    cluster_id TEXT NOT NULL REFERENCES clusters(id) ON DELETE CASCADE,
    observation_id TEXT NOT NULL REFERENCES observations(id) ON DELETE CASCADE,
    PRIMARY KEY (cluster_id, observation_id)
);
CREATE INDEX IF NOT EXISTS cluster_member_observation ON cluster_members(observation_id);
CREATE TABLE IF NOT EXISTS observation_reviews (
    observation_id TEXT PRIMARY KEY REFERENCES observations(id) ON DELETE CASCADE,
    decision TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cluster_reviews (cluster_id TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS cluster_outliers (payload TEXT NOT NULL);
"""


class Repository:
    def __init__(self, path: Path):
        self.path = path

    def initialize(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.session() as connection:
            connection.executescript(SCHEMA)

    @contextmanager
    def session(self, *, write: bool = False):
        connection = sqlite3.connect(self.path, timeout=30)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys=ON")
        try:
            with connection:
                connection.execute("BEGIN IMMEDIATE" if write else "BEGIN")
                yield connection
        finally:
            connection.close()


def _models(connection, query, model, params=()):
    return [model.model_validate_json(row[0]) for row in connection.execute(query, params)]


def observations(connection) -> list[Observation]:
    return _models(connection, "SELECT payload FROM observations ORDER BY id", Observation)


def observation(connection, observation_id: str) -> Observation | None:
    rows = _models(connection, "SELECT payload FROM observations WHERE id=?", Observation, (observation_id,))
    return rows[0] if rows else None


def species_catalogue(connection) -> list[Species]:
    return _models(connection, "SELECT payload FROM species ORDER BY id", Species)


def put_species(connection, species: Species) -> None:
    connection.execute(
        "INSERT INTO species VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",
        (species.species_id, species.model_dump_json()),
    )


def add_observation(connection, item: Observation, paths: dict[str, Path], digest: str | None = None) -> None:
    if item.event_id:
        connection.execute("INSERT OR IGNORE INTO events VALUES (?)", (item.event_id,))
    connection.execute(
        "INSERT INTO observations VALUES (?, ?, ?)", (item.id, item.event_id, item.model_dump_json())
    )
    connection.executemany(
        "INSERT INTO media_files VALUES (?, ?, ?, ?)",
        [(item.id, modality, str(path), digest) for modality, path in paths.items()],
    )


def digest_exists(connection, digest: str) -> bool:
    return connection.execute("SELECT 1 FROM media_files WHERE digest=?", (digest,)).fetchone() is not None


def media_paths(connection, observation_id: str) -> dict[str, Path]:
    return {
        row["modality"]: Path(row["path"])
        for row in connection.execute(
            "SELECT modality, path FROM media_files WHERE observation_id=?", (observation_id,)
        )
    }


def analyses(connection) -> list[AnalysisResponse]:
    return _models(connection, "SELECT payload FROM analyses ORDER BY observation_id", AnalysisResponse)


def analysis(connection, observation_id: str) -> AnalysisResponse | None:
    rows = _models(connection, "SELECT payload FROM analyses WHERE observation_id=?", AnalysisResponse, (observation_id,))
    return rows[0] if rows else None


def put_analysis(connection, item: Observation, result: AnalysisResponse, evidence: list[Evidence]) -> None:
    if connection.execute("SELECT 1 FROM embeddings WHERE observation_id=?", (item.id,)).fetchone():
        connection.execute("DELETE FROM clusters")
        connection.execute("DELETE FROM cluster_outliers")
    item = item.model_copy(update={"analysis_status": result.status, "quality_score": result.scores.quality})
    connection.execute("UPDATE observations SET payload=? WHERE id=?", (item.model_dump_json(), item.id))
    connection.execute(
        "INSERT INTO analyses VALUES (?, ?) ON CONFLICT(observation_id) DO UPDATE SET payload=excluded.payload",
        (item.id, result.model_dump_json()),
    )
    connection.execute("DELETE FROM embeddings WHERE observation_id=?", (item.id,))
    connection.executemany(
        "INSERT INTO embeddings VALUES (?, ?, ?)",
        [(item.id, entry.modality, entry.model_dump_json()) for entry in evidence if entry.embedding],
    )
