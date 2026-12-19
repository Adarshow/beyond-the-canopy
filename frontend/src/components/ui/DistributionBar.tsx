export type BarTone = "primary" | "secondary" | "muted" | "novel" | "warning" | "error";

const fill: Record<BarTone, string> = {
  primary: "bg-primary",
  secondary: "bg-secondary",
  muted: "bg-on-surface-variant/50",
  novel: "bg-lime-highlight",
  warning: "bg-warning",
  error: "bg-error",
};

const text: Record<BarTone, string> = {
  primary: "text-primary",
  secondary: "text-on-surface-variant",
  muted: "text-on-surface-variant",
  novel: "text-lime-highlight",
  warning: "text-warning",
  error: "text-error",
};

interface DistributionBarProps {
  label: string;
  valueLabel: string;
  percent: number;
  tone?: BarTone;
  minVisiblePercent?: number;
}

export function DistributionBar({ label, valueLabel, percent, tone = "primary", minVisiblePercent = 0 }: DistributionBarProps) {
  const width = percent > 0 ? Math.max(percent, minVisiblePercent) : 0;
  return (
    <div className="flex flex-col gap-gutter-xs">
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className="font-body text-body-sm text-on-surface">{label}</span>
        <span className={`font-mono text-mono-sm tabular-nums ${text[tone]}`}>{valueLabel}</span>
      </div>
      <div className="w-full h-2 rounded-full bg-surface-container-high overflow-hidden" role="meter" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full ${fill[tone]} transition-[width] duration-surface-enter`} style={{ width: `${Math.min(width, 100)}%` }} />
      </div>
    </div>
  );
}
