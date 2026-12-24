from app.data.schemas import Evidence, Thresholds
from app.intelligence.fusion import fuse_evidence
from app.intelligence.novelty import classify_observation, unfamiliar_evidence
from app.ml.public_taxonomy import speciesnet_result, taxon_candidate

THRESHOLDS = Thresholds()


def evidence(modality, candidates=(), **signals):
    quality = signals.pop("quality_score", 0.92)
    return Evidence(
        modality=modality, quality_score=quality,
        candidates=list(candidates), taxonomy_model="public-taxonomy-fixture",
        **{"biological_score": 0.91, "noise_score": 0.02, **signals},
    )


def decision(items):
    fusion, candidates = fuse_evidence(items, True, THRESHOLDS)
    return fusion, classify_observation(items, fusion, candidates, THRESHOLDS)


def test_public_taxonomies_agree_without_organiser_references():
    audio = taxon_candidate("Pavo cristatus", "Indian Peafowl", 0.92)
    image, _, _, _ = speciesnet_result({
        "classes": ["fixture;aves;galliformes;phasianidae;pavo;cristatus;peacock"],
        "scores": [0.88],
    })
    fusion, (status, scores, reason) = decision([evidence("audio", [audio]), evidence("image", image)])
    assert status == "known"
    assert fusion.agreement == "supported"
    assert scores.prototype_distance is None
    assert "Pretrained taxonomy" in reason


def test_abstention_and_independently_supported_unfamiliar_signal():
    weak = taxon_candidate("Pavo cristatus", "Indian Peafowl", 0.22)
    only_weak = evidence("audio", [weak], biological_score=0.22)
    assert decision([only_weak])[1][0] == "ambiguous"
    independently_detected = evidence("image", [weak], unfamiliar_score=0.78, embedding=[1, 0.3])
    _, (status, scores, _) = decision([independently_detected])
    assert status == "novel_candidate"
    assert scores.novelty == 0.78
    assert scores.prototype_distance is None
    assert unfamiliar_evidence(independently_detected, THRESHOLDS)
    assert decision([evidence("audio", [weak], biological_score=0.22, noise_score=0.95)])[1][0] == "noise"
    known_audio = evidence("audio", [taxon_candidate("Pavo cristatus", "Indian Peafowl", 0.92)])
    contrary_image = evidence("image", unfamiliar_score=0.87, embedding=[1, 0.3])
    assert decision([known_audio, contrary_image])[1][0] == "ambiguous"


def test_environmental_audio_takes_priority_over_low_species_scores():
    rain = evidence(
        "audio",
        [taxon_candidate("Balaena mysticetus", "Bowhead Whale", 0.09)],
        biological_score=0.09,
        noise_score=0.03,
        environmental_score=0.957,
        environmental_label="Rain",
    )
    assert decision([rain])[1][0] == "noise"

    sea = evidence(
        "audio",
        [],
        quality_score=0.0,
        biological_score=0.08,
        noise_score=0.38,
        environmental_score=0.738,
        environmental_label="Vehicle",
    )
    assert decision([sea])[1][0] == "noise"


def test_cross_model_image_conflict_abstains():
    conflicting = evidence(
        "image",
        [taxon_candidate("Papio anubis", "Olive Baboon", 0.82)],
        biological_score=0.70,
        cross_model_conflict=True,
    )
    assert decision([conflicting])[1][0] == "ambiguous"


def test_strong_visual_taxonomy_can_support_a_known_result():
    peafowl = taxon_candidate("Pavo cristatus", "Indian Peafowl", 0.901)
    visual = evidence(
        "image",
        [peafowl],
        biological_score=0.53,
        quality_score=0.733,
    )
    assert decision([visual])[1][0] == "known"


def test_higher_taxa_and_humans_do_not_become_species_predictions():
    candidates, biological, environmental, strongest = speciesnet_result({
        "classes": [
            "a;aves;galliformes;;;;galliformes order",
            "b;mammalia;primates;hominidae;homo;sapiens;human",
        ],
        "scores": [0.6, 0.3],
    })
    assert candidates == []
    assert (biological, environmental, strongest) == (0.6, 0.3, 0.0)


def test_target_fusion_filters_noise_but_keeps_biological_conflict():
    peafowl = taxon_candidate("Pavo cristatus", "Indian Peafowl", 0.92)
    cat = taxon_candidate("Felis catus", "Domestic Cat", 0.92)
    clear = evidence("image", [peafowl])
    noisy = evidence("audio", [cat], biological_score=0.15, noise_score=0.94, prototype_distance=0.9)
    fusion, (status, scores, _) = decision([clear, noisy])
    assert status == "known" and scores.prototype_distance is None
    assert fusion.agreement == "single_modality" and fusion.image_weight == 1
    fusion, (status, _, _) = decision([clear, evidence("audio", [cat])])
    assert status == "ambiguous" and fusion.conflicting_evidence
