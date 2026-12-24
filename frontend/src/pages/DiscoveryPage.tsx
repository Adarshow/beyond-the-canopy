import { useCallback, useRef, useState } from "react";
import { LiveClusterMap } from "../components/discovery/ClusterMap";
import { RunNotice, type RunState } from "../components/analysis/RunNotice";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { Icon } from "../components/ui/Icon";
import { PageHeader } from "../components/ui/PageHeader";
import { Skeleton } from "../components/ui/Skeleton";
import { SourceStatus } from "../components/ui/SourceStatus";
import { useAsync } from "../hooks/useAsync";
import { useObservationDrawer } from "../hooks/useObservationDrawer";
import { useTaxonomistQueue } from "../hooks/useReviewState";
import { toneBorder, toneText } from "../lib/analysis";
import { formatCount, formatScore } from "../lib/format";
import { DATA_CHANGED } from "../services/analysisRuns";
import { api, ApiError, clearApiCache } from "../services/api";
import { byPriority, clusterSummary, loadDiscovery, selectedCluster } from "../services/discoveryView";
import type { ClusterSummary, SelectedClusterView } from "../types/discovery";

const toneBadge = { novel: "bg-lime-highlight text-on-lime-highlight", warning: "bg-warning text-on-warning", primary: "bg-primary text-on-primary", muted: "bg-surface-container-high text-on-surface" };

function SelectedCluster({ view, assigned, onAssign, onOpen }: { view: SelectedClusterView; assigned: boolean; onAssign?: () => void; onOpen?: () => void }) {
  return (
    <Card tone={view.tone === "novel" || view.tone === "warning" ? view.tone : "default"} className="@[72rem]:col-span-5 flex flex-col justify-between gap-gutter-md">
      <div className="flex flex-col gap-gutter-md">
        <header className="flex items-start justify-between gap-gutter-sm">
          <div>
            <span className={`font-label text-label-sm ${toneText[view.tone]}`}>Selected Cluster</span>
            <h2 className="font-headline text-headline-md text-on-surface">{view.label}</h2>
          </div>
          <span className={`font-mono text-mono-md px-gutter-sm py-0.5 rounded-full tabular-nums whitespace-nowrap ${toneBadge[view.tone]}`}>Novelty: {formatScore(view.novelty)}</span>
        </header>
        {view.image ? (
          <img src={view.image} alt={view.imageAlt} className="w-full h-36 object-cover rounded border border-outline" />
        ) : (
          <div className="w-full h-36 rounded border border-outline bg-surface-container-low flex items-center justify-center">
            <Icon name="image_not_supported" className="text-display-lg text-on-surface-variant" />
          </div>
        )}
        <div className="grid grid-cols-2 gap-gutter-md">
          <div className="bg-surface-container-low border border-outline-variant rounded p-gutter-sm">
            <span className="block font-label text-label-sm text-on-surface-variant">Nearest Known Taxon</span>
            <span className="font-body text-body-sm text-on-surface">{view.nearestTaxon}</span>
          </div>
          <div className="bg-surface-container-low border border-outline-variant rounded p-gutter-sm">
            <span className="block font-label text-label-sm text-on-surface-variant">Cluster Detections</span>
            <span className="font-mono text-mono-sm text-on-surface tabular-nums">{view.detections}</span>
          </div>
        </div>
        <p className="font-body text-body-sm text-on-surface-variant">{view.uncertainty}</p>
        {onOpen && (
          <Button variant="link" trailingIcon="open_in_new" onClick={onOpen} className="self-start">
            Open Representative Observation
          </Button>
        )}
      </div>
      <button
        type="button"
        disabled={!onAssign}
        title={onAssign ? undefined : "Available with live clusters"}
        aria-pressed={assigned}
        onClick={onAssign}
        className={`w-full py-gutter-sm rounded font-label text-label-md hover:opacity-90 disabled:cursor-not-allowed ${
          assigned ? "bg-surface-forest border border-primary/30 text-on-primary-container" : "bg-primary text-on-primary"
        }`}
      >
        {assigned ? "Assigned to Taxonomist Queue · Undo" : "Assign to Taxonomist Queue"}
      </button>
    </Card>
  );
}

