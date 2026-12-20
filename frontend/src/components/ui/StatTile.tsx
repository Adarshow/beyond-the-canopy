import type { ReactNode } from "react";
import { toneText, type Tone } from "../../lib/analysis";

interface StatTileProps {
  label: ReactNode;
  value: ReactNode;
  tone?: Tone | "default";
  size?: "sm" | "md";
}

export function StatTile({ label, value, tone = "default", size = "sm" }: StatTileProps) {
  const color = tone === "default" ? "text-on-surface" : toneText[tone];
  if (size === "md") {
    return (
      <div className="bg-surface-container-low border border-outline-variant rounded p-gutter-md flex flex-col gap-gutter-xs">
        <span className="font-label text-label-sm text-on-surface-variant">{label}</span>
        <span className={`font-mono text-headline-md tabular-nums ${color}`}>{value}</span>
      </div>
    );
  }
  return (
    <div className="bg-surface-container-low border border-outline-variant rounded p-gutter-sm">
      <span className="block font-label text-label-sm text-on-surface-variant">{label}</span>
      <span className={`font-mono text-mono-sm tabular-nums ${color}`}>{value}</span>
    </div>
  );
}
