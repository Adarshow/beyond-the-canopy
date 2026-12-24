import { FieldMetadata } from "../components/analysis/FieldMetadata";
import { useCallback, useState } from "react";
import { RunNotice } from "../components/analysis/RunNotice";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { DataTable, type Column } from "../components/ui/DataTable";
import { Icon } from "../components/ui/Icon";
import { PageHeader } from "../components/ui/PageHeader";
import { SegmentedControl } from "../components/ui/SegmentedControl";
import { Skeleton } from "../components/ui/Skeleton";
import { SourceStatus } from "../components/ui/SourceStatus";
import { StatTile } from "../components/ui/StatTile";
import { UploadDropzone } from "../components/ui/UploadDropzone";
import { useAnalysisRun, useObjectUrls } from "../hooks/useAnalysisRun";
import { useAsync } from "../hooks/useAsync";
import { useObservationDrawer } from "../hooks/useObservationDrawer";
import { reviewLabel, useReviewState } from "../hooks/useReviewState";
import { toneBorder, toneText } from "../lib/analysis";
import { downloadCsv } from "../lib/csv";
import { formatBytes } from "../lib/format";
import { ACCEPT, loadRecent, modalityOf } from "../services/analysisRuns";
import { clearApiCache } from "../services/api";
import { historyRow, recognitionFromAnalysis } from "../services/recognitionView";
import type { Modality } from "../types/api";
import type { HistoryRow, RecognitionView, SpecimenView } from "../types/recognition";

const loadHistory = () => loadRecent(undefined, 6);

const modalityOptions: { value: Modality; label: string }[] = [
  { value: "image", label: "Image" },
  { value: "audio", label: "Audio" },
];

interface PendingFile {
  file: File;
  modality: Modality;
  url: string;
}

function Specimen({ specimen }: { specimen: SpecimenView }) {
  return (
    <div className="relative rounded overflow-hidden border border-outline bg-surface-container-low">
      {specimen.src ? (
        <img src={specimen.src} alt={specimen.alt} className={`w-full h-64 ${specimen.kind === "audio" ? "object-fill" : "object-cover"}`} />
      ) : (
        <div className="w-full h-64 flex flex-col items-center justify-center gap-gutter-sm text-on-surface-variant">
          <Icon name={specimen.kind === "audio" ? "graphic_eq" : "image"} className="text-display-lg text-primary" />
          <span className="font-body text-body-sm">{specimen.kind === "audio" ? "Spectrogram appears after analysis" : "No preview available"}</span>
        </div>
      )}
      {specimen.audioSrc && (
        <div className="px-gutter-md pt-gutter-sm border-t border-outline-variant">
          <audio controls preload="metadata" src={specimen.audioSrc} className="w-full h-9" aria-label={`Play ${specimen.fileName}`} />
        </div>
      )}
      <div className="px-gutter-md py-gutter-sm border-t border-outline-variant flex items-center justify-between gap-gutter-md">
        <span className="font-mono text-mono-sm text-on-surface truncate" title={specimen.fileName}>
          {specimen.fileName}
        </span>
        <span className="font-mono text-mono-sm text-on-surface-variant whitespace-nowrap">{specimen.meta}</span>
      </div>
    </div>
  );
}

