import { useCallback, useEffect, useRef, useState } from "react";
import { useLocalState } from "./useLocalState";
import type { RunState } from "../components/analysis/RunNotice";
import { submitAnalysis, type AnalysisFiles } from "../services/analysisRuns";
import type { AnalysisResponse, Modality, ObservationMetadata } from "../types/api";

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
  const [fieldMetadata, setFieldMetadata] = useState<ObservationMetadata>({});
  const [omitGps] = useLocalState("btc.omitGps", false);
  const [state, setState] = useState<RunState>({ phase: "idle" });

  const runFiles = useCallback(
    async (files: AnalysisFiles, label: string, metadata?: ObservationMetadata): Promise<AnalysisResponse | null> => {
      setState({ phase: "running", message: `Analysing ${label}…` });
      try {
        const submitted = { ...fieldMetadata, ...metadata };
        if (omitGps) {
          delete submitted.latitude;
          delete submitted.longitude;
        }
        const result = await submitAnalysis({ files, metadata: submitted });
        setState({ phase: "done", message: `${label} analysed in ${Math.round(result.inference_ms).toLocaleString()} ms and saved as a new observation.` });
        return result;
      } catch (error) {
        setState({ phase: "error", message: error instanceof Error ? error.message : "Analysis failed." });
        return null;
      }
    },
    [fieldMetadata, omitGps],
  );

  const run = useCallback(
    (file: File, modality: Modality, metadata?: ObservationMetadata, label = file.name) => runFiles({ [modality]: file }, label, metadata),
    [runFiles],
  );

  return { fieldMetadata, setFieldMetadata, state, setState, run, runFiles, busy: state.phase === "running" };
}
