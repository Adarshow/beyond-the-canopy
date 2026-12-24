import { LinkedEvent } from "../components/analysis/LinkedEvent";
import { FieldMetadata } from "../components/analysis/FieldMetadata";
import { useCallback, useState } from "react";
import { RunNotice } from "../components/analysis/RunNotice";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Icon } from "../components/ui/Icon";
import { PageHeader } from "../components/ui/PageHeader";
import { SelectButton } from "../components/ui/SelectButton";
import { Skeleton } from "../components/ui/Skeleton";
import { SourceStatus } from "../components/ui/SourceStatus";
import { UploadDropzone } from "../components/ui/UploadDropzone";
import { useAnalysisRun, useObjectUrls } from "../hooks/useAnalysisRun";
import { useAsync } from "../hooks/useAsync";
import { useObservationDrawer } from "../hooks/useObservationDrawer";
import { reviewLabel, useReviewState } from "../hooks/useReviewState";
import { toneText } from "../lib/analysis";
import { formatRatio } from "../lib/format";
import { ACCEPT, DATA_CHANGED, loadRecent, modalityOf, type AnalysedObservation } from "../services/analysisRuns";
import { clearApiCache } from "../services/api";
import { caseLabel, multimodalFromAnalysis } from "../services/multimodalView";
import type { Modality } from "../types/api";
import type { ConfidenceBar, EvidenceColumn } from "../types/multimodal";

const barFill = { primary: "bg-primary", warning: "bg-warning", error: "bg-error" };
const loadCases = () => loadRecent("multimodal", 12);

function EvidenceCard({ index, title, column }: { index: number; title: string; column: EvidenceColumn }) {
  return (
    <Card className="h-full flex flex-col justify-between gap-gutter-md">
      <div className="flex flex-col gap-gutter-md">
        <header className="flex items-center justify-between gap-gutter-sm">
          <span className="font-label text-label-md text-on-surface">
            {index}. {title}
          </span>
          <span className="font-mono text-mono-sm text-primary tabular-nums">{column.confidence}</span>
        </header>
        {column.image ? (
          <img src={column.image} alt={column.imageAlt} className="w-full h-40 object-cover rounded border border-outline" />
        ) : (
          <div className="w-full h-40 rounded border border-outline bg-surface-container-low flex items-center justify-center">
            <Icon name={index === 1 ? "graphic_eq" : "image"} className="text-display-lg text-on-surface-variant" />
          </div>
        )}
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-headline text-headline-sm text-on-surface">{column.headline}</span>
          <p className="font-body text-body-sm text-on-surface-variant">{column.description}</p>
        </div>
      </div>
      <span className="font-mono text-mono-sm text-on-surface-variant">{column.footer}</span>
    </Card>
  );
}

function Bar({ bar }: { bar: ConfidenceBar }) {
  const tone = bar.tone === "primary" ? "text-primary" : bar.tone === "error" ? "text-error" : "text-warning";
  return (
    <div className="flex flex-col gap-gutter-xs">
      <div className="flex justify-between gap-gutter-md">
        <span className="font-body text-body-sm text-on-surface">{bar.label}</span>
        <span className={`font-mono text-mono-sm tabular-nums ${tone}`}>{formatRatio(bar.value)}</span>
      </div>
      <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden">
        <div className={`h-full rounded-full ${barFill[bar.tone]}`} style={{ width: `${(bar.value ?? 0) * 100}%` }} />
      </div>
    </div>
  );
}

