import type { BadgeVariant } from "../components/ui/Badge";
import type { AnalysisResponse, InferenceSource, Modality } from "../types/api";
import { formatRatio, shortId } from "./format";

export type Tone = "primary" | "novel" | "warning" | "muted";

export const toneText: Record<Tone, string> = {
  primary: "text-primary",
  novel: "text-lime-highlight",
  warning: "text-warning",
  muted: "text-on-surface-variant",
};

export const toneBorder: Record<Tone, string> = {
  primary: "border-primary/40",
  novel: "border-lime-highlight/35",
  warning: "border-warning/35",
  muted: "border-outline",
};

export interface AnalysisHeadline {
  name: string;
  subtitle: string;
  score: number;
  scoreKind: string;
  scoreLabel: string;
  tone: Tone;
  badge: { label: string; variant: BadgeVariant };
}

export function describeAnalysis(analysis: AnalysisResponse): AnalysisHeadline {
  const top = analysis.species ?? analysis.candidates[0] ?? null;
  const scored = (score: number, kind: string) => ({ score, scoreKind: kind, scoreLabel: formatRatio(score) });
  switch (analysis.status) {
    case "known":
      return {
        name: top?.species_name ?? "Known Species",
        subtitle: top?.scientific_name ?? top?.species_id ?? "Catalogue match",
        ...scored(top?.score ?? analysis.scores.known_match, "Model Confidence"),
        tone: "primary",
        badge: { label: "Known Species", variant: "known" },
      };
    case "novel_candidate":
      return {
        name: analysis.cluster_id ? `Unfamiliar Pattern ${shortId(analysis.cluster_id)}` : "Unfamiliar Pattern",
        subtitle: top ? `Closest reference: ${top.species_name} (${formatRatio(top.score)})` : "No close catalogue reference",
        ...scored(analysis.scores.novelty, "Novelty Score"),
        tone: "novel",
        badge: { label: "Potential Novel Observation", variant: "novel" },
      };
    case "noise":
      return {
        name: "Environmental Noise",
        subtitle: "No supported biological signal",
        ...scored(analysis.scores.noise, "Noise Score"),
        tone: "muted",
        badge: { label: "Environmental Noise", variant: "neutral" },
      };
    default:
      return {
        name: top ? `Possible ${top.species_name}` : "Unresolved Identification",
        subtitle: top?.scientific_name ?? "Evidence is insufficient for a confident label",
        ...scored(analysis.scores.known_match, "Known Match"),
        tone: "warning",
        badge: { label: "Low Confidence", variant: "warning" },
      };
  }
}

export const inferenceBadge: Record<InferenceSource, { label: string; variant: BadgeVariant }> = {
  real: { label: "Real Inference", variant: "outline" },
  mock: { label: "Mock Inference", variant: "warning" },
  mixed: { label: "Mixed Inference", variant: "warning" },
  unavailable: { label: "Inference Unavailable", variant: "error" },
};

export function analysisWarnings(analysis: AnalysisResponse): string[] {
  const all = (["image", "audio"] as Modality[]).flatMap((key) => analysis.modalities[key]?.warnings ?? []);
  return [...new Set(all)];
}
