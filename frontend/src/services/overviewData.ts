import { formatAgo, formatCoordinates, formatCount, formatShortDate, formatSignedPercent, percentOf, shortId } from "../lib/format";
import { overviewMock } from "../mocks/overview";
import type { DashboardResponse, InferenceSource, InvestigationEntry, Observation, ObservationDetail } from "../types/api";
import type {
  ActivityEvent,
  DataSourceInfo,
  Investigation,
  MapCallout,
  MapMarker,
  ObservationStatus,
  ObservationSummary,
  OverviewData,
  SourceKind,
  TrendPoint,
} from "../types/overview";
import { api, ApiError, resolveMediaUrl } from "./api";

export interface OverviewResult {
  data: OverviewData;
  source: DataSourceInfo;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const sourceKind: Record<Observation["modality"], SourceKind> = { audio: "acoustic", image: "camera", multimodal: "multimodal" };
const sourceLabel: Record<SourceKind, string> = { acoustic: "Bioacoustic Array", camera: "Camera Trap", multimodal: "Multimodal" };
const modalityTitle: Record<Observation["modality"], string> = { audio: "Acoustic", image: "Camera", multimodal: "Multimodal" };

// Linear fit to the labelled hotspots on the Stitch map artwork (Kudremukh and Agastyamalai).
export function projectToMap(latitude: number, longitude: number): { x: number; y: number } | null {
  const x = 326 + (longitude - 75.2) * 61;
  const y = 378 - (latitude - 8.6) * 52.2;
  return x >= 0 && x <= 800 && y >= 0 && y <= 440 ? { x, y } : null;
}

function demo(detail: string): OverviewResult {
  return { data: overviewMock, source: { mode: "demo", label: "Demo Data · Illustrative", detail } };
}

function liveSource(sources: DashboardResponse["inference_sources"]): DataSourceInfo {
  const used = (Object.keys(sources) as InferenceSource[]).filter((key) => (sources[key] ?? 0) > 0);
  if (used.length === 1 && used[0] === "mock") {
    return { mode: "live", label: "Live API · Mock Inference", detail: "Analyses were produced by synthetic mock fixtures, not trained models." };
  }
  if (used.length === 1 && used[0] === "real") {
    return { mode: "live", label: "Live Data", detail: "All analyses come from the real inference pipelines." };
  }
  return { mode: "live", label: "Live Data · Mixed Inference", detail: `Inference sources: ${used.map((key) => `${key} ${sources[key]}`).join(", ") || "none yet"}.` };
}

function dateKey(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

function weeklyTrend(trends: Record<string, number>): { trend: TrendPoint[]; delta?: number; periodLabel: string } {
  const dates = Object.keys(trends).sort();
  if (dates.length === 0) return { trend: [], periodLabel: "No dated observations" };
  const latest = Date.parse(`${dates[dates.length - 1]}T00:00:00Z`);
  const sumWindow = (endOffset: number) =>
    Array.from({ length: 7 }, (_, i) => trends[dateKey(latest - (endOffset + i) * DAY_MS)] ?? 0).reduce((a, b) => a + b, 0);
  const trend = Array.from({ length: 7 }, (_, i) => {
    const key = dateKey(latest - (6 - i) * DAY_MS);
    return { label: formatShortDate(key), count: trends[key] ?? 0 };
  });
  const current = sumWindow(0);
  const prior = sumWindow(7);
  const periodLabel = `${trend[0].label} – ${trend[6].label}, ${new Date(latest).getUTCFullYear()}`;
  return { trend, delta: prior > 0 ? percentOf(current - prior, prior) : undefined, periodLabel };
}

function toInvestigation(entry: InvestigationEntry, byId: Map<string, Observation>): Investigation {
  const observation = entry.observation_id ? byId.get(entry.observation_id) : undefined;
  const reason = /conflict/i.test(entry.reason) ? "conflict" : entry.status === "ambiguous" ? "low_confidence" : "novel";
  const title = entry.observation_id
    ? `${observation ? modalityTitle[observation.modality] : "Observation"} Observation ${shortId(entry.observation_id)}`
    : `Recurring Cluster ${shortId(entry.cluster_id ?? "")}`;
  return {
    id: entry.observation_id ?? entry.cluster_id ?? title,
    title,
    priority: entry.priority,
    reason,
    scoreLabel: entry.priority === "review" ? "manual review" : `priority ${entry.score}`,
    sourceLabel: observation ? sourceLabel[sourceKind[observation.modality]] : "Similarity cluster",
    description: entry.reason,
    observationId: entry.observation_id ?? undefined,
  };
}

function toSummary(observation: Observation, detail?: ObservationDetail): ObservationSummary {
  const analysis = detail?.analysis ?? null;
  const status: ObservationStatus = analysis?.status ?? observation.analysis_status;
  const source = sourceKind[observation.modality];
  const name =
    analysis?.species?.species_name ??
    (status === "novel_candidate" ? `Unfamiliar Pattern${analysis?.cluster_id ? ` ${shortId(analysis.cluster_id)}` : ""}` : undefined) ??
    (status === "noise" ? "Environmental Noise" : undefined) ??
    (status === "ambiguous" && analysis?.candidates[0] ? `Possible ${analysis.candidates[0].species_name}` : undefined) ??
    observation.species_label ??
    `Observation ${shortId(observation.id)}`;
  const confidence =
    status === "known" && analysis?.species ? analysis.species.score * 100 : status === "novel_candidate" && analysis ? analysis.scores.novelty * 100 : null;
  const image = resolveMediaUrl(observation.media.image ?? analysis?.modalities.image?.media_url ?? analysis?.modalities.audio?.spectrogram_url);
  return {
    id: observation.id,
    name,
    status,
    confidence,
    source,
    sourceLabel: sourceLabel[source],
    ago: formatAgo(observation.timestamp ?? observation.created_at),
    sensorId: observation.site_id ?? shortId(observation.id),
    image,
    imageAlt: image ? `Media for observation ${shortId(observation.id)}` : `No preview available for observation ${shortId(observation.id)}`,
  };
}

function markerKind(status: Observation["analysis_status"]): MapMarker["kind"] | null {
  if (status === "known") return "known";
  if (status === "novel_candidate") return "novel";
  if (status === "ambiguous") return "conflict";
  return null;
}

export async function loadOverview(): Promise<OverviewResult> {
  let dashboard: DashboardResponse;
  let queue: InvestigationEntry[];
  let observations: Observation[];
  try {
    [dashboard, queue, observations] = await Promise.all([api.dashboard(), api.investigations(), api.observations()]);
  } catch (error) {
    return demo(error instanceof ApiError ? `${error.message} Showing illustrative demo data.` : "Showing illustrative demo data.");
  }
  if (dashboard.total_observations === 0) {
    return demo("The API is online but no observations have been imported yet. Showing illustrative demo data.");
  }

  const byId = new Map(observations.map((item) => [item.id, item]));
  const timeOf = (item: Observation) => Date.parse(item.timestamp ?? item.created_at) || 0;
  const recent = [...observations].sort((a, b) => timeOf(b) - timeOf(a)).slice(0, 4);
  const details = await Promise.allSettled(recent.map((item) => api.observation(item.id)));

  const { trend, delta, periodLabel } = weeklyTrend(dashboard.temporal_trends);
  const analysed = dashboard.analysed_observations;
  const investigations = queue.slice(0, 3).map((entry) => toInvestigation(entry, byId));

  const markers: MapMarker[] = [];
  let outside = 0;
  for (const location of dashboard.geographic_trends) {
    const kind = markerKind(byId.get(location.observation_id)?.analysis_status ?? "pending");
    const point = projectToMap(location.latitude, location.longitude);
    if (!point) outside += 1;
    else if (kind) markers.push({ id: location.observation_id, ...point, kind });
  }
  const sites = new Set(dashboard.geographic_trends.map((location) => location.site_id).filter(Boolean)).size;

  const flagged = queue.find((entry) => entry.status === "novel_candidate" && entry.observation_id && byId.get(entry.observation_id)?.latitude != null);
  const flaggedObservation = flagged?.observation_id ? byId.get(flagged.observation_id) : undefined;
  const callout: MapCallout | undefined =
    flaggedObservation?.latitude != null && flaggedObservation.longitude != null
      ? {
          title: `Active Anomaly · ${flaggedObservation.site_id ?? "Unnamed site"}`,
          coordinates: formatCoordinates(flaggedObservation.latitude, flaggedObservation.longitude),
          description: `${toInvestigation(flagged!, byId).title} flagged${flaggedObservation.elevation != null ? ` at ${formatCount(Math.round(flaggedObservation.elevation))}m elevation` : " for review"}`,
        }
      : undefined;

  const activity: ActivityEvent[] = [
    { id: "audio", title: "Acoustic recordings ingested", meta: `${formatCount(dashboard.modality_availability.audio)} recordings`, status: "completed" },
    { id: "image", title: "Camera-trap images ingested", meta: `${formatCount(dashboard.modality_availability.image)} frames`, status: "completed" },
    {
      id: "analysis",
      title: analysed < dashboard.total_observations ? "Inference in progress" : "Inference completed",
      meta: `${formatCount(analysed)} of ${formatCount(dashboard.total_observations)} observations analysed`,
      status: analysed < dashboard.total_observations ? "running" : "completed",
    },
    {
      id: "clusters",
      title: dashboard.unknown_clusters > 0 ? "Unknown pattern clusters detected" : "No unknown pattern clusters",
      meta: `${formatCount(dashboard.unknown_clusters)} clusters · ${formatCount(dashboard.novel_observations)} novel candidates`,
      status: dashboard.unknown_clusters > 0 ? "flagged" : "completed",
    },
  ];

  const data: OverviewData = {
    periodLabel,
    metrics: [
      {
        label: "Total Observations",
        value: formatCount(dashboard.total_observations),
        icon: "sensors",
        delta: delta !== undefined ? formatSignedPercent(delta) : formatCount(analysed),
        deltaTone: "primary",
        caption: delta !== undefined ? "vs prior 7d" : "analysed",
      },
      {
        label: "Known Species Identified",
        value: formatCount(dashboard.unique_identified_species),
        icon: "pets",
        delta: formatCount(dashboard.known_observations),
        deltaTone: "primary",
        caption: "known-species records",
      },
      {
        label: "Potential Novel Observations",
        value: formatCount(dashboard.novel_observations),
        icon: "auto_awesome",
        tone: "novel",
        delta: formatCount(dashboard.unknown_clusters),
        caption: "unmapped clusters",
      },
      {
        label: "Environmental Noise",
        value: formatCount(dashboard.noise_observations),
        icon: "air",
        delta: `${percentOf(dashboard.noise_observations, analysed).toFixed(1)}%`,
        caption: "of analysed",
      },
      {
        label: "Requires Investigation",
        value: formatCount(queue.length),
        icon: "science",
        tone: "warning",
        delta: `${formatCount(queue.filter((entry) => entry.priority === "high").length)} high`,
        caption: "pending review",
      },
    ],
    map: {
      subtitle: `Western Ghats Biosphere · ${formatCount(dashboard.geographic_trends.length)} geotagged observations · ${formatCount(sites)} sites${outside ? ` · ${formatCount(outside)} outside map extent` : ""}`,
      markers,
      callout,
    },
    investigations,
    trend,
    distribution: {
      total: analysed,
      slices: [
        { label: "Known Species", tone: "primary", count: dashboard.classifications.known },
        { label: "Ambiguous Observations", tone: "secondary", count: dashboard.classifications.ambiguous },
        { label: "Environmental Noise", tone: "muted", count: dashboard.classifications.noise },
        { label: "Potential Novel Observations", tone: "novel", count: dashboard.classifications.novel_candidate },
      ].map(({ label, tone, count }) => {
        const percent = percentOf(count, analysed);
        return {
          label,
          tone: tone as OverviewData["distribution"]["slices"][number]["tone"],
          percent,
          valueLabel: tone === "novel" ? `${percent.toFixed(percent < 1 ? 2 : 1)}% (${formatCount(count)})` : `${percent.toFixed(1)}%`,
        };
      }),
    },
    activity,
    activitySummary: `${formatCount(analysed)}/${formatCount(dashboard.total_observations)} analysed`,
    recentObservations: recent.map((item, index) => {
      const detail = details[index];
      return toSummary(item, detail.status === "fulfilled" ? detail.value : undefined);
    }),
  };

  return { data, source: liveSource(dashboard.inference_sources) };
}
