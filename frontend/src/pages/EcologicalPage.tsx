import { HabitatElevationMap } from "../components/charts/HabitatElevationMap";
import { Button } from "../components/ui/Button";
import { Card, CardHeader } from "../components/ui/Card";
import { DistributionBar } from "../components/ui/DistributionBar";
import { PageHeader } from "../components/ui/PageHeader";
import { Skeleton } from "../components/ui/Skeleton";
import { SourceStatus } from "../components/ui/SourceStatus";
import { StatTile } from "../components/ui/StatTile";
import { useAsync } from "../hooks/useAsync";
import { useObservationDrawer } from "../hooks/useObservationDrawer";
import { matchesQuery, useSearchQuery } from "../hooks/useSearchQuery";
import { downloadCsv } from "../lib/csv";
import { formatCount } from "../lib/format";
import { clearApiCache } from "../services/api";
import { loadEcology } from "../services/ecologyData";

const title = "Ecological Intelligence";
const description = "Model habitat distributions, species occurrence correlations with rainfall and elevation, and detect ecological shifts across biomes.";

function EcologySkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading ecological intelligence" className="flex flex-col gap-gutter-xl">
      <section className="grid grid-cols-1 @[72rem]:grid-cols-12 gap-gutter-xl">
        <Skeleton className="@[72rem]:col-span-7 h-[360px]" />
        <Skeleton className="@[72rem]:col-span-5 h-[360px]" />
      </section>
      <section className="grid grid-cols-1 @[72rem]:grid-cols-12 gap-gutter-xl">
        <Skeleton className="@[72rem]:col-span-7 h-56" />
        <Skeleton className="@[72rem]:col-span-5 h-56" />
      </section>
    </div>
  );
}

