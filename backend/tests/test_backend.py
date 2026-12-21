import io
import json
import wave
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from jsonschema import Draft202012Validator
from PIL import Image

from app.main import create_app
from app.ml import audio_pipeline
from scripts.evaluate import evaluate


def audio_bytes(index=1):
    output = io.BytesIO()
    with wave.open(output, "wb") as clip:
        clip.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        clip.writeframes(index.to_bytes(2, "little", signed=True) * 32)
    return output.getvalue()


def image_bytes(index=1):
    output = io.BytesIO()
    Image.new("RGB", (12, 12), color=(index, 0, 255)).save(output, "PNG")
    return output.getvalue()


@pytest.fixture
def environment(tmp_path):
    datasets = tmp_path / "datasets"
    datasets.mkdir()
    app = create_app(tmp_path / "database.sqlite3", datasets, tmp_path / "artifacts", allow_mock=True)
    with TestClient(app) as client:
        yield client, datasets, app


def upload(client, case=None, index=1, *, image=False, **metadata):
    files = {"audio": ("recording.wav", audio_bytes(index), "audio/wav")}
    if image:
        files["image"] = ("trap.png", image_bytes(index), "image/png")
    fields = {"metadata": json.dumps(metadata)}
    if case:
        fields["mock_case"] = case
    return client.post("/api/observations/analyze", files=files, data=fields)


@pytest.mark.parametrize(
    ("case", "status"), [("known", "known"), ("novel", "novel_candidate"), ("noise", "noise"), ("ambiguous", "ambiguous")]
)
def test_open_set_and_contracts(environment, case, status):
    client, _, _ = environment
    raw = upload(client, case, site_id="ridge")
    assert raw.status_code == 200, raw.text
    result = raw.json()
    assert result["status"] == status
    assert result["inference_source"] == "mock"
    assert result["modalities"]["image"]["available"] is False
    assert result["fusion"]["audio_weight"] == 1
    assert "embedding" not in json.dumps(result).lower().replace("embedding distance", "")
    assert client.get(result["modalities"]["audio"]["media_url"]).content == audio_bytes()
    detail = client.get(f"/api/observations/{result['observation_id']}").json()
    assert detail["analysis"] == result
    contracts = Path(__file__).resolve().parents[2] / "contracts"
    for name, payload in (("analysis_response", result), ("observation", detail)):
        Draft202012Validator(json.loads((contracts / f"{name}.json").read_text(encoding="utf-8"))).validate(payload)


def test_linked_conflicts_and_event_level_species(environment):
    client, _, _ = environment
    paired = upload(client, "conflict", image=True, same_target=True).json()
    assert paired["status"] == "ambiguous"
    assert paired["fusion"]["conflicting_evidence"]
    assert paired["investigation"]["priority"] == "review"
    independent = upload(client, "conflict", image=True).json()
    assert independent["status"] == "known"
    assert independent["species"] is None
    assert len(independent["identified_species"]) == 2
    assert independent["fusion"]["agreement"] == "event_level"
    linked_novel = upload(client, "novel", image=True, same_target=True).json()
    assert linked_novel["status"] == "novel_candidate"
    assert linked_novel["fusion"]["biological_agreement"]


def test_import_deduplication_and_matching(environment):
    client, datasets, _ = environment
    for name, content in {
        "labelled.wav": audio_bytes(1), "copy.wav": audio_bytes(1), "missing-label.wav": audio_bytes(2),
        "trap.png": image_bytes(), "broken.png": b"bad",
    }.items():
        (datasets / name).write_bytes(content)
    (datasets / "species.csv").write_text(
        "species_id,species_name,scientific_name,aliases\nS1,Blue bird,Avis caerulea,Blue\n", encoding="utf-8"
    )
    (datasets / "manifest.csv").write_text(
        "Observation ID,File Path,Species,Event ID,Timestamp,Habitat\n"
        "a,labelled.wav,blue,e,2026-12-19T08:00:00+05:30,forest\n"
        "b,trap.png,,e,2026-12-19T08:00:00+05:30,forest\n"
        "bad,../outside.wav,,,,\n",
        encoding="utf-8",
    )
    response = client.post("/api/dataset/import")
    assert response.status_code == 200, response.text
    assert response.json()["total_observations"] == 3
    assert response.json()["duplicates_removed"] == 1
    assert response.json()["invalid_files"] == 2
    item = client.get("/api/observations/a").json()
    assert item["species_label"] == "S1"
    assert item["related_observation_ids"] == ["b"]
    assert item["timestamp"] == "2026-12-19T02:30:00Z"
    assert client.post("/api/dataset/import").json()["total_observations"] == 0
    pair = client.post(
        "/api/events/e/analyze?mock_case=known", json={"audio_id": "a", "image_id": "b", "same_target": True}
    )
    assert pair.status_code == 200, pair.text
    assert pair.json()["fusion"]["agreement"] == "supported"
    combined = client.get(f"/api/observations/{pair.json()['observation_id']}").json()
    assert combined["habitat"] == "forest"
    assert combined["timestamp"] == item["timestamp"]


