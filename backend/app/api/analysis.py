import hashlib
import json
import shutil
from pathlib import Path
from typing import Annotated, Literal
from urllib.parse import quote
from uuid import uuid4

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel, ValidationError

from app.api.settings import active_thresholds
from app.config import MAX_UPLOAD_BYTES
from app.data import repository as data
from app.data.importer import label_key, upload_suffix, verify_media
from app.data.schemas import AnalysisResponse, Identifier, Metadata, Observation
from app.services.analysis_service import analyze_observation

router = APIRouter()
MockCase = Literal["known", "novel", "noise", "ambiguous", "conflict"]


def store_upload(upload: UploadFile, directory: Path, modality: str) -> Path:
    header = upload.file.read(64 * 1024)
    upload.file.seek(0)
    suffix = upload_suffix(upload.filename, header, upload.content_type, modality)
    if suffix is None:
        raise HTTPException(422, f"Unsupported {modality} file extension.")
    path = directory / f"{modality}{suffix}"
    size = 0
    with path.open("xb") as output:
        while chunk := upload.file.read(1024 * 1024):
            size += len(chunk)
            if size > MAX_UPLOAD_BYTES:
                raise HTTPException(413, f"The {modality} file exceeds the upload limit.")
            output.write(chunk)
    try:
        verify_media(path, modality)
    except (OSError, ValueError, RuntimeError) as error:
        raise HTTPException(422, f"The uploaded {modality} file could not be decoded.") from error
    return path


@router.post("/observations/analyze", response_model=AnalysisResponse)
def analyze_upload(
    request: Request,
    audio: Annotated[UploadFile | None, File()] = None,
    image: Annotated[UploadFile | None, File()] = None,
    metadata: Annotated[str, Form()] = "{}",
    mock_case: Annotated[MockCase | None, Form()] = None,
):
    if audio is None and image is None:
        raise HTTPException(422, "Provide an audio or image upload.")
    if mock_case and not request.app.state.allow_mock:
        raise HTTPException(403, "Mock inference is disabled.")
    try:
        meta = Metadata.model_validate_json(metadata)
    except ValidationError as error:
        raise HTTPException(422, "metadata must be a valid JSON observation metadata object.") from error
    observation_id = f"OBS-{uuid4().hex}"
    directory = request.app.state.media / "uploads" / observation_id
    directory.mkdir(parents=True)
    try:
        paths = {
            modality: store_upload(upload, directory, modality)
            for modality, upload in (("audio", audio), ("image", image)) if upload is not None
        }
        item = Observation(
            id=observation_id, modality="multimodal" if len(paths) == 2 else next(iter(paths)),
            media={modality: f"/media/uploads/{observation_id}/{path.name}" for modality, path in paths.items()},
            **meta.model_dump(),
        )
        repository = request.app.state.repository
        with repository.session() as connection:
            references, catalogue = data.observations(connection), data.species_catalogue(connection)
        result, evidence = analyze_observation(
            item, paths, references, catalogue, request.app.state.embeddings, active_thresholds(request.app.state), mock_case,
        )
        with repository.session(write=True) as connection:
            data.add_observation(connection, item, paths)
            data.put_analysis(connection, item, result, evidence)
    except Exception:
        shutil.rmtree(directory)
        raise
    return result


def analyze_stored(app, observation_id: str, mock_case: str | None = None, *, context=None) -> AnalysisResponse:
    repository = app.state.repository
    with repository.session() as connection:
        item = data.observation(connection, observation_id)
        if item is None:
            raise HTTPException(404, "Observation not found.")
        references, catalogue = context if context is not None else (
            data.observations(connection), data.species_catalogue(connection)
        )
        paths = data.media_paths(connection, item.id)
    if not paths:
        raise HTTPException(422, "Observation has no media.")
    if item.file_path:
        item = item.model_copy(update={
            "media": {modality: f"/api/observations/{quote(item.id, safe='')}/media/{modality}" for modality in paths}
        })
    result, evidence = analyze_observation(
        item, paths, references, catalogue, app.state.embeddings, active_thresholds(app.state), mock_case,
    )
    with repository.session(write=True) as connection:
        data.put_analysis(connection, item, result, evidence)
    return result


@router.post("/observations/{observation_id}/analyze", response_model=AnalysisResponse)
def analyze_imported(request: Request, observation_id: str, mock_case: MockCase | None = None):
    if mock_case and not request.app.state.allow_mock:
        raise HTTPException(403, "Mock inference is disabled.")
    return analyze_stored(request.app, observation_id, mock_case)


class EventPair(BaseModel):
    audio_id: Identifier
    image_id: Identifier
    same_target: bool = False


@router.post("/events/{event_id}/analyze", response_model=AnalysisResponse)
def analyze_event(request: Request, event_id: str, pair: EventPair, mock_case: MockCase | None = None):
    if mock_case and not request.app.state.allow_mock:
        raise HTTPException(403, "Mock inference is disabled.")
    state = request.app.state
    with state.repository.session() as connection:
        audio = data.observation(connection, pair.audio_id)
        image = data.observation(connection, pair.image_id)
        if not audio or not image or audio.event_id != event_id or image.event_id != event_id:
            raise HTTPException(404, "Both observations must belong to the requested event.")
        if audio.modality != "audio" or image.modality != "image":
            raise HTTPException(422, "Select one audio and one image observation.")
        paths = {
            "audio": data.media_paths(connection, audio.id)["audio"],
            "image": data.media_paths(connection, image.id)["image"],
        }
        references, catalogue = data.observations(connection), data.species_catalogue(connection)
    digest = hashlib.sha256(json.dumps([event_id, audio.id, image.id]).encode()).hexdigest()[:24]
    shared, mismatched = {}, []
    for field in ("site_id", "habitat", "timestamp", "elevation", "season", "conditions"):
        left, right = getattr(audio, field), getattr(image, field)
        if left is None or right is None or left == right or (
            isinstance(left, str) and isinstance(right, str) and label_key(left) == label_key(right)
        ):
            shared[field] = right if left is None else left
        else:
            mismatched.append(field.replace("_", " "))
    # Coordinates describe a location together. Never create a point from different observations.
    coordinates = {(entry.latitude, entry.longitude) for entry in (audio, image)
                   if entry.latitude is not None and entry.longitude is not None}
    if len(coordinates) == 1:
        shared["latitude"], shared["longitude"] = coordinates.pop()
    elif coordinates:
        mismatched.append("coordinates")
    item = Observation(
        id=f"OBS-E-{digest}", event_id=event_id, modality="multimodal", same_target=pair.same_target,
        media={
            "audio": f"/api/observations/{quote(audio.id, safe='')}/media/audio",
            "image": f"/api/observations/{quote(image.id, safe='')}/media/image",
        },
        **shared,
    )
    result, evidence = analyze_observation(
        item, paths, references, catalogue, state.embeddings, active_thresholds(state), mock_case,
    )
    if mismatched:
        result.explanations.append(f"Linked records disagree on {', '.join(mismatched)}. These fields were excluded from event context.")
    with state.repository.session(write=True) as connection:
        previous = data.observation(connection, item.id)
        if previous is None:
            data.add_observation(connection, item, paths)
        else:
            item = item.model_copy(update={"created_at": previous.created_at})
        data.put_analysis(connection, item, result, evidence)
    return result
