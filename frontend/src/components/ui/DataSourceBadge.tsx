import type { DataSourceInfo } from "../../types/overview";

export function DataSourceBadge({ source }: { source: DataSourceInfo }) {
  const live = source.mode === "live";
  return (
    <span
      title={source.detail}
      className={`inline-flex items-center gap-gutter-xs font-label text-label-sm px-gutter-sm py-0.5 rounded-full whitespace-nowrap ${
        live ? "bg-primary-container text-on-primary-container border border-primary/25" : "bg-surface-container border border-outline text-on-surface-variant"
      }`}
    >
      {live && <span className="w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true" />}
      {source.label}
      <span className="sr-only">. {source.detail}</span>
    </span>
  );
}
