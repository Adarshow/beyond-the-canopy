import { formatPercent, statusBadge, statusText } from "../../lib/status";
import type { ObservationSummary } from "../../types/overview";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { Icon } from "../ui/Icon";

const placeholderIcon = { camera: "photo_camera", acoustic: "graphic_eq", multimodal: "hub" } as const;

export function ObservationCard({ observation, onView }: { observation: ObservationSummary; onView: (observation: ObservationSummary) => void }) {
  const badge = statusBadge[observation.status];
  return (
    <Card padded={false} tone={observation.status === "novel_candidate" ? "novel" : "default"} className="h-full flex flex-col justify-between">
      <div>
        {observation.image ? (
          <img src={observation.image} alt={observation.imageAlt} loading="lazy" className="w-full h-44 object-cover" />
        ) : (
          <div role="img" aria-label={observation.imageAlt} className="w-full h-44 flex items-center justify-center bg-surface-container-low border-b border-outline-variant">
            <Icon name={placeholderIcon[observation.source]} className="text-display-lg text-on-surface-variant" />
          </div>
        )}
        <div className="p-gutter-lg flex flex-col gap-gutter-sm">
          <div className="flex items-center justify-between gap-gutter-sm">
            <Badge variant={badge.variant}>{badge.label}</Badge>
            {observation.confidence !== null && (
              <span className={`font-mono text-mono-md tabular-nums ${statusText[observation.status]}`}>{formatPercent(observation.confidence)}</span>
            )}
          </div>
          <h3 className="font-headline text-headline-sm text-on-surface text-balance">{observation.name}</h3>
          <p className="font-body text-body-sm text-on-surface-variant">
            {observation.sourceLabel} · {observation.ago}
          </p>
        </div>
      </div>
      <footer className="px-gutter-lg py-gutter-md border-t border-outline-variant flex items-center justify-between gap-gutter-sm">
        <span className="font-mono text-mono-sm text-on-surface-variant truncate">{observation.sensorId}</span>
        <Button variant="link" onClick={() => onView(observation)}>
          View Details
        </Button>
      </footer>
    </Card>
  );
}
