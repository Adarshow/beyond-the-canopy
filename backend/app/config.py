import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def load_env_file(path: Path = Path(__file__).resolve().parents[1] / ".env") -> None:
    """Apply backend/.env unless the process already set the variable."""
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip())


load_env_file()
DATASETS = Path(os.getenv("OOTY_DATASETS_DIR", ROOT / "datasets")).resolve()
GHOST_DATASETS = Path(os.getenv("OOTY_GHOST_DATASETS_DIR", ROOT / "PS2_THE_GHOST_POPULATION_Datasets_Final")).resolve()
ARTIFACTS = Path(os.getenv("OOTY_ARTIFACTS_DIR", ROOT / "artifacts")).resolve()
DATABASE = Path(os.getenv("OOTY_DATABASE", ARTIFACTS / "ooty.sqlite3")).resolve()
MEDIA = ARTIFACTS / "media"
EMBEDDINGS = ARTIFACTS / "embeddings"
MAX_UPLOAD_BYTES = int(os.getenv("OOTY_MAX_UPLOAD_BYTES", 50 * 1024 * 1024))
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "OOTY_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
    ).split(",")
    if origin.strip()
]
