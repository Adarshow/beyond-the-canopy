import { useEffect, useState } from "react";
import { summarizeAudio, type AudioSummary } from "../lib/audio";

/** Decodes a local file or media URL in the browser; returns undefined while decoding or when decoding fails. */
export function useAudioSummary(source: File | string | undefined): AudioSummary | undefined {
  const [state, setState] = useState<{ source?: File | string; summary?: AudioSummary }>({});

  useEffect(() => {
    if (!source) return;
    let active = true;
    const read = typeof source === "string" ? fetch(source).then((response) => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(String(response.status))))) : source.arrayBuffer();
    read
      .then((buffer) => summarizeAudio(buffer))
      .then(
        (summary) => active && setState({ source, summary }),
        () => active && setState({ source }),
      );
    return () => {
      active = false;
    };
  }, [source]);

  return state.source === source ? state.summary : undefined;
}
