"""Build an explicit training-only wildlife and environmental prototype catalogue."""

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

from app.data.importer import contained_path, csv_rows, media_type
from app.ml import audio_pipeline, embeddings, vision_pipeline
from app.ml.classifier import FORMAT_VERSION, catalogue_path, prototype


def optional_float(row: dict, field: str, default=None):
    return float(row[field]) if field in row else default


def build(manifest: Path, root: Path, exclusions: set[str]) -> tuple[dict, dict]:
    root = root.resolve()
    taxonomy = {}
    seen = {}
    groups = defaultdict(list)
    errors = []
    duplicates = excluded = 0
    for number, row in csv_rows(manifest):
        try:
            kind = row.get("kind", "wildlife").casefold()
            species = row.get("species_id") if kind == "wildlife" else None
            if kind not in ("wildlife", "noise"):
                raise ValueError("kind must be wildlife or noise.")
            if kind == "wildlife" and not species:
                raise ValueError("Wildlife references require a canonical species_id.")
            if kind == "wildlife" and species in exclusions:
                excluded += 1
                continue
            label = row.get("species_name", species) if kind == "wildlife" else row.get("noise_label")
            if not label or len(label) > 128 or (species and len(species) > 128):
                raise ValueError("A nonempty reference label of up to 128 characters is required.")
            if kind == "wildlife" and species in taxonomy and taxonomy[species] != label:
                raise ValueError("Conflicting display names for the same canonical species_id.")
            path = contained_path(root, row["file_path"])
            modality = media_type(path)
            if modality is None or row.get("modality", modality).casefold() != modality:
                raise ValueError("Unsupported file format or mismatched modality.")
            if modality == "audio":
                start = optional_float(row, "start_seconds", 0.0)
                end = optional_float(row, "end_seconds")
                region = (start, end)
            else:
                bounds = ("bbox_x", "bbox_y", "bbox_width", "bbox_height")
                provided = [field in row for field in bounds]
                if any(provided) and not all(provided):
                    raise ValueError("Supply all four bounding-box fields for an annotated crop.")
                region = tuple(float(row[field]) for field in bounds) if all(provided) else None
            key = (modality, embeddings.media_digest(path), region)
            identity = (kind, species if kind == "wildlife" else label)
            if key in seen:
                if identity != seen[key]:
                    raise ValueError("A media reference region carries conflicting labels.")
                duplicates += 1
                continue
            if modality == "audio":
                space, vector = audio_pipeline.reference_vector(path, *region)
            else:
                space, vector = vision_pipeline.reference_vector(path, region, wildlife=kind == "wildlife")
            if kind == "wildlife":
                taxonomy[species] = label
            groups[(space, kind, species or "", label)].append(vector)
            seen[key] = identity
        except (KeyError, ValueError, OSError, RuntimeError, ImportError) as error:
            errors.append({"line": number, "error": str(error)})
    entries = []
    for (space, kind, species, label), vectors in sorted(groups.items()):
        try:
            vector = prototype(vectors)
        except ValueError as error:
            errors.append({"label": label, "space": space, "error": str(error)})
            continue
        entries.append({
            "space": space, "kind": kind, "species_id": species or None, "label": label,
            "reference_count": len(vectors), "embedding": vector,
        })
    result = {"format_version": FORMAT_VERSION, "entries": entries}
    report = {
        "reference_samples": len(seen), "prototypes": len(entries), "excluded_rows": excluded,
        "duplicates": duplicates, "spaces": sorted({entry["space"] for entry in entries}), "errors": errors,
    }
    return result, report


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path, help="CSV of training-only media and labels")
    parser.add_argument("--root", type=Path, help="Media directory, defaulting to the manifest directory")
    parser.add_argument("--output", type=Path, default=catalogue_path())
    parser.add_argument("--exclude-species", action="append", default=[], help="Exclude this canonical ID from all reference spaces")
    args = parser.parse_args()
    try:
        result, report = build(args.manifest, args.root or args.manifest.resolve().parent, set(args.exclude_species))
    except (OSError, UnicodeError, ValueError) as error:
        parser.exit(1, f"Reference build failed. {error}\n")
    if report["errors"] or not result["entries"]:
        print(json.dumps(report, indent=2), file=sys.stderr)
        return 1
    embeddings.write_json(args.output, result)
    print(json.dumps({**report, "catalogue": str(args.output.resolve())}, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
