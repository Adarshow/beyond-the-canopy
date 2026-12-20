import type { BadgeVariant } from "../components/ui/Badge";
import type { WaveBand } from "../components/analysis/Waveform";
import type { Tone } from "../lib/analysis";
import type { AudioEvent } from "./api";

export interface InsightMetric {
  label: string;
  icon: string;
  iconTone: Tone | "default";
  value: string;
  valueTone: Tone | "default";
  caption: string;
  highlight?: boolean;
}

export interface WaveLine {
  path: string;
  color: string;
  width: number;
  dashed?: boolean;
  opacity?: number;
}

export interface SignalCardView {
  id: string;
  observationId?: string;
  badge: { label: string; variant: BadgeVariant };
  scoreLabel: string;
  tone: Tone | "default";
  wave: WaveLine;
  title: string;
  body: string;
  bodyTone?: Tone;
  range: string;
  footer: string;
  footerTone?: Tone;
}

export interface TrackView {
  id: string;
  label: string;
  dot: string;
  detail: string;
  detailTone: Tone;
  wave?: WaveLine;
  segments?: { start: number; end: number; color: string }[];
}

export interface AcousticView {
  observationId?: string;
  fileName: string;
  statusLabel: string;
  stats: { label: string; value: string }[];
  metrics: InsightMetric[];
  duration: number;
  peaks?: number[];
  bands: WaveBand[];
  initialProgress: number | null;
  audioSrc?: string;
  spectrogram: { kind: "demo" } | { kind: "live"; src?: string; events: AudioEvent[] };
  spectrogramSubtitle: string;
  novelFilterLabel: string;
  signalsSubtitle: string;
  signalsSummary: string;
  signals: SignalCardView[];
  tracksSubtitle: string;
  tracksBadge: string;
  tracks: TrackView[];
  explain: {
    subtitle: string;
    scoreLabel: string;
    tone: Tone;
    items: { label: string; value: string; mono?: boolean; tone?: Tone }[];
    pair: { label: string; value: string; mono?: boolean; tone?: Tone }[];
    uncertaintyTitle: string;
    uncertainty: string;
  };
}