function QueueCard({ item, selected, assigned, onReview }: { item: ClusterSummary; selected: boolean; assigned: boolean; onReview?: () => void }) {
  const border = selected || item.highlight ? toneBorder[item.tone] : "border-outline";
  return (
    <article className={`h-full bg-surface-container-low border ${border} rounded p-gutter-md flex flex-col justify-between gap-gutter-sm`}>
      <div className="flex flex-col gap-gutter-xs">
        <div className="flex items-center justify-between gap-gutter-sm">
          <span className="font-mono text-mono-md text-on-surface">{item.label}</span>
          <span className={`font-mono text-mono-sm tabular-nums ${item.novelty >= 0.7 ? toneText[item.tone] : "text-on-surface-variant"}`}>{formatScore(item.novelty)} novelty</span>
        </div>
        <span className="font-label text-label-sm text-on-surface-variant">
          {item.kind}
          {assigned && <span className="text-primary"> · With taxonomist</span>}
        </span>
        <p className="font-body text-body-sm text-on-surface-variant">{item.description}</p>
      </div>
      <button
        type="button"
        disabled={!onReview}
        title={onReview ? undefined : "Available with live clusters"}
        onClick={onReview}
        className="text-left text-label-md font-label text-primary hover:underline disabled:cursor-not-allowed disabled:no-underline"
      >
        {selected && onReview ? "Reviewing Cluster" : "Review Cluster"}
      </button>
    </article>
  );
}

