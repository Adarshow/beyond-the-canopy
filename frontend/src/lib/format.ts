const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function formatShortDate(isoDate: string): string {
  return shortDate.format(new Date(`${isoDate.slice(0, 10)}T00:00:00Z`));
}

export function formatAgo(timestamp: string | null | undefined, now = Date.now()): string {
  if (!timestamp) return "Time unknown";
  const date = new Date(timestamp);
  const minutes = Math.floor((now - date.getTime()) / 60_000);
  if (Number.isNaN(minutes)) return "Time unknown";
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m ago`;
  if (minutes < 7 * 24 * 60) return `${Math.floor(minutes / (24 * 60))}d ago`;
  return longDate.format(date);
}

export function shortId(id: string): string {
  const cluster = /^BIO-([AI])([0-9a-f]{16})$/i.exec(id);
  if (cluster) return `${cluster[1].toUpperCase() === "A" ? "AC" : "VC"}-${cluster[2].slice(0, 4).toUpperCase()}`;
  const generated = /^([A-Z]+)-([0-9a-f]{32})$/i.exec(id);
  if (generated) return `${generated[1]}-${generated[2].slice(0, 6).toUpperCase()}`;
  return id.length > 18 ? `${id.slice(0, 16)}…` : id;
}

export function formatCount(value: number): string {
  return value.toLocaleString("en-US");
}

export function formatSignedPercent(value: number): string {
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
}

export function percentOf(part: number, total: number): number {
  return total > 0 ? (100 * part) / total : 0;
}

export function formatRatio(value: number | null | undefined, digits = 1): string {
  return value == null ? "—" : `${(value * 100).toFixed(digits)}%`;
}

export function formatScore(value: number | null | undefined): string {
  return value == null ? "—" : value.toFixed(2);
}

export function formatDuration(seconds: number, precise = true): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  const secondsLabel = precise ? rest.toFixed(1).padStart(4, "0") : String(Math.floor(rest)).padStart(2, "0");
  return `${String(minutes).padStart(2, "0")}:${secondsLabel}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
}

const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

export function formatClock(timestamp: string | null | undefined): string {
  if (!timestamp) return "—";
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? "—" : `${clock.format(date)} UTC`;
}

export function formatCoordinates(latitude: number, longitude: number): string {
  const lat = `${Math.abs(latitude).toFixed(2)}°${latitude >= 0 ? "N" : "S"}`;
  const lon = `${Math.abs(longitude).toFixed(2)}°${longitude >= 0 ? "E" : "W"}`;
  return `${lat}, ${lon}`;
}
