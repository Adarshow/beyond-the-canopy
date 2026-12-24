import { Link, NavLink } from "react-router-dom";
import { screenRoutes, settingsRoute, type ScreenRoute } from "../../routes";
import { Icon } from "../ui/Icon";
import { BrandMark } from "./BrandMark";

interface SidebarProps {
  collapsed: boolean;
  mobileOpen: boolean;
  onToggleCollapsed: () => void;
  onNavigate: () => void;
  badges?: Partial<Record<string, number>>;
}

const linkBase = "flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded transition-colors duration-state-change";
const linkIdle = "text-on-surface-variant hover:text-on-surface hover:bg-surface-container";
const linkActive = "bg-primary/10 text-primary ring-1 ring-inset ring-primary/15";

function SidebarLink({ route, collapsed, badge, onNavigate }: { route: ScreenRoute; collapsed: boolean; badge?: number; onNavigate: () => void }) {
  return (
    <NavLink
      to={route.path}
      end
      onClick={onNavigate}
      title={collapsed ? route.title : undefined}
      aria-label={collapsed ? route.title : undefined}
      className={({ isActive }) => `${linkBase} ${isActive ? linkActive : linkIdle} ${badge !== undefined && !collapsed ? "justify-between" : ""} ${collapsed ? "justify-center" : ""}`}
    >
      {({ isActive }) => (
        <>
          <span className="flex items-center gap-gutter-md min-w-0">
            <Icon name={route.icon} className={`text-headline-sm shrink-0 ${isActive ? "text-primary" : ""}`} />
            {!collapsed && <span className="font-label text-label-lg">{route.title}</span>}
          </span>
          {badge !== undefined && !collapsed && (
            <span className="font-mono text-mono-sm px-gutter-xs rounded-full bg-surface-container-high text-lime-highlight tabular-nums">{badge}</span>
          )}
        </>
      )}
    </NavLink>
  );
}

export function Sidebar({ collapsed, mobileOpen, onToggleCollapsed, onNavigate, badges = {} }: SidebarProps) {
  const visibility = mobileOpen ? "flex fixed inset-y-0 left-0 z-40 w-64" : `hidden lg:flex ${collapsed ? "w-20" : "w-64"}`;
  const isCollapsed = collapsed && !mobileOpen;

  return (
    <aside
      id="sidebar"
      className={`${visibility} flex-col justify-between shrink-0 bg-surface-container-low border-r border-outline lg:sticky lg:top-0 h-screen overflow-y-auto transition-[width] duration-surface-enter ease-surface-enter`}
    >
      <div className="flex flex-col gap-gutter-xl p-5">
        <div className={`flex items-center justify-between gap-gutter-sm ${isCollapsed ? "flex-col" : ""}`}>
          <Link to="/" onClick={onNavigate} className="flex items-center gap-gutter-md min-w-0">
            <BrandMark />
            {!isCollapsed && (
              <div className="flex flex-col min-w-0">
                <span className="font-headline text-sm text-on-surface tracking-tight">Beyond the Canopy</span>
                <span className="font-label text-label-sm text-on-surface-variant">Biodiversity workspace</span>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={mobileOpen ? onNavigate : onToggleCollapsed}
            aria-label={mobileOpen ? "Close navigation menu" : isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="w-7 h-7 rounded flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors duration-state-change"
          >
            <Icon name={mobileOpen ? "close" : "dock_to_left"} className="text-headline-sm" />
          </button>
        </div>

        <nav aria-label="Primary Navigation" className="flex flex-col gap-gutter-xs">
          {screenRoutes.map((route, index) => (
            <div key={route.path}>
              {!isCollapsed && [0, 1, 7, 8].includes(index) && <p className="nav-section">{({0: "WORKSPACE", 1: "INTELLIGENCE", 7: "FIELD RESEARCH", 8: "MANAGE"} as Record<number, string>)[index]}</p>}
            <SidebarLink route={route} collapsed={isCollapsed} badge={badges[route.path]} onNavigate={onNavigate} />
            </div>
          ))}
        </nav>
      </div>

      <div className="p-5 border-t border-outline-variant flex flex-col gap-gutter-md">
        <SidebarLink route={settingsRoute} collapsed={isCollapsed} onNavigate={onNavigate} />
        {!isCollapsed && (
          <div className="px-gutter-md py-gutter-sm rounded bg-surface-container border border-outline-variant">
            <p className="font-label text-label-sm text-on-surface-variant">Local intelligence. Field-ready evidence.</p>
          </div>
        )}
      </div>
    </aside>
  );
}
