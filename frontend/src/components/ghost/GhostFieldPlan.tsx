import { useCallback, useState } from "react";
import { useAsync } from "../../hooks/useAsync";
import { ghostExport, loadGhostPlan, loadGhostSites, planQuery } from "../../services/ghost";
import { regions, type FieldSite, type Plan, type PlanScenario } from "../../types/ghost";
import { Icon } from "../ui/Icon";
import { percent } from "./GhostCharts";
import type { OpenEvidence } from "./GhostInvestigations";

const modalityNames = { audio: "Acoustic survey", camera: "Camera-trap survey" };

function SiteSurvey({ site, open }: { site: FieldSite; open: OpenEvidence }) {
  const [preferred, alternate] = site.survey_options;
  if (!preferred) return <span>Survey evidence unavailable</span>;
  return (
    <div className="ghost-survey-design">
      <strong>{modalityNames[preferred.modality]}</strong>
      <span className="ghost-caption">{preferred.gain_bits.toFixed(3)} bits expected information per weighted species</span>
      <details className="ghost-disclosure">
        <summary>Survey evidence</summary>
        {alternate && <p className="ghost-caption">{modalityNames[alternate.modality]} · {alternate.gain_bits.toFixed(3)} bits</p>}
        <p className="ghost-caption">{preferred.regional_fallback_species
          ? `Regional W3 conditions used for ${preferred.regional_fallback_species} of ${preferred.species_count} species.`
          : "Calibrated using eligible W3 surveys at this site."}</p>
        <ul>
          {preferred.targets.map((target) => <li key={target.species_id} className="ghost-survey-target">
            <button type="button" className="ghost-text-button" onClick={() => open(site.site_id, target.species_id, "W3")}>{target.species_id}</button>
            <span>Current occupancy {percent(target.prior_occupancy)} · after a positive {percent(target.posterior_if_positive)} · after a negative {percent(target.posterior_if_negative)}</span>
            <span className="ghost-caption">Per-survey detection if occupied {percent(target.p1)} · false alarm {percent(target.p0)} · {target.support_count} {target.support} examples</span>
          </li>)}
        </ul>
      </details>
    </div>
  );
}

