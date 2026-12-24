import { analysisWarnings, describeAnalysis, type Tone } from "../lib/analysis";
import { formatClock, formatRatio, formatScore, shortId } from "../lib/format";
import type { AnalysisResponse, ImageDetection, Observation } from "../types/api";
import type { DetectionBox, FrameView, GalleryItem } from "../types/cameraTrap";
import type { AnalysedObservation } from "./analysisRuns";
import { resolveMediaUrl } from "./api";

function supportedSpecies(detection: ImageDetection) {
  const [top, runnerUp] = detection.candidates ?? [];
  if (!top || (detection.quality_score ?? 0) < 0.4) return;
  if (top.score >= 0.72 && top.score - (runnerUp?.score ?? 0) >= 0.12) return top;
}

function boxTone(detection: ImageDetection, status: AnalysisResponse["status"]): Tone {
  if (detection.category !== "animal") return "warning";
  return status === "novel_candidate" ? "novel" : "primary";
}

function boxes(detections: ImageDetection[], status: AnalysisResponse["status"]): DetectionBox[] {
  const counts = new Map<string, number>();
  return detections.map((detection, index) => {
    const top = supportedSpecies(detection);
    const name = top?.species_name ?? detection.category.charAt(0).toUpperCase() + detection.category.slice(1);
    const nth = (counts.get(name) ?? 0) + 1;
    counts.set(name, nth);
    const score = top?.score ?? detection.score;
    const [x, y, width, height] = detection.bbox;
    return { id: `${index}`, x, y, width, height, label: `${name} #${nth} · ${formatRatio(score)}`, tone: boxTone(detection, status) };
  });
}

function qualityWord(quality: number | null | undefined): string {
  if (quality == null) return "Quality unknown";
  return quality >= 0.7 ? "Sharp" : quality >= 0.4 ? "Usable" : "Poor quality";
}

export function frameFromAnalysis(observation: Observation, analysis: AnalysisResponse, localImage?: string): FrameView {
  const view = analysis.modalities.image;
  const detections = view?.detections ?? [];
  const animals = detections.filter((item) => item.category === "animal").length;
  const detectorRan =
    detections.length > 0 || (view?.source === "real" && !(view.warnings ?? []).some((warning) => warning.includes("without the detector")));
  const headline = describeAnalysis(analysis);
  return {
    observationId: observation.id,
    subtitle: [
      `Frame ${shortId(observation.id)}`,
      `${headline.name} (${headline.scoreLabel})`,
      detectorRan ? `${animals} ${animals === 1 ? "individual" : "individuals"} detected` : "no detector boxes",
      formatClock(observation.created_at),
    ].join(" · "),
    image: localImage ?? resolveMediaUrl(observation.media.image ?? view?.media_url ?? view?.assets.thumbnail),
    alt: `Camera-trap frame ${shortId(observation.id)}`,
    boxes: boxes(detections, analysis.status),
    telemetry: [
      { label: "Frame Quality", value: formatScore(view?.quality ?? analysis.scores.quality), tone: "primary" },
      { label: "Biological Evidence", value: formatScore(view?.biological_score ?? analysis.scores.biological) },
      { label: "Non-target / Noise", value: formatScore(view?.noise_score ?? analysis.scores.noise) },
      { label: "Animals Detected", value: detectorRan ? String(animals) : "—", tone: "novel" },
    ],
    warnings: analysisWarnings(analysis),
    animalCount: animals,
  };
}

export function galleryFromAnalysis({ observation, analysis }: AnalysedObservation): GalleryItem {
  const view = analysis?.modalities.image;
  const headline = analysis ? describeAnalysis(analysis) : null;
  const animals = (view?.detections ?? []).filter((item) => item.category === "animal").length;
  return {
    id: observation.id,
    observationId: observation.id,
    image: resolveMediaUrl(view?.assets.thumbnail ?? observation.media.image ?? view?.media_url),
    alt: `Camera-trap frame ${shortId(observation.id)}`,
    badge: animals > 1 ? { label: `${animals} Individuals`, variant: "known" } : (headline?.badge ?? { label: "Pending Analysis", variant: "outline" }),
    scoreLabel: headline?.scoreLabel ?? "—",
    tone: headline?.tone ?? "muted",
    title: headline?.name ?? `Frame ${shortId(observation.id)}`,
    meta: `${observation.site_id ?? shortId(observation.id)} · ${qualityWord(view?.quality)}`,
  };
}
