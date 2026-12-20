import { useState } from "react";
import type { MapCallout, MapMarker } from "../../types/overview";
import { Icon } from "../ui/Icon";
import { chartColors } from "./chartTheme";

export type MapLayer = "all" | "known" | "novel";

const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const CENTER = { x: 390, y: 240 };

function Diamond({ x, y, fill }: { x: number; y: number; fill: string }) {
  return <polygon points={`${x},${y - 8} ${x + 8},${y} ${x},${y + 8} ${x - 8},${y}`} fill={fill} stroke={chartColors.surface} strokeWidth={1.5} />;
}

const zoomButton = "w-8 h-8 flex items-center justify-center hover:bg-surface-container-high transition-colors duration-state-change disabled:opacity-40";

export function BiodiversityMap({ markers, layer, callout }: { markers: MapMarker[]; layer: MapLayer; callout?: MapCallout }) {
  const [zoom, setZoom] = useState(1);
  const showKnown = layer !== "novel";
  const showNovel = layer !== "known";
  return (
    <div className="relative flex-1 min-h-[380px] rounded bg-surface-container-low border border-outline overflow-hidden">
      <svg viewBox="0 0 800 440" className="w-full h-full block" role="img" aria-label="Biodiversity map of the Western Ghats region of India">
        <g
          style={{
            transform: `scale(${zoom})`,
            transformBox: "view-box",
            transformOrigin: `${CENTER.x}px ${CENTER.y}px`,
            transition: "transform 200ms cubic-bezier(0.2, 0, 0, 1)",
          }}
        >
          <g stroke={chartColors.grid} strokeWidth={1}>
            {[88, 176, 264, 352].map((y) => <line key={`h${y}`} x1={0} y1={y} x2={800} y2={y} />)}
            {[160, 320, 480, 640].map((x) => <line key={`v${x}`} x1={x} y1={0} x2={x} y2={440} />)}
          </g>

          <path d="M 225 0 L 800 0 L 800 440 L 420 440 C 390 390, 355 320, 325 250 C 290 170, 260 90, 225 0 Z" fill={chartColors.surfaceLow} stroke={chartColors.outline} strokeWidth={1.5} />
          <path
            d="M 268 18 C 295 82, 322 145, 350 205 C 378 265, 408 332, 438 412 L 492 405 C 468 330, 440 262, 406 196 C 376 138, 344 74, 316 14 Z"
            fill={chartColors.forest}
            fillOpacity={0.65}
            stroke={chartColors.secondary}
            strokeWidth={1.5}
          />
          <path d="M 288 32 C 314 94, 342 155, 368 214 C 394 272, 422 336, 452 396" fill="none" stroke={chartColors.primary} strokeOpacity={0.22} strokeWidth={1} strokeDasharray="4 4" />
          <path d="M 304 42 C 330 100, 358 158, 386 218 C 414 278, 438 334, 468 388" fill="none" stroke={chartColors.primary} strokeOpacity={0.16} strokeWidth={1} />

          <g>
            <circle cx={388} cy={245} r={46} fill={chartColors.primary} fillOpacity={0.1} stroke={chartColors.primary} strokeOpacity={0.35} strokeWidth={1} />
            <circle cx={388} cy={245} r={24} fill={chartColors.primary} fillOpacity={0.16} />
            <circle cx={404} cy={292} r={34} fill={chartColors.lime} fillOpacity={0.09} stroke={chartColors.lime} strokeOpacity={0.35} strokeWidth={1} />
            <circle cx={448} cy={378} r={36} fill={chartColors.primary} fillOpacity={0.1} stroke={chartColors.primary} strokeOpacity={0.3} strokeWidth={1} />
            <circle cx={326} cy={138} r={38} fill={chartColors.primary} fillOpacity={0.1} stroke={chartColors.primary} strokeOpacity={0.3} strokeWidth={1} />
          </g>

          <g fill={chartColors.muted} fontFamily="Spline Sans Mono, monospace" fontSize={11}>
            <text x={95} y={210}>ARABIAN SEA</text>
            <text x={372} y={132}>KUDREMUKH</text>
            <text x={442} y={242}>NILGIRI BIOSPHERE</text>
            <text x={450} y={295}>SILENT VALLEY</text>
            <text x={492} y={382}>AGASTYAMALAI</text>
          </g>

          {showKnown && (
            <g>
              {markers
                .filter((m) => m.kind === "known")
                .map((m) => <circle key={m.id} cx={m.x} cy={m.y} r={5.5} fill={chartColors.primary} stroke={chartColors.surface} strokeWidth={2} />)}
            </g>
          )}
          {showNovel && (
            <g>
              {markers
                .filter((m) => m.kind !== "known")
                .map((m) => <Diamond key={m.id} x={m.x} y={m.y} fill={m.kind === "novel" ? chartColors.lime : chartColors.warning} />)}
            </g>
          )}
        </g>
      </svg>

      {callout && (
        <div className="absolute top-3 left-3 bg-surface-container border border-outline rounded px-gutter-md py-gutter-sm flex flex-col gap-gutter-xs max-w-xs">
          <div className="flex items-center justify-between gap-gutter-md">
            <span className="font-label text-label-sm text-lime-highlight">{callout.title}</span>
            <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">{callout.coordinates}</span>
          </div>
          <p className="font-body text-body-sm text-on-surface">{callout.description}</p>
        </div>
      )}

      <div className="absolute top-3 right-3 flex flex-col bg-surface-container border border-outline rounded overflow-hidden">
        <button type="button" aria-label="Zoom in" disabled={zoom >= MAX_ZOOM} onClick={() => setZoom((z) => Math.min(MAX_ZOOM, z + 0.5))} className={`${zoomButton} text-on-surface border-b border-outline`}>
          <Icon name="add" className="text-headline-sm" />
        </button>
        <button type="button" aria-label="Zoom out" disabled={zoom <= MIN_ZOOM} onClick={() => setZoom((z) => Math.max(MIN_ZOOM, z - 0.5))} className={`${zoomButton} text-on-surface border-b border-outline`}>
          <Icon name="remove" className="text-headline-sm" />
        </button>
        <button type="button" aria-label="Reset map view" onClick={() => setZoom(1)} className={`${zoomButton} text-on-surface-variant hover:text-on-surface`}>
          <Icon name="my_location" className="text-headline-sm" />
        </button>
      </div>

      <div className="absolute bottom-3 left-3 flex flex-wrap items-center gap-gutter-lg bg-surface-container border border-outline rounded px-gutter-md py-gutter-sm">
        <div className="flex items-center gap-gutter-xs">
          <span className="w-2.5 h-2.5 rounded-full bg-primary inline-block" aria-hidden="true" />
          <span className="font-label text-label-sm text-on-surface">Known Species</span>
        </div>
        <div className="flex items-center gap-gutter-xs">
          <span className="w-2.5 h-2.5 rotate-45 bg-lime-highlight inline-block" aria-hidden="true" />
          <span className="font-label text-label-sm text-on-surface">Potential Novel</span>
        </div>
        <div className="flex items-center gap-gutter-xs">
          <span className="w-2.5 h-2.5 rotate-45 bg-warning inline-block" aria-hidden="true" />
          <span className="font-label text-label-sm text-on-surface">Low Confidence / Conflict</span>
        </div>
        <div className="flex items-center gap-gutter-xs">
          <span className="w-3 h-3 rounded-full bg-primary/25 border border-primary/50 inline-block" aria-hidden="true" />
          <span className="font-label text-label-sm text-on-surface-variant">Density Hotspot</span>
        </div>
      </div>
    </div>
  );
}
