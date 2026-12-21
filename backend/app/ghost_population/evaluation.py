"""Region-stratified validation and calibration-site resampling."""

from collections import Counter

import numpy as np
from sklearn.metrics import (
    average_precision_score, brier_score_loss, f1_score, log_loss, precision_score,
    recall_score, roc_auc_score,
)

from .data import REGIONS, WAVES
from .model import Panel, fit

SEED = 2026
BOOTSTRAPS = 40
LOSS_THRESHOLD = .75
LOSS_DETECTABILITY = .60


def regional_cal_sites(panel):
    return [[site for site in sorted(panel.data.cal_sites) if panel.data.sites[site]["region"] == region]
            for region in REGIONS]


def validate(panel: Panel):
    rng = np.random.default_rng(SEED)
    groups = regional_cal_sites(panel)
    folds = min(5, *(len(group) for group in groups))
    if folds < 2:
        raise ValueError("Validation requires two CAL sites per region")
    groups = [np.array_split(rng.permutation(group), folds) for group in groups]
    observed = panel.labels[panel.observation_cells]
    naive = (panel.positives > 0).astype(float)
    predictions = np.empty((3, len(panel.keys)))
    loss = np.empty((3, len(panel.keys) // len(WAVES)))
    probabilities = np.empty((2, len(observed)))
    detectability = np.empty(len(panel.keys))
    partitions = []
    for fold in range(folds):
        held = {site for group in groups for site in group[fold]}
        train = panel.data.cal_sites - held
        inferred = fit(panel, dict.fromkeys(train, 1))
        test = np.isin(panel.sites, sorted(held))
        series = test[::len(WAVES)]
        observation_test = test[panel.observation_cells]
        predictions[:, test] = np.stack([naive[test], inferred.independent[test], inferred.occupancy.ravel()[test]])
        probabilities[:, observation_test] = np.stack([inferred.p0[observation_test], inferred.p1[observation_test]])
        detectability[test] = inferred.detectability[test]
        endpoints = predictions[:2, test].reshape(2, -1, len(WAVES))
        loss[:2, series] = endpoints[:, :, 0] * (1 - endpoints[:, :, -1])
        loss[2, series] = inferred.endpoints[series, 0]
        partitions.append({"train": sorted(train), "validation": sorted(held)})

    def score(test):
        y = panel.labels[test]
        y_series = y.reshape(-1, len(WAVES))
        true_loss = (y_series[:, 0] == 1) & (y_series[:, -1] == 0)
        width = len(panel.data.species)
        richness = y.reshape(-1, width, len(WAVES)).sum(axis=1)
        models = {}
        for index, name in enumerate(("naive", "independent", "dynamic")):
            p = predictions[index, test]
            predicted_loss = loss[index, test[::len(WAVES)]]
            estimate = p.reshape(-1, width, len(WAVES)).sum(axis=1)
            binary = p >= .5
            models[name] = {
                "brier": brier_score_loss(y, p),
                "auroc": roc_auc_score(y, p) if len(set(y)) == 2 else None,
                "precision": precision_score(y, binary, zero_division=0),
                "recall": recall_score(y, binary, zero_division=0),
                "f1": f1_score(y, binary, zero_division=0),
                "log_loss": log_loss(y, np.clip(p, 1e-6, 1 - 1e-6), labels=[0, 1]),
                "local_loss_f1": f1_score(true_loss, predicted_loss >= .5, zero_division=0),
                "local_loss_average_precision": average_precision_score(true_loss, predicted_loss) if true_loss.any() else None,
                "local_loss_brier": brier_score_loss(true_loss, predicted_loss),
                "richness_mae": float(np.abs(estimate - richness).mean()),
            }
        dynamic_loss = loss[2, test[::len(WAVES)]]
        adequate_effort = detectability[test].reshape(-1, len(WAVES))[:, -1] >= LOSS_DETECTABILITY

        def alerts(threshold):
            flagged = (dynamic_loss >= threshold) & adequate_effort
            return {
                "probability_threshold": threshold, "flagged": int(flagged.sum()),
                "precision": float(true_loss[flagged].mean()) if flagged.any() else None,
                "recall": recall_score(true_loss, flagged, zero_division=0),
            }

        primary = alerts(LOSS_THRESHOLD)
        return {
            "rows": int(test.sum()), "models": models, "true_endpoint_losses": int(true_loss.sum()),
            "loss_alert_count": primary["flagged"], "loss_alert_precision": primary["precision"],
            "loss_alert_recall": primary["recall"],
            "loss_sensitivity": [alerts(threshold) for threshold in (.50, .65, LOSS_THRESHOLD, .85)],
        }

    calibration = []
    modalities = np.array([panel.data.surveys[key[0]]["modality"] for key in panel.observation_keys])
    for state in (0, 1):
        for modality in ("audio", "camera"):
            take = (observed == state) & (modalities == modality)
            y, p = panel.observed[take], probabilities[state, take]
            calibration.append({
                "state": "occupied" if state else "unoccupied", "modality": modality,
                "rows": int(take.sum()), "observed_rate": float(y.mean()) if len(y) else None,
                "mean_probability": float(p.mean()) if len(p) else None,
                "brier": brier_score_loss(y, p) if len(p) else None,
            })
    return {
        "seed": SEED, "folds": partitions, "held_out": score(np.isin(panel.sites, partitions[0]["validation"])),
        "cross_validation": score(panel.labels >= 0), "calibration": calibration,
    }


def bootstrap(panel: Panel, replicates: int = BOOTSTRAPS):
    """Quantile bands for refitted probabilities, resampling whole CAL sites."""
    if not replicates:
        return None
    rng = np.random.default_rng(SEED + 1)
    groups = regional_cal_sites(panel)
    estimates, losses = [], []
    for _ in range(replicates):
        sampled = Counter(site for group in groups for site in rng.choice(group, len(group), replace=True))
        result = fit(panel, sampled)
        estimates.append(result.occupancy)
        losses.append(result.endpoints[:, 0])
    return {
        "replicates": replicates,
        "occupancy": np.quantile(estimates, [.05, .95], axis=0),
        "loss": np.quantile(losses, [.05, .95], axis=0),
    }