export function SpeciesRecognitionPage() {
  const history = useAsync(loadHistory);
  const drawer = useObservationDrawer();
  const [decisions, decide, reviewError] = useReviewState();
  const analysis = useAnalysisRun();
  const objectUrl = useObjectUrls();
  const [modality, setModality] = useState<Modality>("image");
  const [pending, setPending] = useState<PendingFile | null>(null);
  const [result, setResult] = useState<RecognitionView | null>(null);

  const refresh = useCallback(() => {
    clearApiCache();
    history.reload();
  }, [history]);

  const live = history.status === "ready" && history.value.mode === "live" ? history.value : null;
  const latest = live?.items.find((item) => item.analysis);
  const view = pending ? null : result ?? (latest?.analysis ? recognitionFromAnalysis(latest.observation, latest.analysis) : null);
  const rows: HistoryRow[] = live ? live.items.map((item) => historyRow(item, decisions[item.observation.id])) : [];
  const decision = view?.observationId ? decisions[view.observationId] : undefined;

  const choose = ([file]: File[]) => {
    const detected = modalityOf(file);
    if (!detected) {
      analysis.setState({ phase: "error", message: `${file.name} is not a supported image or audio format.` });
      return;
    }
    setModality(detected);
    setPending({ file, modality: detected, url: objectUrl(file) });
    analysis.setState({ phase: "idle" });
  };

  const identify = async () => {
    if (!pending) {
      analysis.setState({ phase: "error", message: "Choose an image or audio file first, then run identification." });
      return;
    }
    const response = await analysis.run(pending.file, pending.modality);
    if (!response) return;
    const now = new Date().toISOString();
    setResult(
      recognitionFromAnalysis(
        { ...analysis.fieldMetadata, id: response.observation_id, modality: pending.modality, media: {}, analysis_status: response.status, created_at: now },
        response,
        { url: pending.url, fileName: pending.file.name },
      ),
    );
    setPending(null);
    refresh();
  };

  const specimen: SpecimenView | undefined = pending
    ? {
        kind: pending.modality,
        src: pending.modality === "image" ? pending.url : undefined,
        audioSrc: pending.modality === "audio" ? pending.url : undefined,
        alt: `Selected specimen ${pending.file.name}`,
        fileName: pending.file.name,
        meta: `${formatBytes(pending.file.size)} · ready to analyse`,
      }
    : view?.specimen;

  const exportLog = () =>
    downloadCsv(
      "taxa-log.csv",
      ["Specimen ID", "Modality", "Predicted Species", "Confidence", "Status", "Timestamp"],
      rows.map((row) => [row.observationId ?? row.specimenId, row.modality, row.predicted, row.confidence, row.status.label, row.time]),
    );

  const columns: Column<HistoryRow>[] = [
    { header: "Specimen ID", cell: (row) => <span className="font-mono text-mono-sm text-on-surface">{row.specimenId}</span> },
    { header: "Modality", cell: (row) => <span className="font-body text-body-sm text-on-surface-variant">{row.modality}</span> },
    { header: "Predicted Species", cell: (row) => <span className={`font-body text-body-sm ${row.tone === "novel" ? "text-lime-highlight" : "text-on-surface"}`}>{row.predicted}</span> },
    { header: "Confidence", cell: (row) => <span className={`font-mono text-mono-sm tabular-nums ${toneText[row.tone]}`}>{row.confidence}</span> },
    { header: "Status", cell: (row) => <Badge variant={row.status.variant}>{row.status.label}</Badge> },
    { header: "Timestamp", cell: (row) => <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">{row.time}</span> },
  ];

  return (
    <>
      <PageHeader
        title="Species Recognition"
        description="Identify known wildlife from field imagery and audio recordings with transparent taxonomic confidence and morphological comparisons."
        badge={history.status === "ready" ? <SourceStatus source={result ? { mode: "live", label: "Live Analysis", detail: "Showing the result of your latest upload." } : history.value.source} onRefresh={refresh} /> : null}
        actions={
          <>
            <Button icon="download" onClick={exportLog}>
              Export Taxa Log
            </Button>
            <Button variant="primary" icon="biotech" onClick={identify} disabled={analysis.busy}>
              {analysis.busy ? "Identifying…" : "Run Identification"}
            </Button>
          </>
        }
      />

      {history.status === "error" && <Card role="alert">{history.error.message} <Button onClick={refresh}>Retry</Button></Card>}
      <FieldMetadata value={analysis.fieldMetadata} onChange={analysis.setFieldMetadata} />
      {reviewError && <p role="alert">Review status unavailable. {reviewError}</p>}
      <RunNotice state={analysis.state} onDismiss={() => analysis.setState({ phase: "idle" })} />

      <section className="grid grid-cols-1 @[72rem]:grid-cols-12 gap-gutter-xl items-stretch">
        <Card className="@[72rem]:col-span-5 flex flex-col gap-gutter-md">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-headline text-headline-md text-on-surface">Identification Input</h2>
            <SegmentedControl label="Input modality" options={modalityOptions} value={modality} onChange={setModality} />
          </header>
          {specimen && <Specimen specimen={specimen} />}
          <UploadDropzone
            accept={`${ACCEPT.image},${ACCEPT.audio}`}
            onFiles={choose}
            disabled={analysis.busy}
            title={modality === "image" ? "Upload image or audio clip" : "Upload audio clip or image"}
            hint="JPG, PNG, WEBP, WAV, MP3, FLAC supported"
          />
        </Card>

        {view ? <Card className="@[72rem]:col-span-7 flex flex-col justify-between gap-gutter-lg">
          <div className="flex flex-col gap-gutter-lg">
            <header className="flex flex-wrap items-start justify-between gap-gutter-md pb-gutter-md border-b border-outline-variant">
              <div className="flex flex-col gap-gutter-xs min-w-0">
                <div className="flex flex-wrap items-center gap-gutter-sm">
                  {view.badges.map((badge) => (
                    <Badge key={badge.label} variant={badge.variant}>
                      {badge.label}
                    </Badge>
                  ))}
                </div>
                <h2 className="font-headline text-headline-lg text-on-surface">{view.name}</h2>
                <p className="font-mono text-mono-md text-on-surface-variant">{view.subtitle}</p>
              </div>
              <div className="flex flex-col items-end gap-gutter-xs bg-surface-container-low border border-outline rounded px-gutter-md py-gutter-sm">
                <span className="font-label text-label-sm text-on-surface-variant">{view.scoreKind}</span>
                <span className={`font-mono text-headline-lg tabular-nums ${toneText[view.tone]}`}>{view.scoreLabel}</span>
              </div>
            </header>

            <div className="flex flex-col gap-gutter-sm">
              <span className="font-label text-label-md text-on-surface-variant">{view.gridTitle}</span>
              <div className="grid grid-cols-2 @[28rem]:grid-cols-5 gap-gutter-sm">
                {view.grid.map((cell) => (
                  <StatTile key={cell.label} label={cell.label} value={cell.value} tone={cell.tone} />
                ))}
              </div>
            </div>

            <div className="bg-surface-container-low border border-outline-variant rounded p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-label-md text-on-surface">{view.noteTitle}</span>
              <p className="font-body text-body-md text-on-surface-variant">{view.note}</p>
              {view.warnings.map((warning) => (
                <p key={warning} className="flex items-start gap-gutter-xs font-body text-body-sm text-warning">
                  <Icon name="warning" className="text-body-md" />
                  {warning}
                </p>
              ))}
            </div>
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-md border-t border-outline-variant">
            <span className="font-body text-body-sm text-on-surface-variant">
              {decision ? `${reviewLabel[decision]} · saved to the catalogue.` : "Review this identification against the available evidence."}
            </span>
            <div className="flex items-center gap-gutter-sm">
              <button
                type="button"
                disabled={!view.observationId}
                title={view.observationId ? undefined : "Available for live analyses"}
                aria-pressed={decision === "flagged"}
                onClick={() => view.observationId && decide(view.observationId, decision === "flagged" ? null : "flagged")}
                className="px-gutter-md py-gutter-sm rounded bg-surface-container-low border border-outline text-label-md font-label text-on-surface hover:bg-surface-container-high disabled:cursor-not-allowed"
              >
                {decision === "flagged" ? "Unflag" : "Flag for Review"}
              </button>
              <button
                type="button"
                disabled={!view.observationId}
                title={view.observationId ? undefined : "Available for live analyses"}
                aria-pressed={decision === "verified"}
                onClick={() => view.observationId && decide(view.observationId, decision === "verified" ? null : "verified")}
                className="px-gutter-md py-gutter-sm rounded bg-primary text-on-primary text-label-md font-label hover:opacity-90 disabled:cursor-not-allowed"
              >
                {decision === "verified" ? "Verified ✓" : "Verify & Log"}
              </button>
            </div>
          </footer>
        </Card> : <Card className="@[72rem]:col-span-7">Upload a specimen to see recognition evidence.</Card>}
      </section>

      {view && <section className="flex flex-col gap-gutter-md">
        <header className="flex items-center justify-between gap-gutter-md">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">Similar Species Comparison</h2>
            <p className="font-body text-body-sm text-on-surface-variant">{view.similarSubtitle}</p>
          </div>
        </header>
        {view.similar.length === 0 ? (
          <Card>
            <p className="font-body text-body-md text-on-surface-variant">The model returned no candidate taxa for this specimen.</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 @[40rem]:grid-cols-3 gap-gutter-lg items-stretch">
            {view.similar.map((species) => (
              <article key={species.id} className={`h-full bg-surface-container border ${species.top ? toneBorder.primary : "border-outline"} rounded-md p-gutter-lg flex flex-col gap-gutter-md`}>
                <div className="flex items-center gap-gutter-md">
                  {species.image ? (
                    <img src={species.image} alt={species.name} className="w-16 h-16 rounded object-cover shrink-0" />
                  ) : (
                    <div className="w-16 h-16 rounded bg-surface-container-low border border-outline-variant flex items-center justify-center shrink-0">
                      <Icon name="pets" className="text-headline-md text-on-surface-variant" />
                    </div>
                  )}
                  <div className="flex flex-col gap-gutter-xs min-w-0">
                    <span className={`font-mono text-mono-md tabular-nums ${species.top ? "text-primary" : "text-on-surface-variant"}`}>{species.scoreLabel}</span>
                    <h3 className="font-headline text-headline-sm text-on-surface">{species.name}</h3>
                    <span className="font-mono text-mono-sm text-on-surface-variant truncate">{species.scientific}</span>
                  </div>
                </div>
                <p className="font-body text-body-sm text-on-surface-variant">{species.description}</p>
              </article>
            ))}
          </div>
        )}
      </section>}

      <Card as="section" className="flex flex-col gap-gutter-md">
        <header className="flex items-center justify-between gap-gutter-md">
          <h2 className="font-headline text-headline-md text-on-surface">Recognition History</h2>
          <span className="font-mono text-mono-sm text-on-surface-variant">{live ? `Latest ${rows.length} analysed runs` : "Latest 4 verified & pending runs"}</span>
        </header>
        {history.status === "loading" ? (
          <Skeleton className="h-48" />
        ) : (
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            onRowClick={live ? (row) => row.observationId && drawer.open(row.observationId) : undefined}
            rowLabel={(row) => `Open observation ${row.specimenId}`}
          />
        )}
      </Card>
    </>
  );
}
