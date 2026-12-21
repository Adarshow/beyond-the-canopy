export interface ScreenRoute {
  path: string;
  title: string;
  icon: string;
  searchLabel: string;
}

export const screenRoutes: ScreenRoute[] = [
  { path: "/", title: "Overview", icon: "grid_view", searchLabel: "Search observations" },
  { path: "/species-recognition", title: "Species Recognition", icon: "biotech", searchLabel: "Search species or taxon" },
  { path: "/acoustic-intelligence", title: "Acoustic Intelligence", icon: "graphic_eq", searchLabel: "Search observations" },
  { path: "/camera-trap-analysis", title: "Camera Trap Analysis", icon: "photo_camera", searchLabel: "Search camera stations" },
  { path: "/unknown-species-discovery", title: "Unknown Species Discovery", icon: "travel_explore", searchLabel: "Search novelty clusters" },
  { path: "/multimodal-intelligence", title: "Multimodal Intelligence", icon: "hub", searchLabel: "Search multimodal cases" },
  { path: "/ecological-intelligence", title: "Ecological Intelligence", icon: "forest", searchLabel: "Search habitats or corridors" },
  { path: "/ghost-population", title: "Ghost Population", icon: "radar", searchLabel: "Search sites, species or guilds" },
  { path: "/data-explorer", title: "Data Explorer", icon: "dataset", searchLabel: "Search datasets" },
  { path: "/reports-insights", title: "Reports & Insights", icon: "lab_profile", searchLabel: "Search reports" },
];

export const settingsRoute: ScreenRoute = { path: "/settings", title: "Settings", icon: "settings", searchLabel: "Search settings" };

export const allRoutes: ScreenRoute[] = [...screenRoutes, settingsRoute];

export function findRoute(pathname: string): ScreenRoute | undefined {
  return allRoutes.find((route) => route.path === pathname);
}
