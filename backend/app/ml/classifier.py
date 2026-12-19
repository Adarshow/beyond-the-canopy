"""Fit and look up separate cosine prototypes for each modality and encoder."""

import json
import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import numpy as np

from app.ml.embeddings import artifact_dir, media_digest, normalize

FORMAT_VERSION = 1


@dataclass(frozen=True)
class Match:
    candidates: list[dict]
    distance: float | None
    environmental: dict[str, float]

    @property
    def known(self) -> float:
        return self.candidates[0]["score"] if self.candidates else 0.0


class Catalogue:
    def __init__(self, entries=(), revision="no-reference"):
        self.revision = revision
        self.spaces = {}
        for entry in entries:
            kind = entry["kind"]
            name = entry["label"]
            if kind not in ("wildlife", "noise") or not isinstance(name, str) or not name.strip():
                raise ValueError("Invalid recognition reference entry.")
            if kind == "wildlife" and (not entry.get("species_id") or len(entry["species_id"]) > 128 or len(name) > 128):
                raise ValueError("Invalid species ID or display name in the recognition reference.")
            self.spaces.setdefault(entry["space"], []).append((entry, normalize(entry["embedding"])))

    def has_wildlife(self, space: str) -> bool:
        return any(entry["kind"] == "wildlife" for entry, _ in self.spaces.get(space, ()))

    def match(self, space: str, vector: np.ndarray) -> Match:
        candidates, environmental, distances = [], {}, []
        unit = normalize(vector)
        for entry, prototype in self.spaces.get(space, ()):
            if unit.shape != prototype.shape:
                raise ValueError(f"Reference dimensions do not match encoder space {space}. Rebuild the catalogue.")
            similarity = float(np.clip(np.dot(unit, prototype), -1, 1))
            score = max(0, similarity)
            if entry["kind"] == "noise":
                environmental[entry["label"]] = score
            else:
                distances.append(1 - similarity)
                candidates.append({"species_id": entry["species_id"], "species_name": entry["label"], "score": score})
        return Match(
            sorted(candidates, key=lambda item: (-item["score"], item["species_id"])),
            min(distances, default=None), environmental,
        )


def catalogue_path() -> Path:
    return Path(os.getenv("OOTY_REFERENCE_CATALOGUE", artifact_dir() / "recognition-reference.json")).resolve()


@lru_cache(maxsize=4)
def _load(path: Path, modified: int, size: int) -> Catalogue:
    payload = json.loads(path.read_text(encoding="utf-8"))
    if payload.get("format_version") != FORMAT_VERSION:
        raise ValueError("Unsupported recognition catalogue version.")
    return Catalogue(payload["entries"], media_digest(path)[:16])


def load_catalogue() -> Catalogue:
    path = catalogue_path()
    try:
        stat = path.stat()
    except FileNotFoundError:
        return Catalogue()
    return _load(path, stat.st_mtime_ns, stat.st_size)


def prototype(vectors: list[np.ndarray]) -> list[float]:
    return normalize(np.mean([normalize(vector) for vector in vectors], axis=0)).tolist()


def reference_signal(match: Match) -> tuple[float, float, str | None]:
    if not match.environmental:
        return match.known, 0.0, None
    noise_label = max(match.environmental, key=match.environmental.get)
    noise = match.environmental[noise_label]
    # Similarity shared by wildlife and noise prototypes is weak evidence for either group.
    if match.known >= 0.55 and noise >= 0.55 and abs(match.known - noise) < 0.08:
        return match.known * 0.6, noise * 0.6, noise_label
    if match.known > noise:
        return match.known, noise * 0.6, noise_label
    return match.known * 0.6, noise, noise_label
