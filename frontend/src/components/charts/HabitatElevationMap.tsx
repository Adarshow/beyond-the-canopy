import type { EcologicalData } from "../../types/ecology";
import { BiodiversityMap } from "./BiodiversityMap";

export function HabitatElevationMap({ data }: { data: EcologicalData }) {
  if (data.mapMode === "geo") {
    return <BiodiversityMap markers={data.markers} layer="all" callout={data.callout} />;
  }

  if (data.mapMode === "elevation") {
    const min = Math.min(...data.elevationPoints.map((point) => point.elevation));
    const max = Math.max(...data.elevationPoints.map((point) => point.elevation));
    const span = Math.max(max - min, 1);
    return (
      <div className="bg-surface-container-low border border-outline rounded p-gutter-md">
        <svg viewBox="0 0 640 280" className="w-full h-64 block" role="img" aria-label="Recorded elevation occurrence map">
          <rect x="0" y="0" width="640" height="280" fill="#101713" />
          <path d="M 40 240 C 140 210, 220 120, 320 90 C 420 60, 500 130, 600 180 L 600 260 L 40 260 Z" fill="#173B2B" fillOpacity="0.7" stroke="#2A4E3D" strokeWidth="1.5" />
          {data.elevationPoints.map((point, index) => {
            const x = 80 + ((index + 1) / (data.elevationPoints.length + 1)) * 480;
            const y = 230 - ((point.elevation - min) / span) * 140;
            return (
              <g key={point.id}>
                <circle cx={x} cy={y} r="6" fill="#A3E635" />
                <text x={x + 10} y={y + 4} fill="#EBF3EB" fontFamily="Spline Sans Mono, monospace" fontSize="11">
                  {point.label} ({Math.round(point.elevation)}m)
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    );
  }


  return (
    <div className="bg-surface-container-low border border-outline rounded p-gutter-md h-64 flex items-center justify-center">
      <p className="font-body text-body-sm text-on-surface-variant text-center max-w-md">
        No classified observations in the regional map extent or recorded elevations to plot.
      </p>
    </div>
  );
}
