import hashlib
import json
import logging
from importlib import import_module
from pathlib import Path
from time import perf_counter

from app.data.importer import canonical_species, label_key
from app.data.schemas import (
    AnalysisResponse, Evidence, Investigation, ModalityView, Observation, Species, Thresholds,
)
from app.intelligence.ecology import ecological_support
from app.intelligence.fusion import fuse_evidence
from app.intelligence.novelty import classify_observation, unfamiliar_evidence
from app.intelligence.priority import investigation_priority
from app.ml.embeddings import recognition_artifacts

PIPELINES = {"audio": ("audio_pipeline", "analyze_audio"), "image": ("vision_pipeline", "analyze_image")}
logger = logging.getLogger(__name__)


def mock_evidence(modality: str, case: str, path: Path, catalogue: list[Species]) -> Evidence:
    quality, biological, noise, distance, match = {
        "known": (0.90, 0.92, 0.06, 0.10, 0.91),
        "novel": (0.92, 0.98, 0.03, 0.90, 0.28),
        "noise": (0.84, 0.10, 0.96, 0.85, 0.12),
        "ambiguous": (0.22, 0.55, 0.39, 0.45, 0.47),
        "conflict": (0.90, 0.92, 0.06, 0.10, 0.91),
    }[case]
    with path.open("rb") as file:
        sample = hashlib.file_digest(file, "sha256").digest()[0] / 2550
    index = int(case == "conflict" and modality == "image")
    default = Species(species_id=f"MOCK-{index + 1}", species_name=f"Mock reference species {index + 1}")
    species = catalogue[index] if index < len(catalogue) else default
    return Evidence(
        modality=modality, quality_score=quality, biological_score=biological, noise_score=noise,
        prototype_distance=distance, candidates=[{"score": match, **species.model_dump()}],
        embedding=[1.0, sample, 0.1], embedding_space="mock-v1", model_version="mock-v1", source="mock",
        warnings=["Synthetic evidence for backend demonstration."],
    )


class InferenceUnavailable(RuntimeError):
    pass


def infer(modality: str, path: Path, embedding_root: Path) -> Evidence:
    module, function = PIPELINES[modality]
    handler = getattr(import_module(f"app.ml.{module}"), function, None)
    if not callable(handler):
        raise InferenceUnavailable(f"The {modality} inference pipeline is unavailable.")
    token = recognition_artifacts.set(embedding_root.parent)
    try:
        output = dict(handler(str(path)))
    finally:
        recognition_artifacts.reset(token)
    output.setdefault("modality", modality)
    evidence = Evidence.model_validate(output)
    if evidence.modality != modality:
        raise ValueError(f"The {modality} pipeline returned evidence for {evidence.modality}.")
    if evidence.embedding is None and evidence.embedding_id:
        # An optional ID resolves to a private JSON vector supplied by the model team.
        location = (embedding_root / f"{evidence.embedding_id}.json").resolve()
        if location.parent == embedding_root and location.is_file():
            output["embedding"] = json.loads(location.read_text(encoding="utf-8"))
            evidence = Evidence.model_validate(output)
        else:
            evidence.warnings.append("The referenced embedding is unavailable for clustering.")
    return evidence


