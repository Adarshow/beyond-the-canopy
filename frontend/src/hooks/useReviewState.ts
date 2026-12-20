import { useCallback } from "react";
import type { MockCase } from "../types/api";
import { useLocalState } from "./useLocalState";

export type ReviewDecision = "verified" | "flagged" | "count_confirmed" | "split";

export const reviewLabel: Record<ReviewDecision, string> = {
  verified: "Verified",
  flagged: "Flagged for Review",
  count_confirmed: "Count Confirmed",
  split: "Split for Dual Review",
};

/** Researcher sign-off has no backend endpoint yet, so decisions are kept in this browser only. */
export function useReviewState(): [Record<string, ReviewDecision>, (observationId: string, decision: ReviewDecision | null) => void] {
  const [decisions, setDecisions] = useLocalState<Record<string, ReviewDecision>>("btc.reviewDecisions", {});
  const decide = useCallback(
    (observationId: string, decision: ReviewDecision | null) => {
      const next = { ...decisions };
      if (decision) next[observationId] = decision;
      else delete next[observationId];
      setDecisions(next);
    },
    [decisions, setDecisions],
  );
  return [decisions, decide];
}

/** Cluster IDs handed to taxonomists; kept in this browser only, like review decisions. */
export function useTaxonomistQueue(): [string[], (clusterId: string) => void] {
  const [queue, setQueue] = useLocalState<string[]>("btc.taxonomistQueue", []);
  const toggle = useCallback(
    (clusterId: string) => setQueue(queue.includes(clusterId) ? queue.filter((id) => id !== clusterId) : [...queue, clusterId]),
    [queue, setQueue],
  );
  return [queue, toggle];
}

export type InferenceMode = "real" | MockCase;

export function useInferenceMode() {
  return useLocalState<InferenceMode>("btc.inferenceMode", "real");
}
