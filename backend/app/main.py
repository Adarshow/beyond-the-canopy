import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app import config
from app.api import analysis, clusters, dashboard, observations
from app.data.repository import Repository
from app.data.schemas import Thresholds


def create_app(
    database: Path = config.DATABASE, datasets: Path = config.DATASETS, artifacts: Path = config.ARTIFACTS,
    *, allow_mock: bool | None = None, thresholds: Thresholds | None = None,
) -> FastAPI:
    artifacts, datasets = artifacts.resolve(), datasets.resolve()
    repository = Repository(database)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        repository.initialize()
        app.state.media.mkdir(parents=True, exist_ok=True)
        yield

    app = FastAPI(title="Biodiversity Intelligence API", lifespan=lifespan)
    app.state.repository = repository
    app.state.datasets = datasets
    app.state.artifacts = artifacts
    app.state.media = artifacts / "media"
    app.state.embeddings = artifacts / "embeddings"
    app.state.allow_mock = allow_mock if allow_mock is not None else os.getenv("OOTY_ALLOW_MOCK") == "1"
    app.state.thresholds = thresholds or Thresholds.model_validate_json(os.getenv("OOTY_THRESHOLDS", "{}"))
    app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=["GET", "POST"], allow_headers=["*"])
    app.include_router(analysis.router, prefix="/api", tags=["Analysis"])
    app.include_router(observations.router, prefix="/api", tags=["Observations"])
    app.include_router(dashboard.router, prefix="/api", tags=["Dashboard"])
    app.include_router(clusters.router, prefix="/api", tags=["Discovery"])
    app.mount("/media", StaticFiles(directory=app.state.media, check_dir=False), name="media")

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "healthy"}

    @app.get("/health", include_in_schema=False)
    def legacy_health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()
