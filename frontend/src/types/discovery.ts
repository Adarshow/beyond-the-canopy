import type { Tone } from "../lib/analysis";
import type { Cluster, ClusterOutlier } from "./api";
import type { DataSourceInfo } from "./overview";

export interface ClusterSummary {
  id: string;
  label: string;
  kind: string;
  novelty: number;
  tone: Tone;
  description: string;
  /** Draws the card border in the cluster tone even when it is not selected. */
  highlight: boolean;
}

export interface SelectedClusterView {
  id: string;
  label: string;
  novelty: number;
  tone: Tone;
  image?: string;
  imageAlt: string;
  nearestTaxon: string;
  detections: string;
  uncertainty: string;
  observationId?: string;
}

export type DiscoveryResult =
  | { mode: "live"; clusters: Cluster[]; outliers: ClusterOutlier[]; source: DataSourceInfo }
  | { mode: "demo"; source: DataSourceInfo; apiOnline: boolean };
