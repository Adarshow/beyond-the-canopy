import type {
  AnalysisResponse,
  ReviewDecision,
  ClustersResponse,
  DashboardResponse,
  EcologyResponse,
  EvaluationReport,
  ImportReport,
  InvestigationEntry,
  Modality,
  Observation,
  ObservationDetail,
  RehearsalReport,
  Species,
} from "../types/api";

const API_BASE_URL: string = import.meta.env.VITE_API_BASE_URL ?? (import.meta.env.DEV ? "http://127.0.0.1:8000" : window.location.origin);
const TIMEOUT_MS = 5000;
const ANALYSIS_TIMEOUT_MS = 180_000;
const CACHE_TTL_MS = 30_000;

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly detail?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function request<T>(path: string, init: RequestInit = {}, timeout = TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(`${API_BASE_URL}${path}`, { ...init, signal: controller.signal, headers: { Accept: "application/json", ...init.headers } });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as { detail?: unknown } | null;
      const detail = typeof body?.detail === "string" ? body.detail : undefined;
      throw new ApiError(detail ?? `${path} responded with ${response.status}`, response.status, detail);
    }
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(controller.signal.aborted ? "The API did not respond in time." : "The API is unreachable.");
  } finally {
    clearTimeout(timer);
  }
}

const cache = new Map<string, { expires: number; value: Promise<unknown> }>();

function cachedRequest<T>(path: string): Promise<T> {
  const hit = cache.get(path);
  if (hit && hit.expires > Date.now()) return hit.value as Promise<T>;
  const value = request<T>(path);
  cache.set(path, { expires: Date.now() + CACHE_TTL_MS, value });
  value.catch(() => cache.delete(path));
  return value;
}

export function clearApiCache(): void {
  cache.clear();
}

export function resolveMediaUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  return /^(https?:|blob:|data:)/.test(path) ? path : `${API_BASE_URL}${path}`;
}

interface ObservationQuery {
  modality?: Modality;
  limit?: number;
}

async function observations({ modality, limit = Infinity }: ObservationQuery = {}): Promise<Observation[]> {
  const items: Observation[] = [];
  while (items.length < limit) {
    const size = Math.min(500, limit - items.length);
    const query = new URLSearchParams({ limit: String(size), offset: String(items.length) });
    if (modality) query.set("modality", modality);
    const page = await cachedRequest<Observation[]>("/api/observations?" + query);
    items.push(...page);
    if (page.length < size) break;
  }
  return items;
}

export interface ModelSettings {
  audio_encoder: string;
  image_encoder: string;
  known: number;
  margin: number;
}

export const api = {
  reviews: () => cachedRequest<{ observations: Record<string, ReviewDecision>; clusters: string[] }>("/api/reviews"),
  review: (id: string, decision: ReviewDecision | null) => request("/api/observations/" + encodeURIComponent(id) + "/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision }) }),
  assign: (id: string, assigned: boolean) => request("/api/clusters/" + encodeURIComponent(id) + "/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ assigned }) }),
  settings: () => request<ModelSettings>("/api/settings"),
  saveConfidence: (known: number) => request<ModelSettings>("/api/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ known }) }),
  analyzeEvent: (eventId: string, audioId: string, imageId: string, sameTarget: boolean) =>
    request<AnalysisResponse>("/api/events/" + encodeURIComponent(eventId) + "/analyze", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audio_id: audioId, image_id: imageId, same_target: sameTarget }),
    }, ANALYSIS_TIMEOUT_MS),
  analyzeStored: (id: string) => request<AnalysisResponse>("/api/observations/" + encodeURIComponent(id) + "/analyze", {method: "POST"}, ANALYSIS_TIMEOUT_MS),
  health: () => request<{ status: string }>("/api/health"),
  dashboard: () => cachedRequest<DashboardResponse>("/api/dashboard"),
  investigations: () => cachedRequest<InvestigationEntry[]>("/api/investigations"),
  observations,
  observation: (id: string) => cachedRequest<ObservationDetail>(`/api/observations/${encodeURIComponent(id)}`),
  species: () => cachedRequest<Species[]>("/api/species"),
  clusters: () => cachedRequest<ClustersResponse>("/api/clusters"),
  ecology: () => cachedRequest<EcologyResponse>("/api/ecology"),
  evaluation: () => cachedRequest<EvaluationReport>("/api/evaluation"),
  rehearsal: () => cachedRequest<RehearsalReport>("/api/rehearsal"),
  importDataset: (source: {path?: string; manifest?: string; taxonomy?: string} = {}) => request<ImportReport>("/api/dataset/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(source) }, ANALYSIS_TIMEOUT_MS),
  rebuildClusters: (distance = .15, minimumEvents = 3) => request<ClustersResponse>(
    `/api/clusters/rebuild?eps=${distance}&min_samples=${minimumEvents}`, { method: "POST" }, ANALYSIS_TIMEOUT_MS,
  ),
  analyze: (form: FormData) => request<AnalysisResponse>("/api/observations/analyze", { method: "POST", body: form }, ANALYSIS_TIMEOUT_MS),
};

export { API_BASE_URL };
