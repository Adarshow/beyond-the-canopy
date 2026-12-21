import type { Evidence, FieldSiteChoice, GhostCase, GhostDashboard, Plan, PlanScenario, Wave } from "../types/ghost";
import { request, resolveMediaUrl } from "./api";

const base = "/api/ghost";

export const loadGhostPopulation = () => request<GhostDashboard>(`${base}/dashboard`, {}, 180_000);
export const loadGhostCases = () => request<GhostCase[]>(`${base}/occupancy?compact=true`, {}, 180_000);
export const loadGhostEvidence = (site: string, species: string, wave: Wave) =>
  request<Evidence>(`${base}/evidence/${encodeURIComponent(site)}/${encodeURIComponent(species)}/${wave}`);
export const loadGhostSites = () => request<FieldSiteChoice[]>(`${base}/verification-sites`);
export function planQuery(scenario: PlanScenario) {
  const terms = new URLSearchParams({ budget: String(scenario.budget) });
  for (const key of ["required", "excluded"] as const) {
    for (const site of [...scenario[key]].sort()) terms.append(key, site);
  }
  return terms.toString();
}
export const loadGhostPlan = (scenario: PlanScenario) => request<Plan>(`${base}/verification-plan?${planQuery(scenario)}`);
export const ghostExport = (name: string) => resolveMediaUrl(`${base}/exports/${name}`);
