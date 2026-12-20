import { useCallback, useEffect, useRef, useState } from "react";
import type { RunState } from "../components/analysis/RunNotice";
import { submitAnalysis, type AnalysisFiles } from "../services/analysisRuns";
import type { AnalysisResponse, Modality, ObservationMetadata } from "../types/api";
import { useInferenceMode } from "./useReviewState";

export function useObjectUrls() {
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);
  return useCallback((file: File) => {
    const url = URL.createObjectURL(file);
    urls.current.push(url);
    return url;
  }, []);
}

export function useAnalysisRun() {
  const [mode] = useInferenceMode();
  const [state, setState] = useState<RunState>({ phase: "idle" });

  const runFiles = useCallback(
    async (files: AnalysisFiles, label: string, metadata?: ObservationMetadata): Promise<AnalysisResponse | null> => {
      setState({ phase: "running", message: `Analysing ${label} with ${mode === "real" ? "the real inference pipeline" : `mock “${mode}” inference`}…` });
      try {
        const result = await submitAnalysis({ files, mode, metadata });
        setState({ phase: "done", message: `${label} analysed in ${Math.round(result.inference_ms).toLocaleString()} ms and saved as a new observation.` });
        return result;
      } catch (error) {
        setState({ phase: "error", message: error instanceof Error ? error.message : "Analysis failed." });
        return null;
      }
    },
    [mode],
  );

  const run = useCallback(
    (file: File, modality: Modality, metadata?: ObservationMetadata, label = file.name) => runFiles({ [modality]: file }, label, metadata),
    [runFiles],
  );

  return { state, setState, run, runFiles, mode, busy: state.phase === "running" };
}
