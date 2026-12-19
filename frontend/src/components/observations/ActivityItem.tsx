import type { ActivityEvent } from "../../types/overview";
import { Badge } from "../ui/Badge";
import { Icon } from "../ui/Icon";

const statusStyle = {
  completed: { icon: "check_circle", iconClass: "text-primary", badge: "known", label: "Completed" },
  flagged: { icon: "bolt", iconClass: "text-lime-highlight", badge: "novel", label: "Flagged" },
  running: { icon: "progress_activity", iconClass: "text-on-surface-variant", badge: "neutral", label: "Running" },
} as const;

export function ActivityItem({ event, last }: { event: ActivityEvent; last: boolean }) {
  const style = statusStyle[event.status];
  return (
    <div className={`flex items-start justify-between gap-gutter-sm ${last ? "" : "pb-gutter-md border-b border-outline-variant"}`}>
      <div className="flex items-start gap-gutter-sm">
        <Icon name={style.icon} className={`text-headline-sm mt-0.5 ${style.iconClass}`} />
        <div className="flex flex-col gap-gutter-xs">
          <span className="font-body text-body-md text-on-surface">{event.title}</span>
          <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">{event.meta}</span>
        </div>
      </div>
      <Badge variant={style.badge}>{style.label}</Badge>
    </div>
  );
}
