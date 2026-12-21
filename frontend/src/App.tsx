import { lazy, Suspense, type ComponentType } from "react";
import { Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { AcousticPage } from "./pages/AcousticPage";
import { CameraTrapPage } from "./pages/CameraTrapPage";
import { DataExplorerPage } from "./pages/DataExplorerPage";
import { DiscoveryPage } from "./pages/DiscoveryPage";
import { EcologicalPage } from "./pages/EcologicalPage";
import { MultimodalPage } from "./pages/MultimodalPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { OverviewPage } from "./pages/OverviewPage";
import { SettingsPage } from "./pages/SettingsPage";
import { ReportsPage } from "./pages/ReportsPage";
import { SpeciesRecognitionPage } from "./pages/SpeciesRecognitionPage";
import { allRoutes } from "./routes";

const GhostPopulationPage = lazy(() => import("./pages/GhostPopulationPage"));

function GhostPopulationRoute() {
  return (
    <Suspense fallback={<p role="status" className="text-on-surface-variant">Loading Ghost Population…</p>}>
      <GhostPopulationPage />
    </Suspense>
  );
}

const pages: Record<string, ComponentType> = {
  "/settings": SettingsPage,
  "/species-recognition": SpeciesRecognitionPage,
  "/acoustic-intelligence": AcousticPage,
  "/camera-trap-analysis": CameraTrapPage,
  "/unknown-species-discovery": DiscoveryPage,
  "/multimodal-intelligence": MultimodalPage,
  "/ecological-intelligence": EcologicalPage,
  "/ghost-population": GhostPopulationRoute,
  "/data-explorer": DataExplorerPage,
  "/reports-insights": ReportsPage,
};

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<OverviewPage />} />
        {allRoutes
          .filter((route) => route.path !== "/")
          .map((route) => {
            const Page = pages[route.path];
            return <Route key={route.path} path={route.path} element={<Page />} />;
          })}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
