export type DatasetModality = "audio" | "image" | "tabular";
export type DatasetFilter = "all" | DatasetModality;

export interface DatasetRow {
  id: string;
  name: string;
  modality: DatasetModality;
  modalityLabel: string;
  records: number;
  quality: number | null;
  qualityLabel: string;
  preprocessing: string;
  preprocessingTone: "known" | "warning" | "neutral";
}

export interface ObservationRow {
  id: string;
  shortId: string;
  modality: string;
  status: string;
  quality: string;
  site: string;
  habitat: string;
  timestamp: string;
}

export interface ExplorerMetric {
  label: string;
  value: string;
  caption: string;
  tone?: "default" | "primary" | "warning";
}

export interface ExplorerData {
  metrics: ExplorerMetric[];
  datasets: DatasetRow[];
  observations: ObservationRow[];
  missingFields: { field: string; missing: number }[];
}
