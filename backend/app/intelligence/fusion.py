from app.data.schemas import Candidate, Evidence, Fusion, Thresholds

WEIGHTS = {"audio": 0.45, "image": 0.55}


def fuse_evidence(
    evidence: list[Evidence], same_target: bool, thresholds: Thresholds
) -> tuple[Fusion, list[Candidate]]:
    available = [
        item for item in evidence
        if item.quality_score > 0 or item.environmental_score >= 0.25
    ]
    if same_target and any(
        item.quality_score >= thresholds.quality and item.biological_score >= thresholds.biological
        for item in available
    ):
        available = [
            item for item in available
            if item.quality_score >= thresholds.quality
            and (item.noise_score < thresholds.noise or item.biological_score >= thresholds.biological)
        ]
    weights = {
        item.modality: WEIGHTS[item.modality] * (
            max(item.quality_score, 0.25)
            if item.environmental_score >= 0.25
            else item.quality_score
        )
        for item in available
    }
    total = sum(weights.values())
    weights = {key: weight / total for key, weight in weights.items()}
    candidates = {}
    scores = {}
    leaders = []
    for item in available:
        unique = {}
        for candidate in sorted(item.candidates, key=lambda candidate: candidate.score):
            unique[candidate.species_id] = candidate
        ranked = sorted(unique.values(), key=lambda candidate: (-candidate.score, candidate.species_id))
        if (
            ranked and item.quality_score >= thresholds.quality
            and item.biological_score >= thresholds.biological
            and ranked[0].score >= thresholds.known
            and ranked[0].score - (ranked[1].score if len(ranked) > 1 else 0) >= thresholds.margin
        ):
            leaders.append(ranked[0].species_id)
        for candidate in ranked:
            key = candidate.species_id
            candidates.setdefault(key, candidate)
            if same_target:
                scores[key] = scores.get(key, 0) + weights[item.modality] * candidate.score
            else:
                score = candidate.score if item.quality_score >= thresholds.quality else candidate.score * item.quality_score
                scores[key] = max(scores.get(key, 0), score)
    ranked = [
        candidates[key].model_copy(update={"score": min(1.0, scores[key])})
        for key in sorted(scores, key=lambda key: (-scores[key], key))
    ]
    conflict = same_target and len(set(leaders)) > 1
    biological_agreement = same_target and not conflict and len(available) == 2 and all(
        item.quality_score >= thresholds.quality and item.biological_score >= thresholds.biological
        and item.noise_score < thresholds.noise for item in available
    )
    if not available:
        agreement = "unavailable"
    elif len(available) == 1:
        agreement = "single_modality"
    elif not same_target:
        agreement = "event_level"
    elif conflict:
        agreement = "conflicting"
    elif len(leaders) > 1:
        agreement = "supported"
    else:
        agreement = "inconclusive"
    return Fusion(
        fusion_score=ranked[0].score if ranked else 0,
        audio_weight=weights.get("audio", 0),
        image_weight=weights.get("image", 0),
        agreement=agreement,
        conflicting_evidence=conflict,
        biological_agreement=biological_agreement,
        scope="target" if same_target else "event",
    ), ranked
