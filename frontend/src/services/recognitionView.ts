import type { ReviewDecision } from "../hooks/useReviewState";
import { analysisWarnings, describeAnalysis, inferenceBadge, type Tone } from "../lib/analysis";
import { formatClock, formatRatio, formatScore, shortId } from "../lib/format";
import type { AnalysisResponse, Observation } from "../types/api";
import type { HistoryRow, RecognitionView } from "../types/recognition";
import type { AnalysedObservation } from "./analysisRuns";
import { resolveMediaUrl } from "./api";

export interface LocalMedia {
  url: string;
  fileName: string;
}

export const modalityLabel: Record<Observation["modality"], string> = { image: "Camera Trap", audio: "Bioacoustic", multimodal: "Multimodal" };

function specimenMeta(observation: Observation): string {
  const place = observation.site_id ?? "Unassigned site";
  return observation.elevation != null ? `${place} · ${Math.round(observation.elevation).toLocaleString()}m` : `${place} · ${modalityLabel[observation.modality]}`;
}

export function recognitionFromAnalysis(observation: Observation, analysis: AnalysisResponse, local?: LocalMedia): RecognitionView {
  const headline = describeAnalysis(analysis);
  const isImage = Boolean(analysis.modalities.image?.available ?? observation.media.image);
  const audio = analysis.modalities.audio;
  const emphasis = (key: "known" | "novel"): Tone | undefined =>
    (key === "known" && analysis.status === "known") || (key === "novel" && analysis.status === "novel_candidate") ? headline.tone : undefined;
  const top = analysis.candidates[0];

  return {
    observationId: observation.id,
    specimen: isImage
      ? {
          kind: "image",
          src: local?.url ?? resolveMediaUrl(observation.media.image ?? analysis.modalities.image?.media_url),
          alt: `Uploaded specimen ${local?.fileName ?? shortId(observation.id)}`,
          fileName: local?.fileName ?? shortId(observation.id),
          meta: specimenMeta(observation),
        }
      : {
          kind: "audio",
          src: resolveMediaUrl(audio?.assets.spectrogram ?? audio?.spectrogram_url),
          audioSrc: local?.url ?? resolveMediaUrl(observation.media.audio ?? audio?.media_url),
          alt: `Spectrogram of ${local?.fileName ?? shortId(observation.id)}`,
          fileName: local?.fileName ?? shortId(observation.id),
          meta: specimenMeta(observation),
        },
    badges: [headline.badge, inferenceBadge[analysis.inference_source]],
    name: headline.name,
    subtitle: headline.subtitle,
    scoreKind: headline.scoreKind,
    scoreLabel: headline.scoreLabel,
    tone: headline.tone,
    gridTitle: "Model Evidence Scores",
    grid: [
      { label: "Known Match", value: formatScore(analysis.scores.known_match), tone: emphasis("known") },
      { label: "Novelty", value: formatScore(analysis.scores.novelty), tone: emphasis("novel") },
      { label: "Biological", value: formatScore(analysis.scores.biological) },
      { label: "Noise", value: formatScore(analysis.scores.noise) },
      { label: "Quality", value: formatScore(analysis.scores.quality) },
    ],
    noteTitle: "Model Explanation",
    note: analysis.explanations.join(" "),
    warnings: analysisWarnings(analysis),
    similarSubtitle: `Top candidate taxa ranked by ${isImage ? "visual" : "acoustic"} embedding similarity`,
    similar: analysis.candidates.slice(0, 3).map((candidate, index) => ({
      id: candidate.species_id,
      name: candidate.species_name,
      scientific: candidate.scientific_name ?? candidate.species_id,
      scoreLabel: `${formatRatio(candidate.score)} match`,
      description: index === 0 ? "Top-ranked candidate for this specimen." : `${formatRatio(top.score - candidate.score)} below the top candidate.`,
      top: index === 0,
    })),
  };
}

const defaultStatus: Record<AnalysisResponse["status"], HistoryRow["status"]> = {
  known: { label: "Pending Sign-off", variant: "known" },
  novel_candidate: { label: "Requires Review", variant: "warning" },
  ambiguous: { label: "Requires Review", variant: "warning" },
  noise: { label: "Filtered Noise", variant: "neutral" },
};

const decisionStatus: Record<ReviewDecision, HistoryRow["status"]> = {
  verified: { label: "Verified", variant: "known" },
  flagged: { label: "Flagged", variant: "warning" },
  count_confirmed: { label: "Count Confirmed", variant: "known" },
  split: { label: "Split for Review", variant: "warning" },
};

export function historyRow({ observation, analysis }: AnalysedObservation, decision?: ReviewDecision): HistoryRow {
  const headline = analysis ? describeAnalysis(analysis) : null;
  return {
    id: observation.id,
    observationId: observation.id,
    specimenId: shortId(observation.id),
    modality: modalityLabel[observation.modality],
    predicted: headline?.name ?? observation.species_label ?? "Not analysed",
    tone: headline?.tone ?? "muted",
    confidence: headline?.scoreLabel ?? "—",
    status: decision ? decisionStatus[decision] : analysis ? defaultStatus[analysis.status] : { label: "Pending Analysis", variant: "outline" },
    time: formatClock(observation.created_at),
  };
}
