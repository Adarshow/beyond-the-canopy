import type { BarTone } from "../components/ui/DistributionBar";
import type { MapCallout, MapMarker } from "./overview";

export interface HabitatSlice {
  label: string;
  valueLabel: string;
  percent: number;
  tone: BarTone;
}

export interface CorrelationTile {
  label: string;
  value: string;
  caption: string;
  tone?: "default" | "primary" | "novel";
}

export interface EcologyAnomaly {
  id: string;
  title: string;
  description: string;
  observationId?: string;
}

export interface HourBucket {
  hour: number;
  label: string;
  count: number;
}

export interface EcologicalData {
  mapTitle: string;
  mapSubtitle: string;
  biomeLabel: string;
  mapMode: "demo" | "geo" | "elevation" | "empty";
  markers: MapMarker[];
  callout?: MapCallout;
  elevationPoints: { id: string; elevation: number; label: string }[];
  habitats: HabitatSlice[];
  habitatEmpty: string;
  correlationAside: string;
  correlations: CorrelationTile[];
  hours: HourBucket[];
  anomalyLabel: string;
  anomalies: EcologyAnomaly[];
  anomalyEmpty: string;
  species: { id: string; name: string; count: number }[];
}
