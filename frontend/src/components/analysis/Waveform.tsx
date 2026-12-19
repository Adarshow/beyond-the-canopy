import type { KeyboardEvent, MouseEvent } from "react";
import type { Tone } from "../../lib/analysis";

export interface WaveBand {
  start: number;
  end: number;
  tone: Tone;
}

const fill: Record<Tone, string> = { primary: "#43B581", novel: "#A3E635", warning: "#EE9800", muted: "#A1AEA4" };

const LEFT = 12;
const RIGHT = 982;
const MID = 65;
const MAX = 118;

interface WaveformProps {
  peaks: number[];
  bands: WaveBand[];
  progress: number | null;
  onSeek?: (fraction: number) => void;
  label: string;
}

/** Bars and bands are laid out on the Stitch 1000×130 canvas; positions are fractions of the recording. */
export function Waveform({ peaks, bands, progress, onSeek, label }: WaveformProps) {
  const step = peaks.length > 1 ? (RIGHT - LEFT) / (peaks.length - 1) : 0;
  const toneAt = (fraction: number): Tone => bands.find((band) => band.tone === "novel" && fraction >= band.start && fraction <= band.end)?.tone ?? "primary";

  const seek = (event: MouseEvent<SVGSVGElement>) => {
    if (!onSeek) return;
    const svg = event.currentTarget;
    const matrix = svg.getScreenCTM();
    if (!matrix) return;
    const { x } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    onSeek(Math.min(1, Math.max(0, (x - LEFT) / (RIGHT - LEFT))));
  };

  const nudge = (event: KeyboardEvent<SVGSVGElement>) => {
    if (!onSeek || progress == null) return;
    if (event.key === "ArrowRight") onSeek(Math.min(1, progress + 0.02));
    if (event.key === "ArrowLeft") onSeek(Math.max(0, progress - 0.02));
  };

  const playhead = progress == null ? null : LEFT + progress * (RIGHT - LEFT);
  return (
    <div className="relative bg-surface-container-low border border-outline rounded p-gutter-md overflow-hidden">
      <svg
        viewBox="0 0 1000 130"
        className={`w-full h-32 block ${onSeek ? "cursor-pointer" : ""}`}
        role={onSeek ? "slider" : "img"}
        aria-label={label}
        aria-valuemin={onSeek ? 0 : undefined}
        aria-valuemax={onSeek ? 100 : undefined}
        aria-valuenow={onSeek && progress != null ? Math.round(progress * 100) : undefined}
        tabIndex={onSeek ? 0 : undefined}
        onClick={seek}
        onKeyDown={nudge}
      >
        <line x1="0" y1={MID} x2="1000" y2={MID} stroke="#1E2A23" strokeWidth="1" />
        {bands.map((band, index) => {
          const x = LEFT + band.start * (RIGHT - LEFT);
          const width = Math.max(4, (band.end - band.start) * (RIGHT - LEFT));
          return (
            <rect key={index} x={x} y="6" width={width} height="118" rx="4" fill={fill[band.tone]} fillOpacity="0.06" stroke={fill[band.tone]} strokeOpacity="0.28" strokeDasharray="3 3" />
          );
        })}
        {peaks.map((peak, index) => {
          const height = Math.max(4, peak * MAX);
          const fraction = peaks.length > 1 ? index / (peaks.length - 1) : 0;
          return <rect key={index} x={LEFT + index * step} y={MID - height / 2} width="3" height={height} rx="1" fill={fill[toneAt(fraction)]} />;
        })}
        {playhead != null && (
          <>
            <line x1={playhead} y1="0" x2={playhead} y2="130" stroke="#EBF3EB" strokeWidth="1.5" />
            <circle cx={playhead} cy="6" r="4" fill="#EBF3EB" />
          </>
        )}
      </svg>
    </div>
  );
}
