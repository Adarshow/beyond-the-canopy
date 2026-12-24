"""Exercise local API inference using public samples and controlled variations."""

import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory

import numpy as np
import soundfile as sf
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFilter, ImageOps

from app import config
from app.main import create_app
from app.ml import audio_pipeline, embeddings
from app.ml.classifier import FORMAT_VERSION

PEAFOWL = "Pavo cristatus"
CAT = "Felis catus"
MIME = {".ogg": "audio/ogg", ".wav": "audio/wav", ".jpg": "image/jpeg"}


def media(client, **paths):
    metadata = paths.pop("metadata", {})
    response = client.post(
        "/api/observations/analyze",
        files={kind: (path.name, path.read_bytes(), MIME[path.suffix]) for kind, path in paths.items()},
        data={"metadata": json.dumps(metadata)},
    )
    response.raise_for_status()
    return response.json()


def score(results, label, cohort, decision, expected, species=None, criterion=None, note=None):
    result_species = (decision["species"] or {}).get("scientific_name")
    expected_status = (expected,) if isinstance(expected, str) else tuple(expected)
    passed = decision["inference_source"] == "real" and decision["status"] in expected_status and (
        species is None or result_species == species
    ) and (criterion is None or criterion(decision))
    results.append({
        "case": label, "cohort": cohort, "expected": " or ".join(expected_status),
        "observed": decision["status"], "species": result_species, "passed": bool(passed),
        "inference_ms": round(decision["inference_ms"], 1),
        "model": decision["model_version"], "note": note,
    })


def mix_audio(primary, second, output, *, gain_db, start=0., end=None):
    rate = 32000
    signal = audio_pipeline.load_audio(primary, rate=rate).samples.copy()
    overlay = audio_pipeline.load_audio(second, start, end, rate=rate).samples
    if len(signal) > len(overlay) and second.suffix == ".ogg":
        overlay = np.tile(overlay, int(np.ceil(len(signal) / len(overlay))))
    overlap = min(len(signal), len(overlay))
    signal, overlay = signal[:overlap], overlay[:overlap]
    signal_rms = np.sqrt(np.mean(signal ** 2))
    overlay_rms = np.sqrt(np.mean(overlay ** 2))
    if overlay_rms == 0 or signal_rms == 0:
        raise ValueError("The rehearsal variation requires two non-silent inputs.")
    mixture = signal + overlay * (signal_rms / overlay_rms) * 10 ** (gain_db / 20)
    sf.write(output, mixture / max(1, float(np.max(np.abs(mixture)) / .95)), rate)


def overlaps(decision):
    events = decision["modalities"]["audio"]["events"]
    first = [event for event in events if event.get("species_id") == "taxon:pavo-cristatus"]
    second = [event for event in events if event.get("species_id") == "taxon:felis-catus"]
    taxa = {event.get("species_id") for event in events if event.get("type") == "species"}
    return taxa == {"taxon:pavo-cristatus", "taxon:felis-catus"} and any(
        max(a["start"], b["start"]) < min(a["end"], b["end"]) for a in first for b in second
    )


def public_profile(client, folder, paths, results):
    bird, second, image, rain, cat = paths
    photograph = media(client, image=image)
    for label, sample, modality, expected, species in (
        ("Peafowl call", bird, "audio", "known", PEAFOWL),
        ("Independent peafowl call", second, "audio", "known", PEAFOWL),
        ("Rain recording", rain, "audio", "noise", None),
        ("Cat call", cat, "audio", "known", CAT),
    ):
        score(results, label, "Public media", media(client, **{modality: sample}), expected, species)
    score(results, "Peafowl photograph", "Public media", photograph, "known", PEAFOWL)

    same_target = {"same_target": True}
    score(results, "Controlled audio and image agreement", "Controlled variation",
          media(client, audio=bird, image=image, metadata=same_target), "known", PEAFOWL,
          lambda d: d["fusion"]["agreement"] == "supported",
          "Independent recordings paired to exercise the fusion decision.")
    score(results, "Visual match with environmental audio", "Controlled variation",
          media(client, audio=rain, image=image, metadata=same_target), "known", PEAFOWL,
          lambda d: d["fusion"]["image_weight"] == 1 and d["modalities"]["audio"]["status"] == "noise",
          "The target decision should still work with contaminated audio.")
    score(results, "Conflicting species for a declared target", "Controlled variation",
          media(client, audio=cat, image=image, metadata=same_target), "ambiguous",
          criterion=lambda d: d["fusion"]["conflicting_evidence"],
          note="A cat recording and peafowl image deliberately disagree.")
    masked = folder / "call-with-rain.wav"
    mix_audio(bird, rain, masked, gain_db=-6)
    score(results, "Peafowl call over rain", "Controlled variation",
          media(client, audio=masked), "known", PEAFOWL, note="Rain contributes −6 dB relative to the call RMS.")

    mixed = folder / "overlapping-calls.wav"
    mix_audio(cat, bird, mixed, gain_db=0, start=7.5, end=10.5)
    mixed_result = media(client, audio=mixed)
    heard = sorted({event["label"] for event in mixed_result["modalities"]["audio"]["events"] if event["type"] == "species"})
    score(results, "Two contemporaneous species calls", "Stress probe",
          mixed_result, ("known", "ambiguous"), criterion=overlaps,
          note=f"Requires overlapping peafowl and cat events. Detected species events: {', '.join(heard) or 'none'}.")
    with Image.open(image) as source:
        tile = ImageOps.contain(ImageOps.exif_transpose(source).convert("RGB"), (680, 680))
    degraded, composite = folder / "blurred.jpg", folder / "two-targets.jpg"
    degraded_image = tile.resize((48, 48)).filter(ImageFilter.GaussianBlur(2))
    degraded_image.save(degraded)
    double = Image.new("RGB", (tile.width * 2, tile.height))
    double.paste(tile, (0, 0))
    double.paste(ImageOps.mirror(tile), (tile.width, 0))
    double.save(composite, quality=90)
    score(results, "Strongly blurred, low-resolution photograph", "Controlled variation",
          media(client, image=degraded), ("ambiguous", "noise"),
          note="A degraded image should avoid a confident species claim.")
    score(results, "Two animal targets in a composite", "Stress probe",
          media(client, image=composite), ("known", "ambiguous"),
          criterion=lambda d: sum(detection["category"] == "animal" for detection in d["modalities"]["image"]["detections"]) >= 2,
          note="The pass condition requires two detector boxes. The repeated photo is a controlled composite.")
    targets = [d for d in photograph["modalities"]["image"]["detections"] if d["category"] == "animal"]
    if targets:
        x, y, width, height = max(targets, key=lambda item: item["score"])["bbox"]
        obscured = tile.copy()
        ImageDraw.Draw(obscured).rectangle((
            round((x + .4 * width) * tile.width), round(y * tile.height),
            round((x + .6 * width) * tile.width), round((y + height) * tile.height),
        ), fill="#283b2e")
        partial = folder / "partially-obscured.jpg"
        obscured.save(partial, quality=90)
        score(results, "Partly occluded camera target", "Stress probe",
              media(client, image=partial), ("known", "ambiguous"),
              criterion=lambda d: d["status"] == "ambiguous" or (d["species"] or {}).get("scientific_name") == PEAFOWL,
              note="A solid stripe covers the central fifth of the original animal box. A confident different taxon counts as a failure.")


