import { prettyTaxon, shannonIndex } from "../lib/ecology";
import { formatCount, shortId } from "../lib/format";
import { reportsMock } from "../mocks/reports";
import type { DashboardResponse, EvaluationReport, InvestigationEntry, Observation, Species } from "../types/api";
import type { DataSourceInfo } from "../types/overview";
import type { ArchiveRow, ReportKind, ReportsData } from "../types/reports";
import { api, ApiError } from "./api";
import { demoSource, liveSource } from "./sourceInfo";

export interface ReportsResult {
  data: ReportsData;
  source: DataSourceInfo;
}

const ARCHIVE_KEY = "btc.reportArchive";

function demo(detail: string): ReportsResult {
  return { data: reportsMock, source: demoSource(detail) };
}

export function readArchive(): ArchiveRow[] {
  try {
    const raw = localStorage.getItem(ARCHIVE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ArchiveRow[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeArchive(rows: ArchiveRow[]): void {
  localStorage.setItem(ARCHIVE_KEY, JSON.stringify(rows));
}

function speciesLabel(id: string, catalogue: Map<string, Species>): string {
  return catalogue.get(id)?.species_name ?? prettyTaxon(id);
}

function htmlTable(header: string[], rows: string[][]): string {
  const head = header.map((cell) => `<th>${cell}</th>`).join("");
  const body = rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join("")}</tr>`).join("");
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export function archiveGeneratedReport(kind: ReportKind, title: string, scope: string): ArchiveRow {
  const row: ArchiveRow = { id: `${kind}-${Date.now()}`, title, scope, date: today(), kind };
  writeArchive([row, ...readArchive()]);
  return row;
}

export async function loadReports(): Promise<ReportsResult> {
  let dashboard: DashboardResponse;
  let investigations: InvestigationEntry[];
  let observations: Observation[];
  let species: Species[];
  let evaluation: EvaluationReport;
  try {
    [dashboard, investigations, observations, species, evaluation] = await Promise.all([
      api.dashboard(),
      api.investigations(),
      api.observations(),
      api.species(),
      api.evaluation(),
    ]);
  } catch (error) {
    return demo(error instanceof ApiError ? `${error.message} Showing illustrative demo data.` : "Showing illustrative demo data.");
  }
  if (dashboard.total_observations === 0) {
    return demo("The API is online but no observations have been imported yet. Showing illustrative demo data.");
  }

  const catalogue = new Map(species.map((item) => [item.species_id, item]));
  const shannon = shannonIndex(dashboard.species_distribution);
  const sites = new Set(observations.map((item) => item.site_id).filter(Boolean)).size;
  const analysedRate = dashboard.total_observations > 0 ? (100 * dashboard.analysed_observations) / dashboard.total_observations : 0;
  const evaluationNote =
    evaluation.status === "unavailable" ? evaluation.reason ?? "Held-out evaluation is unavailable." : "Held-out evaluation report is available.";

  const biodiversityRows = [
    ["total_observations", String(dashboard.total_observations)],
    ["analysed_observations", String(dashboard.analysed_observations)],
    ["unique_identified_species", String(dashboard.unique_identified_species)],
    ["shannon_diversity", shannon == null ? "" : shannon.toFixed(3)],
    ["sites", String(sites)],
    ["audio", String(dashboard.modality_availability.audio)],
    ["image", String(dashboard.modality_availability.image)],
  ];
  const speciesRows = Object.entries(dashboard.species_distribution)
    .sort((a, b) => b[1] - a[1])
    .map(([id, count]) => [id, speciesLabel(id, catalogue), String(count)]);
  const noveltyRows = investigations.map((entry) => [
    entry.observation_id ?? entry.cluster_id ?? "",
    entry.status,
    entry.priority,
    String(entry.score),
    entry.reason,
  ]);

  const biodiversityTitle = "Current Biodiversity Summary";
  const speciesTitle = "Taxonomic Verification Audit";
  const noveltyTitle = "Novelty & Investigation Brief";

  return {
    source: liveSource(dashboard.inference_sources),
    data: {
      cards: [
        {
          id: "biodiversity",
          category: "Biodiversity Analytics",
          title: biodiversityTitle,
          summary: `${formatCount(dashboard.total_observations)} observations across ${formatCount(sites)} named sites with Shannon diversity ${shannon == null ? "unavailable" : shannon.toFixed(2)}. ${evaluationNote}`,
        },
        {
          id: "species",
          category: "Species Recognition",
          title: speciesTitle,
          summary: `${formatCount(dashboard.unique_identified_species)} known taxa logged from ${formatCount(dashboard.known_observations)} known observations. ${analysedRate.toFixed(1)}% of records have been analysed.`,
        },
        {
          id: "novelty",
          category: "Unknown Observations",
          title: noveltyTitle,
          summary: `${formatCount(dashboard.unknown_clusters)} unfamiliar pattern clusters and ${formatCount(investigations.length)} pending investigations awaiting expert review.`,
          highlight: true,
        },
      ],
      archive: readArchive(),
      csv: {
        biodiversity: { filename: "biodiversity-summary.csv", header: ["metric", "value"], rows: biodiversityRows },
        species: { filename: "species-audit.csv", header: ["species_id", "species_name", "count"], rows: speciesRows },
        novelty: { filename: "investigation-brief.csv", header: ["id", "status", "priority", "score", "reason"], rows: noveltyRows },
      },
      pdf: {
        biodiversity: {
          title: biodiversityTitle,
          html: `<h1>${biodiversityTitle}</h1><p>${formatCount(dashboard.total_observations)} observations, ${formatCount(dashboard.unique_identified_species)} identified taxa.</p>${htmlTable(["metric", "value"], biodiversityRows)}`,
        },
        species: {
          title: speciesTitle,
          html: `<h1>${speciesTitle}</h1><p>${formatCount(dashboard.known_observations)} known observations.</p>${htmlTable(["species_id", "species_name", "count"], speciesRows)}`,
        },
        novelty: {
          title: noveltyTitle,
          html: `<h1>${noveltyTitle}</h1><p>${formatCount(investigations.length)} investigations.</p>${htmlTable(
            ["id", "status", "priority", "score", "reason"],
            noveltyRows.map((row) => [shortId(row[0]), ...row.slice(1)]),
          )}`,
        },
      },
    },
  };
}
