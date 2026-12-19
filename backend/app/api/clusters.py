import json
from typing import Annotated

from fastapi import APIRouter, Query, Request

from app.data.schemas import Modality, Source
from app.intelligence.clustering import list_clusters, rebuild

router = APIRouter(prefix="/clusters")


@router.get("")
def get_clusters(request: Request, modality: Modality | None = None, source: Source | None = None):
    with request.app.state.repository.session() as connection:
        clusters = list_clusters(connection)
        row = connection.execute("SELECT payload FROM cluster_outliers").fetchone()
        outliers = json.loads(row[0]) if row else []

    def matches(item):
        return (not modality or item["modality"] == modality) and (not source or item["inference_source"] == source)

    return {
        "clusters": [cluster for cluster in clusters if matches(cluster)],
        "outliers": [outlier for outlier in outliers if matches(outlier)],
    }


@router.post("/rebuild")
def rebuild_clusters(
    request: Request,
    eps: Annotated[float, Query(gt=0, le=2)] = 0.15,
    min_samples: Annotated[int, Query(ge=2, le=100)] = 3,
):
    with request.app.state.repository.session(write=True) as connection:
        return rebuild(connection, eps, min_samples)
