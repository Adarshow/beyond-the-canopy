import csv
import io
import json

import numpy as np
import pytest
import soundfile
from fastapi.testclient import TestClient
from PIL import Image

from app import config
from app.data.audio_io import copy_ogg_without_skeleton, mp3_payload_offset, open_audio
from app.data.importer import verify_media
from app.data.schemas import Evidence
from app.main import create_app
from app.ml import audio_pipeline, embeddings, vision_pipeline
from app.ml.public_taxonomy import taxon_candidate
from scripts.build_references import build


@pytest.fixture
def recognition_root(tmp_path, monkeypatch):
    artifacts = tmp_path / "artifacts"
    monkeypatch.setattr(config, "ARTIFACTS", artifacts)
    monkeypatch.setenv("OOTY_REFERENCE_CATALOGUE", str(artifacts / "recognition-reference.json"))
    monkeypatch.setenv("OOTY_AUDIO_ENCODER", "mfcc")
    monkeypatch.setenv("OOTY_IMAGE_ENCODER", "classical")
    monkeypatch.delenv("OOTY_MEGADETECTOR_MODEL", raising=False)
    return tmp_path


def audio_file(root, name, freq=None, phase=0):
    samples = np.arange(4 * 22050, dtype=np.float64) / 22050
    if freq:
        signal = (0.23 * np.sin(2 * np.pi * freq * samples + phase)
                  + 0.11 * np.sin(2 * np.pi * freq * 2.01 * samples)) * (0.7 + 0.3 * np.sin(8 * samples))
    else:
        signal = np.random.default_rng(4).normal(0, 0.09, len(samples))
    path = root / name
    soundfile.write(path, np.column_stack((signal, signal * 0.85)), 22050)
    return path


def image_file(root, name, phase=0):
    y, x = np.indices((300, 400))
    band = (np.sin((x + y + phase) / 6) + 1) / 2
    rgb = np.uint8(np.stack([0.28 + band * 0.7, 0.36 - band * 0.2, band * 0.18], axis=2) * 255)
    path = root / name
    Image.fromarray(rgb).save(path)
    return path


def train(root, rows, exclude=()):
    fields = sorted(set().union(*(row.keys() for row in rows)))
    manifest = root / "training.csv"
    with manifest.open("w", encoding="utf-8", newline="") as file:
        writer = csv.DictWriter(file, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)
    result, report = build(manifest, root, set(exclude))
    assert report["errors"] == []
    embeddings.write_json(config.ARTIFACTS / "recognition-reference.json", result)
    return result, report


def test_reference_fit_and_real_api_flow(recognition_root):
    root = recognition_root
    acoustic = audio_file(root, "reference.wav", 920)
    second = audio_file(root, "withheld.wav", 440)
    noise = audio_file(root, "noise.wav")
    visual = image_file(root, "reference.png")
    wildlife = {"species_id": "TEST-A", "species_name": "Fixture A"}
    result, report = train(root, [
        {"file_path": acoustic.name, **wildlife},
        {"file_path": acoustic.name, **wildlife},
        {"file_path": second.name, "species_id": "TEST-B"},
        {"file_path": visual.name, **wildlife},
        {"file_path": noise.name, "kind": "noise", "noise_label": "Broadband fixture"},
    ], exclude=["TEST-B"])
    assert report["duplicates"] == report["excluded_rows"] == 1
    assert report["prototypes"] == 3
    assert {entry["species_id"] for entry in result["entries"]} == {"TEST-A", None}
    query = audio_file(root, "query.wav", 924, 0.2)
    picture = image_file(root, "query.png", 0.8)
    app_artifacts = root / "api-artifacts"
    app = create_app(root / "observations.sqlite3", root, app_artifacts)
    with TestClient(app) as client:
        uploaded = client.post("/api/observations/analyze", files={
            "audio": (query.name, query.read_bytes(), "audio/wav"),
            "image": (picture.name, picture.read_bytes(), "image/png"),
        }, data={"metadata": json.dumps({"same_target": True})})
        assert uploaded.status_code == 200, uploaded.text
        body = uploaded.json()
        assert body["inference_source"] == "real"
        assert body["status"] == "known", body
        assert body["species"]["species_id"] == "TEST-A"
        assert body["fusion"]["agreement"] == "supported"
        for modality, asset in (("audio", "spectrogram"), ("audio", "waveform"), ("image", "thumbnail")):
            response = client.get(body["modalities"][modality]["assets"][asset])
            assert response.status_code == 200
            assert response.content.startswith(b"\x89PNG")
        assert (app_artifacts / "media" / "ml").is_dir()
        environmental = client.post("/api/observations/analyze", files={
            "audio": (noise.name, noise.read_bytes(), "audio/wav"),
        }).json()
        assert environmental["status"] == "noise", environmental


