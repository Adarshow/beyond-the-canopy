import { analysisWarnings, describeAnalysis } from "../lib/analysis";
import type { AudioSummary } from "../lib/audio";
import { formatDuration, formatRatio, formatScore, shortId } from "../lib/format";
import type { AcousticView, SignalCardView, TrackView, WaveLine } from "../types/acoustic";
import type { AnalysisResponse, AudioEvent, Observation } from "../types/api";
import { resolveMediaUrl } from "./api";

export interface RecordingInfo {
  fileName?: string;
  audioSrc?: string;
  summary?: AudioSummary;
}

const color = { species: "#43B581", unfamiliar: "#A3E635", noise: "#A1AEA4" } as const;

/** A wavy line through the recording's real peaks for the [from, to] fraction, drawn into a width×40 box. */
function peaksLine(peaks: number[] | undefined, from: number, to: number, width: number, stroke: string): WaveLine {
  if (!peaks || peaks.length === 0) return { path: `M4 20 L ${width - 4} 20`, color: stroke, width: 1.5, dashed: true };
  const points = 24;
  const path = Array.from({ length: points }, (_, i) => {
    const fraction = from + ((to - from) * i) / (points - 1);
    const peak = peaks[Math.min(peaks.length - 1, Math.round(fraction * (peaks.length - 1)))] ?? 0;
    const x = 4 + ((width - 8) * i) / (points - 1);
    const y = 20 + (i % 2 === 0 ? -1 : 1) * Math.max(1, peak * 16);
    return `${i === 0 ? "M" : "L"} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(" ");
  return { path, color: stroke, width: 2 };
}

const range = (event: AudioEvent) => `${formatDuration(event.start, false)} – ${formatDuration(event.end, false)}`;

function signalCard(event: AudioEvent, index: number, duration: number, peaks: number[] | undefined, observationId: string): SignalCardView {
  const wave = peaksLine(peaks, event.start / duration, event.end / duration, 200, color[event.type]);
  const span = `Span ${formatDuration(event.end - event.start)}`;
  const base = { id: `${event.type}-${event.start}-${index}`, observationId, scoreLabel: formatRatio(event.score), range: range(event), footer: span, wave };
  if (event.type === "species") {
    return { ...base, badge: { label: "Known biological signal", variant: "known" }, tone: "primary", title: "Biological Signal", body: `Predicted species: ${event.label}` };
  }
  if (event.type === "unfamiliar") {
    return {
      ...base,
      badge: { label: "Unfamiliar pattern", variant: "novel" },
      tone: "novel",
      title: "Unfamiliar Acoustic Pattern",
      body: "Status: Requires verification",
      bodyTone: "warning",
      footerTone: "novel",
    };
  }
  return { ...base, badge: { label: "Non-biological noise", variant: "neutral" }, tone: "default", title: "Environmental Sound", body: event.label };
}

const trackMeta: Record<AudioEvent["type"], { label: string; dot: string; tone: TrackView["detailTone"] }> = {
  species: { label: "Biological signals", dot: "bg-primary", tone: "primary" },
  unfamiliar: { label: "Unfamiliar patterns", dot: "bg-lime-highlight", tone: "novel" },
  noise: { label: "Environmental noise", dot: "bg-on-surface-variant", tone: "muted" },
};

export function acousticFromAnalysis(observation: Observation, analysis: AnalysisResponse, recording: RecordingInfo): AcousticView {
  const view = analysis.modalities.audio;
  const events = view?.events ?? [];
  const summary = recording.summary;
  const duration = summary?.duration ?? Math.max(1, ...events.map((event) => event.end));
  const headline = describeAnalysis(analysis);
  const species = events.filter((event) => event.type === "species");
  const unfamiliar = events.filter((event) => event.type === "unfamiliar");
  const noise = events.filter((event) => event.type === "noise");
  const strongestNoise = [...noise].sort((a, b) => b.score - a.score)[0];
  const taxa = new Set(species.map((event) => event.species_id ?? event.label)).size;
  const quality = view?.quality ?? analysis.scores.quality;

  const seen = new Set<string>();
  const signals = [...events]
    .sort((a, b) => b.score - a.score)
    .filter((event) => {
      const key = `${event.type}:${event.label}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 4)
    .map((event, index) => signalCard(event, index, duration, summary?.peaks, observation.id));

  const tracks: TrackView[] = (["species", "unfamiliar", "noise"] as const)
    .map((type) => ({ type, items: events.filter((event) => event.type === type) }))
    .filter(({ items }) => items.length > 0)
    .map(({ type, items }, index) => ({
      id: type,
      label: `Signal ${index + 1}: ${trackMeta[type].label}`,
      dot: trackMeta[type].dot,
      detail: `${items.length} ${items.length === 1 ? "segment" : "segments"} · peak ${formatRatio(Math.max(...items.map((item) => item.score)))}`,
      detailTone: trackMeta[type].tone,
      segments: items.map((item) => ({ start: item.start / duration, end: item.end / duration, color: color[type] })),
    }));

  const top = analysis.candidates[0];
  const runnerUp = analysis.candidates[1];
  const distance = view?.prototype_distance ?? analysis.scores.prototype_distance;
  const warnings = analysisWarnings(analysis);
  const bits = summary?.bitDepth ? `${summary.bitDepth}-bit ${summary.format ?? "PCM"}` : summary ? "Compressed" : "—";

  return {
    observationId: observation.id,
    fileName: recording.fileName ?? `Recording ${shortId(observation.id)}`,
    statusLabel: "Processed",
    stats: [
      { label: "Duration", value: formatDuration(duration) },
      { label: "Sampling Rate", value: summary?.sampleRate ? `${(summary.sampleRate / 1000).toFixed(1)} kHz` : "—" },
      { label: "Bit Depth", value: bits },
    ],
    metrics: [
      { label: "Recording Quality", icon: "show_chart", iconTone: "primary", value: formatScore(quality), valueTone: "default", caption: quality >= 0.7 ? "Clean recording" : quality >= 0.4 ? "Usable recording" : "Degraded recording" },
      { label: "Biological Evidence", icon: "tune", iconTone: "primary", value: formatScore(view?.biological_score ?? analysis.scores.biological), valueTone: "primary", caption: "Strongest analysis window" },
      { label: "Biological Signals", icon: "spatial_audio_off", iconTone: "novel", value: `${species.length + unfamiliar.length} events`, valueTone: "default", caption: `${species.length} known + ${unfamiliar.length} unfamiliar` },
      { label: "Environmental Noise", icon: "air", iconTone: "muted", value: formatRatio(view?.noise_score ?? analysis.scores.noise), valueTone: "default", caption: strongestNoise ? strongestNoise.label : "No dominant noise source" },
      { label: "Distinct Taxa", icon: "analytics", iconTone: "novel", value: String(taxa), valueTone: "novel", caption: "With supported call segments", highlight: true },
    ],
    duration,
    peaks: summary?.peaks,
    bands: [...unfamiliar.map((event) => ({ start: event.start / duration, end: event.end / duration, tone: "novel" as const }))],
    initialProgress: recording.audioSrc ? 0 : null,
    audioSrc: recording.audioSrc,
    spectrogram: { kind: "live", src: resolveMediaUrl(view?.assets.spectrogram ?? view?.spectrogram_url), events },
    spectrogramSubtitle: "Log-mel energy over time with detected biological, unfamiliar and noise segments",
    novelFilterLabel: "Unfamiliar",
    signalsSubtitle: `Automated bioacoustic classification across ${recording.fileName ?? shortId(observation.id)}`,
    signalsSummary: `${signals.length} primary signal ${signals.length === 1 ? "class" : "classes"}`,
    signals,
    tracksSubtitle: "Detected event segments across the full recording",
    tracksBadge: `${tracks.length} Event ${tracks.length === 1 ? "Track" : "Tracks"}`,
    tracks,
    explain: {
      subtitle: `Model reasoning for ${headline.name}`,
      scoreLabel: headline.scoreLabel,
      tone: headline.tone,
      items: [
        { label: "Model Explanation", value: analysis.explanations[0] ?? "No explanation returned." },
        {
          label: "Evidence Summary",
          value: `Biological ${formatScore(analysis.scores.biological)}, noise ${formatScore(analysis.scores.noise)}, quality ${formatScore(analysis.scores.quality)}, novelty ${formatScore(analysis.scores.novelty)}.`,
        },
      ],
      pair: [
        {
          label: "Pattern Similarity",
          value: distance != null ? `${(1 - distance).toFixed(2)} cosine vs nearest prototype` : view?.taxonomy_model ? `Public taxonomy · ${view.taxonomy_model}` : "Not measured",
          mono: true,
          tone: "primary",
        },
        {
          label: "Reference Comparison",
          value: top && runnerUp ? `Leads ${runnerUp.species_name} by ${formatScore(analysis.scores.candidate_margin)}` : top ? `Single candidate: ${top.species_name}` : "No catalogue candidates",
        },
      ],
      uncertaintyTitle: warnings.length > 0 ? "Uncertainty & Pipeline Notes" : "Uncertainty Explanation",
      uncertainty: [analysis.investigation.reason, ...warnings].join(" "),
    },
  };
}
