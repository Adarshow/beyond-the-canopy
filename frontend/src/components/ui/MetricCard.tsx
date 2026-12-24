import { Card, type CardTone } from "./Card";
import { Icon } from "./Icon";

export type MetricTone = "default" | "primary" | "novel" | "warning";

const valueColor: Record<MetricTone, string> = {
  default: "text-on-surface",
  primary: "text-primary",
  novel: "text-lime-highlight",
  warning: "text-on-surface",
};

const accentColor: Record<MetricTone, string> = {
  default: "text-on-surface-variant",
  primary: "text-primary",
  novel: "text-lime-highlight",
  warning: "text-warning",
};

const cardTone: Record<MetricTone, CardTone> = {
  default: "default",
  primary: "default",
  novel: "novel",
  warning: "warning",
};

export interface MetricCardProps {
  label: string;
  value: string;
  icon?: string;
  tone?: MetricTone;
  delta?: string;
  deltaTone?: MetricTone;
  caption?: string;
}

export function MetricCard({ label, value, icon, tone = "default", delta, deltaTone = tone, caption }: MetricCardProps) {
  return (
    <Card tone={cardTone[tone]} className="metric-card h-full flex flex-col justify-between gap-gutter-md">
      <header className="flex items-center justify-between gap-gutter-sm">
        <h2 className="font-label text-label-md text-on-surface-variant">{label}</h2>
        {icon && <Icon name={icon} className={`text-headline-md ${tone === "default" ? "text-on-surface-variant" : accentColor[tone]}`} />}
      </header>
      <div className="flex flex-col gap-gutter-xs">
        <p className={`font-display text-display-lg tracking-tight tabular-nums ${valueColor[tone]}`}>{value}</p>
        {(delta || caption) && (
          <div className="flex items-center gap-gutter-xs">
            {delta && <span className={`font-mono text-mono-sm tabular-nums ${accentColor[deltaTone]}`}>{delta}</span>}
            {caption && <span className="font-body text-body-sm text-on-surface-variant">{caption}</span>}
          </div>
        )}
      </div>
    </Card>
  );
}
