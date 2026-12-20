import { METADATA_FIELDS, fieldPresent } from "../lib/ecology";
import { formatAgo, formatCount, formatRatio, shortId } from "../lib/format";
import { explorerMock } from "../mocks/explorer";
import type { DashboardResponse, Observation } from "../types/api";
import type { DatasetRow, ExplorerData, ObservationRow } from "../types/explorer";
import type { DataSourceInfo } from "../types/overview";
import { api, ApiError } from "./api";
import { demoSource, liveSource } from "./sourceInfo";

export interface ExplorerResult {
  data: ExplorerData;
  source: DataSourceInfo;
}

function demo(detail: string): ExplorerResult {
  return { data: explorerMock, source: demoSource(detail) };
}

function averageQuality(items: Observation[]): number | null {
  const scores = items.map((item) => item.quality_score).filter((score): score is number => score != null);
  if (scores.length === 0) return null;
  return scores.reduce((sum, score) => sum + score, 0) / scores.length;
}

function completeness(items: Observation[]): { filled: number; total: number; missing: number; byField: { field: string; missing: number }[] } {
  const byField = METADATA_FIELDS.map((field) => ({
    field,
    missing: items.filter((item) => !fieldPresent(item[field])).length,
  }));
  const total = items.length * METADATA_FIELDS.length;
  const missing = byField.reduce((sum, row) => sum + row.missing, 0);
  return { filled: total - missing, total, missing, byField };
}

function datasetRow(id: string, name: string, modality: DatasetRow["modality"], modalityLabel: string, items: Observation[], extra?: Partial<DatasetRow>): DatasetRow {
  const quality = extra?.quality ?? averageQuality(items);
  return {
    id,
    name,
    modality,
    modalityLabel,
    records: extra?.records ?? items.length,
    quality,
    qualityLabel: extra?.qualityLabel ?? (quality == null ? "—" : formatRatio(quality, 1)),
    preprocessing: extra?.preprocessing ?? (items.every((item) => item.analysis_status !== "pending") ? "Analysed & Indexed" : "Pending analysis"),
    preprocessingTone: extra?.preprocessingTone ?? (items.some((item) => item.analysis_status === "pending") ? "warning" : "known"),
  };
}

function toObservationRow(item: Observation): ObservationRow {
  return {
    id: item.id,
    shortId: shortId(item.id),
    modality: item.modality,
    status: item.analysis_status,
    quality: item.quality_score == null ? "—" : formatRatio(item.quality_score, 1),
    site: item.site_id ?? "—",
    habitat: item.habitat ?? "—",
    timestamp: formatAgo(item.timestamp ?? item.created_at),
  };
}

export async function loadExplorer(): Promise<ExplorerResult> {
  let dashboard: DashboardResponse;
  let observations: Observation[];
  try {
    [dashboard, observations] = await Promise.all([api.dashboard(), api.observations()]);
  } catch (error) {
    return demo(error instanceof ApiError ? `${error.message} Showing illustrative demo data.` : "Showing illustrative demo data.");
  }
  if (dashboard.total_observations === 0) {
    return demo("The API is online but no observations have been imported yet. Showing illustrative demo data.");
  }

  const audio = observations.filter((item) => item.modality === "audio" || item.modality === "multimodal");
  const images = observations.filter((item) => item.modality === "image" || item.modality === "multimodal");
  const meta = completeness(observations);
  const completenessPct = meta.total > 0 ? (100 * meta.filled) / meta.total : 0;
  const geotagged = observations.filter((item) => item.latitude != null && item.longitude != null).length;
  const missingCaption = meta.byField
    .filter((row) => row.missing > 0)
    .sort((a, b) => b.missing - a.missing)
    .slice(0, 2)
    .map((row) => row.field.replace("_", " "))
    .join(" / ");

  const datasets: DatasetRow[] = [
    datasetRow("audio", "Acoustic observation catalogue", "audio", "Audio", audio),
    datasetRow("image", "Camera-trap observation catalogue", "image", "Camera Trap", images, {
      preprocessing: geotagged > 0 ? `${formatCount(geotagged)} geotagged` : "Coordinates missing",
      preprocessingTone: geotagged > 0 ? "known" : "warning",
    }),
    datasetRow("tabular", "Ecological metadata grid", "tabular", "Tabular", observations, {
      records: observations.length,
      quality: completenessPct / 100,
      qualityLabel: `${completenessPct.toFixed(1)}%`,
      preprocessing: meta.missing > 0 ? `${formatCount(meta.missing)} Missing Fields` : "Metadata complete",
      preprocessingTone: meta.missing > 0 ? "warning" : "known",
    }),
  ];

  return {
    source: liveSource(dashboard.inference_sources),
    data: {
      metrics: [
        { label: "Total Records", value: formatCount(dashboard.total_observations), caption: "Audio and image observations" },
        { label: "Schema Completeness", value: `${completenessPct.toFixed(1)}%`, caption: "Habitat, site, time, and location fields", tone: "primary" },
        { label: "Missing Values Flagged", value: formatCount(meta.missing), caption: missingCaption || "No missing metadata fields", tone: meta.missing > 0 ? "warning" : "default" },
        { label: "Duplicate Hashes", value: "0", caption: "Ingest skips identical file hashes" },
      ],
      datasets,
      observations: [...observations]
        .sort((a, b) => Date.parse(b.timestamp ?? b.created_at) - Date.parse(a.timestamp ?? a.created_at))
        .map(toObservationRow),
      missingFields: meta.byField,
    },
  };
}