def analyze_observation(
    item: Observation, paths: dict[str, Path], references: list[Observation],
    catalogue: list[Species], embedding_root: Path, thresholds: Thresholds, mock_case: str | None = None,
) -> tuple[AnalysisResponse, list[Evidence]]:
    started = perf_counter()
    aliases = canonical_species(catalogue)
    processed = []
    views = {}
    explanation = []
    versions = set()
    for modality in ("audio", "image"):
        if modality not in paths:
            views[modality] = ModalityView()
            explanation.append(f"{modality.capitalize()} evidence is unavailable.")
            continue
        path = paths[modality]
        try:
            evidence = (
                mock_evidence(modality, mock_case, path, catalogue) if mock_case
                else infer(modality, path, embedding_root)
            )
        except (ImportError, OSError, RuntimeError, TypeError, ValueError) as error:
            message = f"{modality.capitalize()} inference unavailable ({type(error).__name__})."
            if isinstance(error, InferenceUnavailable):
                message = str(error)
            else:
                logger.warning("%s inference failed for observation %s", modality, item.id, exc_info=True)
            views[modality] = ModalityView(media_url=item.media.get(modality), warnings=[message])
            explanation.append(message)
            continue

        for candidate in evidence.candidates:
            species = aliases.get(label_key(candidate.species_id)) or aliases.get(label_key(candidate.species_name))
            if candidate.scientific_name:
                species = aliases.get(label_key(candidate.scientific_name)) or species
            if species:
                candidate.species_id = species.species_id
                candidate.species_name = species.species_name
        if evidence.embedding and not any(evidence.embedding):
            evidence.embedding = None
            evidence.warnings.append("A zero embedding cannot be used for cosine clustering.")
        assets = {
            name: url for name, url in evidence.assets.items()
            if url.startswith("/media/") and all(part not in {"", ".", ".."} for part in url[7:].split("/"))
            and all(character.isalnum() or character in "/._-" for character in url)
        }
        available = evidence.status == "processed"
        views[modality] = ModalityView(
            available=available, quality=evidence.quality_score if available else None,
            biological_score=evidence.biological_score if available else None,
            noise_score=evidence.noise_score if available else None,
            prototype_distance=evidence.prototype_distance if available else None,
            taxonomy_model=evidence.taxonomy_model if available else None,
            unfamiliar_score=evidence.unfamiliar_score if available else None,
            environmental_score=evidence.environmental_score,
            environmental_label=evidence.environmental_label,
            cross_model_conflict=evidence.cross_model_conflict,
            source=evidence.source, candidates=evidence.candidates, warnings=evidence.warnings,
            events=evidence.events, detections=evidence.detections, assets=assets,
            spectrogram_url=assets.get("spectrogram"), media_url=item.media.get(modality),
        )
        explanation.extend(f"{modality.capitalize()}: {warning}" for warning in evidence.warnings)
        if available:
            processed.append(evidence)
            versions.add(evidence.model_version)
            candidates = sorted(evidence.candidates, key=lambda candidate: -candidate.score)
            if candidates:
                explanation.append(
                    f"{modality.capitalize()} top candidate: {candidates[0].species_name} ({candidates[0].score:.2f}), quality {evidence.quality_score:.2f}."
                )
        else:
            explanation.append(f"{modality.capitalize()} processing returned status {evidence.status}.")
    sources = {entry.source for entry in processed}
    source = "mixed" if len(sources) > 1 else next(iter(sources), "unavailable")
    same_target = item.same_target or len(paths) == 1
    fusion, candidates = fuse_evidence(processed, same_target, thresholds)
    if len(processed) == 2 and same_target and fusion.agreement == "single_modality":
        excluded = "audio" if fusion.audio_weight == 0 else "image"
        explanation.append(f"{excluded.capitalize()} evidence had insufficient quality or was dominated by environmental noise. The other modality drives the target decision.")
    status, scores, reason = classify_observation(processed, fusion, candidates, thresholds)
    eligible = processed
    species = candidates[0] if status == "known" and candidates else None
    identified = [species] if species else []
    independent = []
    for entry in processed:
        single_fusion, single_candidates = fuse_evidence([entry], True, thresholds)
        decision = classify_observation([entry], single_fusion, single_candidates, thresholds)
        leader = single_candidates[0] if decision[0] == "known" else None
        views[entry.modality].status = decision[0]
        views[entry.modality].species = leader
        independent.append((entry, decision, leader))
    if len(processed) == 2 and not same_target:
        order = {"novel_candidate": 3, "known": 2, "ambiguous": 1, "noise": 0}
        _, (status, scores, best_reason), _ = max(
            independent, key=lambda decision: (order[decision[1][0]], decision[1][1].quality)
        )
        known = {candidate.species_id: candidate for _, _, candidate in independent if candidate}
        identified = list(known.values())
        species = next(iter(known.values())) if status == "known" and len(known) == 1 else None
        eligible = [entry for entry, decision, _ in independent if decision[0] == "novel_candidate"]
        reason = f"Event-level review uses independent detections. {best_reason}"
        explanation.extend(f"{entry.modality.capitalize()} decision: {decision[0]}." for entry, decision, _ in independent)
    elif status == "novel_candidate":
        eligible = [entry for entry in processed if unfamiliar_evidence(entry, thresholds)]

    ecology = ecological_support(item, species or (candidates[0] if candidates and status == "ambiguous" else None), references)
    ecological_review = status == "known" and species is not None and len(ecology.strong_mismatches) >= 2
    if ecological_review:
        fields = ", ".join(ecology.strong_mismatches)
        explanation.append(f"Reference records place this observation outside the documented {fields}. Verify the field metadata and species match.")
        if (
            (same_target or len(processed) == 1) and fusion.agreement != "supported"
            and (scores.known_match < min(1, thresholds.known + .10) or scores.candidate_margin < thresholds.margin + .05)
        ):
            status = "ambiguous"
            species, identified = None, []
            reason = f"Ecological review: the borderline species match conflicts with multiple documented field conditions ({fields})."
    if fusion.biological_agreement:
        explanation.append("Both modalities provide quality-supported biological evidence for the linked target.")
    support = max(ecology.score or 0, float(fusion.biological_agreement))
    investigation = (
        Investigation(score=55, priority="review", reason=(
            reason if status == "ambiguous" else f"Ecological review: check the {', '.join(ecology.strong_mismatches)} mismatch."
        ))
        if ecological_review
        else investigation_priority(status, scores, reason, support=support)
    )
    return AnalysisResponse(
        observation_id=item.id, event_id=item.event_id, status=status, species=species, identified_species=identified,
        candidates=candidates, scores=scores, modalities=views, ecology=ecology, fusion=fusion,
        investigation=investigation,
        explanations=[reason, *explanation, *ecology.evidence],
        model_version="+".join(sorted(versions)) or "unavailable", inference_source=source,
        inference_ms=(perf_counter() - started) * 1000,
    ), eligible if status == "novel_candidate" else []
