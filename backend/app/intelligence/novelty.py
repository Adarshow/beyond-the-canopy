from app.data.schemas import Candidate, Evidence, Fusion, Scores, Status, Thresholds


def classify_observation(
    evidence: list[Evidence], fusion: Fusion, candidates: list[Candidate], thresholds: Thresholds
) -> tuple[Status, Scores, str]:
    weights = {"audio": fusion.audio_weight, "image": fusion.image_weight}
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
    scores = Scores(
        known_match=match, novelty=min(1, distance) if distance is not None else 0,
        biological=min(1, biological), noise=min(1, noise), quality=min(1, quality),
        candidate_margin=margin, prototype_distance=distance,
    )
    if not evidence:
        return "ambiguous", scores, "No processed modality evidence is available."
    if fusion.conflicting_evidence:
        return "ambiguous", scores, "High-quality modalities support different species for the linked target."
    if quality < thresholds.quality:
        return "ambiguous", scores, f"Observation quality ({quality:.2f}) is below {thresholds.quality:.2f}."
    if noise >= thresholds.noise and biological < thresholds.biological:
        return "noise", scores, f"Noise evidence ({noise:.2f}) exceeds biological evidence ({biological:.2f})."
    if distance is None:
        return "ambiguous", scores, "Reference embedding distance is unavailable."
    if (
        biological >= thresholds.biological and match >= thresholds.known
        and margin >= thresholds.margin and distance <= thresholds.distance
    ):
        return "known", scores, f"Known match {match:.2f}, candidate margin {margin:.2f}, reference distance {distance:.2f}."
    if biological >= thresholds.biological and distance > thresholds.distance and match < thresholds.known:
        return "novel_candidate", scores, (
            f"Biological evidence {biological:.2f}, known match {match:.2f}, reference distance {distance:.2f}. "
            "The unfamiliar pattern requires scientific review."
        )
    return "ambiguous", scores, f"Evidence is inconclusive (known match {match:.2f}, candidate margin {margin:.2f}, reference distance {distance:.2f})."
