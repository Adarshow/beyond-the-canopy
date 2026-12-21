import type { MetricCardProps } from "../components/ui/MetricCard";
import type { BarTone } from "../components/ui/DistributionBar";

export type ObservationStatus = "known" | "novel_candidate" | "ambiguous" | "noise" | "pending";
export type Priority = "high" | "medium" | "low" | "review";
export type SourceKind = "camera" | "acoustic" | "multimodal";
export type InvestigationReason = "novel" | "low_confidence" | "conflict" | "ecology";

export interface Investigation {
  id: string;
  title: string;
  priority: Priority;
  reason: InvestigationReason;
  scoreLabel: string;
  sourceLabel: string;
  description: string;
  observationId?: string;
}

export interface ActivityEvent {
  id: string;
  title: string;
  meta: string;
  status: "completed" | "flagged" | "running";
}

export interface ObservationSummary {
  id: string;
  name: string;
  status: ObservationStatus;
  confidence: number | null;
  source: SourceKind;
  sourceLabel: string;
  ago: string;
  sensorId: string;
  image?: string;
  imageAlt: string;
}

export interface TrendPoint {
  label: string;
  count: number;
}

export interface DistributionSlice {
  label: string;
  percent: number;
  valueLabel: string;
  tone: BarTone;
}

export interface MapMarker {
  id: string;
  x: number;
  y: number;
  kind: "known" | "novel" | "conflict";
}

export interface MapCallout {
  title: string;
  coordinates: string;
  description: string;
}

export interface OverviewData {
  periodLabel: string;
  metrics: MetricCardProps[];
  map: { subtitle: string; markers: MapMarker[]; callout?: MapCallout };
  investigations: Investigation[];
  trend: TrendPoint[];
  distribution: { total: number; slices: DistributionSlice[] };
  activity: ActivityEvent[];
  activitySummary: string;
  recentObservations: ObservationSummary[];
}

export interface DataSourceInfo {
  mode: "live";
  label: string;
  detail: string;
}