export function MultimodalPage() {
  const cases = useAsync(loadCases);
  const drawer = useObservationDrawer();
  const [decisions, decide, reviewError] = useReviewState();
  const analysis = useAnalysisRun();
  const objectUrl = useObjectUrls();
  const [caseId, setCaseId] = useState<string>();
  const [session, setSession] = useState<AnalysedObservation & { localImage?: string }>();
  const [pairing, setPairing] = useState(false);
  const [pair, setPair] = useState<Partial<Record<Modality, File>>>({});
  const [sameTarget, setSameTarget] = useState(false);

  const live = cases.status === "ready" && cases.value.mode === "live" ? cases.value : null;
  const liveItems = live?.items.filter((item) => item.analysis) ?? [];
  const current =
    liveItems.find((item) => item.observation.id === caseId) ?? (session && session.observation.id === caseId ? session : undefined) ?? liveItems[0] ?? session;
  const view = current?.analysis
    ? multimodalFromAnalysis(current.observation, current.analysis, current === session ? session.localImage : undefined)
    : null;
  const decision = view?.observationId ? decisions[view.observationId] : undefined;

  const refresh = useCallback(() => {
    clearApiCache();
    cases.reload();
  }, [cases]);

  const choose = (files: File[]) => {
    const next = { ...pair };
    for (const file of files) {
      const modality = modalityOf(file);
      if (modality) next[modality] = file;
    }
    if (files.some((file) => !modalityOf(file))) analysis.setState({ phase: "error", message: "Choose a WAV/MP3/FLAC/OGG/AIFF recording and a JPG/PNG/WEBP/TIFF/BMP frame." });
    setPair(next);
  };

  const fuse = async () => {
    if (!pair.audio || !pair.image) return;
    const response = await analysis.runFiles(pair, `${pair.audio.name} + ${pair.image.name}`, { same_target: sameTarget });
    if (!response) return;
    setSession({
      observation: { ...analysis.fieldMetadata, id: response.observation_id, modality: "multimodal", media: {}, analysis_status: response.status, created_at: new Date().toISOString(), same_target: sameTarget },
      analysis: response,
      localImage: objectUrl(pair.image),
    });
    setCaseId(response.observation_id);
    setPair({});
    setPairing(false);
    refresh();
  };

  const caseOptions = liveItems.map((item) => ({ value: item.observation.id, label: `Case: ${caseLabel(item.observation.id)}` }));
  const action = view?.explain.action;

  return (
    <>
      <PageHeader
        title="Multimodal Intelligence"
        description="Fuse bioacoustic, camera-trap, and ecological metadata to resolve cross-modal disagreements and surface explainable confidence."
        badge={
          <>
            {cases.status === "ready" && <SourceStatus source={cases.value.source} onRefresh={refresh} />}
            {view && <Badge variant={view.status.variant}>{view.status.label}</Badge>}
          </>
        }
        actions={
          <>
            {caseOptions.length > 1 && current && (
              <SelectButton label="Multimodal case" icon="hub" value={current.observation.id} options={caseOptions} onChange={setCaseId} />
            )}
            <Button variant="primary" icon={pairing ? "close" : "hub"} onClick={() => setPairing((open) => !open)} disabled={analysis.busy} aria-expanded={pairing}>
              {analysis.busy ? "Fusing…" : pairing ? "Close Fusion Setup" : "Run Cross-Modal Fusion"}
            </Button>
          </>
        }
      />

      <LinkedEvent onResult={response => {
        clearApiCache();
        setCaseId(response.observation_id);
        setSession({ observation: { id: response.observation_id, event_id: response.event_id, modality: "multimodal", media: {}, created_at: new Date().toISOString(), analysis_status: response.status }, analysis: response });
        analysis.setState({phase: "done", message: "Linked event analysed and saved."});
        window.dispatchEvent(new Event(DATA_CHANGED));
        cases.reload();
      }} />
      {pairing && (
        <Card as="section" className="flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">Pair Audio &amp; Visual Evidence</h2>
              <p className="font-body text-body-sm text-on-surface-variant">Both files are analysed together and saved as one multimodal observation.</p>
            </div>
          </header>
      <FieldMetadata value={analysis.fieldMetadata} onChange={analysis.setFieldMetadata} />
          <div className="grid grid-cols-1 @[56rem]:grid-cols-2 gap-gutter-md">
            <UploadDropzone
              accept={ACCEPT.audio}
              onFiles={choose}
              icon="graphic_eq"
              title={pair.audio ? pair.audio.name : "Audio recording"}
              hint={pair.audio ? "Ready · drop another file to replace it" : "WAV, MP3, FLAC, OGG or AIFF"}
              disabled={analysis.busy}
            />
            <UploadDropzone
              accept={ACCEPT.image}
              onFiles={choose}
              icon="photo_camera"
              title={pair.image ? pair.image.name : "Camera-trap frame"}
              hint={pair.image ? "Ready · drop another file to replace it" : "JPG, PNG, WEBP, TIFF or BMP"}
              disabled={analysis.busy}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-gutter-md">
            <label className="inline-flex items-center gap-gutter-sm font-body text-body-sm text-on-surface cursor-pointer">
              <input
                type="checkbox"
                checked={sameTarget}
                onChange={(event) => setSameTarget(event.target.checked)}
                className="rounded border-outline bg-surface-container-low text-primary focus:ring-primary"
              />
              Both files capture the same animal
              <span className="text-on-surface-variant">(enables conflict detection)</span>
            </label>
            <Button variant="primary" icon="hub" onClick={() => void fuse()} disabled={!pair.audio || !pair.image || analysis.busy}>
              Fuse Evidence
            </Button>
          </div>
        </Card>
      )}

      {cases.status === "error" && <Card role="alert">{cases.error.message} <Button onClick={refresh}>Retry</Button></Card>}
      {reviewError && <p role="alert">Review status unavailable. {reviewError}</p>}
      <RunNotice state={analysis.state} onDismiss={() => analysis.setState({ phase: "idle" })} />

      {view ? <>{cases.status === "loading" ? (
        <section className="grid grid-cols-1 @[56rem]:grid-cols-3 gap-gutter-lg">
          {Array.from({ length: 3 }, (_, i) => (
            <Skeleton key={i} className="h-80" />
          ))}
        </section>
      ) : (
        <section aria-label="Multimodal Evidence" className="grid grid-cols-1 @[56rem]:grid-cols-3 gap-gutter-lg items-stretch">
          <EvidenceCard index={1} title="Audio Evidence" column={view.audio} />
          <EvidenceCard index={2} title="Visual Evidence" column={view.visual} />
          <Card className="h-full flex flex-col justify-between gap-gutter-md">
            <div className="flex flex-col gap-gutter-md">
              <header className="flex items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-md text-on-surface">3. Ecological Metadata</span>
                <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">{view.ecology.prior}</span>
              </header>
              <div className="grid grid-cols-2 gap-gutter-sm">
                {view.ecology.tiles.map((tile) => (
                  <div key={tile.label} className="bg-surface-container-low border border-outline-variant rounded p-gutter-sm">
                    <span className="block font-label text-label-sm text-on-surface-variant">{tile.label}</span>
                    <span className={tile.mono ? "font-mono text-mono-sm text-on-surface tabular-nums" : "font-body text-body-sm text-on-surface"}>{tile.value}</span>
                  </div>
                ))}
              </div>
              <p className="font-body text-body-sm text-on-surface-variant">{view.ecology.description}</p>
            </div>
            <span className="font-mono text-mono-sm text-on-surface-variant">{view.ecology.footer}</span>
          </Card>
        </section>
      )}

      <section className="grid grid-cols-1 @[72rem]:grid-cols-12 gap-gutter-xl items-stretch">
        <Card className="@[72rem]:col-span-6 flex flex-col gap-gutter-md">
          <header className="flex items-center justify-between gap-gutter-md">
            <h2 className="font-headline text-headline-md text-on-surface">Combined Confidence Analysis</h2>
            <span className={`font-mono text-mono-md tabular-nums ${view.fused.tone === "error" ? "text-error" : view.fused.tone === "warning" ? "text-warning" : "text-primary"}`}>
              Fused: {formatRatio(view.fused.value)}
            </span>
          </header>
          <div className="flex flex-col gap-gutter-md bg-surface-container-low border border-outline rounded p-gutter-md">
            {[...view.bars, view.fused].map((bar) => (
              <Bar key={bar.label} bar={bar} />
            ))}
          </div>
          {view.weights && <span className="font-mono text-mono-sm text-on-surface-variant">{view.weights}</span>}
        </Card>

        <Card tone={view.explain.tone} className="@[72rem]:col-span-6 flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm">
            <h2 className="font-headline text-headline-md text-on-surface">{view.explain.title}</h2>
            <p className="font-body text-body-md text-on-surface-variant">{view.explain.body}</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-md border-t border-outline-variant">
            <span className={`font-label text-label-sm ${toneText[view.explain.footerTone]}`}>{decision ? `${reviewLabel[decision]} in the catalogue` : view.explain.footer}</span>
            <div className="flex flex-wrap items-center gap-gutter-md">
              {view.observationId && (
                <Button variant="link" trailingIcon="open_in_new" onClick={() => drawer.open(view.observationId!)}>
                  Details
                </Button>
              )}
              <button
                type="button"
                disabled={!view.observationId}
                title={view.observationId ? undefined : "Available for live fusion results"}
                aria-pressed={decision === (action === "split" ? "split" : "verified")}
                onClick={() => view.observationId && decide(view.observationId, decision ? null : action === "split" ? "split" : "verified")}
                className="px-gutter-md py-gutter-sm rounded bg-primary text-on-primary text-label-md font-label hover:opacity-90 disabled:cursor-not-allowed"
              >
                {decision ? "Undo Decision" : action === "split" ? "Split Into Dual Observations" : "Verify Fused Observation"}
              </button>
            </div>
          </div>
        </Card>
      </section>
      </> : <Card>Pair audio and imagery from a field event to review their combined evidence.</Card>}
    </>
  );
}
