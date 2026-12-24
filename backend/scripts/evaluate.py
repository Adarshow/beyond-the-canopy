import argparse
import json
import statistics
from collections import Counter, defaultdict
from pathlib import Path
from time import perf_counter

import numpy as np
from sklearn.metrics import accuracy_score, f1_score, precision_recall_fscore_support, silhouette_score

from app.data import repository as data
from app.data.importer import csv_rows
from app.data.schemas import Evidence
from app.intelligence.clustering import list_clusters
from app.main import app

LABELS = ("known", "novel_candidate", "noise", "ambiguous")


def binary_metrics(truth, predictions, positive):
    y_true = [label == positive for label in truth]
    y_pred = [label == positive for label in predictions]
    if not any(y_true):
        return None
    precision, recall, f1, _ = precision_recall_fscore_support(
        y_true, y_pred, average="binary", zero_division=0
    )
    return {"precision": precision, "recall": recall, "f1": f1, "support": sum(y_true)}


def evaluate(truth, results, clusters, embeddings):
    samples, missing = [], []
    for key, expected in truth.items():
        result = results.get(key)
        if result is None or result.inference_source != "real":
            missing.append(key)
        else:
            samples.append((expected, result))
    if not samples:
        return {"status": "unavailable", "sample_count": 0, "requested_count": len(truth),
                "coverage": 0, "excluded_observation_ids": missing}
    expected_status = [expected["status"] for expected, _ in samples]
    predictions = [result.status for _, result in samples]
    known = [
        (expected["species_id"], result.species.species_id if result.species else "")
        for expected, result in samples if expected["status"] == "known"
    ]
    multimodal = [
        (expected, result) for expected, result in samples
        if result.fusion.scope == "target"
        and all(result.modalities.get(kind) and result.modalities[kind].available for kind in ("audio", "image"))
    ]
    comparison = None
    if multimodal:
        expected = [row["status"] for row, _ in multimodal]
        comparison = {
            name: accuracy_score(expected, values)
            for name, values in {
                "fusion": [result.status for _, result in multimodal],
                "audio": [result.modalities["audio"].status for _, result in multimodal],
                "image": [result.modalities["image"].status for _, result in multimodal],
            }.items()
        }
        comparison["sample_count"] = len(multimodal)
        paired_known = [(row, result) for row, result in multimodal if row["status"] == "known"]
        if paired_known:
            comparison["known_species_accuracy"] = {}
            for name in ("fusion", "audio", "image"):
                predicted = [result.species if name == "fusion" else result.modalities[name].species
                             for _, result in paired_known]
                comparison["known_species_accuracy"][name] = accuracy_score(
                    [row["species_id"] for row, _ in paired_known],
                    [species.species_id if species else "" for species in predicted],
                )
            comparison["known_sample_count"] = len(paired_known)
    if known:
        species_truth, species_predicted = zip(*known)
        known_metrics = {
            "accuracy": accuracy_score(species_truth, species_predicted),
            "macro_f1": f1_score(species_truth, species_predicted, labels=sorted(set(species_truth)), average="macro", zero_division=0),
            "support": len(known),
        }
    else:
        known_metrics = None
    # Score reliability is measured on labelled targets, including abstentions
    # with a ranked candidate. Ambiguous reference labels cannot establish correctness.
    bins = defaultdict(list)
    for row, result in samples:
        if row["status"] == "ambiguous" or not result.candidates or result.fusion.scope != "target":
            continue
        lead = result.candidates[0]
        correct = row["status"] == "known" and lead.species_id == row.get("species_id")
        bins[min(4, int(lead.score * 5))].append((lead.score, int(correct)))
    reliability = [
        {"lower": index / 5, "upper": (index + 1) / 5, "count": len(entries),
         "mean_score": statistics.mean(score for score, _ in entries),
         "accuracy": statistics.mean(correct for _, correct in entries)}
        for index, entries in sorted(bins.items())
    ]
    usable = {result.observation_id for _, result in samples}
    reference_novel = {key for key in usable if truth[key]["status"] == "novel_candidate"}
    clustered_novel, clustered_non_novel = set(), set()
    spaces = defaultdict(list)
    purity_correct = purity_total = 0
    for cluster in clusters:
        if cluster["inference_source"] != "real":
            continue
        counts = Counter()
        for member in cluster["members"]:
            key = member["observation_id"]
            if key not in usable:
                continue
            if key not in reference_novel:
                clustered_non_novel.add(key)
                continue
            clustered_novel.add(key)
            if truth[key].get("species_id"):
                counts[truth[key]["species_id"]] += 1
            if vector := embeddings.get((key, cluster["modality"])):
                spaces[cluster["projection_id"]].append((cluster["cluster_id"], vector))
        if counts:
            purity_correct += max(counts.values())
            purity_total += counts.total()
    silhouettes = {}
    for projection, points in spaces.items():
        labels, vectors = zip(*points)
        if 1 < len(set(labels)) < len(labels):
            silhouettes[projection] = silhouette_score(np.asarray(vectors), labels, metric="cosine")
    confusion = {actual: {predicted: 0 for predicted in LABELS} for actual in LABELS}
    for actual, predicted in zip(expected_status, predictions, strict=True):
        confusion[actual][predicted] += 1
    end_to_end = sum(actual == predicted for actual, predicted in zip(expected_status, predictions)) / len(truth)
    return {
        "status": "completed", "sample_count": len(samples), "excluded_observation_ids": missing,
        "requested_count": len(truth), "coverage": len(samples) / len(truth),
        "classification_accuracy": accuracy_score(expected_status, predictions),
        "end_to_end_status_accuracy": end_to_end,
        "status_macro_f1": f1_score(expected_status, predictions, labels=sorted(set(expected_status)), average="macro", zero_division=0),
        "status_confusion": confusion,
        "known_species": known_metrics,
        "species_score_reliability": reliability,
        "unknown_detection": binary_metrics(expected_status, predictions, "novel_candidate"),
        "noise_detection": binary_metrics(expected_status, predictions, "noise"),
        "multimodal_status_accuracy": comparison,
        "cluster_purity": purity_correct / purity_total if purity_total else None,
        "cluster_purity_sample_count": purity_total,
        "cluster_novel_coverage": len(clustered_novel) / len(reference_novel) if reference_novel else None,
        "cluster_novel_coverage_count": len(reference_novel),
        "cluster_contamination": len(clustered_non_novel) / len(clustered_novel | clustered_non_novel)
        if clustered_novel or clustered_non_novel else None,
        "silhouette_by_projection": silhouettes,
        "median_inference_ms": statistics.median(result.inference_ms for _, result in samples),
        "cohort_status_accuracy": {
            cohort: accuracy_score(
                [expected["status"] for expected, _ in samples if expected.get("cohort") == cohort],
                [result.status for expected, result in samples if expected.get("cohort") == cohort],
            )
            for cohort in sorted({expected["cohort"] for expected, _ in samples if expected.get("cohort")})
        },
    }


