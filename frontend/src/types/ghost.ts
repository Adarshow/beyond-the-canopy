export const waves = ["W0", "W1", "W2", "W3"] as const;
export const regions = ["NORTH", "CENTRAL", "SOUTH"] as const;
export const classifications = {
  likely_genuine_loss: "Likely local loss",
  ghost_population: "Potential ghost population",
  misleading_increase: "Misleading increase",
  likely_genuine_gain: "Likely local gain",
  stable_presence: "Stable presence",
  uncertain: "Uncertain",
} as const;

export type Wave = typeof waves[number];
export type Region = typeof regions[number];
export type Classification = keyof typeof classifications;
export type Split = "BLIND" | "CAL";
export type Scope = Region | "ALL";
export type Modality = "all" | "audio" | "camera";

export interface CompactWave {
  wave: Wave;
  occupancy_probability: number;
  uncertainty: number;
  valid_surveys: number;
  raw_detection_rate: number | null;
  detectability: number;
}

export interface EvidenceWave extends CompactWave {
  interval: [number, number] | null;
  positive_surveys: number;
  scheduled_surveys: number;
  uptime: number | null;
  false_alarm: number;
  log_bayes_factor: number;
  evidence_status: string;
  reference_occupied: number | null;
  habitat: Record<string, number | null>;
}

export interface GhostCase {
  site_id: string;
  species_id: string;
  region: Region;
  guild: string;
  split: Split;
  conservation_weight: number;
  classification: Classification;
  local_loss_probability: number;
  local_gain_probability: number;
  occupied_both_endpoints: number;
  investigation_priority: "high" | "medium" | "low";
  utility: number;
  waves: CompactWave[];
}

export interface Survey {
  survey_id: string;
  modality: string;
  active_minutes: number | null;
  scheduled_minutes: number | null;
  firmware: string;
  time_of_day: string;
  noise_index: number | null;
  obstruction_index: number | null;
  rain_index: number | null;
  status: string;
  used: boolean;
  reported_detection: number | null;
  model_score: number | null;
  event_count: number | null;
  p1: number | null;
  p0: number | null;
}

export interface Evidence {
  wave: Wave;
  case: Omit<GhostCase, "waves"> & {
    audit_cost: number;
    loss_interval: [number, number] | null;
    absent_both_endpoints: number;
    habitat_change: Record<string, number>;
    waves: EvidenceWave[];
  };
  surveys: Survey[];
}

export interface CoveragePoint {
  region: Region;
  wave: Wave;
  split: Split | "ALL";
  modality: Modality;
  uptime: number | null;
  active_minutes: number;
  scheduled_minutes: number;
  active: number;
  zero_uptime: number;
  missing_uptime: number;
  invalid_uptime: number;
}

export interface TrendPoint {
  region: Scope;
  wave: Wave;
  split: Split | "ALL";
  sites: number;
  detected_richness: number;
  expected_richness: number;
  reference_richness: number | null;
  mean_detectability: number;
  mean_false_alarm: number;
  pairs_without_evidence: number;
}

export interface Attribution {
  region: Scope;
  end_wave: Wave;
  followup_with_baseline_monitoring: number;
  baseline_expected_detections: number;
  followup_expected_detections: number;
  monitoring_component: number;
  occupancy_component: number;
}

export interface PlanScenario {
  budget: number;
  required: string[];
  excluded: string[];
}

export type Plan = PlanScenario & {
  minimum_budget: number | null;
} & ({
  status: "optimal";
  spent: number;
  remaining: number;
  region_counts: Record<Region, number>;
  constraints: Record<"within_budget" | "unique_sites" | "regional_minimum" | "site_constraints", boolean>;
  utility: number;
  selected: FieldSite[];
  comparison?: { budget_only_utility: number; utility_difference: number; added: string[]; removed: string[] };
} | { status: "infeasible"; selected: []; blocked_regions: Region[] });

export interface SurveyDesign {
  modality: "audio" | "camera";
  gain_bits: number;
  species_count: number;
  regional_fallback_species: number;
  targets: Array<{
    species_id: string; gain_bits: number; p1: number; p0: number; support: "site" | "region";
    support_count: number; prior_occupancy: number;
    posterior_if_positive: number | null; posterior_if_negative: number | null;
  }>;
}

export interface FieldSite {
  site_id: string;
  region: Region;
  cost: number;
  utility: number;
  survey_options: SurveyDesign[];
  priority_species: Array<{ species_id: string; conservation_weight: number; classification: Classification; reason: string }>;
}

export type FieldSiteChoice = Pick<FieldSite, "site_id" | "region" | "cost">;

export type Metrics = Record<"brier" | "auroc" | "precision" | "recall" | "f1" | "log_loss" | "local_loss_f1" |
  "local_loss_average_precision" | "local_loss_brier" | "richness_mae", number | null>;

interface EvaluationResult {
  rows: number;
  models: Record<"naive" | "independent" | "dynamic", Metrics>;
  true_endpoint_losses: number;
  loss_alert_count: number;
  loss_alert_precision: number | null;
  loss_alert_recall: number;
  loss_sensitivity: Array<{ probability_threshold: number; flagged: number; precision: number | null; recall: number }>;
}

export interface GhostDashboard {
  overview: {
    sites: number;
    species: number;
    cal_sites: number;
    blind_sites: number;
    blind_predictions: number;
    predictions: number;
    bootstrap_replicates: number;
    classification_counts: Record<Classification, number>;
    region_priorities: Array<{ region: Region; mean_site_utility: number; likely_losses: number; ghost_populations: number }>;
  };
  coverage: CoveragePoint[];
  trends: TrendPoint[];
  attribution: Attribution[];
  verification_plan: Plan;
  data_quality: Record<string, Record<string, number>>;
  evaluation: {
    folds: Array<{ train: string[]; validation: string[] }>;
    held_out: EvaluationResult;
    cross_validation: EvaluationResult;
    calibration: Array<{ state: string; modality: string; rows: number; observed_rate: number | null; mean_probability: number | null; brier: number | null }>;
  };
}
