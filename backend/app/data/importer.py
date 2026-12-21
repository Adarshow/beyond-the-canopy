import csv
import hashlib
import re
import sqlite3
from pathlib import Path

from PIL import Image
from pydantic import ValidationError

from app.data import repository as data
from app.data.audio_io import MP3_SUFFIXES, open_audio, sniff_audio_suffix
from app.data.schemas import ImportRequest, Observation, Species

EXTENSIONS = {
    "audio": {".wav", ".flac", ".ogg", ".mp3", ".mpga", ".mp2", ".mpeg", ".aif", ".aiff"},
    "image": {".jpg", ".jpeg", ".png", ".webp", ".tif", ".tiff", ".bmp"},
}
CONTENT_SUFFIXES = {
    "audio/wav": ".wav",
    "audio/x-wav": ".wav",
    "audio/wave": ".wav",
    "audio/flac": ".flac",
    "audio/ogg": ".ogg",
    "audio/mpeg": ".mp3",
    "audio/mp3": ".mp3",
    "audio/x-mpeg": ".mp3",
    "audio/mpeg3": ".mp3",
    "audio/aiff": ".aiff",
    "audio/x-aiff": ".aiff",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/tiff": ".tif",
    "image/bmp": ".bmp",
}
PATH_COLUMNS = ("file_path", "filename", "file", "path", "media_path")


def contained_path(root: Path, relative: str) -> Path:
    candidate = (root / relative).resolve()
    if not candidate.is_relative_to(root):
        raise ValueError("Path must stay inside the configured root.")
    return candidate


def media_type(path: Path) -> str | None:
    suffix = path.suffix.lower()
    return next((kind for kind, extensions in EXTENSIONS.items() if suffix in extensions), None)


def upload_suffix(filename: str | None, header: bytes, content_type: str | None, modality: str) -> str | None:
    suffix = Path(filename or "").suffix.lower()
    if suffix in EXTENSIONS[modality]:
        return ".mp3" if suffix in MP3_SUFFIXES else suffix
    sniffed = sniff_audio_suffix(header, content_type) if modality == "audio" else None
    if sniffed in EXTENSIONS[modality]:
        return sniffed
    mime = (content_type or "").split(";")[0].strip().lower()
    mapped = CONTENT_SUFFIXES.get(mime)
    return mapped if mapped in EXTENSIONS[modality] else None


def verify_media(path: Path, modality: str) -> None:
    if media_type(path) != modality:
        raise ValueError(f"Expected a supported {modality} file.")
    if modality == "image":
        with Image.open(path) as image:
            image.load()
    else:
        with open_audio(path) as clip:
            frames = 0
            while True:
                block = clip.read(65536)
                if not len(block):
                    break
                frames += len(block)
            if not frames:
                raise ValueError("Audio file is empty.")


def csv_rows(path: Path):
    with path.open(encoding="utf-8-sig", newline="") as file:
        for number, row in enumerate(csv.DictReader(file), start=2):
            yield number, {
                re.sub(r"[^a-z0-9]+", "_", key.strip().lower()).strip("_"): value.strip()
                for key, value in row.items() if key and isinstance(value, str) and value.strip()
            }


def first(row, *keys):
    return next((row[key] for key in keys if key in row), None)


def label_key(label: str) -> str:
    return " ".join(label.casefold().split())


def canonical_species(catalogue: list[Species]) -> dict[str, Species]:
    aliases = {}
    for entry in catalogue:
        for alias in (entry.species_name, entry.scientific_name, *entry.aliases):
            if alias and label_key(alias) not in aliases:
                aliases[label_key(alias)] = entry
    aliases.update({label_key(entry.species_id): entry for entry in catalogue})
    return aliases