def main():
    parser = argparse.ArgumentParser(description="Evaluate stored real results on an explicit held-out manifest.")
    parser.add_argument("manifest", type=Path)
    args = parser.parse_args()
    truth = {}
    for line, row in csv_rows(args.manifest):
        key = row.get("observation_id")
        if not key or key in truth or row.get("status") not in LABELS:
            parser.error(f"Invalid or duplicate labelled observation at line {line}.")
        if row["status"] == "known" and not row.get("species_id"):
            parser.error(f"Known observations require a species_id at line {line}.")
        truth[key] = row
    if not truth:
        parser.error("The evaluation manifest is empty.")
    started = perf_counter()
    state = app.state
    state.repository.initialize()
    with state.repository.session() as connection:
        results = {result.observation_id: result for result in data.analyses(connection)}
        clusters = list_clusters(connection)
        embeddings = {
            (row["observation_id"], row["modality"]): Evidence.model_validate_json(row["evidence"]).embedding
            for row in connection.execute("SELECT * FROM embeddings")
        }
    report = evaluate(truth, results, clusters, embeddings)
    report["evaluation_ms"] = (perf_counter() - started) * 1000
    output = state.artifacts / "evaluation.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = output.with_suffix(".tmp")
    temporary.write_text(json.dumps(report, indent=2), encoding="utf-8")
    temporary.replace(output)
    print(json.dumps(report, indent=2))
    return int(report["status"] != "completed")


if __name__ == "__main__":
    raise SystemExit(main())
