"""Vector validation and content-addressed inference artifacts."""

import hashlib
import json
import os
import tempfile
from contextvars import ContextVar
from pathlib import Path
from threading import Lock

import numpy as np
from PIL import Image

from app import config

# Adapter instances are shared by FastAPI workers within one process.
model_lock = Lock()
recognition_artifacts: ContextVar[Path | None] = ContextVar("recognition_artifacts", default=None)


def artifact_dir() -> Path:
    return recognition_artifacts.get() or config.ARTIFACTS


def media_dir() -> Path:
    return artifact_dir() / "media"


def normalize(vector) -> np.ndarray:
    values = np.asarray(vector, dtype=np.float64)
    if values.ndim != 1 or values.size == 0 or not np.all(np.isfinite(values)):
        raise ValueError("Expected one nonempty, finite embedding vector.")
    scale = np.max(np.abs(values))
    if not scale:
        raise ValueError("Embedding is zero.")
    values = values / scale
    return values / np.linalg.norm(values)


def media_digest(path: Path) -> str:
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def cache_key(*parts) -> str:
    return hashlib.sha256(json.dumps(parts, sort_keys=True).encode("utf-8")).hexdigest()


def write_json(path: Path, payload) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, filename = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    temp = Path(filename)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, allow_nan=False, separators=(",", ":"))
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def save_png(image: Image.Image, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, filename = tempfile.mkstemp(dir=path.parent, suffix=".png")
    temp = Path(filename)
    try:
        with os.fdopen(descriptor, "wb") as handle:
            image.save(handle, format="PNG")
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)


def cached_result(modality: str, key: str):
    path = artifact_dir() / "ml-cache" / modality / f"{key}.json"
    try:
        result = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return path, None
    if not isinstance(result, dict) or result.get("modality") != modality:
        return path, None
    if any(
        not url.startswith("/media/ml/") or not (media_dir() / url.removeprefix("/media/")).is_file()
        for url in result.get("assets", {}).values()
    ):
        return path, None
    return path, result
