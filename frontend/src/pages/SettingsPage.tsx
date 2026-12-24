import { useState } from "react";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { useAsync } from "../hooks/useAsync";
import { useLocalState } from "../hooks/useLocalState";
import { api } from "../services/api";

export function SettingsPage() {
  const settings = useAsync(api.settings);
  const [name, saveName] = useLocalState("btc.researcher", "Researcher");
  const [badges, saveBadges] = useLocalState("btc.novelBadges", true);
  const [contrast, saveContrast] = useLocalState("btc.contrast", false);
  const [omitGps, saveOmitGps] = useLocalState("btc.omitGps", false);
  const [floor, setFloor] = useState<number>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    if (floor === undefined) return;
    setBusy(true);
    try {
      await api.saveConfidence(floor);
      setMessage("Confidence floor saved for future analyses.");
      settings.reload();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <PageHeader title="Settings" description="Manage inference thresholds and preferences for this workspace." />
    <div className="grid gap-gutter-lg @[40rem]:grid-cols-2">
      <Card className="space-y-4">
        <h2 className="font-headline text-headline-md">Researcher profile</h2>
        <label className="block">Display name in this browser
          <input className="block w-full min-w-0 bg-surface border border-outline rounded p-2 mt-2" maxLength={80} value={name} onChange={event => saveName(event.target.value)} />
        </label>
      </Card>
      <Card className="space-y-4">
        <h2 className="font-headline text-headline-md">Model configuration</h2>
        {settings.status === "ready" ? <>
          <p>Audio encoder · {settings.value.audio_encoder}<br />Image encoder · {settings.value.image_encoder}</p>
          <label className="block">Known-species confidence floor · {Math.round(100 * (floor ?? settings.value.known))}%
            <input type="range" className="block w-full my-2" min={settings.value.margin} max={1} step={0.01} value={floor ?? settings.value.known} onChange={event => {setFloor(Number(event.target.value)); setMessage("");}} />
          </label>
          <Button onClick={save} disabled={busy || floor === undefined}>Save confidence floor</Button>
        </> : settings.status === "error" ? <p>{settings.error.message} <Button onClick={settings.reload}>Retry</Button></p> : <p>Reading model configuration…</p>}
        {message && <p role="status">{message}</p>}
      </Card>
      <Card className="space-y-4">
        <h2 className="font-headline text-headline-md">Upload privacy</h2>
        <label><input type="checkbox" checked={omitGps} onChange={event => saveOmitGps(event.target.checked)} /> Omit entered GPS coordinates from uploads in this browser</label>
        <p className="text-on-surface-variant">Uploaded media retains its embedded metadata.</p>
      </Card>
      <Card className="space-y-4">
        <h2 className="font-headline text-headline-md">Notifications and accessibility</h2>
        <label className="block"><input type="checkbox" checked={badges} onChange={event => saveBadges(event.target.checked)} /> Show the novelty count in navigation</label>
        <label className="block"><input type="checkbox" checked={contrast} onChange={event => saveContrast(event.target.checked)} /> Increase text contrast and keyboard focus visibility</label>
      </Card>
    </div>
  </>;
}
