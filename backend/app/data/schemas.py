from datetime import datetime, timezone
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, JsonValue, StringConstraints, field_validator, model_validator

Modality = Literal["audio", "image"]
Status = Literal["known", "novel_candidate", "noise", "ambiguous"]
Source = Literal["real", "mock", "mixed", "unavailable"]
Score = Annotated[float, Field(ge=0, le=1)]
Identifier = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128)]


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Metadata(BaseModel):
    event_id: Identifier | None = None
    same_target: bool = False
    timestamp: datetime | None = None
    site_id: Identifier | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    habitat: str | None = None
    elevation: float | None = Field(default=None, allow_inf_nan=False)
    season: str | None = None
    conditions: str | None = None

    @field_validator("timestamp")
    @classmethod
    def normalize_timestamp(cls, value: datetime | None) -> datetime | None:
        if value is None:
            return None
        return value.replace(tzinfo=value.tzinfo or timezone.utc).astimezone(timezone.utc)


class Observation(Metadata):
    id: Identifier
    modality: Literal["audio", "image", "multimodal"]
    file_path: str | None = None
    media: dict[Modality, str] = Field(default_factory=dict)
    species_label: str | None = None
    quality_score: Score | None = None
    analysis_status: Status | Literal["pending"] = "pending"
    created_at: datetime = Field(default_factory=utc_now)


class Candidate(BaseModel):
    species_id: Identifier
    species_name: Identifier
    score: Score
    scientific_name: Identifier | None = None


class Evidence(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)

    modality: Modality
    environmental_windows: int = Field(default=0, ge=0)
    environmental_score: Score = 0
    environmental_label: Identifier | None = None
    cross_model_conflict: bool = False
    multiple_leaders: bool = False
    status: str = "processed"
    quality_score: Score
    biological_score: Score
    noise_score: Score
    prototype_distance: float | None = Field(default=None, ge=0, le=2)
    taxonomy_model: Identifier | None = None
    unfamiliar_score: Score | None = None
    candidates: list[Candidate] = Field(default_factory=list)
    embedding_id: Identifier | None = None
    embedding: list[float] | None = Field(default=None, min_length=1, max_length=16384)
    embedding_space: Identifier | None = None
    events: list[dict[str, JsonValue]] = Field(default_factory=list)
    detections: list[dict[str, JsonValue]] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    assets: dict[str, str] = Field(default_factory=dict)
    model_version: Identifier = "unspecified"
    source: Literal["real", "mock"] = "real"


class Scores(BaseModel):
    known_match: Score
    novelty: Score
    biological: Score
    noise: Score
    quality: Score
    candidate_margin: Score
    prototype_distance: float | None = None


class Fusion(BaseModel):
    fusion_score: Score = 0
    audio_weight: Score = 0
    image_weight: Score = 0
    agreement: Literal["unavailable", "single_modality", "supported", "conflicting", "event_level", "inconclusive"]
    conflicting_evidence: bool = False
    biological_agreement: bool = False
    scope: Literal["event", "target"]


class ModalityView(BaseModel):
    available: bool = False
    quality: Score | None = None
    biological_score: Score | None = None
    noise_score: Score | None = None
    environmental_score: Score = 0
    environmental_label: Identifier | None = None
    cross_model_conflict: bool = False
    prototype_distance: float | None = None
    taxonomy_model: Identifier | None = None
    unfamiliar_score: Score | None = None
    source: Literal["real", "mock"] | None = None
    status: Status | None = None
    species: Candidate | None = None
    candidates: list[Candidate] = Field(default_factory=list)
    events: list[dict[str, JsonValue]] = Field(default_factory=list)
    detections: list[dict[str, JsonValue]] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    assets: dict[str, str] = Field(default_factory=dict)
    media_url: str | None = None
    spectrogram_url: str | None = None


class Ecology(BaseModel):
    habitat: str | None = None
    support: Literal["supported", "unusual", "insufficient_data"] = "insufficient_data"
    score: Score | None = None
    evidence: list[str] = Field(default_factory=list)
    reference_count: int = 0
    strong_mismatches: list[str] = Field(default_factory=list)


class Investigation(BaseModel):
    score: int = Field(ge=0, le=100)
    priority: Literal["high", "medium", "low", "review"]
    reason: str


class AnalysisResponse(BaseModel):
    observation_id: Identifier
    event_id: Identifier | None
    status: Status
    species: Candidate | None
    identified_species: list[Candidate] = Field(default_factory=list)
    candidates: list[Candidate]
    scores: Scores
    fusion: Fusion
    modalities: dict[Modality, ModalityView]
    ecology: Ecology
    cluster_id: str | None = None
    cluster_ids: list[str] = Field(default_factory=list)
    investigation: Investigation
    explanations: list[str]
    model_version: str
    inference_source: Source
    inference_ms: float = Field(default=0, ge=0)


class Species(BaseModel):
    species_id: Identifier
    species_name: Identifier
    scientific_name: str | None = None
    aliases: list[str] = Field(default_factory=list)


class ImportRequest(BaseModel):
    path: str = "."
    manifest: str | None = None
    taxonomy: str | None = None


class Thresholds(BaseModel):
    quality: Score = 0.4
    known: Score = 0.72
    biological: Score = 0.65
    noise: Score = 0.75
    distance: float = Field(default=0.30, ge=0, le=2)
    margin: Score = 0.12

    @model_validator(mode="after")
    def check_margin(self):
        if self.margin > self.known:
            raise ValueError("margin cannot exceed known threshold")
        return self
