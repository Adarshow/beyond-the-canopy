import { lazy, Suspense, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BiodiversityMap, type MapLayer } from "../components/charts/BiodiversityMap";
import { ActivityItem } from "../components/observations/ActivityItem";
import { InvestigationItem } from "../components/observations/InvestigationItem";
import { ObservationCard } from "../components/observations/ObservationCard";
import { Button } from "../components/ui/Button";
import { Card, CardHeader } from "../components/ui/Card";
import { DistributionBar } from "../components/ui/DistributionBar";
import { Icon } from "../components/ui/Icon";
import { MetricCard } from "../components/ui/MetricCard";
import { PageHeader } from "../components/ui/PageHeader";
import { SegmentedControl } from "../components/ui/SegmentedControl";
import { Skeleton } from "../components/ui/Skeleton";
import { SourceStatus } from "../components/ui/SourceStatus";
import { useAsync } from "../hooks/useAsync";
import { useObservationDrawer } from "../hooks/useObservationDrawer";
import { sourceRoute } from "../lib/status";
import { clearApiCache } from "../services/api";
import { loadOverview } from "../services/overviewData";
import type { Investigation } from "../types/overview";

const ObservationTrendChart = lazy(async () => ({
  default: (await import("../components/charts/ObservationTrendChart")).ObservationTrendChart,
}));

const layerOptions: { value: MapLayer; label: string }[] = [
  { value: "all", label: "All Layers" },
  { value: "known", label: "Known Species" },
  { value: "novel", label: "Unusual Clusters" },
];

const reviewRoute: Record<Investigation["reason"], string> = {
  novel: "/unknown-species-discovery",
  low_confidence: "/camera-trap-analysis",
  conflict: "/multimodal-intelligence",
  ecology: "/ecological-intelligence",
};

const title = "Biodiversity Intelligence";
const description = "Monitor wildlife activity, discover unfamiliar biological patterns and explore ecological insights.";

function OverviewSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading overview" className="flex flex-col gap-gutter-xl">
      <section className="grid grid-cols-1 @[28rem]:grid-cols-2 @[56rem]:grid-cols-5 gap-gutter-lg">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} className="h-36" />
        ))}
      </section>
      <section className="grid grid-cols-1 @[72rem]:grid-cols-12 gap-gutter-xl">
        <Skeleton className="@[72rem]:col-span-8 h-[480px]" />
        <Skeleton className="@[72rem]:col-span-4 h-[480px]" />
      </section>
    </div>
  );
}

