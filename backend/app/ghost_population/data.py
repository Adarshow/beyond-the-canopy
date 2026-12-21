"""Normalize and reconcile the six mission tables without modifying the inputs."""

import csv
import math
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

WAVES = ("W0", "W1", "W2", "W3")
REGIONS = ("NORTH", "CENTRAL", "SOUTH")
HABITAT = ("canopy_fraction", "fragmentation", "disturbance_index", "water_availability")
CONDITIONS = ("noise_index", "obstruction_index", "rain_index")
SCHEMAS = {
    "sites": ("site_id region elevation_m initial_canopy initial_isolation audit_cost",
              "site_id"),
    "species": ("species_id guild audio_suitability camera_suitability conservation_weight",
                "species_id"),
    "habitat_by_wave": ("site_id wave " + " ".join(HABITAT), "site_id wave"),
    "surveys": ("survey_id site_id wave replicate modality scheduled_minutes active_minutes "
                + " ".join(CONDITIONS) + " firmware time_of_day", "survey_id"),
    "detector_outputs": ("survey_id species_id reported_detection model_score event_count",
                         "survey_id species_id"),
    "reference_occupancy": ("site_id species_id wave occupied", "site_id species_id wave"),
}
MISSING = {"", "NA", "N/A", "NULL", "NAN", "NONE"}
PROPORTIONS = {*HABITAT, *CONDITIONS, "initial_canopy", "initial_isolation",
               "audio_suitability", "camera_suitability", "model_score"}
INTEGERS = {"audit_cost", "conservation_weight", "event_count", "replicate"}
MEASURES = {"elevation_m", "active_minutes", "scheduled_minutes"}


def clean(column, raw):
    if raw is None or raw in MISSING:
        return None
    if column in {"reported_detection", "occupied"}:
        return {"1": 1, "TRUE": 1, "0": 0, "FALSE": 0}.get(raw)
    if column not in PROPORTIONS | INTEGERS | MEASURES:
        return raw.lower() if column in {"guild", "modality", "time_of_day"} else raw
    try:
        percent = column == "model_score" and raw.endswith("%")
        value = float(raw[:-1]) / 100 if percent else float(raw)
    except ValueError:
        return None
    if not math.isfinite(value) or (column in PROPORTIONS and not 0 <= value <= 1):
        return None
    if column in INTEGERS:
        minimum = 0 if column == "event_count" else 1
        return int(value) if value.is_integer() and value >= minimum else None
    return value


def read_table(directory, name):
    columns, primary = (part.split() for part in SCHEMAS[name])
    rows, issues = {}, Counter()
    with (directory / f"{name}.csv").open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if not set(columns).issubset(reader.fieldnames or ()):
            raise ValueError(f"{name}.csv is missing required columns")
        for line, original in enumerate(reader, 2):
            if None in original or any(original[c] is None for c in columns):
                raise ValueError(f"{name}.csv has a malformed row at line {line}")
            raw = {c: original[c].strip().upper() for c in columns}
            row = {c: clean(c, raw[c]) for c in columns}
            key = tuple(row[c] for c in primary)
            if any(value is None for value in key):
                raise ValueError(f"{name}.csv has a missing key at line {line}")
            issues["source_rows"] += 1
            if key in rows:
                if rows[key] != row:
                    raise ValueError(f"{name}.csv has conflicting rows for {key}")
                issues["duplicate_rows"] += 1
                continue
            rows[key] = row
            issues.update(f"missing_{c}" for c in columns if raw[c] in MISSING)
            issues.update(f"invalid_{c}" for c in columns if raw[c] not in MISSING and row[c] is None)
            if raw.get("model_score", "").endswith("%"):
                issues["percentage_scores"] += 1
    issues["unique_rows"] = len(rows)
    return dict(sorted(rows.items())), {"duplicate_rows": 0, **issues}


def survey_status(row):
    active, scheduled = row["active_minutes"], row["scheduled_minutes"]
    if active is None or scheduled is None:
        return "missing_uptime"
    if scheduled <= 0 or not 0 <= active <= scheduled:
        return "invalid_uptime"
    return "zero_uptime" if active == 0 else "active"


@dataclass
class MissionData:
    sites: dict
    species: dict
    habitat: dict
    surveys: dict
    detectors: dict
    reference: dict
    cal_sites: frozenset
    quality: dict


def load_data(directory: Path) -> MissionData:
    tables, quality = {}, {}
    for name in SCHEMAS:
        tables[name], quality[name] = read_table(directory, name)
    sites = {key[0]: row for key, row in tables["sites"].items()}
    species = {key[0]: row for key, row in tables["species"].items()}
    surveys = {key[0]: row for key, row in tables["surveys"].items()}
    habitat, detectors, reference_rows = (
        tables[name] for name in ("habitat_by_wave", "detector_outputs", "reference_occupancy")
    )
    reference = {key: row["occupied"] for key, row in reference_rows.items()}
    cal_sites = frozenset(key[0] for key in reference)
    if not species or not cal_sites < sites.keys():
        raise ValueError("The mission requires both CAL and BLIND sites and a species table")
    if any(r["region"] not in REGIONS or r["audit_cost"] is None for r in sites.values()):
        raise ValueError("Each site needs a recognized region and a positive audit cost")
    if any(r["conservation_weight"] is None for r in species.values()):
        raise ValueError("Each species needs a positive conservation weight")
    if any(k[0] not in sites or k[1] not in WAVES for k in habitat):
        raise ValueError("Habitat rows must link to recognized sites and waves")
    cal_grid = {(site, sp, wave) for site in cal_sites for sp in species for wave in WAVES}
    if reference.keys() != cal_grid or None in reference.values():
        raise ValueError("The CAL reference panel must have a binary state for every species and wave")
    for row in sites.values():
        row["split"] = "CAL" if row["site_id"] in cal_sites else "BLIND"
    statuses = Counter()
    for row in surveys.values():
        if row["site_id"] not in sites or row["wave"] not in WAVES or row["modality"] not in {"audio", "camera"}:
            raise ValueError(f"Invalid survey linkage for {row['survey_id']}")
        row["status"] = survey_status(row)
        active, scheduled = row["active_minutes"], row["scheduled_minutes"]
        row["uptime_ratio"] = active / scheduled if row["status"] in {"active", "zero_uptime"} else None
        statuses[row["status"]] += 1
    counts = Counter()
    for (survey, sp), row in detectors.items():
        if survey not in surveys or sp not in species:
            raise ValueError(f"Invalid detector linkage for {survey} / {sp}")
        status = surveys[survey]["status"]
        reported = row["reported_detection"]
        if status == "active" and reported is not None:
            counts["usable"] += 1
            counts[f"usable_{sites[surveys[survey]['site_id']]['split'].lower()}"] += 1
        elif status != "active" and reported == 1:
            counts["contradictory_positives"] += 1
    quality["survey_status"] = dict(statuses)
    quality["evidence"] = dict(counts)
    quality["panel"] = {
        "sites": len(sites), "species": len(species), "cal_sites": len(cal_sites),
        "blind_sites": len(sites) - len(cal_sites), "waves": len(WAVES),
        "missing_habitat_rows": len(sites) * len(WAVES) - len(habitat),
        "missing_detector_rows": len(surveys) * len(species) - len(detectors),
    }
    return MissionData(sites, species, habitat, surveys, detectors, reference, cal_sites, quality)
