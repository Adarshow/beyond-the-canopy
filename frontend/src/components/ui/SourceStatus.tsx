import type { DataSourceInfo } from "../../types/overview";
import { DataSourceBadge } from "./DataSourceBadge";
import { Icon } from "./Icon";

export function SourceStatus({ source, onRefresh }: { source: DataSourceInfo; onRefresh: () => void }) {
  return (
    <>
      <DataSourceBadge source={source} />
      <button
        type="button"
        onClick={onRefresh}
        aria-label="Refresh data"
        title="Refresh data"
        className="w-7 h-7 rounded flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors duration-state-change"
      >
        <Icon name="refresh" className="text-headline-sm" />
      </button>
    </>
  );
}
