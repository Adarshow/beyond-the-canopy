import { useState } from "react";
import { RunNotice, type RunState } from "../components/analysis/RunNotice";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { DataTable, type Column } from "../components/ui/DataTable";
import { PageHeader } from "../components/ui/PageHeader";
import { Skeleton } from "../components/ui/Skeleton";
import { SourceStatus } from "../components/ui/SourceStatus";
import { useAsync } from "../hooks/useAsync";
import { matchesQuery, useSearchQuery } from "../hooks/useSearchQuery";
import { downloadCsv } from "../lib/csv";
import { escapeHtml, printHtml } from "../lib/print";
import { clearApiCache } from "../services/api";
import { archiveGeneratedReport, htmlTable, loadReports } from "../services/reportsData";
import type { ArchiveRow, ReportCard, ReportKind } from "../types/reports";

const title = "Reports & Insights";
const description = "Compile reproducible scientific summaries, species recognition audits, and investigation briefs for conservation stakeholders.";

const scopeLabel: Record<ReportKind, string> = {
  biodiversity: "Biodiversity Analytics",
  species: "Species Recognition",
  novelty: "Unknown Observation",
};

export function ReportsPage() {
  const reports = useAsync(loadReports);
  const query = useSearchQuery();
  const [notice, setNotice] = useState<RunState>({ phase: "idle" });

  const refresh = () => {
    clearApiCache();
    reports.reload();
  };

  if (reports.status !== "ready") {
    return (
      <>
        <PageHeader title={title} description={description} badge={null} />
        {reports.status === "loading" ? (
          <div aria-busy="true" aria-label="Loading reports" className="flex flex-col gap-gutter-xl">
            <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
              {Array.from({ length: 3 }, (_, i) => (
                <Skeleton key={i} className="h-48" />
              ))}
            </section>
            <Skeleton className="h-56" />
          </div>
        ) : (
          <Card className="flex flex-col items-start gap-gutter-md">
            <p className="font-body text-body-md text-on-surface">Reports could not be built: {reports.error.message}</p>
            <Button icon="refresh" onClick={refresh}>
              Retry
            </Button>
          </Card>
        )}
      </>
    );
  }

  const { data, source } = reports.value;
  const cards = data.cards.filter((card) => matchesQuery(query, card.category, card.title, card.summary));
  const archive = data.archive.filter((row) => matchesQuery(query, row.title, row.scope, row.date));

  const exportCsv = (kind: ReportKind) => {
    const file = data.csv[kind];
    downloadCsv(file.filename, file.header, file.rows);
  };

  const exportPdf = (kind: ReportKind) => {
    const file = data.pdf[kind];
    const opened = printHtml(file.title, file.html);
    if (!opened) setNotice({ phase: "error", message: "Allow pop-ups to open the print dialog." });
    return opened;
  };

  const generate = () => {
    const card = data.cards[0];
    if (source.mode === "live") {
      archiveGeneratedReport("biodiversity", `${card.title} · ${new Date().toISOString().slice(0, 10)}`, scopeLabel.biodiversity, data.csv.biodiversity);
      reports.reload();
    }
    const opened = exportPdf("biodiversity");
    exportCsv("biodiversity");
    if (opened) setNotice({ phase: "done", message: "Print view opened and CSV downloaded." });
  };

  const archiveColumns: Column<ArchiveRow>[] = [
    { header: "Report Title", cell: (row) => <span className="font-body text-body-sm text-on-surface">{row.title}</span> },
    { header: "Scope", cell: (row) => <span className="font-body text-body-sm text-on-surface-variant">{row.scope}</span> },
    { header: "Date", cell: (row) => <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">{row.date}</span> },
    {
      header: "Export",
      cell: (row) => !row.snapshot ? "Snapshot unavailable" : (
        <div className="flex gap-gutter-sm">
          <button type="button" className="text-label-sm font-label text-primary hover:underline" onClick={() => { if (row.snapshot && !printHtml(row.title, "<h1>" + escapeHtml(row.title) + "</h1>" + htmlTable(row.snapshot.header, row.snapshot.rows))) setNotice({phase: "error", message: "Allow pop-ups to print."}); }}>
            PDF
          </button>
          <button type="button" className="text-label-sm font-label text-primary hover:underline" onClick={() => row.snapshot && downloadCsv(row.snapshot.filename, row.snapshot.header, row.snapshot.rows)}>
            CSV
          </button>
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        badge={<SourceStatus source={source} onRefresh={refresh} />}
        actions={
          <Button variant="primary" icon="post_add" onClick={generate}>
            Generate Report
          </Button>
        }
      />

      <RunNotice state={notice} onDismiss={() => setNotice({ phase: "idle" })} />

      <section className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg items-stretch">
        {cards.map((card: ReportCard) => (
          <Card key={card.id} tone={card.highlight ? "novel" : "default"} className="h-full flex flex-col justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-xs">
              <span className={`font-label text-label-sm ${card.highlight ? "text-lime-highlight" : "text-primary"}`}>{card.category}</span>
              <h2 className="font-headline text-headline-md text-on-surface">{card.title}</h2>
              <p className="font-body text-body-sm text-on-surface-variant">{card.summary}</p>
            </div>
            <div className="flex items-center gap-gutter-sm pt-gutter-sm border-t border-outline-variant">
              <button type="button" onClick={() => exportPdf(card.id)} className="px-gutter-md py-1 rounded bg-surface-container-low border border-outline text-label-sm font-label text-on-surface hover:bg-surface-container-high">
                Export PDF
              </button>
              <button type="button" onClick={() => exportCsv(card.id)} className="px-gutter-md py-1 rounded bg-surface-container-low border border-outline text-label-sm font-label text-on-surface hover:bg-surface-container-high">
                Export CSV
              </button>
            </div>
          </Card>
        ))}
      </section>

      <Card className="space-y-2">
        <h2 className="font-headline text-headline-md">Held-out evaluation</h2>
        {data.evaluation.status === "unavailable" ? <p>{data.evaluation.reason}</p> :
          <details><summary>View measured metrics and coverage</summary><pre className="overflow-auto text-mono-sm">{JSON.stringify(data.evaluation, null, 2)}</pre></details>}
      </Card>
      <Card className="flex flex-col gap-gutter-md">
        <header className="flex items-center justify-between">
          <h2 className="font-headline text-headline-md text-on-surface">Generated Report Archive</h2>
          <span className="font-mono text-mono-sm text-on-surface-variant">Reproducible PDF & CSV exports</span>
        </header>
        <DataTable
          columns={archiveColumns}
          rows={archive}
          rowKey={(row) => row.id}
          empty={query ? "No reports match this search." : "No reports have been generated yet."}
        />
      </Card>
    </>
  );
}
