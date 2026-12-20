import { Icon } from "../ui/Icon";

export type RunState = { phase: "idle" } | { phase: "running"; message: string } | { phase: "error"; message: string } | { phase: "done"; message: string };

export function RunNotice({ state, onDismiss }: { state: RunState; onDismiss?: () => void }) {
  if (state.phase === "idle") return null;
  const styles = {
    running: { box: "border-primary/30 bg-surface-forest/40", icon: "progress_activity", iconClass: "text-primary animate-spin" },
    error: { box: "border-error/40 bg-error/10", icon: "error", iconClass: "text-error" },
    done: { box: "border-primary/30 bg-surface-container-low", icon: "check_circle", iconClass: "text-primary" },
  }[state.phase];
  return (
    <div
      role={state.phase === "error" ? "alert" : "status"}
      className={`flex items-start justify-between gap-gutter-md border rounded px-gutter-md py-gutter-sm ${styles.box}`}
    >
      <div className="flex items-start gap-gutter-sm">
        <Icon name={styles.icon} className={`text-headline-sm ${styles.iconClass}`} />
        <p className="font-body text-body-sm text-on-surface">{state.message}</p>
      </div>
      {onDismiss && state.phase !== "running" && (
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="text-on-surface-variant hover:text-on-surface">
          <Icon name="close" className="text-headline-sm" />
        </button>
      )}
    </div>
  );
}