export function OverviewPage() {
  const navigate = useNavigate();
  const [layer, setLayer] = useState<MapLayer>("all");
  const overview = useAsync(loadOverview);
  const drawer = useObservationDrawer();

  const refresh = () => {
    clearApiCache();
    overview.reload();
  };

  if (overview.status !== "ready") {
    return (
      <>
        <PageHeader title={title} description={description} badge={null} />
        {overview.status === "loading" ? (
          <OverviewSkeleton />
        ) : (
          <Card className="flex flex-col items-start gap-gutter-md">
            <p className="font-body text-body-md text-on-surface">The overview could not be built: {overview.error.message}</p>
            <Button icon="refresh" onClick={refresh}>
              Retry
            </Button>
          </Card>
        )}
      </>
    );
  }

  const { data, source } = overview.value;
  const peak = data.trend.reduce((best, point) => (point.count > best.count ? point : best), data.trend[0] ?? { label: "", count: 0 });

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        badge={<SourceStatus source={source} onRefresh={refresh} />}
        actions={
          <>
            <span className="text-on-surface-variant">
              {data.periodLabel}
            </span>
            <Button icon="summarize" onClick={() => navigate("/reports-insights")}>
              Generate Report
            </Button>
            <Button variant="primary" icon="upload" onClick={() => navigate("/species-recognition")}>
              Upload Observation
            </Button>
          </>
        }
      />

      <section className="canopy-hero">
        <h2>A clearer picture<br />of life in the wild.</h2>
        <p>Bring field observations together. Follow the evidence from the first signal to your next discovery.</p>
        <Link to="/species-recognition">Analyze an observation <Icon name="arrow_forward" /></Link>
      </section>
      <Card className="grid @[28rem]:grid-cols-2 gap-gutter-lg">
        <Link to="/ghost-population" className="group flex items-start gap-gutter-md min-w-0">
          <Icon name="radar" className="text-primary text-headline-md mt-0.5" />
          <div><h2 className="font-headline text-headline-md group-hover:text-primary">Ghost Population</h2>
            <p className="text-body-sm text-on-surface-variant">Compare raw detections with modeled occupancy and inspect the field verification plan.</p></div>
        </Link>
        <Link to="/reports-insights" className="group flex items-start gap-gutter-md min-w-0">
          <Icon name="fact_check" className="text-primary text-headline-md mt-0.5" />
          <div><h2 className="font-headline text-headline-md group-hover:text-primary">Model validation</h2>
            <p className="text-body-sm text-on-surface-variant">Review the offline media rehearsal and any held-out recognition results.</p></div>
        </Link>
      </Card>

      <section aria-label="Key Performance Metrics" className="grid grid-cols-1 @[28rem]:grid-cols-2 @[56rem]:grid-cols-5 gap-gutter-lg items-stretch">
        {data.metrics.map((metric) => (
          <MetricCard key={metric.label} {...metric} />
        ))}
      </section>

      <section className="grid grid-cols-1 @[72rem]:grid-cols-12 gap-gutter-xl items-stretch">
        <Card className="@[72rem]:col-span-8 flex flex-col gap-gutter-md">
          <CardHeader
            title="Geographic Biodiversity Overview"
            subtitle={data.map.subtitle}
            aside={<SegmentedControl label="Map layers" options={layerOptions} value={layer} onChange={setLayer} />}
          />
          <BiodiversityMap markers={data.map.markers} layer={layer} callout={data.map.callout} />
        </Card>

        <Card as="aside" tone="warning" className="@[72rem]:col-span-4 flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-md">
            <CardHeader
              title="Requires Scientific Investigation"
              icon={<Icon name="biotech" className="text-headline-md text-warning" />}
              subtitle="Potential novelty flags indicate unmapped patterns for review, not confirmed new species discoveries."
            />
            <div className="flex flex-col gap-gutter-md">
              {data.investigations.length === 0 ? (
                <p className="font-body text-body-sm text-on-surface-variant">No observations currently require investigation.</p>
              ) : (
                data.investigations.map((item) => (
                  <InvestigationItem key={item.id} item={item} onReview={(i) => (i.observationId ? drawer.open(i.observationId) : navigate(reviewRoute[i.reason]))} />
                ))
              )}
            </div>
          </div>
        </Card>
      </section>

      <section className="grid grid-cols-1 @[72rem]:grid-cols-12 gap-gutter-xl items-stretch">
        <Card className="@[72rem]:col-span-8 flex flex-col gap-gutter-lg">
          <CardHeader
            title="Species Detection Activity"
            subtitle="Daily observation volume over the last 7 days and taxonomic classification breakdown"
            aside={
              peak.count > 0 && (
                <span className="font-mono text-mono-sm text-primary tabular-nums">
                  Peak: {peak.count.toLocaleString()} on {peak.label}
                </span>
              )
            }
          />
          <div className="grid grid-cols-1 @[40rem]:grid-cols-12 gap-gutter-xl items-center">
            <div className="@[40rem]:col-span-7 flex flex-col gap-gutter-sm">
              <span className="font-label text-label-sm text-on-surface-variant">7-Day Wildlife Observations</span>
              <div className="bg-surface-container-low border border-outline rounded p-gutter-md">
                {data.trend.length > 0 ? (
                  <Suspense fallback={<Skeleton className="h-full" />}>
                    <ObservationTrendChart data={data.trend} label="Line chart of wildlife observations over the last 7 days" />
                  </Suspense>
                ) : (
                  <p className="h-44 flex items-center justify-center font-body text-body-sm text-on-surface-variant">No timestamped observations yet.</p>
                )}
              </div>
            </div>
            <div className="@[40rem]:col-span-5 flex flex-col gap-gutter-md">
              <span className="font-label text-label-sm text-on-surface-variant">Observation Distribution ({data.distribution.total.toLocaleString()})</span>
              <div className="flex flex-col gap-gutter-md bg-surface-container-low border border-outline rounded p-gutter-md">
                {data.distribution.slices.map((slice) => (
                  <DistributionBar key={slice.label} {...slice} minVisiblePercent={3} />
                ))}
              </div>
            </div>
          </div>
        </Card>

        <Card className="@[72rem]:col-span-4 flex flex-col justify-between gap-gutter-md">
          <header className="flex items-center justify-between gap-gutter-sm">
            <h2 className="font-headline text-headline-md text-on-surface">AI System Activity</h2>
            <span className="font-mono text-mono-sm text-primary">{data.activitySummary}</span>
          </header>
          <div className="flex flex-col gap-gutter-md">
            {data.activity.map((event, index) => (
              <ActivityItem key={event.id} event={event} last={index === data.activity.length - 1} />
            ))}
          </div>
        </Card>
      </section>

      <section className="flex flex-col gap-gutter-md">
        <header className="flex flex-wrap items-center justify-between gap-gutter-md">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">Recent Wildlife Observations</h2>
            <p className="font-body text-body-sm text-on-surface-variant">Recent recordings and camera-trap observations</p>
          </div>
          <Link to="/data-explorer" className="inline-flex items-center gap-gutter-xs text-label-md font-label text-primary hover:underline">
            <span>Explore All Observations</span>
            <Icon name="arrow_forward" className="text-headline-sm" />
          </Link>
        </header>
        <div className="grid grid-cols-1 @[28rem]:grid-cols-2 @[72rem]:grid-cols-4 gap-gutter-lg items-stretch">
          {data.recentObservations.map((observation) => (
            <ObservationCard
              key={observation.id}
              observation={observation}
              onView={(o) => (source.mode === "live" ? drawer.open(o.id) : navigate(sourceRoute[o.source]))}
            />
          ))}
        </div>
      </section>
    </>
  );
}
