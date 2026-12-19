import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";

const PARAM = "observation";

export function useObservationDrawer() {
  const [params, setParams] = useSearchParams();
  const id = params.get(PARAM);

  const open = useCallback(
    (observationId: string) =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.set(PARAM, observationId);
        return next;
      }),
    [setParams],
  );

  const close = useCallback(
    () =>
      setParams((current) => {
        const next = new URLSearchParams(current);
        next.delete(PARAM);
        return next;
      }),
    [setParams],
  );

  return { id, open, close };
}