def test_real_adapter_ecology_and_evaluation(environment, monkeypatch):
    client, datasets, _ = environment
    (datasets / "history.wav").write_bytes(audio_bytes(2))
    (datasets / "manifest.csv").write_text(
        "file,site,species_id,species_name,habitat,timestamp\n"
        "history.wav,ridge,X,Blue bird,forest,2024-10-09T10:00:00Z\n", encoding="utf-8"
    )
    assert client.post("/api/dataset/import").json()["total_observations"] == 1

    def unavailable(path):
        raise RuntimeError("Fixture pipeline unavailable")

    monkeypatch.setattr(audio_pipeline, "analyze_audio", unavailable)
    absent = upload(client).json()
    assert absent["status"] == "ambiguous"
    assert absent["inference_source"] == "unavailable"

    def analyzer(path):
        assert Path(path).is_file()
        return {
            "quality_score": 0.95, "biological_score": 0.95, "noise_score": 0.02,
            "prototype_distance": 0.05, "embedding": [1, 0.1], "model_version": "test-adapter",
            "candidates": [{"species_id": "alias", "species_name": "Blue bird", "score": 0.9}],
        }

    monkeypatch.setattr(audio_pipeline, "analyze_audio", analyzer, raising=False)
    response = upload(client, site_id="ridge", habitat="forest", timestamp="2026-12-19T10:29:00Z")
    result = response.json()
    assert result["inference_source"] == "real"
    assert result["species"]["species_id"] == "X"
    assert result["ecology"]["support"] == "supported"
    assert client.get("/api/dashboard?source=real").json()["known_observations"] == 1
    assert client.get("/api/ecology?source=real").json()["known_species_by_site"] == {"ridge": {"X": 1}}
    from app.data.schemas import AnalysisResponse

    key = result["observation_id"]
    report = evaluate(
        {key: {"status": "known", "species_id": "X"}, "missing": {"status": "noise"}},
        {key: AnalysisResponse.model_validate(result)}, [], {},
    )
    assert report["known_species"]["accuracy"] == 1
    assert report["excluded_observation_ids"] == ["missing"]
    assert report["coverage"] == report["end_to_end_status_accuracy"] == .5
    assert report["status_confusion"]["known"]["known"] == 1
    assert client.get("/api/evaluation").json()["status"] == "unavailable"


def test_clustering_dashboard_and_persistence(environment):
    client, datasets, app = environment
    for index in range(6):
        response = upload(client, "novel", index, image=index < 3, site_id="forest" if index < 2 else "ridge")
        assert response.status_code == 200, response.text
    response = client.post("/api/clusters/rebuild")
    assert response.status_code == 200, response.text
    result = response.json()
    assert {cluster["modality"]: cluster["member_count"] for cluster in result["clusters"]} == {"audio": 6, "image": 3}
    assert len({cluster["projection_id"] for cluster in result["clusters"]}) == 2
    assert all(cluster["related_cluster_ids"] for cluster in result["clusters"])
    assert result == client.post("/api/clusters/rebuild").json()
    audio = client.get("/api/clusters?modality=audio&source=mock").json()["clusters"][0]
    assert audio["sites"] == 2
    item = client.get(f"/api/observations/{audio['members'][0]['observation_id']}").json()["analysis"]
    assert item["cluster_id"] == audio["cluster_id"]
    assert item["investigation"]["priority"] == "high"
    with TestClient(create_app(app.state.repository.path, datasets, app.state.artifacts)) as restarted:
        summary = restarted.get("/api/dashboard?source=mock").json()
        assert summary["novel_observations"] == 6
        assert summary["unknown_clusters"] == 2
        assert summary["high_priority_investigations"] == 6
        assert upload(restarted, "known").status_code == 403


def test_clustering_requires_distinct_media_and_field_events(environment):
    client, _, _ = environment
    for index in (1, 1, 2, 3):
        assert upload(client, "novel", index, event_id="same-burst").status_code == 200
    assert upload(client, "novel", 4, event_id="second-event").status_code == 200
    snapshot = client.post("/api/clusters/rebuild").json()
    assert snapshot["clusters"] == []
    assert len(snapshot["outliers"]) == 4
    assert upload(client, "novel", 5, event_id="third-event").status_code == 200
    cluster = client.post("/api/clusters/rebuild").json()["clusters"][0]
    assert cluster["event_count"] == 3 and cluster["member_count"] == 5


