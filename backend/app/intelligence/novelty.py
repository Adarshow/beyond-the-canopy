from app.data.schemas import Candidate, Evidence, Fusion, Scores, Status, Thresholds


def unfamiliar_evidence(item: Evidence, thresholds: Thresholds) -> bool:
    return (
        item.quality_score >= thresholds.quality and item.biological_score >= thresholds.biological
        and (
            (item.prototype_distance is not None and item.prototype_distance > thresholds.distance)
            or (item.taxonomy_model is not None and (item.unfamiliar_score or 0) >= 0.60)
        )
    )


def classify_observation(
    evidence: list[Evidence], fusion: Fusion, candidates: list[Candidate], thresholds: Thresholds
) -> tuple[Status, Scores, str]:
    weights = {"audio": fusion.audio_weight, "image": fusion.image_weight}
    evidence = [item for item in evidence if weights[item.modality] > 0]
    quality = sum(weights[item.modality] * item.quality_score for item in evidence)
    biological = sum(weights[item.modality] * item.biological_score for item in evidence)
    noise = sum(weights[item.modality] * item.noise_score for item in evidence)
    distances = [
        (weights[item.modality], item.prototype_distance)
        for item in evidence
        if item.prototype_distance is not None and item.quality_score >= thresholds.quality
    ]
    distance = sum(weight * value for weight, value in distances) / sum(
        weight for weight, _ in distances
    ) if distances else None
    match = fusion.fusion_score
    margin = max(0, match - (candidates[1].score if len(candidates) > 1 else 0))
    taxonomy_support = bool(candidates) and any(
        item.taxonomy_model and item.quality_score >= thresholds.quality
        and any(candidate.species_id == candidates[0].species_id and candidate.score >= thresholds.known
                for candidate in item.candidates)
        for item in evidence
    )
    unfamiliar = max(
        (item.unfamiliar_score or 0 for item in evidence if unfamiliar_evidence(item, thresholds)),
        default=0.0,
    )
    scores = Scores(
        known_match=match, novelty=max(unfamiliar, min(1, distance) if distance is not None else 0),
        biological=min(1, biological), noise=min(1, noise), quality=min(1, quality),
        candidate_margin=margin, prototype_distance=distance,
    )
    if not evidence:
        return "ambiguous", scores, "No processed modality evidence is available."
    if any(item.cross_model_conflict for item in evidence):
        return "ambiguous", scores, "Independent image classifiers disagree on the species. Review the crop instead of forcing a taxon."
    if len(evidence) == 1 and evidence[0].modality == "audio":
        audio = evidence[0]
        if (
            audio.environmental_score >= 0.25
            and match < thresholds.known
            and (
                biological < thresholds.biological
                or (audio.environmental_score >= 0.65 and noise >= thresholds.noise)
            )
        ):
            label = f" ({audio.environmental_label})" if audio.environmental_label else ""
            return "noise", scores, (
                f"YAMNet strongly favored environmental sound{label} "
                f"(score {audio.environmental_score:.2f}) with weak species evidence."
            )
    if fusion.conflicting_evidence:
        return "ambiguous", scores, "High-quality modalities support different species for the linked target."
    if quality < thresholds.quality:
        return "ambiguous", scores, f"Observation quality ({quality:.2f}) is below {thresholds.quality:.2f}."
    if noise >= thresholds.noise and biological < thresholds.biological:
        return "noise", scores, f"Noise evidence ({noise:.2f}) exceeds biological evidence ({biological:.2f})."
    if len(evidence) == 1 and evidence[0].modality == "audio":
        audio = evidence[0]
        if audio.environmental_windows >= 2 and biological < .2 and noise >= .5:
            return "noise", scores, (
                f"BirdNET and YAMNet both favored environmental sound in {audio.environmental_windows} windows. "
                f"Peak biological support was {biological:.2f}."
            )
        if audio.multiple_leaders:
            return "ambiguous", scores, "Different species led repeatedly in different windows. Review the timed calls."
    if (
        biological >= thresholds.biological and match >= thresholds.known
        and margin >= thresholds.margin
    ):
        if distance is not None and distance <= thresholds.distance:
            return "known", scores, f"Known match {match:.2f}, candidate margin {margin:.2f}, reference distance {distance:.2f}."
        if taxonomy_support:
            return "known", scores, f"Pretrained taxonomy supports this species (match {match:.2f}, candidate margin {margin:.2f})."
    visual_taxonomy_support = any(
        item.modality == "image"
        and item.taxonomy_model
        and item.quality_score >= 0.65
        and item.biological_score >= 0.45
        for item in evidence
    )
    if (
        visual_taxonomy_support
        and match >= 0.70
        and margin >= thresholds.margin
    ):
        return "known", scores, (
            f"Strong pretrained visual taxonomy match {match:.2f} "
            f"with candidate margin {margin:.2f}."
        )
    if biological >= thresholds.biological and match < thresholds.known and not taxonomy_support and (
        (distance is not None and distance > thresholds.distance) or unfamiliar >= 0.60
    ):
        basis = f"reference distance {distance:.2f}" if distance is not None else f"unfamiliar evidence {unfamiliar:.2f}"
        return "novel_candidate", scores, (
            f"Biological evidence {biological:.2f}, known match {match:.2f}, {basis}. "
            "The unfamiliar pattern requires scientific review."
        )
    if distance is None:
        return "ambiguous", scores, "Available biological and species evidence does not support a confident decision."
    return "ambiguous", scores, f"Evidence is inconclusive (known match {match:.2f}, candidate margin {margin:.2f}, reference distance {distance:.2f})."
