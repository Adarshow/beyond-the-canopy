from fastapi import FastAPI

from app.api import analysis, clusters, dashboard, observations

app = FastAPI(title="Ooty API")

app.include_router(observations.router, prefix="/observations", tags=["observations"])
app.include_router(analysis.router, prefix="/analysis", tags=["analysis"])
app.include_router(clusters.router, prefix="/clusters", tags=["clusters"])
app.include_router(dashboard.router, prefix="/dashboard", tags=["dashboard"])


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
