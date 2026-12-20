from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

router = APIRouter()


class Review(BaseModel):
    decision: Literal["verified", "flagged", "count_confirmed", "split"] | None


class Assignment(BaseModel):
    assigned: bool


@router.get("/reviews")
def reviews(request: Request):
    with request.app.state.repository.session() as connection:
        return {
            "observations": dict(connection.execute("SELECT observation_id, decision FROM observation_reviews")),
            "clusters": [row[0] for row in connection.execute(
                "SELECT cluster_id FROM cluster_reviews JOIN clusters ON id=cluster_id ORDER BY cluster_id"
            )],
        }


@router.post("/observations/{observation_id}/review")
def save_review(request: Request, observation_id: str, review: Review):
    with request.app.state.repository.session(write=True) as connection:
        if not connection.execute("SELECT 1 FROM analyses WHERE observation_id=?", (observation_id,)).fetchone():
            raise HTTPException(404, "Analysed observation not found.")
        if review.decision is None:
            connection.execute("DELETE FROM observation_reviews WHERE observation_id=?", (observation_id,))
        else:
            connection.execute("INSERT OR REPLACE INTO observation_reviews VALUES (?, ?)", (observation_id, review.decision))
    return review


@router.post("/clusters/{cluster_id}/review")
def assign_cluster(request: Request, cluster_id: str, assignment: Assignment):
    with request.app.state.repository.session(write=True) as connection:
        if not connection.execute("SELECT 1 FROM clusters WHERE id=?", (cluster_id,)).fetchone():
            raise HTTPException(404, "Cluster no longer exists. Refresh the cluster list.")
        if assignment.assigned:
            connection.execute("INSERT OR IGNORE INTO cluster_reviews VALUES (?)", (cluster_id,))
        else:
            connection.execute("DELETE FROM cluster_reviews WHERE cluster_id=?", (cluster_id,))
    return assignment