export function GhostFieldPlan({ initial, open }: { initial: Plan; open: OpenEvidence }) {
  const initialScenario = { budget: initial.budget, required: [], excluded: [] };
  const [draft, setDraft] = useState<PlanScenario>(initialScenario);
  const [applied, setApplied] = useState<PlanScenario>(initialScenario);
  const [siteId, setSiteId] = useState("");
  const sites = useAsync(loadGhostSites);
  const load = useCallback(() => (
    applied.budget === initial.budget && !applied.required.length && !applied.excluded.length
      ? Promise.resolve(initial) : loadGhostPlan(applied)
  ), [applied, initial]);
  const plan = useAsync(load);
  const result = plan.status === "ready" && planQuery(plan.value) === planQuery(applied) ? plan.value : null;
  const pending = planQuery(draft) !== planQuery(applied);
  const availableSites = sites.status === "ready" ? sites.value.filter((site) =>
    !draft.required.includes(site.site_id) && !draft.excluded.includes(site.site_id)) : [];

  const constrain = (kind: "required" | "excluded") => {
    if (!availableSites.some((site) => site.site_id === siteId)) return;
    setDraft((previous) => ({ ...previous, [kind]: [...previous[kind], siteId] }));
    setSiteId("");
  };

  return (
    <section className="ghost-card">
      <div className="ghost-card-header">
        <div><h2>Field verification plan</h2><p>Adapt the optimum to site access and compare the information expected from an acoustic or camera visit.</p></div>
        {result?.status === "optimal" && <a className="ghost-button" href={ghostExport(`verification-plan.csv?${planQuery(result)}`)}>
          <Icon name="download" /> Plan CSV
        </a>}
      </div>
      <form className="ghost-field-controls" onSubmit={(event) => { event.preventDefault(); setApplied(draft); }}>
        <div className="ghost-budget-form">
          <label htmlFor="ghost-budget">Field budget <output htmlFor="ghost-budget">{draft.budget} units</output></label>
          <input id="ghost-budget" type="range" min="0" max="30" step="1" value={draft.budget}
            onChange={(event) => setDraft((previous) => ({ ...previous, budget: Number(event.target.value) }))} />
          <button className="ghost-button ghost-button-primary" type="submit" disabled={!pending}>Optimize plan</button>
        </div>
        <div className="ghost-scenario-controls">
          <label className="ghost-select-compact" htmlFor="ghost-plan-site">Site access
            <select id="ghost-plan-site" value={siteId} onChange={(event) => setSiteId(event.target.value)} disabled={sites.status !== "ready"}>
              <option value="">Select a BLIND site</option>
              {availableSites.map((site) => <option key={site.site_id} value={site.site_id}>{site.site_id} · {site.region} · {site.cost} units</option>)}
            </select>
          </label>
          <button className="ghost-button" type="button" disabled={!siteId} onClick={() => constrain("required")}>Require visit</button>
          <button className="ghost-button" type="button" disabled={!siteId} onClick={() => constrain("excluded")}>Mark unavailable</button>
        </div>
        {sites.status === "error" && <p role="alert" className="ghost-caption">{sites.error.message} <button type="button" className="ghost-text-button" onClick={sites.reload}>Retry sites</button></p>}
        {!!(draft.required.length + draft.excluded.length) && <ul className="ghost-scenario-tags" aria-label="Site access constraints">
          {(["required", "excluded"] as const).flatMap((key) => draft[key].map((site) => (
            <li key={site} className="ghost-pill">
              {site} · {key === "required" ? "required" : "unavailable"}
              <button type="button" aria-label={`Clear constraint for ${site}`}
                onClick={() => setDraft((previous) => ({ ...previous, [key]: previous[key].filter((id) => id !== site) }))}>
                <Icon name="close" />
              </button>
            </li>
          )))}
        </ul>}
        {pending && <p className="ghost-caption" role="status">Apply your changes to update the current plan and CSV.</p>}
      </form>
      {plan.status === "error" && <p role="alert">{plan.error.message} <button className="ghost-text-button" type="button" onClick={plan.reload}>Retry</button></p>}
      {plan.status !== "error" && !result && <p role="status">Optimizing verification sites…</p>}
      {result?.status === "infeasible" && <p className="ghost-empty" role="status">{result.minimum_budget == null
        ? `Fewer than two eligible sites remain in ${result.blocked_regions.join(", ")}.`
        : `A minimum of ${result.minimum_budget} units is needed with these site access constraints.`}</p>}
      {result?.status === "optimal" && (
        <>
          <div className="ghost-plan-summary">
            <div>
              <p className="ghost-caption">Units allocated</p>
              <strong>{result.spent}<span> / {result.budget}</span></strong>
              <progress value={result.spent} max={result.budget}>{result.spent} of {result.budget}</progress>
              <p className="ghost-caption">{result.remaining} units available · {result.selected.length} BLIND sites · {result.utility.toFixed(2)} total utility</p>
            </div>
            <div className="ghost-plan-constraints" aria-label="Verified field constraints">
              <span><Icon name="check_circle" /> {result.spent} units within the {result.budget}-unit budget</span>
              <span><Icon name="check_circle" /> {result.selected.length} distinct BLIND sites</span>
              {regions.map((region) => <span key={region}><Icon name="check_circle" /> {region} · {result.region_counts[region]} sites (minimum 2)</span>)}
            </div>
          </div>
          {result.comparison && <div className="ghost-scenario-change" role="status">
            <strong>Change from the budget-only plan</strong>
            <span>{result.comparison.utility_difference.toFixed(3)} utility foregone at the same budget</span>
            <span>Added {result.comparison.added.join(", ") || "none"} · Removed {result.comparison.removed.join(", ") || "none"}</span>
          </div>}
          <div className="ghost-scroll">
            <table className="ghost-table">
              <thead><tr><th scope="col">Site</th><th scope="col">Region</th><th scope="col">Cost</th><th scope="col">Utility</th>
                <th scope="col">Priority species and drivers</th><th scope="col">Suggested next survey</th></tr></thead>
              <tbody>{result.selected.map((site) => <tr key={site.site_id}>
                <th scope="row" className="ghost-id">{site.site_id}{result.required.includes(site.site_id) && <span className="ghost-row-meta">Required</span>}</th>
                <td>{site.region}</td><td className="ghost-mono">{site.cost}</td><td className="ghost-mono">{site.utility.toFixed(3)}</td>
                <td><div className="ghost-plan-species">{site.priority_species.map((sp) => <button type="button" key={sp.species_id}
                  className="ghost-text-button" aria-label={`Inspect ${site.site_id} ${sp.species_id}, ${sp.reason}, conservation weight ${sp.conservation_weight}`}
                  onClick={() => open(site.site_id, sp.species_id, "W3")}><span className="ghost-id">{sp.species_id}</span><span>{sp.reason} · weight {sp.conservation_weight}</span></button>)}</div></td>
                <td><SiteSurvey site={site} open={open} /></td>
              </tr>)}</tbody>
            </table>
          </div>
          <p className="ghost-caption">Expected information describes the uncertainty reduction from one survey under comparable W3 conditions. Site utility and budget constraints determine the visit allocation.</p>
        </>
      )}
    </section>
  );
}
