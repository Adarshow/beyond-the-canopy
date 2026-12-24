import { FieldMetadata } from "../components/analysis/FieldMetadata";
import { useCallback, useEffect, useRef, useState } from "react";
import { DetectionFrame } from "../components/analysis/DetectionFrame";
import { RunNotice } from "../components/analysis/RunNotice";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Icon } from "../components/ui/Icon";
import { PageHeader } from "../components/ui/PageHeader";
import { SelectButton } from "../components/ui/SelectButton";
import { Skeleton } from "../components/ui/Skeleton";
import { SourceStatus } from "../components/ui/SourceStatus";
import { StatTile } from "../components/ui/StatTile";
import { useAnalysisRun, useObjectUrls } from "../hooks/useAnalysisRun";
import { useAsync } from "../hooks/useAsync";
import { useObservationDrawer } from "../hooks/useObservationDrawer";
import { useReviewState } from "../hooks/useReviewState";
import { toneBorder, toneText } from "../lib/analysis";
import { ACCEPT, loadRecent, modalityOf } from "../services/analysisRuns";
import { clearApiCache } from "../services/api";
import { frameFromAnalysis, galleryFromAnalysis } from "../services/cameraTrapView";
import type { FrameView, GalleryItem } from "../types/cameraTrap";

const ALL_STATIONS = "__all__";

function galleryBorder(item: GalleryItem, selected: boolean): string {
  if (selected) return toneBorder.primary;
  return item.tone === "warning" || item.tone === "novel" ? toneBorder[item.tone] : "border-outline";
}

