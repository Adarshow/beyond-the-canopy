"""CAL-only calibration and exact inference over four-wave occupancy paths."""

from dataclasses import dataclass
from itertools import product

import numpy as np
from scipy.special import expit, logsumexp
from sklearn.linear_model import LogisticRegression

from .data import CONDITIONS, HABITAT, WAVES, MissionData

PATHS = np.array(list(product((0, 1), repeat=len(WAVES))))
ENDPOINTS = np.array([PATHS[:, 0] * (1 - PATHS[:, -1]),
                      (1 - PATHS[:, 0]) * PATHS[:, -1],
                      PATHS[:, 0] * PATHS[:, -1],
                      (1 - PATHS[:, 0]) * (1 - PATHS[:, -1])]).T


class Features:
    """Encode known covariate levels and fit numeric transforms on training rows."""

    def __init__(self, numeric_rows, categories):
        self.numeric = np.array(numeric_rows, dtype=float)
        self.categorical = np.column_stack([
            np.array(column) == level
            for column in zip(*categories)
            for level in sorted(set(column))
        ]).astype(float)

    def transform(self, weights):
        train = np.repeat(self.numeric, weights.astype(int), axis=0)
        centers = np.array([
            np.median(column[np.isfinite(column)]) if np.isfinite(column).any() else 0.
            for column in train.T
        ])
        missing = ~np.isfinite(self.numeric)
        filled = np.where(missing, centers, self.numeric)
        deviations = np.sqrt(np.average((filled - centers) ** 2, weights=weights, axis=0)) if weights.sum() else np.ones_like(centers)
        scaled = (filled - centers) / np.maximum(deviations, .05)
        return np.column_stack([np.clip(scaled, -6, 6), missing, self.categorical])


