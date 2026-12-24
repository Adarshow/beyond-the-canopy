import { useEffect, useState } from "react";
import { BlurFade } from "../magicui/blur-fade";
import { MotionConfig } from "motion/react";
import { Outlet, useLocation } from "react-router-dom";
import { useLocalState } from "../../hooks/useLocalState";
import { useAsync } from "../../hooks/useAsync";
import { useObservationDrawer } from "../../hooks/useObservationDrawer";
import { findRoute } from "../../routes";
import { DATA_CHANGED } from "../../services/analysisRuns";
import { ObservationDrawer } from "../observations/ObservationDrawer";
import { loadShellStatus } from "../../services/shellStatus";
import { Sidebar } from "./Sidebar";
import { TopBar } from "./TopBar";

const COLLAPSED_KEY = "btc.sidebarCollapsed";

export function AppShell() {
  const [alerts] = useLocalState("btc.novelBadges", true);
  const [contrast] = useLocalState("btc.contrast", false);
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === "1");
  const [mobileOpen, setMobileOpen] = useState(false);
  const status = useAsync(loadShellStatus);
  const drawer = useObservationDrawer();

  useEffect(() => {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? "1" : "0");
  }, [collapsed]);

  const reloadStatus = status.reload;
  useEffect(() => {
    window.addEventListener(DATA_CHANGED, reloadStatus);
    return () => window.removeEventListener(DATA_CHANGED, reloadStatus);
  }, [reloadStatus]);

  useEffect(() => {
    setMobileOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setMobileOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  return (
    <MotionConfig reducedMotion="user"><div data-contrast={contrast} className="flex min-h-screen w-full bg-surface text-on-surface">
      <Sidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onToggleCollapsed={() => setCollapsed((value) => !value)}
        onNavigate={() => setMobileOpen(false)}
        badges={alerts && status.status === "ready" ? { "/unknown-species-discovery": status.value.novelCount } : {}}
      />
      {mobileOpen && <div className="fixed inset-0 z-30 bg-deep-charcoal/70 lg:hidden" aria-hidden="true" onClick={() => setMobileOpen(false)} />}

      <div className="flex-1 flex flex-col min-w-0">
        <TopBar
          route={findRoute(pathname)}
          systemStatus={status.status === "ready" ? status.value : { label: "Checking API…", healthy: true }}
          onOpenMenu={() => setMobileOpen(true)}
        />
        <main className="@container flex-1 min-w-0 p-gutter-lg sm:p-gutter-xl lg:p-section max-w-[1600px] w-full mx-auto">
          <BlurFade key={pathname} duration={0.3} blur="2px" className="flex min-w-0 w-full flex-col gap-gutter-xl">
            <Outlet />
          </BlurFade>
        </main>
      </div>
      {drawer.id && <ObservationDrawer key={drawer.id} observationId={drawer.id} onClose={drawer.close} />}
    </div></MotionConfig>
  );
}