def reference_profile(client, folder, paths, results):
    bird, second, _, rain, cat = paths
    os.environ["OOTY_AUDIO_REFERENCE_ONLY"] = "1"
    space, vector = audio_pipeline.reference_vector(cat)
    reference = folder / "reference.json"
    embeddings.write_json(reference, {"format_version": FORMAT_VERSION, "entries": [{
        "space": space, "kind": "wildlife", "species_id": "taxon:felis-catus",
        "label": "Domestic cat", "embedding": vector.tolist(),
    }]})
    os.environ["OOTY_REFERENCE_CATALOGUE"] = str(reference)
    for label, sample, status in (("Held-out peafowl call", bird, "novel_candidate"),
                                  ("Independent held-out peafowl call", second, "novel_candidate"),
                                  ("Rain with a local reference catalogue", rain, "noise")):
        result = media(client, audio=sample, metadata={"event_id": sample.stem})
        score(results, label, "Local catalogue holdout", result, status,
              note="Only a cat prototype is in the catalogue. BirdNET supplies embeddings with its species outputs disabled.")
    media(client, audio=bird, metadata={"event_id": "duplicate-upload"})
    outcomes = []
    for epsilon, minimum in ((.15, 3), (.45, 2)):
        response = client.post("/api/clusters/rebuild", params={"eps": epsilon, "min_samples": minimum})
        response.raise_for_status()
        snapshot = response.json()
        outcomes.append({
            "epsilon": epsilon, "minimum_events": minimum, "clusters": len(snapshot["clusters"]),
            "outliers": len(snapshot["outliers"]),
            "largest_cluster_events": max((c["event_count"] for c in snapshot["clusters"]), default=0),
        })
    return outcomes


def run(source: Path) -> int:
    paths = [source / name for name in ("peafowl.ogg", "peafowl-denver.ogg", "peafowl.jpg", "rain.ogg", "miaow.wav")]
    if not paths[-1].is_file() and (config.ARTIFACTS / "model-smoke" / "miaow.wav").is_file():
        paths[-1] = config.ARTIFACTS / "model-smoke" / "miaow.wav"
    for path in paths:
        if not path.is_file():
            raise FileNotFoundError(f"Missing public rehearsal media {path}")
    if not os.getenv("OOTY_YAMNET_LITE_MODEL") or os.getenv("OOTY_AUDIO_ENCODER") != "birdnet":
        raise ValueError("The public rehearsal requires the default BirdNET+ and YAMNet judge profile.")
    keys = ("OOTY_AUDIO_REFERENCE_ONLY", "OOTY_REFERENCE_CATALOGUE")
    original = {key: os.environ.get(key) for key in keys}
    results = []
    config.ARTIFACTS.mkdir(parents=True, exist_ok=True)
    try:
        with TemporaryDirectory(prefix="rehearsal-", dir=config.ARTIFACTS) as directory:
            root = Path(directory)
            os.environ["OOTY_AUDIO_REFERENCE_ONLY"] = "0"
            os.environ["OOTY_REFERENCE_CATALOGUE"] = str(root / "no-reference.json")
            with TestClient(create_app(database=root / "public.sqlite3", artifacts=root / "public")) as client:
                public_profile(client, root, paths, results)
            with TestClient(create_app(database=root / "holdout.sqlite3", artifacts=root / "holdout")) as client:
                clustering = reference_profile(client, root, paths, results)
    finally:
        for key, value in original.items():
            if value is None:
                os.environ.pop(key, None)
            else:
                os.environ[key] = value
    core = [row for row in results if row["cohort"] != "Stress probe"]
    report = {
        "status": "completed", "cases": results, "clustering": clustering,
        "core_passed": sum(row["passed"] for row in core), "core_cases": len(core),
    }
    output = config.ARTIFACTS / "rehearsal.json"
    embeddings.write_json(output, report)
    print(f"Public rehearsal: {report['core_passed']}/{report['core_cases']} core checks. Report: {output}")
    for case in results:
        print(f"{'PASS' if case['passed'] else 'REVIEW'} {case['case']} ({case['observed']})")
    return int(not all(case["passed"] for case in core))
