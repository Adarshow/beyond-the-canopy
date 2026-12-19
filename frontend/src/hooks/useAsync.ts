import { useCallback, useEffect, useRef, useState } from "react";

export type AsyncState<T> = { status: "loading" } | { status: "ready"; value: T } | { status: "error"; error: Error };

/** Runs `load` on mount and whenever it changes; `reload` refreshes while keeping the current value on screen. */
export function useAsync<T>(load: () => Promise<T>): AsyncState<T> & { reload: () => void } {
  const [state, setState] = useState<AsyncState<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const lastLoad = useRef(load);

  useEffect(() => {
    let active = true;
    if (lastLoad.current !== load) {
      lastLoad.current = load;
      setState({ status: "loading" });
    } else {
      setState((current) => (current.status === "error" ? { status: "loading" } : current));
    }
    load().then(
      (value) => active && setState({ status: "ready", value }),
      (error: unknown) => active && setState({ status: "error", error: error instanceof Error ? error : new Error(String(error)) }),
    );
    return () => {
      active = false;
    };
  }, [load, attempt]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  return { ...state, reload };
}
