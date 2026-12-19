import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DATASETS = Path(os.getenv("OOTY_DATASETS_DIR", ROOT / "datasets")).resolve()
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