def import_dataset(repository: data.Repository, datasets: Path, request: ImportRequest) -> dict:
    root = contained_path(datasets, request.path)
    if not root.is_dir():
        raise ValueError("Dataset directory does not exist.")
    files = sorted(path for path in root.rglob("*") if path.is_file())
    taxonomy = contained_path(root, request.taxonomy) if request.taxonomy else root / "species.csv"
    manifests = [contained_path(root, request.manifest)] if request.manifest else [
        path for path in files if path.suffix.lower() == ".csv" and path != taxonomy
    ]
    report = dict(
        total_observations=0, audio_files=0, image_files=0, unlabelled_observations=0,
        duplicates_removed=0, invalid_files=0, errors=[],
    )

    def report_error(location: str, error: Exception):
        report["errors"].append({"location": location, "error": str(error)})
        report["invalid_files"] += 1

    with repository.session(write=True) as connection:
        if request.taxonomy or taxonomy.exists():
            taxonomy = contained_path(root, str(taxonomy))
            for line, row in csv_rows(taxonomy):
                try:
                    species = Species(
                        species_id=first(row, "species_id", "id"),
                        species_name=first(row, "species_name", "common_name", "name"),
                        scientific_name=row.get("scientific_name"),
                        aliases=[alias.strip() for alias in row.get("aliases", "").split("|") if alias.strip()],
                    )
                    data.put_species(connection, species)
                except ValidationError as error:
                    report_error(f"{taxonomy.name}:{line}", error)
        aliases = canonical_species(data.species_catalogue(connection))
        referenced = set()

        def add_file(path: Path, row: dict):
            modality = media_type(path)
            declared = row.get("modality", modality)
            if not modality or declared.lower() != modality:
                raise ValueError("Unsupported media format or mismatched modality.")
            with path.open("rb") as file:
                digest = hashlib.file_digest(file, "sha256").hexdigest()
            if data.digest_exists(connection, digest):
                report["duplicates_removed"] += 1
                return
            verify_media(path, modality)
            label = first(row, "species_id", "species_label", "species_name", "species", "label")
            entry = aliases.get(label_key(label)) if label else None
            if label and entry is None:
                if row.get("species_id"):
                    species_id = row["species_id"]
                else:
                    species_id = "SP-" + hashlib.sha256(label_key(label).encode()).hexdigest()[:16]
                entry = Species(species_id=species_id, species_name=row.get("species_name", label),
                                scientific_name=row.get("scientific_name"))
            item = Observation(
                id=first(row, "observation_id", "id") or f"OBS-{digest[:24]}",
                event_id=row.get("event_id"), modality=modality,
                file_path=path.relative_to(datasets).as_posix(),
                species_label=entry.species_id if entry else None,
                timestamp=first(row, "timestamp", "datetime", "date_time", "recorded_at", "date"),
                site_id=first(row, "site_id", "site", "location_id"),
                latitude=first(row, "latitude", "lat"), longitude=first(row, "longitude", "lon", "lng"),
                habitat=row.get("habitat"), elevation=first(row, "elevation", "elevation_m"),
                season=row.get("season"), conditions=row.get("conditions"),
                same_target=row.get("same_target", False),
            )
            data.add_observation(connection, item, {modality: path}, digest)
            if label and entry and label_key(label) not in aliases:
                data.put_species(connection, entry)
                aliases.update(canonical_species([entry]))
            report["total_observations"] += 1
            report[f"{modality}_files"] += 1
            report["unlabelled_observations"] += int(entry is None)

        for manifest in manifests:
            try:
                manifest = contained_path(root, str(manifest))
                for line, row in csv_rows(manifest):
                    name = first(row, *PATH_COLUMNS)
                    if not name and not request.manifest and not any(key in row for key in ("observation_id", "modality")):
                        continue
                    try:
                        if not name:
                            raise ValueError("Media file path is missing.")
                        path = contained_path(root, str(manifest.parent / name))
                        referenced.add(path)
                        add_file(path, row)
                    except (ValueError, OSError, RuntimeError, sqlite3.IntegrityError) as error:
                        report_error(f"{manifest.relative_to(root)}:{line}", error)
            except (OSError, UnicodeError, csv.Error, ValueError) as error:
                report_error(manifest.name, error)
        for path in files:
            if not media_type(path):
                continue
            try:
                resolved = contained_path(root, str(path))
                if resolved not in referenced:
                    referenced.add(resolved)
                    add_file(resolved, {})
            except (ValueError, OSError, RuntimeError, sqlite3.IntegrityError) as error:
                report_error(path.relative_to(root).as_posix(), error)
    return report