def test_content_cache_and_missing_catalogue(recognition_root, monkeypatch):
    root = recognition_root
    path = audio_file(root, "recording.wav", 1600)
    result = audio_pipeline.analyze_audio(str(path))
    Evidence.model_validate(result)
    assert result["prototype_distance"] is None
    assert result["candidates"] == []
    assert len(result["embedding"]) > 0
    copy = root / "copies.wav"
    copy.write_bytes(path.read_bytes())

    def unexpected(*args):
        pytest.fail("Content cache should avoid decoding the same recording again.")

    monkeypatch.setattr(audio_pipeline, "load_audio", unexpected)
    assert audio_pipeline.analyze_audio(str(copy)) == result


def test_image_detector_regions_and_empty_frames(recognition_root, monkeypatch):
    root = recognition_root
    path = image_file(root, "frame.png")
    with Image.open(path) as original:
        pixels = np.asarray(original).copy()
    pixels[:, 200:] = pixels[:, 200:, ::-1]
    Image.fromarray(pixels).save(path)
    monkeypatch.setenv("OOTY_MEGADETECTOR_MODEL", "fixture")

    class Detector:
        def detect(self, image, threshold):
            assert threshold == 0.25
            return [
                {"category": "animal", "score": 0.95, "bbox": [0.05, 0.1, 0.3, 0.4]},
                {"category": "animal", "score": 0.90, "bbox": [0.5, 0.12, 0.3, 0.42]},
                {"category": "vehicle", "score": 0.80, "bbox": [0.4, 0.6, 0.4, 0.3]},
            ]

    monkeypatch.setattr(vision_pipeline.pretrained, "load_detector", lambda *_: Detector())
    train(root, [
        {"file_path": path.name, "species_id": "LEFT", "bbox_x": 0.05, "bbox_y": 0.1, "bbox_width": 0.3, "bbox_height": 0.4},
        {"file_path": path.name, "species_id": "RIGHT", "bbox_x": 0.5, "bbox_y": 0.12, "bbox_width": 0.3, "bbox_height": 0.42},
    ])
    result = vision_pipeline.analyze_image(str(path))
    Evidence.model_validate(result)
    assert [item["category"] for item in result["detections"]] == ["animal", "animal", "vehicle"]
    assert result["embedding_space"].endswith(":crop")
    assert result["prototype_distance"] < 0.05
    assert [animal["candidates"][0]["species_id"] for animal in result["detections"][:2]] == ["LEFT", "RIGHT"]
    assert result["biological_score"] >= 0.95
    assert result["assets"]["annotated_image"].endswith(".png")

    class EmptyDetector:
        def detect(self, image, threshold):
            return []

    monkeypatch.setattr(vision_pipeline.pretrained, "load_detector", lambda *_: EmptyDetector())
    y, x = np.indices((300, 400))
    pixels = np.uint8(85 + 100 * ((x // 4 + y // 4) % 2))
    empty_path = root / "empty.png"
    Image.fromarray(pixels).save(empty_path)
    empty = vision_pipeline.analyze_image(str(empty_path))
    assert empty["noise_score"] >= 0.75
    assert empty["biological_score"] == 0
    assert empty["embedding"] is None
    dark_path = root / "dark.png"
    Image.new("RGB", (400, 300)).save(dark_path)
    dark = vision_pipeline.analyze_image(str(dark_path))
    assert dark["quality_score"] < 0.4
    assert dark["noise_score"] < 0.75


def test_camera_labels_require_clear_species_evidence():
    supported = vision_pipeline.supported_species
    assert supported([{"score": .91}, {"score": .04}], .75)
    assert not supported([{"score": .91}, {"score": .84}], .75)
    assert not supported([{"score": .97}], .28)
    assert not supported([{"score": .51}], .8)
    assert not supported([], .8)


def test_sound_event_merge_keeps_overlapping_species():
    records = [
        {"type": "species", "species_id": "A", "label": "A", "start": 0, "end": 3, "score": 0.8},
        {"type": "species", "species_id": "B", "label": "B", "start": 1.5, "end": 4.5, "score": 0.87},
        {"type": "species", "species_id": "A", "label": "A", "start": 1.5, "end": 4.5, "score": 0.9},
    ]
    first, second = audio_pipeline.merge_events(records)
    assert first["species_id"] == "A" and first["end"] == 4.5 and first["score"] == 0.9
    assert second["species_id"] == "B" and second["start"] == 1.5


def test_repeated_public_species_lead_beats_one_transient_peak():
    def window(species, score):
        return audio_pipeline.RepresentativeWindow(
            (True, score, score), np.ones(2), None, True, [{"species_id": species, "score": score}], None,
        )

    transient = window("A", 0.95)
    repeated = [window("B", 0.84), window("B", 0.85)]
    assert audio_pipeline.public_headline({"A": [transient], "B": repeated}) is repeated[1]
    assert audio_pipeline.public_headline({}) is None


def test_public_audio_preserves_two_supported_species_in_same_window(recognition_root, monkeypatch):
    monkeypatch.setenv("OOTY_AUDIO_ENCODER", "birdnet")
    monkeypatch.setattr(audio_pipeline.public_taxonomy, "birdnet_files", lambda _: (None, None, 11725, "fixture"))

    class AcousticModel:
        version = "BirdNET+ fixture"

        def predict(self, samples):
            return np.array([1.0, 0.5]), [
                taxon_candidate("Pavo cristatus", "Indian Peafowl", 0.87),
                taxon_candidate("Turdus merula", "Common Blackbird", 0.83),
            ], 0.87, 0.1, "Water"

    monkeypatch.setattr(audio_pipeline.public_taxonomy, "load_birdnet", lambda _: AcousticModel())
    path = audio_file(recognition_root, "overlapping.wav", 920)
    result = audio_pipeline.analyze_audio(str(path))
    events = [event for event in result["events"] if event["type"] == "species"]
    assert {event["species_id"] for event in events} == {"taxon:pavo-cristatus", "taxon:turdus-merula"}
    assert all(event["start"] == 0 and event["end"] > 3 for event in events)
    assert any("Multiple species" in warning for warning in result["warnings"])


def test_short_call_fallback_uses_stable_overlap_window():
    samples = np.concatenate((
        np.sin(np.arange(48000) * 0.1).astype(np.float32),
        np.sin(np.arange(48000) * 0.2).astype(np.float32),
    ))
    audio = audio_pipeline.Audio(
        samples=samples,
        duration=len(samples) / 32000,
        quality=0.9,
        warnings=[],
        rate=32000,
    )
    events = [{
        "type": "species",
        "species_id": "taxon:pavo-cristatus",
        "label": "Indian Peafowl",
        "start": 0,
        "end": 3,
        "score": 0.88,
    }]

    class ShortCallModel:
        def predict(self, window):
            assert len(window) >= 16000
            return np.ones(1280), [
                taxon_candidate("Felis catus", "Domestic Cat", 0.82),
                taxon_candidate("Turdus merula", "Common Blackbird", 0.20),
            ], 0.82, 0.05, "Domestic Cat"

    audio_pipeline.resolve_short_calls(audio, ShortCallModel(), events, None)
    assert any(
        event["species_id"] == "taxon:felis-catus"
        for event in events
    )


def mp3_file(root, name="clip.mp3"):
    path = root / name
    samples = np.sin(np.arange(16000) * 0.1) * 0.2
    soundfile.write(path, samples, 16000, format="MP3", subtype="MPEG_LAYER_III")
    return path


def test_mp3_decode_skips_leading_junk_and_verifies(tmp_path):
    original = mp3_file(tmp_path)
    payload = original.read_bytes()
    assert mp3_payload_offset(payload) == 0
    junked = tmp_path / "junk.mp3"
    junked.write_bytes(b"JUNKJUNK" + payload)
    assert mp3_payload_offset(junked.read_bytes()) == len(b"JUNKJUNK")
    with open_audio(original) as decoded:
        assert decoded.format == "MP3"
        assert decoded.samplerate == 16000
        assert len(decoded.read()) > 0
    verify_media(original, "audio")
    verify_media(junked, "audio")


def test_ogg_skeleton_filter_preserves_audio_pages(tmp_path):
    original = tmp_path / "normal.ogg"
    samples = np.sin(np.arange(1600) * 0.1) * 0.2
    soundfile.write(original, samples, 16000)
    encoded = original.read_bytes()
    skeleton_id = bytes(byte ^ 255 for byte in encoded[14:18])
    skeleton_header = bytearray(27)
    skeleton_header[:6] = b"OggS\x00\x02"
    skeleton_header[14:18] = skeleton_id
    skeleton_header[26] = 1
    metadata = b"fishead\x00"
    skeleton_page = bytes(skeleton_header) + bytes([len(metadata)]) + metadata
    output = io.BytesIO()
    assert copy_ogg_without_skeleton(io.BytesIO(skeleton_page + encoded), output)
    assert output.getvalue() == encoded
    mixed = tmp_path / "with-skeleton.ogg"
    mixed.write_bytes(skeleton_page + encoded)
    with open_audio(mixed) as decoded:
        assert decoded.samplerate == 16000
        assert len(decoded.read()) == len(samples)


def test_audio_keeps_signal_when_stereo_channels_cancel(tmp_path):
    from app.ml.audio_pipeline import load_audio

    path = tmp_path / "phase-inverted.wav"
    samples = .3 * np.sin(np.arange(16000) * (2 * np.pi * 440 / 16000))
    soundfile.write(path, np.column_stack([samples, -samples]), 16000)
    result = load_audio(path)
    assert result.quality > .9
    assert np.max(np.abs(result.samples)) > .9
    assert any("cancellation" in warning for warning in result.warnings)


def test_yamnet_separates_acoustic_classes_from_species(recognition_root, monkeypatch):
    monkeypatch.setenv("OOTY_AUDIO_ENCODER", "yamnet")

    class AcousticModel:
        labels = ["Bird vocalization, bird call, bird song", "Rain"]
        animal = [0]
        noise = [1]

        def analyze(self, samples):
            count = int(samples.size / (16000 * 0.48))
            scores = np.repeat([[0.82, 0.73]], count, axis=0)
            vectors = np.repeat([[1.0, 0.4, 0.3]], count, axis=0)
            return scores, vectors

    monkeypatch.setattr(audio_pipeline.pretrained, "load_yamnet", lambda _: AcousticModel())
    path = audio_file(recognition_root, "segment.wav", 1500)
    result = audio_pipeline.analyze_audio(str(path))
    Evidence.model_validate(result)
    assert result["embedding_space"].startswith("audio:yamnet-")
    assert result["biological_score"] == 0.82 and result["noise_score"] == 0.73
    assert result["candidates"] == []
    assert any(event["type"] == "noise" and event["label"] == "Rain" for event in result["events"])
