import { useSearchParams } from "react-router-dom";

export function useSearchQuery(): string {
  const [params] = useSearchParams();
  return (params.get("q") ?? "").trim().toLowerCase();
}

export function matchesQuery(query: string, ...values: Array<string | null | undefined>): boolean {
  if (!query) return true;
  return values.some((value) => value?.toLowerCase().includes(query));
}
