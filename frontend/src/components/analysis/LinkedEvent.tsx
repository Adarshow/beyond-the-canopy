import { useState } from "react";
import { useAsync } from "../../hooks/useAsync";
import { api } from "../../services/api";
import type { AnalysisResponse, Observation } from "../../types/api";
import { Button } from "../ui/Button";

async function linkedEvents() {
  const events = new Map<string, { audio: Observation[]; image: Observation[] }>();
  for (const item of await api.observations()) {
    if (!item.event_id || item.modality === "multimodal") continue;
    const event = events.get(item.event_id) ?? { audio: [], image: [] };
    event[item.modality].push(item);
    events.set(item.event_id, event);
  }
  return [...events].filter(([, event]) => event.audio.length && event.image.length);
}

export function LinkedEvent({ onResult }: { onResult: (result: AnalysisResponse) => void }) {
  const events = useAsync(linkedEvents);
  const [eventId, setEventId] = useState("");
  const [audio, setAudio] = useState("");
  const [image, setImage] = useState("");
  const [sameTarget, setSameTarget] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (events.status === "error") return <p role="alert">{events.error.message} <Button onClick={events.reload}>Retry loading linked events</Button></p>;
  if (events.status !== "ready" || !events.value.length) return null;
  const selected = events.value.find(([id]) => id === eventId)?.[1];
  async function analyze() {
    if (!selected) return;
    setBusy(true);
    try {
      onResult(await api.analyzeEvent(eventId, audio || selected.audio[0].id, image || selected.image[0].id, sameTarget));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Linked analysis failed.");
    } finally {
      setBusy(false);
    }
  }
  return <fieldset disabled={busy} className="border border-outline rounded p-gutter-md space-y-3">
    <legend className="px-2">Analyse a catalogued event</legend>
    <select aria-label="Linked event" className="bg-surface p-2" value={eventId} onChange={e => { setEventId(e.target.value); setAudio(""); setImage(""); setSameTarget(false); setError(""); }}>
      <option value="">Select event</option>
      {events.value.map(([id]) => <option key={id}>{id}</option>)}
    </select>
    {selected && <div className="flex flex-wrap items-center gap-gutter-md">
      {(["audio", "image"] as const).map(kind => <label key={kind} className="capitalize">{kind}
        <select className="block bg-surface p-2" value={(kind === "audio" ? audio : image) || selected[kind][0].id}
          onChange={e => { (kind === "audio" ? setAudio : setImage)(e.target.value); setSameTarget(false); }}>
          {selected[kind].map(item => <option value={item.id} key={item.id}>{item.file_path ?? item.id}</option>)}
        </select>
      </label>)}
      <label><input type="checkbox" checked={sameTarget} onChange={e => setSameTarget(e.target.checked)} /> Same animal</label>
      <Button onClick={analyze}>{busy ? "Analysing event…" : "Analyse linked evidence"}</Button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