class Panel:
    def __init__(self, data: MissionData):
        self.data = data
        self.keys = list(product(data.sites, data.species, WAVES))
        self.index = {key: i for i, key in enumerate(self.keys)}
        self.sites = np.array([key[0] for key in self.keys])
        self.species = np.array([key[1] for key in self.keys])
        self.regions = np.array([data.sites[site]["region"] for site in self.sites])
        self.wave = np.tile(np.arange(len(WAVES)), len(self.keys) // len(WAVES))
        self.labels = np.array([data.reference.get(key, -1) for key in self.keys])
        self.previous = np.roll(self.labels, 1)

        ecological, ecological_categories = [], []
        for site, species, wave in self.keys:
            site_row, sp = data.sites[site], data.species[species]
            habitat = data.habitat.get((site, wave), {})
            previous = data.habitat.get((site, WAVES[max(0, WAVES.index(wave) - 1)]), {})
            changes = [None if habitat.get(k) is None or previous.get(k) is None else habitat[k] - previous[k]
                       for k in HABITAT]
            ecological.append([site_row["elevation_m"], site_row["initial_canopy"],
                               site_row["initial_isolation"], *(habitat.get(k) for k in HABITAT), *changes])
            region, guild = site_row["region"], sp["guild"] or ""
            ecological_categories.append([species, guild, region, wave, f"{region}/{wave}",
                                          f"{region}/{wave in ('W2', 'W3')}"])
        self.ecology = Features(ecological, ecological_categories)

        self.observation_keys = []
        self.observation_cells = []
        detection, detection_categories, observed = [], [], []
        for (survey_id, species), output in data.detectors.items():
            survey = data.surveys[survey_id]
            result = output["reported_detection"]
            if survey["status"] != "active" or result is None:
                continue
            site, wave, modality = survey["site_id"], survey["wave"], survey["modality"]
            sp = data.species[species]
            region, firmware, time = data.sites[site]["region"], survey["firmware"] or "", survey["time_of_day"] or ""
            noise, obstruction, rain = (survey[k] for k in CONDITIONS)
            ratio = survey["uptime_ratio"]
            detection.append([ratio, np.log1p(survey["active_minutes"]), noise, obstruction, rain,
                              sp[f"{modality}_suitability"], noise if modality == "audio" else 0,
                              obstruction if modality == "camera" else 0,
                              ratio if modality == "audio" else 0, ratio if modality == "camera" else 0])
            detection_categories.append([modality, firmware, time, species, sp["guild"] or "", region, wave,
                                         f"{modality}/{firmware}", f"{modality}/{species}",
                                         f"{modality}/{time}", f"{region}/{wave}"])
            observed.append(result)
            self.observation_keys.append((survey_id, species))
            self.observation_cells.append(self.index[site, species, wave])
        self.observation_cells = np.array(self.observation_cells, dtype=int)
        self.observed = np.array(observed, dtype=int)
        self.detection = Features(detection, detection_categories) if observed else None
        self.opportunities = self.sum_by_cell(np.ones(len(observed), dtype=int))
        self.positives = self.sum_by_cell(self.observed)

    def sum_by_cell(self, values):
        return np.bincount(self.observation_cells, weights=values, minlength=len(self.keys))


def probability(features, labels, weights, regularization):
    known = weights > 0
    counts = np.bincount(labels[known], weights=weights[known], minlength=2)
    if not np.all(counts):
        return np.full(len(features), (counts[1] + 1) / (counts.sum() + 2))
    model = LogisticRegression(C=regularization, max_iter=250)
    model.fit(features[known], labels[known], sample_weight=weights[known])
    return model.predict_proba(features)[:, 1].clip(.001, .999)


def infer_paths(initial, colonization, loss, log_absent, log_present):
    """Combine Markov path probabilities and survey emissions in log space."""
    log_path = np.where(PATHS[:, 0], np.log(initial[:, None]), np.log1p(-initial[:, None]))
    for t in range(1, len(WAVES)):
        occupied = np.where(PATHS[:, t - 1], 1 - loss[:, t, None], colonization[:, t, None])
        log_path += np.where(PATHS[:, t], np.log(occupied), np.log1p(-occupied))
    log_path += log_absent.sum(axis=1, keepdims=True) + (log_present - log_absent) @ PATHS.T
    posterior = np.exp(log_path - logsumexp(log_path, axis=1, keepdims=True))
    return posterior @ PATHS, posterior @ ENDPOINTS


@dataclass
class Inference:
    occupancy: np.ndarray
    endpoints: np.ndarray
    independent: np.ndarray
    prior: np.ndarray
    persistence: np.ndarray
    colonization: np.ndarray
    p1: np.ndarray
    p0: np.ndarray
    detectability: np.ndarray
    false_alarm: np.ndarray
    log_bayes_factor: np.ndarray


def fit(panel: Panel, train_sites: dict[str, int]) -> Inference:
    if not train_sites.keys() <= panel.data.cal_sites or not train_sites:
        raise ValueError("Training requires CAL sites only")
    weights = np.array([train_sites.get(site, 0) for site in panel.sites])
    cell_label = panel.labels[panel.observation_cells]
    observation_weights = weights[panel.observation_cells]
    if panel.detection is not None:
        detection = panel.detection.transform(observation_weights)
        p1 = probability(detection, panel.observed, observation_weights * (cell_label == 1), .1)
        p0 = probability(detection, panel.observed, observation_weights * (cell_label == 0), .08)
    else:
        p1 = p0 = np.empty(0)
    log_absent, log_present = (
        panel.sum_by_cell(np.where(panel.observed, np.log(p), np.log1p(-p))) for p in (p0, p1)
    )
    ecology = panel.ecology.transform(weights)
    initial = probability(ecology, panel.labels, weights * (panel.wave == 0), .07)
    independent_prior = probability(ecology, panel.labels, weights, .07)
    colonization, loss = (
        probability(ecology, outcome, weights * (panel.wave > 0) * (panel.previous == state), .025)
        for state, outcome in ((0, panel.labels), (1, 1 - panel.labels))
    )
    width = len(WAVES)
    occupancy, endpoints = infer_paths(
        initial[::width], colonization.reshape(-1, width), loss.reshape(-1, width),
        log_absent.reshape(-1, width), log_present.reshape(-1, width),
    )
    log_bayes_factor = log_present - log_absent
    independent = expit(np.log(independent_prior) - np.log1p(-independent_prior) + log_bayes_factor)
    detectability, false_alarm = (
        -np.expm1(panel.sum_by_cell(np.log1p(-p))) for p in (p1, p0)
    )
    return Inference(occupancy, endpoints, independent, initial, 1 - loss, colonization,
                     p1, p0, detectability, false_alarm, log_bayes_factor)
