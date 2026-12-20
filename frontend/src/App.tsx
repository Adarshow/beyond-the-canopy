import type { ComponentType } from "react";
import { Route, Routes } from "react-router-dom";
import { AppShell } from "./components/layout/AppShell";
import { AcousticPage } from "./pages/AcousticPage";
import { CameraTrapPage } from "./pages/CameraTrapPage";
import { DiscoveryPage } from "./pages/DiscoveryPage";
import { MultimodalPage } from "./pages/MultimodalPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { OverviewPage } from "./pages/OverviewPage";
import { PlaceholderPage } from "./pages/PlaceholderPage";
import { SpeciesRecognitionPage } from "./pages/SpeciesRecognitionPage";
import { allRoutes } from "./routes";

const pages: Record<string, ComponentType> = {
  "/species-recognition": SpeciesRecognitionPage,
  "/acoustic-intelligence": AcousticPage,
  "/camera-trap-analysis": CameraTrapPage,
  "/unknown-species-discovery": DiscoveryPage,
  "/multimodal-intelligence": MultimodalPage,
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
            return <Route key={route.path} path={route.path} element={Page ? <Page /> : <PlaceholderPage route={route} />} />;
          })}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
