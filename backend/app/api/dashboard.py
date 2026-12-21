import json
from collections import Counter

from fastapi import APIRouter, HTTPException, Request

from app.data import repository as data
from app.data.schemas import Source
from app.intelligence.clustering import cluster_index, clustered_result, list_clusters
from app.intelligence.ecology import ecological_trends

router = APIRouter()


def snapshot(request: Request, source: Source | None):
    with request.app.state.repository.session() as connection:
        items = data.observations(connection)
        clusters = list_clusters(connection)
        index = cluster_index(clusters)
        results = {
            result.observation_id: clustered_result(result, index.get(result.observation_id, []))
            for result in data.analyses(connection) if source is None or result.inference_source == source
        }
    if source is not None:
        items = [item for item in items if item.id in results]
        clusters = [cluster for cluster in clusters if any(member["observation_id"] in results for member in cluster["members"])]
    return items, results, clusters


@router.get("/dashboard")
def dashboard(request: Request, source: Source | None = None):
    items, results, clusters = snapshot(request, source)
    classes = Counter(result.status for result in results.values())
    distribution = Counter(
        species.species_id for result in results.values()
        for species in result.identified_species
    )
    dates = Counter(item.timestamp.date().isoformat() for item in items if item.timestamp)
    return {
        "total_observations": len(items),
        "analysed_observations": len(results),
        "known_observations": classes["known"],
        "unique_identified_species": len(distribution),
        "novel_observations": classes["novel_candidate"],
        "noise_observations": classes["noise"],
        "ambiguous_observations": classes["ambiguous"],
        "unknown_clusters": len(clusters),
        "high_priority_investigations": sum(result.investigation.priority == "high" for result in results.values()),
        "classifications": {status: classes[status] for status in ("known", "novel_candidate", "noise", "ambiguous")},
        "inference_sources": dict(Counter(result.inference_source for result in results.values())),
        "species_distribution": dict(distribution),
        "temporal_trends": dict(sorted(dates.items())),
        "geographic_trends": ecological_trends(items, {})["locations"],
        "modality_availability": {
            modality: sum(item.modality in (modality, "multimodal") for item in items)
            for modality in ("audio", "image")
        },
    }


@router.get("/investigations")
def investigations(request: Request, source: Source | None = None):
    _, results, clusters = snapshot(request, source)
    queue = [
        {
            "observation_id": result.observation_id, "cluster_id": result.cluster_id,
            "status": result.status, "inference_source": result.inference_source,
            **result.investigation.model_dump(),
        }
        for result in results.values() if result.status == "novel_candidate" or result.investigation.priority == "review"
    ]
    queue.extend({
        "observation_id": None, "cluster_id": cluster["cluster_id"], "status": "novel_candidate",
        "inference_source": cluster["inference_source"], "score": cluster["priority_score"],
        "priority": cluster["priority"], "reason": f"Similar unfamiliar {cluster['modality']} signals recur across {cluster['event_count']} events.",
    } for cluster in clusters)
    return sorted(queue, key=lambda entry: (-entry["score"], entry["observation_id"] or entry["cluster_id"]))


@router.get("/ecology")
def ecology(request: Request, source: Source | None = None):
    items, results, _ = snapshot(request, source)
    identified = {
        result.observation_id: [candidate.species_id for candidate in result.identified_species]
        for result in results.values() if result.identified_species
    }
    return {
        **ecological_trends(items, identified),
        "unusual_observation_ids": [result.observation_id for result in results.values() if result.ecology.support == "unusual"],
    }


@router.get("/evaluation")
def evaluation(request: Request):
    return stored_report(request.app.state.artifacts / "evaluation.json", "No held-out evaluation report has been generated.")


@router.get("/rehearsal")
def rehearsal(request: Request):
    return stored_report(request.app.state.artifacts / "rehearsal.json", "Run the offline public-media rehearsal to produce this report.")


def stored_report(path, unavailable):
    if not path.is_file():
        return {"status": "unavailable", "reason": unavailable}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        raise HTTPException(500, "The analysis report could not be read.") from error
