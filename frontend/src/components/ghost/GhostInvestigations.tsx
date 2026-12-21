import { useCallback, useEffect, useRef, useState } from "react";
import { useAsync } from "../../hooks/useAsync";
import { matchesQuery } from "../../hooks/useSearchQuery";
import { loadGhostEvidence } from "../../services/ghost";
import { classifications, regions, waves, type Classification, type Evidence, type GhostCase, type Wave } from "../../types/ghost";
import { Icon } from "../ui/Icon";
import { percent, readable, signed } from "./GhostCharts";

export type OpenEvidence = (site: string, species: string, wave: Wave) => void;
const pageSize = 12;
const caseId = (item: GhostCase) => `${item.site_id}/${item.species_id}`;

export function ClassificationLabel({ value }: { value: Classification }) {
  return <span className={`ghost-pill ghost-pill--${value}`}>{classifications[value]}</span>;
}

const filters = { split: "BLIND", region: "", site_id: "", species_id: "", guild: "", classification: "" };

export function GhostInvestigations({ cases, open, query }: { cases: GhostCase[]; open: OpenEvidence; query: string }) {
  const [filter, setFilter] = useState(filters);
  const [page, setPage] = useState(0);
  const [view, setView] = useState<"heatmap" | "queue">("heatmap");
  const selected = cases.filter((row) =>
    Object.entries(filter).every(([key, value]) => !value || row[key as keyof typeof filter] === value) &&
    matchesQuery(query, row.site_id, row.species_id, row.region, readable(row.guild), classifications[row.classification]),
  );
  if (view === "queue") selected.sort((a, b) => b.utility - a.utility || caseId(a).localeCompare(caseId(b)));
  const pages = Math.max(1, Math.ceil(selected.length / pageSize));
  const currentPage = Math.min(page, pages - 1);
  const choices = {
    split: ["BLIND", "CAL"],
    region: regions,
    site_id: [...new Set(cases.filter((row) => (!filter.split || row.split === filter.split) &&
      (!filter.region || row.region === filter.region)).map((row) => row.site_id))],
    species_id: [...new Set(cases.map((row) => row.species_id))],
    guild: [...new Set(cases.map((row) => row.guild))].sort(),
    classification: Object.keys(classifications),
  };
  const labels = { split: "Dataset split", region: "Region", site_id: "Site", species_id: "Species", guild: "Guild", classification: "Classification" };
  const scope = selected.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  return (
    <section className="ghost-card">
      <div className="ghost-card-header">
        <div><h2>Ecological investigations</h2><p>Explore occupancy by site, species, and survey wave.</p></div>
        <div className="ghost-segments" aria-label="Investigation view">
          <button type="button" aria-pressed={view === "heatmap"} onClick={() => { setView("heatmap"); setPage(0); }}>Heatmap</button>
          <button type="button" aria-pressed={view === "queue"} onClick={() => { setView("queue"); setPage(0); }}>Priority queue</button>
        </div>
      </div>
      <div className="ghost-filters">
        {(Object.keys(filters) as Array<keyof typeof filters>).map((key) => (
          <label key={key}>{labels[key]}
            <select aria-label={labels[key]} value={filter[key]} onChange={(event) => {
              const value = event.target.value;
              setFilter((previous) => ({ ...previous, ...(key === "region" || key === "split" ? { site_id: "" } : {}), [key]: value }));
              setPage(0);
            }}>
              <option value="">All</option>
              {choices[key].map((value) => <option key={value} value={value}>
                {key === "classification" ? classifications[value as Classification] : readable(value)}
              </option>)}
            </select>
          </label>
        ))}
      </div>
      {query && <p className="ghost-caption">Search results for “{query}”</p>}
      {view === "heatmap" && <div className="ghost-legend ghost-heat-legend" aria-label="Occupancy probability scale">
        {["0–24%", "25–49%", "50–74%", "75–100%"].map((label, i) => <span key={label}><i className={`ghost-heat-${i}`} />{label}</span>)}
      </div>}
      {scope.length ? (
        <div className="ghost-scroll">
          <table className="ghost-table">
            <thead><tr>
              <th scope="col">Site / species</th>
              {(view === "queue" ? ["W0", "W3"] : waves).map((wave) => <th scope="col" key={wave}>{wave}</th>)}
              <th scope="col">Classification</th>
              {view === "queue" && <><th scope="col">W3 entropy</th><th scope="col">Priority</th><th scope="col">Evidence</th></>}
            </tr></thead>
            <tbody>{scope.map((row) => (
              <tr key={caseId(row)}>
                <th scope="row">
                  <span className="ghost-id">{row.site_id} <span>·</span> {row.species_id}</span>
                  <span className="ghost-row-meta">{row.region} · {row.split} · {readable(row.guild)}</span>
                </th>
                {row.waves.filter((wave) => view === "heatmap" || wave.wave === "W0" || wave.wave === "W3").map((wave) => (
                  <td key={wave.wave}>
                    <button type="button" className={`ghost-heat-cell ghost-heat-${Math.min(3, Math.floor(wave.occupancy_probability * 4))}`}
                      aria-label={`View ${row.site_id} ${row.species_id} ${wave.wave} evidence, ${percent(wave.occupancy_probability)} occupancy`}
                      onClick={() => open(row.site_id, row.species_id, wave.wave)}>{percent(wave.occupancy_probability)}</button>
                  </td>
                ))}
                <td><ClassificationLabel value={row.classification} /></td>
                {view === "queue" && <>
                  <td className="ghost-mono">{row.waves[3].uncertainty.toFixed(2)}</td>
                  <td className="capitalize">{row.investigation_priority}</td>
                  <td><button type="button" className="ghost-text-button" onClick={() => open(row.site_id, row.species_id, "W3")}>Inspect <Icon name="arrow_outward" /></button></td>
                </>}
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <div className="ghost-empty">No site–species pairs match these filters. <button type="button" className="ghost-text-button" onClick={() => { setFilter(filters); setPage(0); }}>Reset filters</button></div>}
      <div className="ghost-pagination">
        <span aria-live="polite">{selected.length ? `${currentPage * pageSize + 1}–${Math.min((currentPage + 1) * pageSize, selected.length)} of ${selected.length} pairs` : "0 pairs"}</span>
        <div><button type="button" className="ghost-button" disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>Previous</button>
          <button type="button" className="ghost-button" disabled={currentPage + 1 === pages} onClick={() => setPage(currentPage + 1)}>Next</button></div>
      </div>
    </section>
  );
}

function EvidenceBody({ evidence, wave, changeWave }: { evidence: Evidence; wave: Wave; changeWave: (wave: Wave) => void }) {
  const item = evidence.case;
  const point = item.waves.find((row) => row.wave === wave)!;
  const first = item.waves[0], last = item.waves[3];
  const difference = first.raw_detection_rate == null || last.raw_detection_rate == null
    ? null : last.raw_detection_rate - first.raw_detection_rate;
  const metrics = [
    ["Occupancy", percent(point.occupancy_probability, 1)],
    ["Bootstrap band", point.interval ? point.interval.map((v) => percent(v)).join("–") : "Unavailable"],
    ["Posterior entropy", `${point.uncertainty.toFixed(2)} bits`],
    ["Detectability", percent(point.detectability)],
    ["False alarm chance", percent(point.false_alarm)],
    ["Eligible surveys", `${point.valid_surveys} / ${point.scheduled_surveys}`],
  ];
  return (
    <>
      <div className="ghost-evidence-top">
        <ClassificationLabel value={item.classification} />
        <span>{item.region} · {item.split} · {readable(item.guild)} · Conservation weight {item.conservation_weight} · Audit cost {item.audit_cost}</span>
      </div>
      <div className="ghost-scenario ghost-wave-buttons" aria-label="Evidence by wave">
        {item.waves.map((w) => <button type="button" key={w.wave} aria-pressed={wave === w.wave} onClick={() => changeWave(w.wave)}>
          <span>{w.wave}</span><strong>{percent(w.occupancy_probability)}</strong>
        </button>)}
      </div>
      <div className="ghost-detail-metrics">{metrics.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
      {point.reference_occupied != null && <p className="ghost-caption">CAL reference for {wave} · {point.reference_occupied ? "Occupied" : "Unoccupied"}</p>}
      <section className="ghost-evidence-section">
        <h3>W0 to W3 evidence</h3>
        <p>Occupancy moved from {percent(first.occupancy_probability)} to {percent(last.occupancy_probability)}.
          Detectability moved from {percent(first.detectability)} to {percent(last.detectability)}.
          {difference != null && <> Raw detection rate changed by {signed(difference * 100, 1)} percentage points.</>}</p>
        <p>Endpoint probabilities · Loss {percent(item.local_loss_probability)} · Gain {percent(item.local_gain_probability)} · Present at both endpoints {percent(item.occupied_both_endpoints)} · Absent at both endpoints {percent(item.absent_both_endpoints)}</p>
        {item.loss_interval && <p>Bootstrap band for endpoint loss · {item.loss_interval.map((p) => percent(p)).join("–")}</p>}
        <p>Habitat change · {Object.entries(item.habitat_change).map(([key, v]) => `${readable(key)} ${signed(v)}`).join(" · ") || "Endpoint habitat data unavailable"}</p>
      </section>
      <section className="ghost-evidence-section">
        <h3>{wave} survey ledger</h3>
        <p>{point.positive_surveys} positive reports among {point.valid_surveys} eligible observations. Log evidence ratio for presence {signed(point.log_bayes_factor)}.</p>
        {evidence.surveys.length ? <div className="ghost-scroll">
          <table className="ghost-table ghost-ledger">
            <thead><tr><th scope="col">Survey</th><th scope="col">Active / scheduled</th><th scope="col">Report</th><th scope="col">Score / events</th><th scope="col">P(detect | present)</th><th scope="col">P(detect | absent)</th><th scope="col">Evidence</th></tr></thead>
            <tbody>{evidence.surveys.map((survey) => <tr key={survey.survey_id}>
              <th scope="row"><span className="ghost-id">{survey.survey_id}</span><span className="ghost-row-meta">{survey.modality} · {survey.firmware} · {survey.time_of_day}</span>
                <span className="ghost-row-meta">Noise {percent(survey.noise_index)} · obstruction {percent(survey.obstruction_index)} · rain {percent(survey.rain_index)}</span></th>
              <td>{survey.active_minutes ?? "—"} / {survey.scheduled_minutes ?? "—"} min</td>
              <td>{survey.reported_detection == null ? "Missing" : survey.reported_detection ? "Positive" : "Negative"}</td>
              <td>{percent(survey.model_score)} / {survey.event_count ?? "—"}</td>
              <td>{percent(survey.p1)}</td><td>{percent(survey.p0)}</td>
              <td>{survey.used ? "Used" : survey.status === "active" ? "Missing detector output" : readable(survey.status)}</td>
            </tr>)}</tbody>
          </table>
        </div> : <p>No scheduled surveys were available for this wave.</p>}
      </section>
    </>
  );
}

export function GhostEvidenceDialog({ selection, close, changeWave }: {
  selection: { site: string; species: string; wave: Wave }; close: () => void; changeWave: (wave: Wave) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const { site, species, wave } = selection;
  const load = useCallback(() => loadGhostEvidence(site, species, wave), [site, species, wave]);
  const evidence = useAsync(load);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog className="ghost-dialog" ref={ref} onClose={close} aria-labelledby="ghost-dialog-title">
      <div className="ghost-dialog-shell">
        <div className="ghost-card-header ghost-dialog-header">
          <div><p>Survey evidence</p><h2 id="ghost-dialog-title">{site} · {species}</h2></div>
          <button type="button" className="ghost-button" onClick={() => ref.current?.close()} aria-label="Close evidence"><Icon name="close" /></button>
        </div>
        {evidence.status === "ready" && evidence.value.wave === wave && <EvidenceBody evidence={evidence.value} wave={wave} changeWave={changeWave} />}
        {(evidence.status === "loading" || (evidence.status === "ready" && evidence.value.wave !== wave)) && <p role="status">Loading survey evidence…</p>}
        {evidence.status === "error" && <p role="alert">{evidence.error.message} <button type="button" className="ghost-text-button" onClick={evidence.reload}>Retry</button></p>}
      </div>
    </dialog>
  );
}
