import { Link, useSearchParams } from "react-router-dom";
import { useLocalState } from "../../hooks/useLocalState";
import type { ScreenRoute } from "../../routes";
import { Icon } from "../ui/Icon";

interface TopBarProps {
  route?: ScreenRoute;
  systemStatus: { label: string; healthy: boolean };
  onOpenMenu: () => void;
}

export function TopBar({ route, systemStatus, onOpenMenu }: TopBarProps) {
  const [name] = useLocalState("btc.researcher", "Researcher");
  const searchable = ["/reports-insights", "/ecological-intelligence", "/data-explorer", "/ghost-population"].includes(route?.path ?? "");
  const searchLabel = route?.searchLabel ?? "Search observations";
  const [params, setParams] = useSearchParams();
  const query = params.get("q") ?? "";

  return (
    <header className="sticky top-0 z-20 bg-surface border-b border-outline px-gutter-lg lg:px-gutter-xl py-gutter-md flex flex-wrap items-center justify-between gap-gutter-md">
      <div className="flex items-center gap-gutter-md">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open navigation menu"
          className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded bg-surface-container border border-outline text-on-surface"
        >
          <Icon name="menu" className="text-headline-md" />
        </button>
        <nav aria-label="Breadcrumb" className="flex items-center gap-gutter-sm">
          <span className="font-label text-label-md text-on-surface-variant">Dashboard</span>
          <span className="text-on-surface-variant" aria-hidden="true">/</span>
          <span className="font-label text-label-md text-on-surface">{route?.title ?? "Not found"}</span>
        </nav>
      </div>

      <div className="flex flex-wrap items-center gap-gutter-md">
        {searchable && <div className="relative hidden sm:block">
          <Icon name="search" className="text-headline-sm text-on-surface-variant absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(event) => {
              const value = event.target.value;
              setParams(
                (current) => {
                  const next = new URLSearchParams(current);
                  if (value) next.set("q", value);
                  else next.delete("q");
                  return next;
                },
                { replace: true },
              );
            }}
            placeholder={`${searchLabel}...`}
            aria-label={searchLabel}
            className="w-56 xl:w-64 pl-9 pr-3 py-1.5 rounded bg-surface-container border border-outline text-body-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary focus:ring-0 focus-visible:ring-2 focus-visible:ring-primary"
          />
        </div>}

        <Link to="/data-explorer" className="inline-flex items-center gap-gutter-sm px-gutter-md py-1.5 rounded bg-surface-container border border-outline text-on-surface hover:bg-surface-container-high transition-colors duration-state-change">
          <Icon name="database" className="text-headline-sm text-primary" />
          <span className="font-label text-label-md">Data Explorer</span>
        </Link>

        <div className="hidden xl:inline-flex items-center gap-gutter-sm px-gutter-md py-1.5 rounded-full bg-surface-container border border-outline">
          <span role="status" aria-label={systemStatus.label} className={`inline-block w-2 h-2 rounded-full ${systemStatus.healthy ? "bg-primary" : "bg-warning"}`} />
          <span className="font-label text-label-sm text-on-surface">{systemStatus.label}</span>
        </div>

        <Link to="/settings" className="inline-flex items-center gap-gutter-sm">
          <Icon name="manage_accounts" className="text-headline-sm" />
          <span>{name || "Researcher"}</span>
        </Link>
      </div>
    </header>
  );
}
