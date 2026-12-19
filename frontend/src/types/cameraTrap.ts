import type { BadgeVariant } from "../components/ui/Badge";
import type { Tone } from "../lib/analysis";

export interface DetectionBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  tone: Tone;
}

export interface FrameView {
  observationId?: string;
  subtitle: string;
  image?: string;
  alt: string;
  boxes: DetectionBox[];
  telemetry: { label: string; value: string; tone?: Tone }[];
  warnings: string[];
  animalCount: number;
}

export interface GalleryItem {
  id: string;
  observationId?: string;
  image?: string;
  alt: string;
  badge: { label: string; variant: BadgeVariant };
  scoreLabel: string;
  tone: Tone;
  title: string;
  meta: string;
}
