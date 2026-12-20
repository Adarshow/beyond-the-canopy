export function shannonIndex(counts: Record<string, number>): number | null {
  const values = Object.values(counts).filter((count) => count > 0);
  const total = values.reduce((sum, count) => sum + count, 0);
  if (total === 0) return null;
  return -values.reduce((sum, count) => {
    const p = count / total;
    return sum + p * Math.log(p);
  }, 0);
}

export function prettyTaxon(id: string): string {
  const raw = id.replace(/^taxon:/i, "").replace(/[_-]+/g, " ").trim();
  return raw.replace(/\b\w/g, (letter) => letter.toUpperCase()) || id;
}

export function hourLabel(hour: number): string {
  return `${String(hour).padStart(2, "0")}:00 UTC`;
}

export const METADATA_FIELDS = ["timestamp", "site_id", "habitat", "latitude", "longitude", "elevation", "season", "conditions"] as const;

export type MetadataField = (typeof METADATA_FIELDS)[number];

export function fieldPresent(value: unknown): boolean {
  return value != null && value !== "";
}
