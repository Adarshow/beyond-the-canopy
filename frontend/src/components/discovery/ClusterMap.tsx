import type { KeyboardEvent, ReactNode } from "react";
import { formatScore, shortId } from "../../lib/format";
import type { Cluster, ClusterOutlier } from "../../types/api";

const MONO = "Spline Sans Mono, monospace";
const W = 640;
const H = 300;
const COLOR = { audio: "#A3E635", image: "#EE9800" } as const;

function Frame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bg-surface-container-low border border-outline rounded p-gutter-md">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-72 block" role="img" aria-label={label}>
        <g stroke="#1E2A23" strokeWidth="1">
          {[75, 150, 225].map((y) => (
            <line key={y} x1="0" y1={y} x2={W} y2={y} />
          ))}
          {[160, 320, 480].map((x) => (
            <line key={x} x1={x} y1="0" x2={x} y2={H} />
          ))}
        </g>
        {children}
      </svg>
    </div>
  );
}

export function DemoClusterMap() {
  return (
    <Frame label="UMAP embedding scatter plot showing known taxa clusters and unfamiliar outlier clusters">
      <circle cx="150" cy="110" r="52" fill="#43B581" fillOpacity="0.08" stroke="#43B581" strokeOpacity="0.3" />
      <g fill="#43B581" fillOpacity="0.75">
        {[[135, 98], [155, 106], [144, 124], [168, 116], [128, 114], [160, 92]].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="4" />
        ))}
      </g>
      <text x="115" y="176" fill="#A1AEA4" fontFamily={MONO} fontSize="10">
        Avian Known Manifold
      </text>
      <circle cx="310" cy="200" r="58" fill="#43B581" fillOpacity="0.08" stroke="#43B581" strokeOpacity="0.3" />
      <g fill="#43B581" fillOpacity="0.75">
        {[[290, 190], [318, 202], [305, 218], [332, 188], [282, 208], [326, 214]].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="4" />
        ))}
      </g>
      <text x="262" y="274" fill="#A1AEA4" fontFamily={MONO} fontSize="10">
        Mammalian Known Manifold
      </text>
      <circle cx="495" cy="86" r="34" fill="#A3E635" fillOpacity="0.12" stroke="#A3E635" strokeWidth="1.5" strokeDasharray="4 3" />
      <circle cx="488" cy="82" r="5" fill="#A3E635" />
      <circle cx="502" cy="92" r="5" fill="#A3E635" />
      <circle cx="496" cy="74" r="4.5" fill="#A3E635" />
      <text x="452" y="42" fill="#A3E635" fontFamily={MONO} fontSize="11">
        AC-007 (Novelty 0.87)
      </text>
      <circle cx="515" cy="215" r="28" fill="#EE9800" fillOpacity="0.12" stroke="#EE9800" strokeWidth="1.5" strokeDasharray="4 3" />
      <circle cx="512" cy="212" r="5" fill="#EE9800" />
      <circle cx="522" cy="220" r="4.5" fill="#EE9800" />
      <text x="470" y="256" fill="#EE9800" fontFamily={MONO} fontSize="11">
        VC-014 (Novelty 0.74)
      </text>
    </Frame>
  );
}

interface LiveClusterMapProps {
  clusters: Cluster[];
  outliers: ClusterOutlier[];
  selectedId?: string;
  onSelect: (clusterId: string) => void;
}

/** Plots one embedding projection; coordinates from different projections are not comparable. */
export function LiveClusterMap({ clusters, outliers, selectedId, onSelect }: LiveClusterMapProps) {
  const points = [...clusters.flatMap((cluster) => cluster.members), ...outliers];
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // Equal x/y scaling keeps embedding distances honest; a lone group stays compact instead of filling the plot.
  const groups = clusters.length + outliers.length;
  const box = groups <= 1 ? { w: 110, h: 110 } : { w: W - 160, h: H - 100 };
  const scale = Math.min(box.w / (maxX - minX || 1), box.h / (maxY - minY || 1));
  const sx = (x: number) => W / 2 + (x - (minX + maxX) / 2) * scale;
  const sy = (y: number) => H / 2 + 10 + (y - (minY + maxY) / 2) * scale;

  const key = (event: KeyboardEvent, clusterId: string) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(clusterId);
    }
  };

  return (
    <Frame label={`Embedding projection with ${clusters.length} unfamiliar clusters and ${outliers.length} unclustered outliers`}>
      {outliers.map((point) => (
        <circle key={point.observation_id} cx={sx(point.x)} cy={sy(point.y)} r="3.5" fill="none" stroke="#A1AEA4" strokeOpacity="0.7" strokeWidth="1.2">
          <title>Unclustered outlier {shortId(point.observation_id)}</title>
        </circle>
      ))}
      {clusters.map((cluster) => {
        const color = COLOR[cluster.modality];
        const placed = cluster.members.map((member) => [sx(member.x), sy(member.y)] as const);
        const cx = placed.reduce((sum, [x]) => sum + x, 0) / placed.length;
        const cy = placed.reduce((sum, [, y]) => sum + y, 0) / placed.length;
        const r = Math.max(22, ...placed.map(([x, y]) => Math.hypot(x - cx, y - cy) + 12));
        const selected = cluster.cluster_id === selectedId;
        const label = `${shortId(cluster.cluster_id)} (Novelty ${formatScore(cluster.average_novelty)})`;
        const labelY = cy - r - 8 < 14 ? cy + r + 16 : cy - r - 8;
        return (
          <g
            key={cluster.cluster_id}
            role="button"
            tabIndex={0}
            aria-pressed={selected}
            aria-label={`Select cluster ${label}`}
            onClick={() => onSelect(cluster.cluster_id)}
            onKeyDown={(event) => key(event, cluster.cluster_id)}
            className="cursor-pointer focus:outline-none [&:focus-visible>circle:first-child]:stroke-[2.5]"
          >
            <circle cx={cx} cy={cy} r={r} fill={color} fillOpacity={selected ? 0.18 : 0.1} stroke={color} strokeWidth={selected ? 2 : 1.5} strokeDasharray="4 3" />
            {placed.map(([x, y], index) => (
              <circle key={cluster.members[index].observation_id} cx={x} cy={y} r="4.5" fill={color} />
            ))}
            <text x={Math.min(Math.max(cx, 80), W - 80)} y={labelY} fill={color} fontFamily={MONO} fontSize="11" textAnchor="middle">
              {label}
            </text>
          </g>
        );
      })}
      {outliers.length > 0 && (
        <g fontFamily={MONO} fontSize="10" fill="#A1AEA4">
          <circle cx="16" cy={H - 14} r="3.5" fill="none" stroke="#A1AEA4" strokeWidth="1.2" />
          <text x="26" y={H - 10}>
            Unclustered outlier
          </text>
        </g>
      )}
    </Frame>
  );
}