def test_ecology_changes_borderline_decisions_without_forcing_a_taxon(environment, monkeypatch):
    client, datasets, _ = environment
    for index in range(3):
        (datasets / f"history-{index}.wav").write_bytes(audio_bytes(20 + index))
    (datasets / "manifest.csv").write_text(
        "file,species_id,species_name,habitat,season,elevation,event_id\n"
        + "".join(f"history-{index}.wav,X,Blue bird,forest,monsoon,100,prior-{index}\n" for index in range(3)),
        encoding="utf-8",
    )
    assert client.post("/api/dataset/import").json()["total_observations"] == 3
    confidence = .77
    monkeypatch.setattr(audio_pipeline, "analyze_audio", lambda _: {
        "quality_score": .95, "biological_score": .95, "noise_score": .03, "taxonomy_model": "test",
        "candidates": [{"species_id": "X", "species_name": "Blue bird", "score": confidence}],
    })
    metadata = dict(habitat="marsh", season="summer", elevation=450)
    result = upload(client, **metadata).json()
    assert result["status"] == "ambiguous" and result["species"] is None
    assert result["ecology"]["strong_mismatches"] == ["habitat", "season", "elevation"]
    assert upload(client, habitat="marsh").json()["status"] == "known"
    confidence = .95
    result = upload(client, **metadata).json()
    assert result["status"] == "known" and result["investigation"]["priority"] == "review"
    queue = client.get("/api/investigations").json()
    assert any(row["observation_id"] == result["observation_id"] for row in queue)


def mp3_bytes():
    import numpy as np
    import soundfile

    output = io.BytesIO()
    samples = (0.2 * np.sin(2 * np.pi * 440 * np.arange(16000) / 16000)).astype("float32")
    soundfile.write(output, samples, 16000, format="MP3", subtype="MPEG_LAYER_III")
    return output.getvalue()


def test_mp3_upload_is_accepted(environment):
    client, _, _ = environment
    payload = mp3_bytes()
    named = client.post(
        "/api/observations/analyze",
        files={"audio": ("field.mp3", payload, "audio/mpeg")},
        data={"metadata": "{}", "mock_case": "known"},
    )
    assert named.status_code == 200, named.text
    assert named.json()["modalities"]["audio"]["media_url"].endswith(".mp3")
    unnamed = client.post(
        "/api/observations/analyze",
        files={"audio": ("recording", payload, "audio/mpeg")},
        data={"metadata": "{}", "mock_case": "known"},
    )
    assert unnamed.status_code == 200, unnamed.text
    alias = client.post(
        "/api/observations/analyze",
        files={"audio": ("field.mpga", payload, "audio/mpeg")},
        data={"metadata": "{}", "mock_case": "known"},
    )
    assert alias.status_code == 200, alias.text


def test_validation_and_health(environment):
    client, _, _ = environment
    assert client.get("/api/health").json() == {"status": "healthy"}
    assert client.get("/openapi.json").status_code == 200
    assert client.post("/api/observations/analyze").status_code == 422
    assert client.post("/api/dataset/import", json={"path": ".."}).status_code == 422
    assert client.post("/api/observations/analyze", files={"image": ("broken.png", b"broken")}).status_code == 422
    assert client.get("/api/dashboard").json()["total_observations"] == 0


def test_low_sample_outliers_and_reanalysis(environment):
    client, _, _ = environment
    item = upload(client, "novel").json()
    discovery = client.post("/api/clusters/rebuild").json()
    assert discovery["clusters"] == []
    assert [outlier["observation_id"] for outlier in discovery["outliers"]] == [item["observation_id"]]
    updated = client.post(f"/api/observations/{item['observation_id']}/analyze?mock_case=noise").json()
    assert updated["status"] == "noise"
    assert client.get("/api/clusters").json() == {"clusters": [], "outliers": []}

def test_persistent_model_settings_and_reviews(environment):
    client, _, app = environment
    response = upload(client, "known")
    item = response.json()["observation_id"]
    assert client.post("/api/settings", json={"known": 0.99}).json()["known"] == 0.99
    assert client.post("/api/settings", json={"known": 0}).status_code == 422
    changed = client.post(f"/api/observations/{item}/analyze?mock_case=known").json()
    assert changed["status"] == "ambiguous"
    assert client.post(f"/api/observations/{item}/review", json={"decision": "flagged"}).is_success
    with TestClient(create_app(app.state.repository.path, app.state.datasets, app.state.artifacts)) as reopened:
        assert reopened.get("/api/settings").json()["known"] == 0.99
        assert reopened.get("/api/reviews").json()["observations"] == {item: "flagged"}
        assert reopened.post(f"/api/observations/{item}/review", json={"decision": None}).is_success
        assert reopened.get("/api/reviews").json()["observations"] == {}
        assert reopened.post("/api/clusters/missing/review", json={"assigned": True}).status_code == 404
