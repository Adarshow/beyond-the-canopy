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

export function DemoSpectrogram({ filter }: { filter: SignalFilter }) {
  return (
    <Frame label="Scientific frequency-time spectrogram showing wildlife vocalisations and noise">
      <g stroke="#1E2A23" strokeWidth="1">
        {[58, 104, 150, 196].map((y) => (
          <line key={y} x1="52" y1={y} x2="944" y2={y} />
        ))}
      </g>
      <g fill="#A1AEA4" fontFamily={MONO} fontSize="10" textAnchor="end">
        {[
          [18, "24 kHz"],
          [62, "18 kHz"],
          [108, "12 kHz"],
          [154, "6 kHz"],
          [200, "2 kHz"],
          [244, "0 kHz"],
        ].map(([y, text]) => (
          <text key={text} x="44" y={y}>
            {text}
          </text>
        ))}
      </g>
      <g opacity={dim(filter, "noise")} className="transition-opacity duration-state-change">
        <rect x="52" y="206" width="892" height="38" fill="#A1AEA4" fillOpacity="0.12" />
        <path d="M 60 226 Q 180 218, 300 228 T 540 222 T 780 230 T 936 220" fill="none" stroke="#A1AEA4" strokeOpacity="0.4" strokeWidth="1.5" strokeDasharray="4 4" />
        <text x="72" y="228" fill="#A1AEA4" fontFamily={MONO} fontSize="10">
          ENV NOISE · WIND &amp; CANOPY RUSTLE (&lt;1.2 kHz)
        </text>
      </g>
      <g opacity={dim(filter, "bio")} className="transition-opacity duration-state-change">
        <rect x="135" y="128" width="130" height="52" rx="3" fill="#43B581" fillOpacity="0.12" stroke="#43B581" strokeWidth="1.2" />
        <path d="M 148 168 C 165 142, 185 138, 204 156 C 222 172, 238 140, 255 146" fill="none" stroke="#43B581" strokeWidth="3" strokeLinecap="round" />
        <path d="M 152 146 C 170 132, 190 132, 208 144" fill="none" stroke="#89F8BF" strokeOpacity="0.7" strokeWidth="1.5" strokeLinecap="round" />
        <text x="139" y="122" fill="#89F8BF" fontFamily={MONO} fontSize="10">
          Malabar Whistling Thrush (96.4%)
        </text>
        <rect x="315" y="172" width="105" height="44" rx="3" fill="#43B581" fillOpacity="0.12" stroke="#43B581" strokeWidth="1.2" />
        <path d="M 326 196 L 408 192" stroke="#43B581" strokeWidth="4" strokeLinecap="round" />
        <path d="M 330 184 L 402 182" stroke="#89F8BF" strokeOpacity="0.6" strokeWidth="2" strokeLinecap="round" />
        <text x="319" y="166" fill="#89F8BF" fontFamily={MONO} fontSize="10">
          Indian Gaur (89.2%)
        </text>
      </g>
      <g opacity={dim(filter, "novel")} className="transition-opacity duration-state-change">
        <rect x="475" y="88" width="145" height="82" rx="3" fill="#A3E635" fillOpacity="0.12" stroke="#A3E635" strokeWidth="1.4" />
        <path d="M 488 152 Q 515 126, 545 144 T 608 122" fill="none" stroke="#A3E635" strokeWidth="3" strokeLinecap="round" />
        <path d="M 492 126 Q 518 104, 548 118 T 604 100" fill="none" stroke="#D4FF93" strokeOpacity="0.8" strokeWidth="1.8" strokeLinecap="round" />
        <text x="479" y="82" fill="#A3E635" fontFamily={MONO} fontSize="10">
          Unknown Cluster AC-007 (72.3%)
        </text>
      </g>
      <g opacity={0.75 * dim(filter, "bio")} className="transition-opacity duration-state-change">
        <line x1="650" y1="96" x2="880" y2="96" stroke="#2DA371" strokeWidth="2" strokeDasharray="2 6" />
        <line x1="650" y1="104" x2="880" y2="104" stroke="#2DA371" strokeWidth="2" strokeDasharray="2 6" />
      </g>
      <g fill="#A1AEA4" fontFamily={MONO} fontSize="10" textAnchor="middle">
        {[
          [60, "00:00"],
          [236, "01:00"],
          [412, "02:00"],
          [588, "03:00"],
          [764, "04:00"],
          [936, "04:32"],
        ].map(([x, text]) => (
          <text key={text} x={x} y="264">
            {text}
          </text>
        ))}
      </g>
    </Frame>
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
