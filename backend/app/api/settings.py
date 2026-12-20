import os

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

router = APIRouter()


class ConfidenceSetting(BaseModel):
    known: float = Field(ge=0, le=1)


def active_thresholds(state):
    with state.repository.session() as connection:
        row = connection.execute("SELECT value FROM preferences WHERE key='known'").fetchone()
    baseline = state.thresholds
    if row is None:
        return baseline
    return baseline.model_copy(update={"known": max(baseline.margin, float(row[0]))})


@router.get("/settings")
def model_settings(request: Request):
    thresholds = active_thresholds(request.app.state)
    return {
        "known": thresholds.known, "margin": thresholds.margin,
        "audio_encoder": os.getenv("OOTY_AUDIO_ENCODER", "mfcc"),
        "image_encoder": os.getenv("OOTY_IMAGE_ENCODER", "classical"),
    }


@router.post("/settings")
def save_confidence(request: Request, setting: ConfidenceSetting):
    if setting.known < request.app.state.thresholds.margin:
        raise HTTPException(422, "Confidence floor must be at least the candidate margin.")
    with request.app.state.repository.session(write=True) as connection:
        connection.execute("INSERT OR REPLACE INTO preferences VALUES ('known', ?)", (setting.known,))
    return model_settings(request)
