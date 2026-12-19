import type { InferenceMode } from "../hooks/useReviewState";
import type { AnalysisResponse, InferenceSource, Modality, Observation, ObservationMetadata } from "../types/api";
import type { DataSourceInfo } from "../types/overview";
import { api, ApiError, clearApiCache } from "./api";

export const ACCEPT: Record<Modality, string> = {
  image: ".jpg,.jpeg,.png,.webp,.tif,.tiff,.bmp",
  audio: ".wav,.flac,.ogg,.mp3,.aif,.aiff",
};

export function modalityOf(file: File): Modality | null {
  const extension = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  if (ACCEPT.image.split(",").includes(extension)) return "image";
  if (ACCEPT.audio.split(",").includes(extension)) return "audio";
  return null;
}

export type AnalysisFiles = Partial<Record<Modality, File>>;

interface AnalysisRequest {
  files: AnalysisFiles;
  mode: InferenceMode;
  metadata?: ObservationMetadata;
}

/** One file gives a single-modality observation; an audio plus an image file gives a fused multimodal one. */
export async function submitAnalysis({ files, mode, metadata = {} }: AnalysisRequest): Promise<AnalysisResponse> {
  const form = new FormData();
  const entries = Object.entries(files) as [Modality, File][];
  entries.forEach(([modality, file]) => form.append(modality, file));
  const recorded = Math.min(...entries.map(([, file]) => file.lastModified || Date.now()));
  form.append("metadata", JSON.stringify({ timestamp: new Date(recorded).toISOString(), ...metadata }));
  if (mode !== "real") form.append("mock_case", mode);
  try {
    return await api.analyze(form);
  } catch (error) {
    throw new Error(analysisErrorMessage(error));
  } finally {
    clearApiCache();
    window.dispatchEvent(new Event(DATA_CHANGED));
  }
}

/** Fired after anything writes to the backend so shell-level summaries can refresh. */
export const DATA_CHANGED = "btc:data-changed";

function analysisErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return "Analysis failed unexpectedly.";
  if (error.status === 403) return "Mock inference is disabled on the backend. Restart it with OOTY_ALLOW_MOCK=1, or switch Inference to Real models.";
  if (error.status === 413) return "The file exceeds the backend upload limit.";
  if (error.status === 422) return error.detail ?? "The backend could not read this file.";
  if (error.status && error.status >= 500) return "The backend failed while running inference. Check the API logs for the model error.";
  return `${error.message} Analysis needs the live API.`;
}

export interface AnalysedObservation {
  observation: Observation;
  analysis: AnalysisResponse | null;
}

export type RecentResult =
  | { mode: "live"; items: AnalysedObservation[]; sites: string[]; source: DataSourceInfo }
  | { mode: "demo"; source: DataSourceInfo };

export function inferenceSourceInfo(sources: InferenceSource[]): DataSourceInfo {
  const used = [...new Set(sources)];
  if (used.length === 1 && used[0] === "mock") {
    return { mode: "live", label: "Live API · Mock Inference", detail: "These analyses were produced by synthetic mock fixtures, not trained models." };
  }
  if (used.length === 1 && used[0] === "real") {
    return { mode: "live", label: "Live Data", detail: "These analyses come from the real inference pipelines." };
  }
  return { mode: "live", label: "Live Data · Mixed Inference", detail: `Inference sources: ${used.join(", ") || "none yet"}.` };
}

const timeOf = (item: Observation) => Date.parse(item.created_at) || 0;

/** Most recently analysed observations, optionally limited to one modality and site. */
export async function loadRecent(modality: Modality | "multimodal" | undefined, limit: number, siteId?: string): Promise<RecentResult> {
  let observations: Observation[];
  try {
    observations = await api.observations({ modality: modality === "multimodal" ? undefined : modality });
  } catch (error) {
    const reason = error instanceof ApiError ? error.message : "The API is unavailable.";
    return { mode: "demo", source: { mode: "demo", label: "Demo Data · Illustrative", detail: `${reason} Showing illustrative demo data.` } };
  }
  const analysed = observations.filter((item) => item.analysis_status !== "pending" && (modality !== "multimodal" || item.modality === "multimodal"));
  if (analysed.length === 0) {
    return {
      mode: "demo",
      source: {
        mode: "demo",
        label: "Demo Data · Illustrative",
        detail: modality === "multimodal" ? "No fused audio + image observations yet. Run a cross-modal fusion to analyse a pair." : "No analysed observations yet. Upload a file to run a live analysis.",
      },
    };
  }
  const sites = [...new Set(analysed.map((item) => item.site_id).filter((site): site is string => Boolean(site)))].sort();
  const recent = analysed
    .filter((item) => !siteId || item.site_id === siteId)
    .sort((a, b) => timeOf(b) - timeOf(a))
    .slice(0, limit);
  const details = await Promise.allSettled(recent.map((item) => api.observation(item.id)));
  const items = recent.map((observation, index) => {
    const detail = details[index];
    return { observation, analysis: detail.status === "fulfilled" ? detail.value.analysis : null };
  });
  return { mode: "live", items, sites, source: inferenceSourceInfo(items.flatMap((item) => (item.analysis ? [item.analysis.inference_source] : []))) };
}
