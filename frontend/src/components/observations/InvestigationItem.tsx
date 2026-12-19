import { priorityBadge, reasonText } from "../../lib/status";
import type { Investigation } from "../../types/overview";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";

export function InvestigationItem({ item, onReview }: { item: Investigation; onReview: (item: Investigation) => void }) {
  const priority = priorityBadge[item.priority];
  return (
    <div className="bg-surface-container-low border border-outline rounded p-gutter-md flex flex-col gap-gutter-sm">
      <div className="flex items-center justify-between gap-gutter-sm">
        <span className="font-mono text-mono-md text-on-surface">{item.title}</span>
        <Badge variant={priority.variant}>{priority.label}</Badge>
      </div>
      <div className="flex items-center gap-gutter-md">
        <span className={`font-mono text-mono-sm tabular-nums ${reasonText[item.reason]}`}>{item.scoreLabel}</span>
        <span className="font-label text-label-sm text-on-surface-variant">{item.sourceLabel}</span>
      </div>
      <p className="font-body text-body-sm text-on-surface-variant">{item.description}</p>
      <div className="flex justify-end">
        <Button variant="link" trailingIcon="arrow_forward" onClick={() => onReview(item)}>
          Review Observation
        </Button>
      </div>
    </div>
  );
}
