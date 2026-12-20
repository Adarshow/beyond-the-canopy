import type { DashboardResponse, InferenceSource } from "../types/api";
import type { DataSourceInfo } from "../types/overview";

export function demoSource(detail: string): DataSourceInfo {
  return { mode: "demo", label: "Demo Data · Illustrative", detail };
}

export function liveSource(sources: DashboardResponse["inference_sources"]): DataSourceInfo {
  const used = (Object.keys(sources) as InferenceSource[]).filter((key) => (sources[key] ?? 0) > 0);
  if (used.length === 1 && used[0] === "mock") {
    return { mode: "live", label: "Live API · Mock Inference", detail: "Analyses were produced by synthetic mock fixtures, not trained models." };
  }
  if (used.length === 1 && used[0] === "real") {
    return { mode: "live", label: "Live Data", detail: "All analyses come from the real inference pipelines." };
  }
  return { mode: "live", label: "Live Data · Mixed Inference", detail: `Inference sources: ${used.map((key) => `${key} ${sources[key]}`).join(", ") || "none yet"}.` };
}
