import { overviewMock } from "../mocks/overview";
import { api } from "./api";

export interface ShellStatus {
  healthy: boolean;
  label: string;
  novelCount: number;
}

const demoNovelCount = Number(overviewMock.metrics.find((metric) => metric.label === "Potential Novel Observations")?.value ?? 0);

export async function loadShellStatus(): Promise<ShellStatus> {
  try {
    await api.health();
  } catch {
    return { healthy: false, label: "API Offline · Demo Mode", novelCount: demoNovelCount };
  }
  try {
    const dashboard = await api.dashboard();
    if (dashboard.total_observations === 0) {
      return { healthy: true, label: "API Online · No Data Yet", novelCount: demoNovelCount };
    }
    return { healthy: true, label: "AI Systems Operational", novelCount: dashboard.novel_observations };
  } catch {
    return { healthy: true, label: "AI Systems Operational", novelCount: demoNovelCount };
  }
}
