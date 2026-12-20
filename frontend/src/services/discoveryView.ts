import type { Tone } from "../lib/analysis";
import { formatAgo, formatCount, formatScore, shortId } from "../lib/format";
import type { Cluster, ObservationDetail } from "../types/api";
import type { ClusterSummary, DiscoveryResult, SelectedClusterView } from "../types/discovery";
import { inferenceSourceInfo } from "./analysisRuns";
import { api, ApiError, resolveMediaUrl } from "./api";

export async function loadDiscovery(): Promise<DiscoveryResult> {
  try {
    const { clusters, outliers } = await api.clusters();
    if (clusters.length + outliers.length > 0) {
      return { mode: "live", clusters, outliers, source: inferenceSourceInfo([...clusters, ...outliers].map((item) => item.inference_source)) };
    }
  } catch (error) {
    const reason = error instanceof ApiError ? error.message : "The API is unavailable.";
    return { mode: "demo", apiOnline: false, source: { mode: "demo", label: "Demo Data · Illustrative", detail: `${reason} Showing illustrative demo data.` } };
  }
  const waiting = await api.dashboard().then((dashboard) => dashboard.novel_observations, () => 0);
  const detail = waiting
    ? `${formatCount(waiting)} novel-candidate observation${waiting === 1 ? " is" : "s are"} not clustered yet. Choose Recompute Novelty Clusters.`
    : "No novel-candidate observations yet. Clusters appear once unfamiliar uploads are recomputed.";
  return { mode: "demo", apiOnline: true, source: { mode: "demo", label: "Demo Data · Illustrative", detail } };
}

export const clusterTone = (cluster: Pick<Cluster, "modality">): Tone => (cluster.modality === "audio" ? "novel" : "warning");
const clusterKind = (cluster: Cluster) => (cluster.modality === "audio" ? "Unknown Acoustic Cluster" : "Unknown Visual Cluster");

function dateSpan(cluster: Cluster): string {
  const days = Object.keys(cluster.observations_by_date).length;
  return days ? `${days} day${days === 1 ? "" : "s"}` : `${cluster.sites} site${cluster.sites === 1 ? "" : "s"}`;
}

export function byPriority(clusters: Cluster[]): Cluster[] {
  return [...clusters].sort((a, b) => b.priority_score - a.priority_score || b.average_novelty - a.average_novelty);
}

export function clusterSummary(cluster: Cluster): ClusterSummary {
  const latest = cluster.members.map((member) => member.timestamp).filter(Boolean).sort().at(-1);
  const where = cluster.sites ? `${cluster.sites} site${cluster.sites === 1 ? "" : "s"}` : "unknown sites";
  return {
    id: cluster.cluster_id,
    label: shortId(cluster.cluster_id),
    kind: clusterKind(cluster),
    novelty: cluster.average_novelty,
    tone: clusterTone(cluster),
    description: `${cluster.member_count} similar ${cluster.modality === "audio" ? "recordings" : "frames"} across ${where} · ${cluster.priority} priority${latest ? ` · last seen ${formatAgo(latest)}` : ""}.`,
    highlight: cluster.priority === "high",
  };
}

export function selectedCluster(cluster: Cluster, detail: ObservationDetail | null): SelectedClusterView {
  const analysis = detail?.analysis;
  const view = analysis?.modalities[cluster.modality];
  const label = shortId(cluster.cluster_id);
  const image =
    cluster.modality === "audio"
      ? resolveMediaUrl(view?.assets.spectrogram ?? view?.spectrogram_url)
      : resolveMediaUrl(view?.assets.annotated_image ?? view?.assets.thumbnail ?? detail?.media.image ?? view?.media_url);
  const nearest = analysis?.candidates[0];
  const distance = analysis?.scores.prototype_distance ?? view?.prototype_distance;
  const reason = analysis?.investigation.reason ?? "Recurring unfamiliar embeddings that no catalogue reference explains.";
  return {
    id: cluster.cluster_id,
    label: `${cluster.modality === "audio" ? "Acoustic" : "Visual"} Cluster ${label}`,
    novelty: cluster.average_novelty,
    tone: clusterTone(cluster),
    image,
    imageAlt: `${cluster.modality === "audio" ? "Spectrogram" : "Frame"} from cluster ${label}`,
    nearestTaxon: nearest ? `${nearest.species_name}${distance != null ? ` (${formatScore(distance)} dist)` : ""}` : "No catalogue reference",
    detections: `${cluster.member_count} ${cluster.modality === "audio" ? "recordings" : "frames"} · ${dateSpan(cluster)}`,
    uncertainty: `Uncertainty Analysis: ${reason} Recurrence ${formatScore(cluster.recurrence)} across ${cluster.event_count} independent event${cluster.event_count === 1 ? "" : "s"}; investigation priority ${cluster.priority} (${Math.round(cluster.priority_score)}/100).`,
    observationId: cluster.members[0]?.observation_id,
  };
}
