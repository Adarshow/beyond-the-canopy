import { useLocalState } from "../../hooks/useLocalState";
import type { ObservationMetadata } from "../../types/api";

interface Props {
  value: ObservationMetadata;
  onChange: (value: ObservationMetadata) => void;
}

export function FieldMetadata({ value, onChange }: Props) {
  const [omitGps] = useLocalState("btc.omitGps", false);
  return <details className="rounded border border-outline p-gutter-md">
    <summary className="cursor-pointer font-label">Field metadata (optional)</summary>
    <div className="grid @[28rem]:grid-cols-3 gap-gutter-md mt-gutter-md">
      {(["site_id", "event_id", "habitat", "season", "conditions", "elevation", "latitude", "longitude"] as const)
        .filter(key => !omitGps || (key !== "latitude" && key !== "longitude"))
        .map(key => {
          const numeric = ["elevation", "latitude", "longitude"].includes(key);
          return <label key={key} className="capitalize text-body-sm">{key === "elevation" ? "Elevation (m)" : key.replace("_", " ")}
            <input className="block w-full p-2 bg-surface border border-outline rounded" type={numeric ? "number" : "text"} step="any" value={value[key] ?? ""}
              onChange={event => onChange({ ...value, [key]: event.target.value === "" ? null : numeric ? Number(event.target.value) : event.target.value })} />
          </label>;
        })}
      <label className="text-body-sm">Recorded at (local time)
        <input className="block w-full p-2 bg-surface border border-outline rounded" type="datetime-local"
          onChange={event => onChange({ ...value, timestamp: event.target.value ? new Date(event.target.value).toISOString() : null })} />
      </label>
    </div>
  </details>;
}