export function CameraTrapPage() {
  const [station, setStation] = useState(ALL_STATIONS);
  const load = useCallback(() => loadRecent("image", 4, station === ALL_STATIONS ? undefined : station), [station]);
  const recent = useAsync(load);
  const drawer = useObservationDrawer();
  const [decisions, decide, reviewError] = useReviewState();
  const analysis = useAnalysisRun();
  const objectUrl = useObjectUrls();
  const input = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<FrameView | null>(null);
  const [showBoxes, setShowBoxes] = useState(true);
  const [knownSites, setKnownSites] = useState<string[]>([]);

  const live = recent.status === "ready" && recent.value.mode === "live" ? recent.value : null;
  const liveSites = live?.sites.join("|");
  useEffect(() => {
    if (liveSites) setKnownSites((current) => [...new Set([...current, ...liveSites.split("|")])].sort());
  }, [liveSites]);

  const latest = live?.items.find((item) => item.analysis);
  const frame = selected ?? (latest?.analysis ? frameFromAnalysis(latest.observation, latest.analysis) : null);
  const gallery = live ? live.items.map(galleryFromAnalysis) : [];
  const decision = frame?.observationId ? decisions[frame.observationId] : undefined;

  const refresh = useCallback(() => {
    clearApiCache();
    recent.reload();
  }, [recent]);

  const select = (item: GalleryItem) => {
    const match = live?.items.find((entry) => entry.observation.id === item.observationId);
    if (match?.analysis) setSelected(frameFromAnalysis(match.observation, match.analysis));
  };

  const uploadBatch = async (list: FileList | null) => {
    const files = Array.from(list ?? []).filter((file) => modalityOf(file) === "image");
    if (files.length === 0) {
      analysis.setState({ phase: "error", message: "Choose JPG, PNG, WEBP, TIFF or BMP camera-trap frames." });
      return;
    }
    let completed = 0;
    for (const [index, file] of files.entries()) {
      const response = await analysis.run(file, "image", station === ALL_STATIONS ? {} : { site_id: station }, files.length > 1 ? `frame ${index + 1} of ${files.length} (${file.name})` : file.name);
      if (!response) break;
      completed += 1;
      setSelected(
        frameFromAnalysis(
          { ...analysis.fieldMetadata, id: response.observation_id, modality: "image", media: {}, analysis_status: response.status, created_at: new Date().toISOString(), site_id: station === ALL_STATIONS ? analysis.fieldMetadata.site_id : station },
          response,
          objectUrl(file),
        ),
      );
    }
    if (completed > 1 && completed === files.length) analysis.setState({ phase: "done", message: `${completed} of ${files.length} frames analysed and saved as observations.` });
    if (completed > 0) refresh();
  };

  const stationOptions = [{ value: ALL_STATIONS, label: "Station: All" }, ...knownSites.map((site) => ({ value: site, label: `Station: ${site}` }))];

  return (
    <>
      <PageHeader
        title="Camera Trap Analysis"
        description="Process motion-triggered field imagery, inspect multi-animal bounding boxes and evaluate frame quality across nocturnal and canopy stations."
        badge={recent.status === "ready" ? <SourceStatus source={recent.value.source} onRefresh={refresh} /> : null}
        actions={
          <>
            {live || knownSites.length > 0 ? (
              <SelectButton label="Camera station" icon="filter_alt" value={station} options={stationOptions} onChange={(value) => { setSelected(null); setStation(value); }} />
            ) : (
              <Button icon="filter_alt" disabled title="Station filter is available with live data">
                All stations
              </Button>
            )}
            <Button variant="primary" icon="add_a_photo" onClick={() => input.current?.click()} disabled={analysis.busy}>
              {analysis.busy ? "Analysing…" : "Upload Trap Batch"}
            </Button>
            <input
              ref={input}
              type="file"
              accept={ACCEPT.image}
              multiple
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                void uploadBatch(event.target.files);
                event.target.value = "";
              }}
            />
          </>
        }
      />

      {recent.status === "error" && <Card role="alert">{recent.error.message} <Button onClick={refresh}>Retry</Button></Card>}
      <FieldMetadata value={analysis.fieldMetadata} onChange={analysis.setFieldMetadata} />
      {reviewError && <p role="alert">Review status unavailable. {reviewError}</p>}
      <RunNotice state={analysis.state} onDismiss={() => analysis.setState({ phase: "idle" })} />

      {frame ? <section className="grid grid-cols-1 @[72rem]:grid-cols-12 gap-gutter-xl items-stretch">
        <Card className="@[72rem]:col-span-8 flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-center justify-between gap-gutter-md">
            <div className="min-w-0">
              <h2 className="font-headline text-headline-md text-on-surface">Object Detection &amp; Bounding Boxes</h2>
              <p className="font-body text-body-sm text-on-surface-variant">{frame.subtitle}</p>
            </div>
            <div className="flex flex-wrap items-center gap-gutter-md">
              {frame.observationId && (
                <Button variant="link" trailingIcon="open_in_new" onClick={() => drawer.open(frame.observationId!)}>
                  Details
                </Button>
              )}
              <button
                type="button"
                aria-pressed={showBoxes}
                disabled={frame.boxes.length === 0}
                onClick={() => setShowBoxes((value) => !value)}
                className={`px-gutter-md py-1.5 rounded font-label text-label-sm border disabled:opacity-50 disabled:cursor-not-allowed ${
                  showBoxes ? "bg-surface-forest border-primary/30 text-on-primary-container" : "bg-surface-container-low border-outline text-on-surface-variant"
                }`}
              >
                Boxes: {frame.boxes.length === 0 ? "None" : showBoxes ? "Visible" : "Hidden"}
              </button>
            </div>
          </header>
          <DetectionFrame image={frame.image} alt={frame.alt} boxes={frame.boxes} showBoxes={showBoxes} />
        </Card>

        <Card as="aside" className="@[72rem]:col-span-4 flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-md">
            <header>
              <h2 className="font-headline text-headline-md text-on-surface">Frame Quality &amp; Telemetry</h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                {frame.observationId ? "Model quality, biological and non-target evidence for this frame" : "Automated exposure, focus, and occlusion diagnostics"}
              </p>
            </header>
            <div className="grid grid-cols-2 gap-gutter-md">
              {frame.telemetry.map((item) => (
                <StatTile key={item.label} size="md" label={item.label} value={item.value} tone={item.tone} />
              ))}
            </div>
            {frame.warnings.length > 0 && (
              <div className="bg-surface-container-low border border-warning/35 rounded p-gutter-md flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-warning">Pipeline Notes</span>
                {frame.warnings.map((warning) => (
                  <p key={warning} className="font-body text-body-sm text-on-surface-variant">
                    {warning}
                  </p>
                ))}
              </div>
            )}
            <div className="bg-surface-container-low border border-outline-variant rounded p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-primary">Privacy &amp; Poaching Safeguard</span>
              <p className="font-body text-body-sm text-on-surface-variant">Exact GPS coordinates for Schedule I species are obfuscated to a 5 km sanctuary grid in shared views.</p>
            </div>
          </div>
          <button
            type="button"
            disabled={!frame.observationId}
            title={frame.observationId ? undefined : "Available for live analyses"}
            aria-pressed={decision === "count_confirmed"}
            onClick={() => frame.observationId && decide(frame.observationId, decision === "count_confirmed" ? null : "count_confirmed")}
            className="w-full py-gutter-sm rounded bg-surface-forest border border-primary/30 text-on-primary-container font-label text-label-md hover:opacity-90 disabled:cursor-not-allowed"
          >
            {decision === "count_confirmed" ? `Count Confirmed (${frame.animalCount}) · Undo` : "Confirm Multi-Animal Count"}
          </button>
        </Card>
      </section> : <Card>Upload a camera-trap frame to inspect detections.</Card>}

      <section className="flex flex-col gap-gutter-md">
        <header className="flex items-center justify-between gap-gutter-md">
          <h2 className="font-headline text-headline-md text-on-surface">Wildlife Camera-Trap Gallery</h2>
          <span className="font-mono text-mono-sm text-on-surface-variant">{gallery.length} recent triggers</span>
        </header>
        {recent.status === "loading" ? (
          <div className="grid grid-cols-1 @[28rem]:grid-cols-2 @[72rem]:grid-cols-4 gap-gutter-lg">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-64" />
            ))}
          </div>
        ) : gallery.length === 0 ? (
          <Card>
            <p className="font-body text-body-md text-on-surface-variant">No analysed frames for this station yet. Upload a trap batch to start.</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 @[28rem]:grid-cols-2 @[72rem]:grid-cols-4 gap-gutter-lg items-stretch">
            {gallery.map((item, index) => {
              const isSelected = item.observationId ? item.observationId === frame?.observationId : index === 0 && !frame?.observationId;
              const body = (
                <>
                  {item.image ? (
                    <img src={item.image} alt={item.alt} className="w-full h-40 object-cover" />
                  ) : (
                    <div className="w-full h-40 flex items-center justify-center bg-surface-container-low">
                      <Icon name="image" className="text-display-lg text-on-surface-variant" />
                    </div>
                  )}
                  <div className="p-gutter-md flex flex-col gap-gutter-xs text-left">
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <Badge variant={item.badge.variant}>{item.badge.label}</Badge>
                      <span className={`font-mono text-mono-sm tabular-nums ${toneText[item.tone]}`}>{item.scoreLabel}</span>
                    </div>
                    <h3 className="font-headline text-headline-sm text-on-surface">{item.title}</h3>
                    <span className="font-mono text-mono-sm text-on-surface-variant truncate">{item.meta}</span>
                  </div>
                </>
              );
              const className = `h-full bg-surface-container border ${galleryBorder(item, isSelected)} rounded-md overflow-hidden flex flex-col justify-start`;
              return item.observationId ? (
                <button key={item.id} type="button" aria-pressed={isSelected} onClick={() => select(item)} className={`${className} hover:bg-surface-container-high transition-colors duration-state-change`}>
                  {body}
                </button>
              ) : (
                <article key={item.id} className={className}>
                  {body}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