export function EcologicalPage() {
  const ecology = useAsync(loadEcology);
  const drawer = useObservationDrawer();
  const query = useSearchQuery();

  const refresh = () => {
    clearApiCache();
    ecology.reload();
  };

  if (ecology.status !== "ready") {
    return (
      <>
        <PageHeader title={title} description={description} badge={null} />
        {ecology.status === "loading" ? (
          <EcologySkeleton />
        ) : (
          <Card className="flex flex-col items-start gap-gutter-md">
            <p className="font-body text-body-md text-on-surface">Ecological intelligence could not be built: {ecology.error.message}</p>
            <Button icon="refresh" onClick={refresh}>
              Retry
            </Button>
          </Card>
        )}
      </>
    );
  }

  const { data, source } = ecology.value;
  const habitats = data.habitats.filter((slice) => matchesQuery(query, slice.label));
  const anomalies = data.anomalies.filter((item) => matchesQuery(query, item.title, item.description));
  const hours = data.hours.filter((bucket) => matchesQuery(query, bucket.label));
  const maxHour = Math.max(...data.hours.map((bucket) => bucket.count), 1);

  const exportBrief = () => {
    downloadCsv(
      "ecological-brief.csv",
      ["section", "label", "value"],
      [
        ...data.habitats.map((slice) => ["habitat", slice.label, slice.valueLabel]),
        ...data.correlations.map((tile) => ["correlation", tile.label, tile.value]),
        ...data.hours.map((bucket) => ["hour_utc", bucket.label, String(bucket.count)]),
        ...data.anomalies.map((item) => ["anomaly", item.title, item.description]),
        ...data.species.map((item) => ["species", item.name, String(item.count)]),
      ],
    );
  };

  return (
    <>
      <PageHeader
        title={title}
        description={description}
        badge={<SourceStatus source={source} onRefresh={refresh} />}
        actions={
          <Button variant="primary" icon="summarize" onClick={exportBrief}>
            Export Ecological Brief
          </Button>
        }
      />

      <section className="grid grid-cols-1 @[72rem]:grid-cols-12 gap-gutter-xl items-stretch">
        <Card className="@[72rem]:col-span-7 flex flex-col gap-gutter-md">
          <CardHeader title={data.mapTitle} subtitle={data.mapSubtitle} aside={<span className="font-mono text-mono-sm text-primary">{data.biomeLabel}</span>} />
          <HabitatElevationMap data={data} />
        </Card>

        <Card className="@[72rem]:col-span-5 flex flex-col justify-between gap-gutter-md">
          <CardHeader title="Habitat Distribution" subtitle="Verified species occurrence share by biome" />
          <div className="flex flex-col gap-gutter-md bg-surface-container-low border border-outline rounded p-gutter-md">
            {habitats.length === 0 ? (
              <p className="font-body text-body-sm text-on-surface-variant">{query ? "No habitats match this search." : data.habitatEmpty}</p>
            ) : (
              habitats.map((slice) => <DistributionBar key={slice.label} {...slice} minVisiblePercent={3} />)
            )}
          </div>
        </Card>
      </section>

      <section className="grid grid-cols-1 @[72rem]:grid-cols-12 gap-gutter-xl items-stretch">
        <Card className="@[72rem]:col-span-7 flex flex-col gap-gutter-md">
          <CardHeader title="Environmental Correlations" aside={<span className="font-mono text-mono-sm text-primary">{data.correlationAside}</span>} />
          <div className="grid grid-cols-1 @[28rem]:grid-cols-3 gap-gutter-md">
            {data.correlations.map((tile) => (
              <div key={tile.label} className="bg-surface-container-low border border-outline-variant rounded p-gutter-md flex flex-col gap-gutter-xs">
                <span className="font-label text-label-sm text-on-surface-variant">{tile.label}</span>
                <span className={`font-mono text-headline-md tabular-nums ${tile.tone === "novel" ? "text-lime-highlight" : "text-on-surface"}`}>{tile.value}</span>
                <span className={`font-body text-body-sm ${tile.tone === "primary" ? "text-primary" : "text-on-surface-variant"}`}>{tile.caption}</span>
              </div>
            ))}
          </div>
          {hours.length > 0 && (
            <div className="flex flex-col gap-gutter-sm">
              <span className="font-label text-label-sm text-on-surface-variant">Hour-of-day activity (UTC)</span>
              <div className="flex items-end gap-gutter-sm h-24 bg-surface-container-low border border-outline rounded p-gutter-md">
                {hours.map((bucket) => (
                  <div key={bucket.hour} className="flex-1 flex flex-col items-center gap-gutter-xs min-w-0">
                    <div className="w-full bg-primary rounded-sm" style={{ height: `${Math.max(8, (bucket.count / maxHour) * 64)}px` }} title={`${bucket.label}: ${bucket.count}`} />
                    <span className="font-mono text-mono-sm text-on-surface-variant truncate">{String(bucket.hour).padStart(2, "0")}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {data.species.length > 0 && (
            <div className="flex flex-wrap gap-gutter-sm">
              {data.species.map((item) => (
                <StatTile key={item.id} label={item.name} value={formatCount(item.count)} />
              ))}
            </div>
          )}
        </Card>

        <Card tone="warning" className="@[72rem]:col-span-5 flex flex-col gap-gutter-md">
          <CardHeader
            title="Ecological Anomaly Detection"
            aside={<span className="font-label text-label-sm px-gutter-sm py-0.5 rounded-full bg-warning text-on-warning">{data.anomalyLabel}</span>}
          />
          <div className="flex flex-col gap-gutter-sm">
            {anomalies.length === 0 ? (
              <p className="font-body text-body-sm text-on-surface-variant">{query ? "No flagged shifts match this search." : data.anomalyEmpty}</p>
            ) : (
              anomalies.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => item.observationId && source.mode === "live" && drawer.open(item.observationId)}
                  className="text-left bg-surface-container-low border border-outline-variant rounded p-gutter-md hover:bg-surface-container-high transition-colors duration-state-change"
                >
                  <span className="font-label text-label-md text-on-surface">{item.title}</span>
                  <p className="font-body text-body-sm text-on-surface-variant">{item.description}</p>
                </button>
              ))
            )}
          </div>
        </Card>
      </section>
    </>
  );
}
