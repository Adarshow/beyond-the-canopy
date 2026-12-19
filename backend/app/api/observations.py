from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import FileResponse

from app.data import repository as data
from app.data.importer import import_dataset, media_type
from app.data.schemas import AnalysisResponse, ImportRequest, Modality, Observation, Species, Status
from app.intelligence.clustering import cluster_index, clustered_result, list_clusters

router = APIRouter()


def public_observation(item: Observation) -> Observation:
    if item.file_path and not item.media:
        return item.model_copy(update={
            "media": {item.modality: f"/api/observations/{quote(item.id, safe='')}/media/{item.modality}"}
        })
    return item


@router.post("/dataset/import")
def import_observations(request: Request, source: ImportRequest = ImportRequest()):
    try:
        return import_dataset(request.app.state.repository, request.app.state.datasets, source)
    except (OSError, ValueError) as error:
        raise HTTPException(422, "The dataset directory or taxonomy could not be read.") from error


@router.get("/observations", response_model=list[Observation])
def list_observations(
    request: Request, status: Status | None = None, modality: Modality | None = None, site_id: str | None = None,
    offset: Annotated[int, Query(ge=0)] = 0, limit: Annotated[int, Query(ge=1, le=500)] = 100,
):
    with request.app.state.repository.session() as connection:
        items = data.observations(connection)
    selected = [
        item for item in items if (status is None or item.analysis_status == status)
        and (modality is None or item.modality in (modality, "multimodal"))
        and (site_id is None or item.site_id == site_id)
    ]
    return [public_observation(item) for item in selected[offset:offset + limit]]


class ObservationDetail(Observation):
    analysis: AnalysisResponse | None = None
    related_observation_ids: list[str]


@router.get("/observations/{observation_id}", response_model=ObservationDetail)
def observation_detail(request: Request, observation_id: str):
    with request.app.state.repository.session() as connection:
        item = data.observation(connection, observation_id)
        if item is None:
            raise HTTPException(404, "Observation not found.")
        result = data.analysis(connection, observation_id)
        clusters = cluster_index(list_clusters(connection))
        related = [row[0] for row in connection.execute(
            "SELECT id FROM observations WHERE event_id=? AND id<>? ORDER BY id", (item.event_id, item.id)
        )]
    return ObservationDetail(
        **public_observation(item).model_dump(), related_observation_ids=related,
        analysis=clustered_result(result, clusters.get(item.id, [])) if result else None,
    )


@router.get("/observations/{observation_id}/media/{modality}")
def observation_media(request: Request, observation_id: str, modality: Modality):
    with request.app.state.repository.session() as connection:
        path = data.media_paths(connection, observation_id).get(modality)
    if path is None:
        raise HTTPException(404, "Media not found.")
    path = path.resolve()
    if (
        not any(path.is_relative_to(root) for root in (request.app.state.datasets, request.app.state.media))
        or not path.is_file() or media_type(path) != modality
    ):
        raise HTTPException(404, "Media not found.")
    return FileResponse(path)


@router.get("/species", response_model=list[Species])
def list_species(request: Request):
    with request.app.state.repository.session() as connection:
        return data.species_catalogue(connection)
