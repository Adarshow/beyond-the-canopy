import type { BadgeVariant } from "../components/ui/Badge";
import type { InvestigationReason, ObservationStatus, Priority, SourceKind } from "../types/overview";

export const statusBadge: Record<ObservationStatus, { label: string; variant: BadgeVariant }> = {
  known: { label: "Known Species", variant: "known" },
  novel_candidate: { label: "Potential Novel Observation", variant: "novel" },
  ambiguous: { label: "Low Confidence", variant: "warning" },
  noise: { label: "Environmental Noise", variant: "neutral" },
  pending: { label: "Pending Analysis", variant: "outline" },
};

export const priorityBadge: Record<Priority, { label: string; variant: BadgeVariant }> = {
  high: { label: "High Priority", variant: "warning" },
  medium: { label: "Medium Priority", variant: "neutral" },
  low: { label: "Low Priority", variant: "outline" },
  review: { label: "Needs Review", variant: "neutral" },
};

export const reasonText: Record<InvestigationReason, string> = {
  novel: "text-lime-highlight",
  low_confidence: "text-warning",
  conflict: "text-error",
  ecology: "text-warning",
};

export const statusText: Record<ObservationStatus, string> = {
  known: "text-primary",
  novel_candidate: "text-lime-highlight",
  ambiguous: "text-warning",
  noise: "text-on-surface-variant",
  pending: "text-on-surface-variant",
};

export const sourceRoute: Record<SourceKind, string> = {
  camera: "/camera-trap-analysis",
  acoustic: "/acoustic-intelligence",
  multimodal: "/multimodal-intelligence",
};

export function formatPercent(value: number, digits = 1): string {
  return `${value.toFixed(digits)}%`;
}