export function DiscoveryPage() {
  const discovery = useAsync(loadDiscovery);
  const drawer = useObservationDrawer();
  const [queue, toggleQueue, reviewError] = useTaxonomistQueue();
  const [selectedId, setSelectedId] = useState<string>();
  const [run, setRun] = useState<RunState>({ phase: "idle" });
  const [distance, setDistance] = useState("0.15");
  const [minimum, setMinimum] = useState("3");
  const top = useRef<HTMLElement>(null);

  const live = discovery.status === "ready" && discovery.value.mode === "live" ? discovery.value : null;
  const ranked = live ? byPriority(live.clusters) : [];
  const active = ranked.find((cluster) => cluster.cluster_id === selectedId) ?? ranked[0];
  const projection = active?.projection_id ?? live?.outliers[0]?.projection_id;
  const representative = active?.members[0]?.observation_id;

  const loadDetail = useCallback(() => (representative ? api.observation(representative) : Promise.resolve(null)), [representative]);
  const detail = useAsync(loadDetail);

  const validSettings = Number(distance) > 0 && Number(distance) <= 2 &&
    Number.isInteger(Number(minimum)) && Number(minimum) >= 2 && Number(minimum) <= 100;
  const canRecompute = discovery.status === "ready" && validSettings;
  const recompute = async () => {
    setRun({ phase: "running", message: "Recomputing novelty clusters from novel-candidate embeddings…" });
    try {
      const result = await api.rebuildClusters(Number(distance), Number(minimum));
      setRun({
        phase: "done",
        message: `Found ${result.clusters.length} cluster${result.clusters.length === 1 ? "" : "s"} and ${result.outliers.length} unclustered outlier${result.outliers.length === 1 ? "" : "s"}.`,
      });
    } catch (error) {
      setRun({ phase: "error", message: error instanceof ApiError ? `Cluster recompute failed: ${error.message}` : "Cluster recompute failed." });
    } finally {
      clearApiCache();
      window.dispatchEvent(new Event(DATA_CHANGED));
      discovery.reload();
    }
  };

  const refresh = () => {
    clearApiCache();
    discovery.reload();
  };

  const review = (clusterId: string) => {
    setSelectedId(clusterId);
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const unfamiliar = live ? live.clusters.reduce((sum, cluster) => sum + cluster.member_count, 0) + live.outliers.length : 0;
  const cards = live ? ranked.map(clusterSummary) : [];
  const selectedView = live ? (active ? selectedCluster(active, detail.status === "ready" ? detail.value : null) : null) : null;

  return (
    <>
      <div className="flex flex-col gap-gutter-md">
        <PageHeader
          title="Unknown Species Discovery"
          description="Surface statistically unfamiliar biological signals through embedding-space clustering and prioritise them for human taxonomic verification."
          badge={discovery.status === "ready" ? <SourceStatus source={discovery.value.source} onRefresh={refresh} /> : undefined}
          actions={
            <Button variant="primary" icon="scatter_plot" onClick={() => void recompute()} disabled={!canRecompute || run.phase === "running"}
              title={!validSettings ? "Enter a positive distance up to 2 and 2 to 100 independent events." : undefined}>
              {run.phase === "running" ? "Recomputing…" : "Recompute Novelty Clusters"}
            </Button>
          }
        />
        <Card className="flex flex-wrap gap-gutter-lg items-end">
          <label className="grid gap-gutter-xs text-body-sm text-on-surface-variant">
            Cosine distance limit
            <input type="number" min="0.01" max="2" step="0.01" value={distance}
              onChange={(event) => setDistance(event.target.value)}
              className="w-28 rounded bg-surface border-outline text-on-surface text-body-md" />
          </label>
          <label className="grid gap-gutter-xs text-body-sm text-on-surface-variant">
            Minimum independent events
            <input type="number" min="2" max="100" step="1" value={minimum}
              onChange={(event) => setMinimum(event.target.value)}
              className="w-28 rounded bg-surface border-outline text-on-surface text-body-md" />
          </label>
          <p className="text-body-sm text-on-surface-variant self-center">Higher distance limits allow less similar observations to cluster. Identical media are counted once.</p>
        </Card>
        <div className="bg-surface-container border border-warning/35 rounded px-gutter-lg py-gutter-md flex items-center gap-gutter-md">
          <Icon name="verified_user" className="text-headline-md text-warning shrink-0" />
          <p className="font-body text-body-sm text-on-surface-variant">
            Scientific Integrity Notice: Novelty clusters indicate unmapped acoustic or visual patterns requiring human verification. They are never automated claims of new species discoveries.
          </p>
        </div>
      </div>

      {discovery.status === "error" && <Card role="alert">{discovery.error.message} <Button onClick={refresh}>Retry</Button></Card>}
      {reviewError && <p role="alert">Review status unavailable. {reviewError}</p>}
      <RunNotice state={run} onDismiss={() => setRun({ phase: "idle" })} />

      <section ref={top} className="grid grid-cols-1 @[72rem]:grid-cols-12 gap-gutter-xl items-stretch scroll-mt-24">
        <Card as="article" className="@[72rem]:col-span-7 flex flex-col gap-gutter-md">
          <header className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">Similarity-Based Embedding Clusters</h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                {live
                  ? `2D PCA projection of ${active?.modality ?? live.outliers[0]?.modality ?? ""} novel-candidate embeddings`
                  : "Projection of unfamiliar observations"}
              </p>
            </div>
            <span className="font-mono text-mono-sm text-lime-highlight">{formatCount(unfamiliar)} unfamiliar observations</span>
          </header>
          {discovery.status === "loading" ? (
            <Skeleton className="h-[314px]" />
          ) : live ? (
            <LiveClusterMap
              clusters={live.clusters.filter((cluster) => cluster.projection_id === projection)}
              outliers={live.outliers.filter((point) => point.projection_id === projection)}
              selectedId={active?.cluster_id}
              onSelect={setSelectedId}
            />
          ) : (
            <p>Cluster data unavailable.</p>
          )}
        </Card>

        {discovery.status === "loading" ? (
          <Skeleton className="@[72rem]:col-span-5 min-h-[420px]" />
        ) : selectedView ? (
          <SelectedCluster
            view={selectedView}
            assigned={queue.includes(selectedView.id) && Boolean(live)}
            onAssign={live ? () => toggleQueue(selectedView.id) : undefined}
            onOpen={selectedView.observationId ? () => drawer.open(selectedView.observationId!) : undefined}
          />
        ) : (
          <Card className="@[72rem]:col-span-5 flex flex-col justify-center gap-gutter-sm">
            <Icon name="scatter_plot" className="text-display-lg text-on-surface-variant" />
            <h2 className="font-headline text-headline-md text-on-surface">No recurring cluster yet</h2>
            <p className="font-body text-body-sm text-on-surface-variant">
              {formatCount(live?.outliers.length ?? 0)} unfamiliar observation{live?.outliers.length === 1 ? " is" : "s are"} not yet similar enough to form a cluster. A cluster needs at least three
              novel candidates with close embeddings; recompute after more uploads.
            </p>
          </Card>
        )}
      </section>

      <Card as="section" className="flex flex-col gap-gutter-md">
        <header className="flex items-center justify-between gap-gutter-md">
          <h2 className="font-headline text-headline-md text-on-surface">Scientific Investigation Queue</h2>
          <span className="font-mono text-mono-sm text-on-surface-variant">
            {formatCount(cards.length)} active cluster{cards.length === 1 ? "" : "s"}
          </span>
        </header>
        {discovery.status === "loading" ? (
          <div className="grid grid-cols-1 @[40rem]:grid-cols-2 @[72rem]:grid-cols-4 gap-gutter-lg">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-36" />
            ))}
          </div>
        ) : cards.length === 0 ? (
          <p className="font-body text-body-md text-on-surface-variant">No clusters to investigate. Unclustered outliers stay on the map until similar observations recur.</p>
        ) : (
          <div className="grid grid-cols-1 @[40rem]:grid-cols-2 @[72rem]:grid-cols-4 gap-gutter-lg items-stretch">
            {cards.map((item) => (
              <QueueCard
                key={item.id}
                item={item}
                selected={item.id === active?.cluster_id}
                assigned={Boolean(live) && queue.includes(item.id)}
                onReview={live ? () => review(item.id) : undefined}
              />
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
