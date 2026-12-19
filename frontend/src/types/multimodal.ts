import type { BadgeVariant } from "../components/ui/Badge";
import type { Tone } from "../lib/analysis";

export interface EvidenceColumn {
  confidence: string;
  image?: string;
  imageAlt: string;
  headline: string;
  description: string;
  footer: string;
}

export interface EcologyColumn {
  prior: string;
  tiles: { label: string; value: string; mono: boolean }[];
  description: string;
  footer: string;
}

export interface ConfidenceBar {
  label: string;
  value: number | null;
  tone: "primary" | "warning" | "error";
}

export interface MultimodalView {
  observationId?: string;
  caseLabel: string;
  status: { label: string; variant: BadgeVariant };
  audio: EvidenceColumn;
  visual: EvidenceColumn;
  ecology: EcologyColumn;
  fused: ConfidenceBar;
  bars: ConfidenceBar[];
  weights?: string;
  explain: {
    title: string;
    body: string;
    footer: string;
    footerTone: Tone;
    action: "split" | "verify";
    tone: "warning" | "default";
  };
}
