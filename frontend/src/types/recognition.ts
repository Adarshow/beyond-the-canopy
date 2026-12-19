import type { BadgeVariant } from "../components/ui/Badge";
import type { Tone } from "../lib/analysis";

export interface SpecimenView {
  kind: "image" | "audio";
  src?: string;
  audioSrc?: string;
  alt: string;
  fileName: string;
  meta: string;
}

export interface SimilarSpecies {
  id: string;
  name: string;
  scientific: string;
  scoreLabel: string;
  description: string;
  image?: string;
  top: boolean;
}

export interface RecognitionView {
  observationId?: string;
  specimen: SpecimenView;
  badges: { label: string; variant: BadgeVariant }[];
  name: string;
  subtitle: string;
  scoreKind: string;
  scoreLabel: string;
  tone: Tone;
  gridTitle: string;
  grid: { label: string; value: string; tone?: Tone }[];
  noteTitle: string;
  note: string;
  warnings: string[];
  similarSubtitle: string;
  similar: SimilarSpecies[];
}

export interface HistoryRow {
  id: string;
  observationId?: string;
  specimenId: string;
  modality: string;
  predicted: string;
  tone: Tone;
  confidence: string;
  status: { label: string; variant: BadgeVariant };
  time: string;
}
