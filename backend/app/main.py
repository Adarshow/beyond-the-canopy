import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app import config
from app.api import analysis, clusters, dashboard, ghost, judging, observations, reviews, settings
from app.data.repository import Repository
from app.data.schemas import Thresholds
from app.ghost_population.service import GhostStore


def create_app(
    database: Path = config.DATABASE, datasets: Path = config.DATASETS, artifacts: Path = config.ARTIFACTS,
    *, allow_mock: bool | None = None, thresholds: Thresholds | None = None,
    ghost_datasets: Path = config.GHOST_DATASETS,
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
    app.state.allow_mock = bool(allow_mock)
    app.state.ghost = GhostStore(ghost_datasets.resolve(), artifacts)
    app.state.thresholds = thresholds or Thresholds.model_validate_json(os.getenv("OOTY_THRESHOLDS", "{}"))
    app.add_middleware(CORSMiddleware, allow_origins=config.CORS_ORIGINS, allow_methods=["GET", "POST"], allow_headers=["*"])
    app.include_router(reviews.router, prefix="/api", tags=["Review"])
    app.include_router(settings.router, prefix="/api", tags=["Settings"])
    app.include_router(analysis.router, prefix="/api", tags=["Analysis"])
    app.include_router(observations.router, prefix="/api", tags=["Observations"])
    app.include_router(dashboard.router, prefix="/api", tags=["Dashboard"])
    app.include_router(clusters.router, prefix="/api", tags=["Discovery"])
    app.include_router(ghost.router, prefix="/api/ghost", tags=["Ghost Population"])
    app.include_router(judging.router, prefix="/api", tags=["Judging"])
    app.mount("/media", StaticFiles(directory=app.state.media, check_dir=False), name="media")

    @app.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "healthy"}

    @app.get("/health", include_in_schema=False)
    def legacy_health() -> dict[str, str]:
        return {"status": "ok"}

    frontend = config.ROOT / "frontend" / "dist"
    if (frontend / "index.html").is_file() and (frontend / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=frontend / "assets"), name="dashboard-assets")

        @app.get("/", include_in_schema=False)
        @app.get("/{screen}", include_in_schema=False)
        def dashboard_screen(screen: str = ""):
            if "." in screen or screen == "api":
                raise HTTPException(404)
            return FileResponse(frontend / "index.html")

    return app


app = create_app()
