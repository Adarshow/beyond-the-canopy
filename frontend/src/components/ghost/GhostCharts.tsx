import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { axisTick, tooltipStyle } from "../charts/chartTheme";
import { Icon } from "../ui/Icon";
import { regions, waves, type GhostDashboard, type Modality, type Scope } from "../../types/ghost";

export function percent(value: number | null | undefined, digits = 0) {
  if (value == null) return "—";
  const display = (value * 100).toFixed(digits);
  if (value > 0 && Number(display) === 0) return `<${(10 ** -digits).toFixed(digits)}%`;
  if (value < 1 && Number(display) === 100) return `>${(100 - 10 ** -digits).toFixed(digits)}%`;
  return `${display}%`;
}
export const signed = (value: number, digits = 2) => `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(digits)}`;
export const readable = (value: string) => value.replaceAll("_", " ");

const colors = { NORTH: "#68d5ad", CENTRAL: "#f2b471", SOUTH: "#8ebce9" };
const grid = "#2a3a33";
const rawColor = "#eab578";
const correctedColor = "#7fe0ad";

export function GhostCharts({ data }: { data: GhostDashboard }) {
  const [region, setRegion] = useState<Scope>("SOUTH");
  const [modality, setModality] = useState<Modality>("all");
  const [endWave, setEndWave] = useState<"W1" | "W2" | "W3">("W2");
  const uptime = (region: Scope, wave: typeof waves[number]) => data.coverage.find(
    (point) => point.region === region && point.wave === wave && point.split === "ALL" && point.modality === modality,
  )?.uptime ?? null;
  const coverage = waves.map((wave) => ({
    wave, NORTH: uptime("NORTH", wave), CENTRAL: uptime("CENTRAL", wave), SOUTH: uptime("SOUTH", wave),
  }));
  const trends = data.trends.filter((point) => point.region === region && point.split === "BLIND");
  const focus = trends.find((point) => point.wave === endWave);
  const attribution = data.attribution.find((point) => point.region === region && point.end_wave === endWave);
  return (
    <>
      <div className="ghost-charts">
        <section className="ghost-card" aria-labelledby="ghost-richness">
          <div className="ghost-card-header">
            <div>
              <h2 id="ghost-richness">Raw vs. corrected richness</h2>
              <p>Mean species per BLIND site</p>
            </div>
            <label className="ghost-select-compact">
              <span className="sr-only">Richness region</span>
              <select value={region} onChange={(event) => setRegion(event.target.value as Scope)}>
                {["ALL", ...regions].map((r) => <option key={r} value={r}>{r === "ALL" ? "All regions" : r}</option>)}
              </select>
            </label>
          </div>
          <div className="ghost-legend">
            <span><i style={{ background: rawColor }} /> Raw detections</span>
            <span><i style={{ background: correctedColor }} /> Expected occupancy</span>
          </div>
          <div className="ghost-chart" role="img" aria-label={trends.map((point) =>
            `${point.wave}: ${point.detected_richness.toFixed(2)} detected and ${point.expected_richness.toFixed(2)} expected species per site`).join(". ")}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trends} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={grid} strokeDasharray="3 5" />
                <XAxis dataKey="wave" axisLine={false} tickLine={false} tick={axisTick} padding={{ left: 8, right: 8 }} />
                <YAxis domain={[0, 10]} width={32} tick={axisTick} axisLine={false} tickLine={false} />
                <Tooltip {...tooltipStyle} formatter={(value) => Number(value).toFixed(2)} />
                <Line name="Raw detections" type="linear" dataKey="detected_richness" stroke={rawColor} strokeDasharray="5 4" strokeWidth={2} dot={{ r: 4 }} isAnimationActive={false} />
                <Line name="Expected occupancy" type="linear" dataKey="expected_richness" stroke={correctedColor} strokeWidth={3} dot={{ r: 4 }} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          {focus && <div className="ghost-chart-note"><Icon name="query_stats" /> {focus.wave} · {focus.detected_richness.toFixed(2)} detected · {focus.expected_richness.toFixed(2)} expected species per site</div>}
        </section>

        <section className="ghost-card" aria-labelledby="ghost-coverage">
          <div className="ghost-card-header">
            <div><h2 id="ghost-coverage">Monitoring uptime</h2><p>Active minutes ÷ verified scheduled minutes</p></div>
            <label className="ghost-select-compact">
              <span className="sr-only">Survey modality</span>
              <select value={modality} onChange={(event) => setModality(event.target.value as Modality)}>
                <option value="all">All modalities</option><option value="audio">Audio</option><option value="camera">Camera</option>
              </select>
            </label>
          </div>
          <div className="ghost-legend">
            {regions.map((r) => <span key={r}><i style={{ background: colors[r] }} />{r}</span>)}
          </div>
          <div className="ghost-chart" role="img" aria-label={coverage.map((point) =>
            `${point.wave}: ${regions.map((r) => `${r} ${percent(point[r])}`).join(", ")}`).join(". ")}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={coverage} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={grid} strokeDasharray="3 5" />
                <XAxis dataKey="wave" axisLine={false} tickLine={false} tick={axisTick} padding={{ left: 8, right: 8 }} />
                <YAxis domain={[0, 1]} ticks={[0, .25, .5, .75, 1]} width={41} tickFormatter={(p) => percent(p)} tick={axisTick} axisLine={false} tickLine={false} />
                <Tooltip {...tooltipStyle} formatter={(value) => percent(Number(value), 1)} />
                {regions.map((r) => <Line key={r} type="linear" dataKey={r} stroke={colors[r]} strokeWidth={2.5} dot={{ r: 4 }} isAnimationActive={false} />)}
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="ghost-chart-note"><Icon name="schedule" /> W3 · {regions.map((r) => `${r} ${percent(coverage[3][r], 1)}`).join(" · ")}</div>
        </section>
      </div>

      {attribution && (
        <section className="ghost-card ghost-attribution">
          <div className="ghost-card-header">
            <div><h2>Change under comparable monitoring</h2><p>Model-implied detected species per site in {region === "ALL" ? "all regions" : region}</p></div>
            <label className="ghost-select-compact">
              <span className="sr-only">Comparison wave</span>
              <select value={endWave} onChange={(event) => setEndWave(event.target.value as typeof endWave)}>
                <option>W1</option><option>W2</option><option>W3</option>
              </select>
            </label>
          </div>
          <div className="ghost-scenario">
            <div><span>W0 estimate</span><strong>{attribution.baseline_expected_detections.toFixed(2)}</strong></div>
            <div><span>{endWave} with W0 monitoring</span><strong>{attribution.followup_with_baseline_monitoring.toFixed(2)}</strong></div>
            <div><span>{endWave} with its own monitoring</span><strong>{attribution.followup_expected_detections.toFixed(2)}</strong></div>
          </div>
          <p className="ghost-caption">Estimated contributions to the change in detections · Monitoring {signed(attribution.monitoring_component)} · Occupancy {signed(attribution.occupancy_component)}</p>
        </section>
      )}
    </>
  );
}
