import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { GhostCharts, percent } from "../components/ghost/GhostCharts";
import { ClassificationLabel, GhostEvidenceDialog, GhostInvestigations, type OpenEvidence } from "../components/ghost/GhostInvestigations";
import { GhostMethods } from "../components/ghost/GhostReports";
import { GhostFieldPlan } from "../components/ghost/GhostFieldPlan";
import { Icon } from "../components/ui/Icon";
import { useAsync } from "../hooks/useAsync";
import { ghostExport, loadGhostCases, loadGhostPopulation } from "../services/ghost";
import type { Classification, GhostCase, GhostDashboard, Wave } from "../types/ghost";
import "./ghost-population.css";

const views = {
  overview: ["Overview", "insights"],
  investigations: ["Investigations", "travel_explore"],
  field: ["Field verification", "assignment"],
  methods: ["Methods & data", "science"],
} as const;
type View = keyof typeof views;

function MissionOverview({ data, cases, open, investigate }: {
  data: GhostDashboard; cases: GhostCase[]; open: OpenEvidence; investigate: () => void;
}) {
  const overview = data.overview, plan = data.verification_plan;
  const metrics = [
    ["location_searching", "BLIND sites", overview.blind_sites.toString(), `${overview.blind_predictions.toLocaleString()} independent estimates`],
    ["trending_down", "Likely local losses", overview.classification_counts.likely_genuine_loss.toString(), "W0 → W3 site–species pairs"],
    ["radar", "Potential ghost populations", overview.classification_counts.ghost_population.toString(), "Declining detections, persistent occupancy"],
    ["assignment_turned_in", "Field budget", plan.status === "optimal" ? `${plan.spent} / ${plan.budget}` : "—", plan.status === "optimal" ? `${plan.selected.length} sites across 3 regions` : "Plan infeasible"],
  ];
  const focusTypes: Classification[] = ["likely_genuine_loss", "ghost_population", "misleading_increase"];
  const examples = focusTypes.flatMap((classification) => {
    const example = cases.filter((row) => row.split === "BLIND" && row.classification === classification).sort((a, b) => {
      if (classification === "likely_genuine_loss") return b.local_loss_probability - a.local_loss_probability;
      if (classification === "ghost_population") return b.occupied_both_endpoints - a.occupied_both_endpoints;
      return a.local_gain_probability - b.local_gain_probability;
    })[0];
    return example ? [example] : [];
  });
  return (
    <div className="ghost-stack">
      <div className="ghost-kpis" aria-label="Mission metrics">{metrics.map(([icon, label, value, description]) => (
        <div className="ghost-kpi" key={label}>
          <div className="ghost-kpi-heading"><span>{label}</span><Icon name={icon} /></div>
          <strong>{value}</strong><span className="ghost-caption">{description}</span>
        </div>
      ))}</div>
      <GhostCharts data={data} />
      {!!examples.length && <section className="ghost-card">
        <div className="ghost-card-header">
          <div><h2>Cases to investigate</h2><p>BLIND examples with evidence available at survey level.</p></div>
          <button type="button" className="ghost-text-button" onClick={investigate}>Browse all cases <Icon name="arrow_forward" /></button>
        </div>
        <div className="ghost-case-grid">
          {examples.map((item) => <button type="button" className="ghost-case" key={`${item.site_id}/${item.species_id}`}
            onClick={() => open(item.site_id, item.species_id, "W3")}>
            <ClassificationLabel value={item.classification} />
            <strong>{item.site_id} · {item.species_id}</strong>
            <span>{item.region} · W0 {percent(item.waves[0].occupancy_probability)} → W3 {percent(item.waves[3].occupancy_probability)} occupancy</span>
            <span>Raw detection rate {percent(item.waves[0].raw_detection_rate)} → {percent(item.waves[3].raw_detection_rate)}</span>
            <span className="ghost-emphasis">Inspect W3 evidence <Icon name="arrow_outward" /></span>
          </button>)}
        </div>
      </section>}
      <section className="ghost-card">
        <div className="ghost-card-header"><div><h2>Regional verification priority</h2><p>Ranked by mean conservation-weighted utility per BLIND site.</p></div></div>
        <div className="ghost-scroll"><table className="ghost-table ghost-regional-table">
          <thead><tr><th scope="col">Region</th><th scope="col">Mean utility</th><th scope="col">Likely losses</th><th scope="col">Potential ghosts</th></tr></thead>
          <tbody>{overview.region_priorities.map((row) => <tr key={row.region}><th scope="row">{row.region}</th>
            <td className="ghost-mono">{row.mean_site_utility.toFixed(3)}</td><td>{row.likely_losses}</td><td>{row.ghost_populations}</td>
          </tr>)}</tbody>
        </table></div>
      </section>
    </div>
  );
}

