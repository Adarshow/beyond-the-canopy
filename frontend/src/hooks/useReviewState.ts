import { useEffect, useState } from "react";
import { api, clearApiCache } from "../services/api";
import type { ReviewDecision } from "../types/api";
import { useAsync } from "./useAsync";
export type { ReviewDecision } from "../types/api";

export const reviewLabel: Record<ReviewDecision, string> = {
  verified: "Verified",
  flagged: "Flagged for Review",
  count_confirmed: "Count Confirmed",
  split: "Split for Dual Review",
};

function useReviews() {
  const state = useAsync(api.reviews);
  const [error, setError] = useState("");
  const reload = state.reload;
  useEffect(() => {
    window.addEventListener("btc:reviews", reload);
    return () => window.removeEventListener("btc:reviews", reload);
  }, [reload]);

  async function save(request: Promise<unknown>) {
    try {
      await request;
      setError("");
      clearApiCache();
      window.dispatchEvent(new Event("btc:reviews"));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Review could not be saved.");
    }
  }
  return { data: state.status === "ready" ? state.value : undefined, save, error: error || (state.status === "error" ? state.error.message : "") };
}

export function useReviewState() {
  const { data, save, error } = useReviews();
  const decide = (id: string, decision: ReviewDecision | null) => save(api.review(id, decision));
  return [data?.observations ?? {}, decide, error] as const;
}

export function useTaxonomistQueue() {
  const { data, save, error } = useReviews();
  const queue = data?.clusters ?? [];
  const toggle = (id: string) => save(api.assign(id, !queue.includes(id)));
  return [queue, toggle, error] as const;
}
