import { useState } from "react";
import { RunNotice, type RunState } from "../components/analysis/RunNotice";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { DataTable, type Column } from "../components/ui/DataTable";
import { PageHeader } from "../components/ui/PageHeader";
import { SegmentedControl } from "../components/ui/SegmentedControl";
import { Skeleton } from "../components/ui/Skeleton";
import { SourceStatus } from "../components/ui/SourceStatus";
import { useAsync } from "../hooks/useAsync";
import { useObservationDrawer } from "../hooks/useObservationDrawer";
import { matchesQuery, useSearchQuery } from "../hooks/useSearchQuery";
import { formatCount } from "../lib/format";
import { DATA_CHANGED } from "../services/analysisRuns";
import { api, ApiError, clearApiCache } from "../services/api";
import { loadExplorer } from "../services/explorerData";
import type { DatasetFilter, DatasetRow, ObservationRow } from "../types/explorer";

const title = "Data Explorer";
const description = "Import field datasets, inspect metadata coverage and analyse pending observations.";

const filterOptions: { value: DatasetFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "audio", label: "Audio" },
  { value: "image", label: "Image" },
  { value: "tabular", label: "Tabular" },
];

const metricTone = { default: "text-on-surface", primary: "text-primary", warning: "text-warning" } as const;

export function DataExplorerPage() {
  const explorer = useAsync(loadExplorer);
  const drawer = useObservationDrawer();
  const query = useSearchQuery();
  const [directory, setDirectory] = useState(".");
  const [manifest, setManifest] = useState("");
  const [taxonomy, setTaxonomy] = useState("");
  const [importErrors, setImportErrors] = useState<{ location: string; error: string }[]>([]);
  const [filter, setFilter] = useState<DatasetFilter>("all");
  const [notice, setNotice] = useState<RunState>({ phase: "idle" });
  const [busy, setBusy] = useState(false);

  const refresh = () => {
    clearApiCache();
    explorer.reload();
  };

  const runAudit = async () => {
    setNotice({ phase: "running", message: "Recalculating schema completeness, missing fields, and catalogue quality…" });
    setBusy(true);
    clearApiCache();
    try {
      const result = await loadExplorer();
      explorer.reload();
      const missing = result.data.missingFields.reduce((total, field) => total + field.missing, 0);
      setNotice({ phase: "done", message: "Audited " + result.data.observations.length + " observations. Missing field values: " + missing });
    } catch (error) {
      setNotice({ phase: "error", message: error instanceof Error ? error.message : "Audit failed." });
    } finally {
      setBusy(false);
    }
  };

  const importDataset = async () => {
    setBusy(true);
    setNotice({ phase: "running", message: "Importing the configured dataset directory…" });
    try {
      const report = await api.importDataset({ path: directory.trim() || ".", manifest: manifest.trim() || undefined, taxonomy: taxonomy.trim() || undefined });
      setImportErrors(report.errors);
      clearApiCache();
      window.dispatchEvent(new Event(DATA_CHANGED));
      explorer.reload();
      setNotice({
        phase: "done",
        message: `Imported ${formatCount(report.total_observations)} observations · ${formatCount(report.duplicates_removed)} duplicates skipped · ${formatCount(report.invalid_files)} invalid files.`,
      });
    } catch (error) {
      setNotice({ phase: "error", message: error instanceof ApiError ? error.message : "The dataset could not be imported." });
    } finally {
      setBusy(false);
    }
  };

  if (explorer.status !== "ready") {
    return (
      <>
        <PageHeader title={title} description={description} badge={null} />
        {explorer.status === "loading" ? (
          <div aria-busy="true" aria-label="Loading data explorer" className="flex flex-col gap-gutter-xl">
            <section className="grid grid-cols-1 @[28rem]:grid-cols-2 @[56rem]:grid-cols-4 gap-gutter-lg">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-32" />
              ))}
            </section>
            <Skeleton className="h-72" />
          </div>
        ) : (
          <Card className="flex flex-col items-start gap-gutter-md">
            <p className="font-body text-body-md text-on-surface">The data explorer could not be built: {explorer.error.message}</p>
            <Button icon="refresh" onClick={refresh}>
              Retry
            </Button>
          </Card>
        )}
      </>
    );
  }

  const { data, source } = explorer.value;
  const datasets = data.datasets.filter((row) => (filter === "all" || row.modality === filter) && matchesQuery(query, row.name, row.modalityLabel, row.preprocessing));
  const observations = data.observations.filter(
    (row) =>
      (filter === "all" || filter === "tabular" || row.modality === filter || (filter === "image" && row.modality === "multimodal") || (filter === "audio" && row.modality === "multimodal")) &&
      matchesQuery(query, row.id, row.shortId, row.modality, row.status, row.site, row.habitat),
  );

  const datasetColumns: Column<DatasetRow>[] = [
    { header: "Dataset Name", cell: (row) => <span className="font-mono text-mono-sm text-on-surface">{row.name}</span> },
    { header: "Modality", cell: (row) => <span className="font-body text-body-sm text-on-surface-variant">{row.modalityLabel}</span> },
    { header: "Records", cell: (row) => <span className="font-mono text-mono-sm text-on-surface tabular-nums">{formatCount(row.records)}</span> },
    {
      header: "Quality",
      cell: (row) => <span className={`font-mono text-mono-sm tabular-nums ${row.quality != null && row.quality < 0.95 ? "text-warning" : "text-primary"}`}>{row.qualityLabel}</span>,
    },
    { header: "Preprocessing", cell: (row) => <Badge variant={row.preprocessingTone}>{row.preprocessing}</Badge> },
  ];

  const analyzePending = async () => {
    setBusy(true);
    let completed = 0;
    try {
      for (const row of data.observations.filter((item) => item.status === "pending")) {
        setNotice({ phase: "running", message: "Analysing " + row.shortId });
        const result = await api.analyzeStored(row.id);
        if (result.inference_source !== "real") throw new Error("Inference unavailable for " + row.shortId);
        completed++;
      }
      await api.rebuildClusters();
      setNotice({ phase: "done", message: completed + " observations analysed. Discovery clusters refreshed." });
    } catch (error) {
      setNotice({ phase: "error", message: completed + " analysed. " + (error instanceof Error ? error.message : "Processing failed.") });
    } finally {
      setBusy(false);
      refresh();
      window.dispatchEvent(new Event(DATA_CHANGED));
    }
  };

  const observationColumns: Column<ObservationRow>[] = [
    { header: "Observation", cell: (row) => <span className="font-mono text-mono-sm text-on-surface">{row.shortId}</span> },
    { header: "Modality", cell: (row) => <span className="font-body text-body-sm text-on-surface-variant">{row.modality}</span> },
    { header: "Status", cell: (row) => <span className="font-body text-body-sm text-on-surface">{row.status}</span> },
    { header: "Quality", cell: (row) => <span className="font-mono text-mono-sm text-primary tabular-nums">{row.quality}</span> },
    { header: "Site", cell: (row) => <span className="font-body text-body-sm text-on-surface-variant">{row.site}</span> },
    { header: "Habitat", cell: (row) => <span className="font-body text-body-sm text-on-surface-variant">{row.habitat}</span> },
    { header: "Recorded", cell: (row) => <span className="font-mono text-mono-sm text-on-surface-variant">{row.timestamp}</span> },
  ];

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        badge={<SourceStatus source={source} onRefresh={refresh} />}
        actions={
          <>
            <Button icon="fact_check" onClick={runAudit} disabled={busy}>
              Run Quality Audit
            </Button>
            <Button icon="biotech" disabled={busy || !data.observations.some((item) => item.status === "pending")} onClick={analyzePending}>Analyse pending records</Button>
            <Button variant="primary" icon="cloud_upload" onClick={importDataset} disabled={busy}>
              Import dataset directory
            </Button>
          </>
        }
      />

      <RunNotice state={notice} onDismiss={() => setNotice({ phase: "idle" })} />

      <details className="border border-outline rounded p-gutter-md">
        <summary className="cursor-pointer">Dataset import source</summary>
        <div className="grid @[28rem]:grid-cols-3 gap-gutter-md mt-gutter-md">
          <label>Folder under datasets<input className="block w-full p-2 bg-surface border border-outline" value={directory} onChange={e => setDirectory(e.target.value)} /></label>
          <label>Annotation CSV (optional)<input className="block w-full p-2 bg-surface border border-outline" value={manifest} onChange={e => setManifest(e.target.value)} /></label>
          <label>Taxonomy CSV (optional)<input className="block w-full p-2 bg-surface border border-outline" value={taxonomy} onChange={e => setTaxonomy(e.target.value)} /></label>
        </div>
      </details>
      {importErrors.length > 0 && <Card><h2>Import errors</h2><ul>{importErrors.map((item,index) => <li key={index}>{item.location} · {item.error}</li>)}</ul></Card>}
      <section aria-label="Dataset Statistics" className="grid grid-cols-1 @[28rem]:grid-cols-2 @[56rem]:grid-cols-4 gap-gutter-lg items-stretch">
        {data.metrics.map((metric) => (
          <Card key={metric.label} className="h-full flex flex-col justify-between gap-gutter-sm">
            <span className="font-label text-label-md text-on-surface-variant">{metric.label}</span>
            <p className={`font-display text-display-lg tabular-nums ${metricTone[metric.tone ?? "default"]}`}>{metric.value}</p>
            <span className="font-body text-body-sm text-on-surface-variant">{metric.caption}</span>
          </Card>
        ))}
      </section>

      <Card className="flex flex-col gap-gutter-md">
        <header className="flex flex-wrap items-center justify-between gap-gutter-md">
          <h2 className="font-headline text-headline-md text-on-surface">Managed Datasets & Preprocessing</h2>
          <SegmentedControl label="Dataset modality" options={filterOptions} value={filter} onChange={setFilter} />
        </header>
        <DataTable columns={datasetColumns} rows={datasets} rowKey={(row) => row.id} empty={query ? "No datasets match this search." : "No datasets in this filter."} />
      </Card>

      {filter === "tabular" ? (
        <Card className="flex flex-col gap-gutter-md">
          <h2 className="font-headline text-headline-md text-on-surface">Metadata Field Completeness</h2>
          <DataTable
            columns={[
              { header: "Field", cell: (row) => <span className="font-mono text-mono-sm text-on-surface">{row.field}</span> },
              { header: "Missing Records", cell: (row) => <span className="font-mono text-mono-sm text-warning tabular-nums">{formatCount(row.missing)}</span> },
            ]}
            rows={data.missingFields.filter((row) => matchesQuery(query, row.field))}
            rowKey={(row) => row.field}
            empty="No metadata fields to audit."
          />
        </Card>
      ) : (
        <Card className="flex flex-col gap-gutter-md">
          <header>
            <h2 className="font-headline text-headline-md text-on-surface">Observation Inventory</h2>
            <p className="font-body text-body-sm text-on-surface-variant">Every ingested record, including analysis status and available ecological metadata</p>
          </header>
          <DataTable
            columns={observationColumns}
            rows={observations}
            rowKey={(row) => row.id}
            onRowClick={source.mode === "live" ? (row) => drawer.open(row.id) : undefined}
            rowLabel={(row) => `Open observation ${row.shortId}`}
            empty={query ? "No observations match this search." : "No observations in this filter."}
          />
        </Card>
      )}
    </>
  );
}
