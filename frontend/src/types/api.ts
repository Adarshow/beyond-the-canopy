export type ApiStatus = "known" | "novel_candidate" | "noise" | "ambiguous";
export type InferenceSource = "real" | "mock" | "mixed" | "unavailable";
export type ApiPriority = "high" | "medium" | "low" | "review";
export type Modality = "audio" | "image";
export type ReviewDecision = "verified" | "flagged" | "count_confirmed" | "split";

export interface Candidate {
  species_id: string;
  species_name: string;
  score: number;
  scientific_name?: string | null;
}

export interface ObservationMetadata {
  event_id?: string | null;
  same_target?: boolean;
  timestamp?: string | null;
  site_id?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  habitat?: string | null;
  elevation?: number | null;
  season?: string | null;
  conditions?: string | null;
}

export interface Observation extends ObservationMetadata {
  id: string;
  modality: Modality | "multimodal";
  media: Partial<Record<Modality, string>>;
  file_path?: string | null;
  species_label?: string | null;
  quality_score?: number | null;
  analysis_status: ApiStatus | "pending";
  created_at: string;
}

export interface ImageDetection {
  category: string;
  score: number;
  bbox: [number, number, number, number];
  quality_score?: number;
  candidates?: Candidate[];
}

export interface AudioEvent {
  start: number;
  end: number;
  type: "species" | "noise" | "unfamiliar";
  label: string;
  score: number;
  species_id?: string;
  species_name?: string;
}

export interface ModalityView {
  available: boolean;
  quality?: number | null;
  biological_score?: number | null;
  noise_score?: number | null;
  environmental_score?: number;
  environmental_label?: string | null;
  cross_model_conflict?: boolean;
  prototype_distance?: number | null;
  taxonomy_model?: string | null;
  unfamiliar_score?: number | null;
  source?: "real" | "mock" | null;
  status?: ApiStatus | null;
  species?: Candidate | null;
  candidates: Candidate[];
  events: AudioEvent[];
  detections: ImageDetection[];
  warnings: string[];
  assets: Record<string, string>;
  media_url?: string | null;
  spectrogram_url?: string | null;
}

export interface AnalysisResponse {
  observation_id: string;
  event_id: string | null;
  status: ApiStatus;
  species: Candidate | null;
  identified_species: Candidate[];
  candidates: Candidate[];
  scores: {
    known_match: number;
    novelty: number;
    biological: number;
    noise: number;
    quality: number;
    candidate_margin: number;
    prototype_distance?: number | null;
  };
  fusion: {
    fusion_score: number;
    audio_weight: number;
    image_weight: number;
    agreement: "unavailable" | "single_modality" | "supported" | "conflicting" | "event_level" | "inconclusive";
    conflicting_evidence: boolean;
    biological_agreement: boolean;
    scope: "event" | "target";
  };
  modalities: Partial<Record<Modality, ModalityView>>;
  ecology: { habitat: string | null; support: "supported" | "unusual" | "insufficient_data"; score: number | null; evidence: string[]; reference_count: number; strong_mismatches?: string[] };
  cluster_id: string | null;
  cluster_ids: string[];
  investigation: { score: number; priority: ApiPriority; reason: string };
  explanations: string[];
  model_version: string;
  inference_source: InferenceSource;
  inference_ms: number;
}

export interface ObservationDetail extends Observation {
  analysis: AnalysisResponse | null;
  related_observation_ids: string[];
}

export interface Species {
  species_id: string;
  species_name: string;
  scientific_name?: string | null;
  aliases: string[];
}

export interface DashboardResponse {
  total_observations: number;
  analysed_observations: number;
  known_observations: number;
  unique_identified_species: number;
  novel_observations: number;
  noise_observations: number;
  ambiguous_observations: number;
  unknown_clusters: number;
  high_priority_investigations: number;
  classifications: Record<ApiStatus, number>;
  inference_sources: Partial<Record<InferenceSource, number>>;
  species_distribution: Record<string, number>;
  temporal_trends: Record<string, number>;
  geographic_trends: { observation_id: string; latitude: number; longitude: number; site_id: string | null }[];
  modality_availability: Record<Modality, number>;
}

export interface ClusterPoint {
  observation_id: string;
  x: number;
  y: number;
  site_id: string | null;
  event_id: string | null;
  timestamp: string | null;
}

export interface ClusterOutlier extends ClusterPoint {
  modality: Modality;
  inference_source: InferenceSource;
  projection_id: string;
}

export interface Cluster {
  cluster_id: string;
  modality: Modality;
  inference_source: InferenceSource;
  projection_id: string;
  member_count: number;
  event_count: number;
  sites: number;
  observations_by_date: Record<string, number>;
  average_novelty: number;
  recurrence: number;
  priority: ApiPriority;
  priority_score: number;
  members: ClusterPoint[];
  related_cluster_ids: string[];
}

export interface ClustersResponse {
  clusters: Cluster[];
  outliers: ClusterOutlier[];
}

export interface InvestigationEntry {
  observation_id: string | null;
  cluster_id: string | null;
  status: ApiStatus;
  inference_source: InferenceSource;
  score: number;
  priority: ApiPriority;
  reason: string;
}

export interface EcologyLocation {
  observation_id: string;
  latitude: number;
  longitude: number;
  site_id: string | null;
}

export interface EcologyResponse {
  sites: Record<string, number>;
  habitats: Record<string, number>;
  hours_utc: Record<string, number>;
  known_species_by_site: Record<string, Record<string, number>>;
  locations: EcologyLocation[];
  unusual_observation_ids: string[];
}

export interface ImportReport {
  total_observations: number;
  audio_files: number;
  image_files: number;
  unlabelled_observations: number;
  duplicates_removed: number;
  invalid_files: number;
  errors: { location: string; error: string }[];
}

export interface EvaluationReport {
  species_score_reliability?: { lower: number; upper: number; count: number; mean_score: number; accuracy: number }[];
  status?: string;
  reason?: string;
  sample_count?: number;
  requested_count?: number;
  classification_accuracy?: number;
  end_to_end_status_accuracy?: number;
  known_species?: { accuracy: number; macro_f1: number; support: number } | null;
  unknown_detection?: { precision: number; recall: number; f1: number; support: number } | null;
  noise_detection?: { precision: number; recall: number; f1: number; support: number } | null;
  cluster_purity?: number | null;
  cluster_novel_coverage?: number | null;
  status_confusion?: Record<ApiStatus, Record<ApiStatus, number>>;
  [key: string]: unknown;
}

export interface RehearsalCase {
  case: string;
  cohort: string;
  expected: string;
  observed: ApiStatus;
  species: string | null;
  passed: boolean;
  inference_ms: number;
  model: string;
  note: string | null;
}

export type RehearsalReport =
  | { status: "unavailable"; reason: string }
  | {
    status: "completed";
    core_passed: number;
    core_cases: number;
    cases: RehearsalCase[];
    clustering: Array<{ epsilon: number; minimum_events: number; clusters: number; outliers: number; largest_cluster_events: number }>;
  };
