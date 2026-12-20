import type { AudioEvent } from "../../types/api";
import { formatDuration, formatRatio } from "../../lib/format";

export type SignalFilter = "all" | "bio" | "novel" | "noise";

const MONO = "Spline Sans Mono, monospace";
const PLOT = { x: 52, y: 12, width: 892, height: 232 };

const dim = (filter: SignalFilter, group: Exclude<SignalFilter, "all">) => (filter === "all" || filter === group ? 1 : 0.15);

function Frame({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <svg viewBox="0 0 960 280" className="w-full h-64 block" role="img" aria-label={label}>
      <defs>
        <linearGradient id="spec-bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#101713" />
          <stop offset="100%" stopColor="#141D18" />
        </linearGradient>
        {/* Maps the backend's grayscale intensity onto the legend palette: surface → primary → lime. */}
        <filter id="spec-palette" colorInterpolationFilters="sRGB">
          <feComponentTransfer>
            <feFuncR type="table" tableValues="0.063 0.263 0.639" />
            <feFuncG type="table" tableValues="0.090 0.710 0.902" />
            <feFuncB type="table" tableValues="0.075 0.506 0.208" />
          </feComponentTransfer>
        </filter>
      </defs>
      <rect x={PLOT.x} y={PLOT.y} width={PLOT.width} height={PLOT.height} fill="url(#spec-bg)" stroke="#28332C" strokeWidth="1" />
      {children}
    </svg>
  );
}

const eventStyle: Record<AudioEvent["type"], { color: string; text: string; group: Exclude<SignalFilter, "all"> }> = {
  species: { color: "#43B581", text: "#89F8BF", group: "bio" },
  unfamiliar: { color: "#A3E635", text: "#A3E635", group: "novel" },
  noise: { color: "#A1AEA4", text: "#DCE5DD", group: "noise" },
};

interface LiveSpectrogramProps {
  src?: string;
  events: AudioEvent[];
  duration: number;
  filter: SignalFilter;
}

/** The backend renders a log-mel spectrogram without a frequency axis, so overlays mark time spans only. */
export function LiveSpectrogram({ src, events, duration, filter }: LiveSpectrogramProps) {
  const span = Math.max(duration, 0.001);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <Frame label={`Log-mel spectrogram with ${events.length} detected event segments`}>
      {src ? (
        <image href={src} x={PLOT.x} y={PLOT.y} width={PLOT.width} height={PLOT.height} preserveAspectRatio="none" filter="url(#spec-palette)" />
      ) : (
        <text x="498" y="132" fill="#A1AEA4" fontFamily={MONO} fontSize="11" textAnchor="middle">
          Spectrogram unavailable for this recording
        </text>
      )}
      <g fill="#A1AEA4" fontFamily={MONO} fontSize="10" textAnchor="end">
        <text x="44" y="18">
          High
        </text>
        <text x="44" y="132">
          mel
        </text>
        <text x="44" y="244">
          Low
        </text>
      </g>
      {events.map((event, index) => {
        const style = eventStyle[event.type];
        const x = PLOT.x + (event.start / span) * PLOT.width;
        const width = Math.max(3, ((event.end - event.start) / span) * PLOT.width);
        return (
          <g key={`${event.type}-${event.start}-${index}`} opacity={dim(filter, style.group)} className="transition-opacity duration-state-change">
            <rect x={x} y={PLOT.y + 1} width={width} height={PLOT.height - 2} rx="3" fill={style.color} fillOpacity="0.1" stroke={style.color} strokeWidth="1.2" />
            <text x={x + 4} y={PLOT.y + 14 + (index % 4) * 14} fill={style.text} fontFamily={MONO} fontSize="10" stroke="#101713" strokeWidth="3" strokeLinejoin="round" paintOrder="stroke">
              {event.label} ({formatRatio(event.score)})
            </text>
          </g>
        );
      })}
      <g fill="#A1AEA4" fontFamily={MONO} fontSize="10" textAnchor="middle">
        {ticks.map((tick) => (
          <text key={tick} x={PLOT.x + 8 + tick * (PLOT.width - 16)} y="264">
            {formatDuration(tick * duration, false)}
          </text>
        ))}
      </g>
    </Frame>
  );
}
