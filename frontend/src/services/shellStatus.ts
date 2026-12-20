import { api } from "./api";

export interface ShellStatus {
  healthy: boolean;
  label: string;
  novelCount: number;
}


export async function loadShellStatus(): Promise<ShellStatus> {
  try {
    await api.health();
  } catch {
    return { healthy: false, label: "API offline", novelCount: 0 };
  }
  try {
    const dashboard = await api.dashboard();
    if (dashboard.total_observations === 0) {
      return { healthy: true, label: "API Online · No Data Yet", novelCount: 0 };
    }
    return { healthy: true, label: "API online", novelCount: dashboard.novel_observations };
  } catch {
    return { healthy: false, label: "Catalogue unavailable", novelCount: 0 };
  }
}
