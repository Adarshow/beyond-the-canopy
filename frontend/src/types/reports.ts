export type ReportKind = "biodiversity" | "species" | "novelty";

export interface ReportCard {
  id: ReportKind;
  category: string;
  title: string;
  summary: string;
  highlight?: boolean;
}

export interface ArchiveRow {
  id: string;
  title: string;
  scope: string;
  date: string;
  kind: ReportKind;
  snapshot?: ReportsData["csv"][ReportKind];
}

export interface ReportsData {
  cards: ReportCard[];
  evaluation: import("./api").EvaluationReport;
  rehearsal: import("./api").RehearsalReport;
  archive: ArchiveRow[];
  csv: Record<ReportKind, { filename: string; header: string[]; rows: string[][] }>;
  pdf: Record<ReportKind, { title: string; html: string }>;
}
