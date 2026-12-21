"""Estimate the information from one further survey under observed W3 conditions."""

from collections import defaultdict
from math import log2
from statistics import mean

from .data import WAVES

MODALITIES = ("audio", "camera")


def entropy(probability):
    if not 0 < probability < 1:
        return 0.0
    return -probability * log2(probability) - (1 - probability) * log2(1 - probability)


def survey_update(prior, p1, p0):
    """Binary mutual information and occupancy conditional on either survey report."""
    positive = prior * p1 + (1 - prior) * p0
    return {
        "gain_bits": max(0.0, entropy(positive) - prior * entropy(p1) - (1 - prior) * entropy(p0)),
        "report_probability": positive,
        "posterior_if_positive": prior * p1 / positive if positive > 0 else None,
        "posterior_if_negative": prior * (1 - p1) / (1 - positive) if positive < 1 else None,
    }


def survey_designs(cases, evidence):
    by_site = defaultdict(list)
    by_region = defaultdict(list)
    latest = WAVES[-1]
    for case in cases:
        site, species = case["site_id"], case["species_id"]
        for row in evidence[f"{site}/{species}/{latest}"]:
            if row["used"]:
                pair = (row["p1"], row["p0"])
                by_site[site, species, row["modality"]].append(pair)
                by_region[case["region"], species, row["modality"]].append(pair)

    by_site_modality = defaultdict(list)
    total_weights = defaultdict(int)
    for case in cases:
        if case["split"] != "BLIND":
            continue
        site, sp, region = (case[key] for key in ("site_id", "species_id", "region"))
        prior = case["waves"][-1]["occupancy_probability"]
        weight = case["conservation_weight"]
        total_weights[site] += weight
        for modality in MODALITIES:
            local = by_site[site, sp, modality]
            regional = by_region[region, sp, modality]
            pairs, source = (local, "site") if len(local) >= 2 else (regional, "region")
            if not pairs:
                continue
            p1, p0 = map(mean, zip(*pairs, strict=True))
            by_site_modality[site, modality].append({
                "species_id": sp, "conservation_weight": weight, "prior_occupancy": prior,
                "p1": p1, "p0": p0, "support": source, "support_count": len(pairs),
                **survey_update(prior, p1, p0),
            })

    result = defaultdict(list)
    for (site, modality), species in by_site_modality.items():
        weight = sum(row["conservation_weight"] for row in species)
        if weight != total_weights[site]:
            continue
        contribution = lambda row: row["conservation_weight"] * row["gain_bits"]
        result[site].append({
            "modality": modality,
            "gain_bits": sum(map(contribution, species)) / weight,
            "species_count": len(species),
            "regional_fallback_species": sum(row["support"] == "region" for row in species),
            "targets": sorted(species, key=lambda row: (-contribution(row), row["species_id"]))[:3],
        })
    return {site: sorted(options, key=lambda row: (-row["gain_bits"], row["modality"]))
            for site, options in result.items()}