export default function GhostPopulationPage() {
  const dashboard = useAsync(loadGhostPopulation);
  const cases = useAsync(loadGhostCases);
  const [params, setParams] = useSearchParams();
  const [selection, setSelection] = useState<{ site: string; species: string; wave: Wave } | null>(null);
  const requested = params.get("view") ?? "";
  const query = (params.get("q") ?? "").trim().toLowerCase();
  const view: View = query ? "investigations" : Object.hasOwn(views, requested) ? requested as View : "overview";
  const show = (next: View) => setParams((current) => {
    const updated = new URLSearchParams(current);
    if (next === "overview") updated.delete("view");
    else updated.set("view", next);
    if (next !== "investigations") updated.delete("q");
    return updated;
  });
  const open: OpenEvidence = (site, species, wave) => setSelection({ site, species, wave });
  return (
    <div className="ghost-page ghost-stack">
      <div className="ghost-hero">
        <div>
          <p className="ghost-eyebrow"><Icon name="radar" /> Mission 02 · Bonus mission</p>
          <h1>Ghost Population</h1>
          <p>Estimate where species persist, where they may have disappeared, and how much of the apparent change follows the monitoring system.</p>
        </div>
        {dashboard.status === "ready" && <a className="ghost-button ghost-button-primary" href={ghostExport("mission.zip")}>
          <Icon name="download" /> Download mission results
        </a>}
      </div>
      <nav className="ghost-nav" aria-label="Ghost Population views">
        {(Object.entries(views) as [View, (typeof views)[View]][]).map(([key, [label, icon]]) => <button key={key}
          type="button" aria-current={key === view ? "page" : undefined} onClick={() => show(key)}><Icon name={icon} />{label}</button>)}
      </nav>
      {dashboard.status === "loading" && <div className="ghost-card ghost-empty" role="status"><Icon name="hourglass_top" /> Loading offline analysis. The first run fits and validates the models.</div>}
      {dashboard.status === "error" && <div className="ghost-card ghost-empty" role="alert">
        {dashboard.error.message} <button type="button" className="ghost-text-button" onClick={dashboard.reload}>Retry analysis</button>
      </div>}
      {dashboard.status === "ready" && view === "overview" && <MissionOverview data={dashboard.value}
        cases={cases.status === "ready" ? cases.value : []} open={open} investigate={() => show("investigations")} />}
      {dashboard.status === "ready" && view === "methods" && <GhostMethods data={dashboard.value} />}
      {dashboard.status === "ready" && view === "field" && <GhostFieldPlan initial={dashboard.value.verification_plan} open={open} />}
      {view === "investigations" && <>
        <div className="ghost-investigation-head"><a className="ghost-button" href={ghostExport("occupancy.csv?split=BLIND")}><Icon name="download" /> BLIND predictions CSV</a></div>
        {cases.status === "ready" && <GhostInvestigations cases={cases.value} open={open} query={query} />}
        {cases.status === "loading" && <div className="ghost-card ghost-empty" role="status">Loading occupancy predictions…</div>}
      </>}
      {(view === "investigations" || view === "overview") && cases.status === "error" && <div className="ghost-card ghost-empty" role="alert">
        {cases.error.message} <button type="button" className="ghost-text-button" onClick={cases.reload}>Retry occupancy lookup</button>
      </div>}
      {selection && <GhostEvidenceDialog key={`${selection.site}/${selection.species}`}
        selection={selection} close={() => setSelection(null)} changeWave={(wave) => setSelection({ ...selection, wave })} />}
    </div>
  );
}
