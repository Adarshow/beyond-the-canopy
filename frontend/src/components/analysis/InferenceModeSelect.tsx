import { useId } from "react";
import { useInferenceMode, type InferenceMode } from "../../hooks/useReviewState";
import { Icon } from "../ui/Icon";

const options: { value: InferenceMode; label: string }[] = [
  { value: "real", label: "Real models" },
  { value: "known", label: "Mock · Known species" },
  { value: "novel", label: "Mock · Novel pattern" },
  { value: "ambiguous", label: "Mock · Ambiguous" },
  { value: "noise", label: "Mock · Noise" },
  { value: "conflict", label: "Mock · Conflict (pairs)" },
];

/** Compact inline picker that sits beside upload controls; the choice is shared by every analysis page. */
export function InferenceModeSelect() {
  const [mode, setMode] = useInferenceMode();
  const id = useId();
  return (
    <div className="inline-flex items-center gap-gutter-xs">
      <Icon name="memory" className={`text-headline-sm ${mode === "real" ? "text-on-surface-variant" : "text-warning"}`} />
      <label htmlFor={id} className="font-label text-label-sm text-on-surface-variant whitespace-nowrap">
        Inference
      </label>
      <div className="relative">
        <select
          id={id}
          value={mode}
          onChange={(event) => setMode(event.target.value as InferenceMode)}
          title="Mock modes need the backend started with OOTY_ALLOW_MOCK=1"
          className={`appearance-none rounded bg-surface-container-low border py-1 pl-gutter-sm pr-gutter-lg font-label text-label-sm focus:ring-1 focus:ring-primary cursor-pointer ${
            mode === "real" ? "border-outline text-on-surface" : "border-warning/50 text-warning"
          }`}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value} className="bg-surface-container text-on-surface">
              {option.label}
            </option>
          ))}
        </select>
        <Icon name="expand_more" className="text-body-md text-on-surface-variant absolute right-1 top-1/2 -translate-y-1/2 pointer-events-none" />
      </div>
    </div>
  );
}
