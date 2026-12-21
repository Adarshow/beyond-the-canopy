import { useState } from "react";
import { ghostExport } from "../../services/ghost";
import type { GhostDashboard, Metrics } from "../../types/ghost";
import { Icon } from "../ui/Icon";
import { percent } from "./GhostCharts";

const metrics: [keyof Metrics, string][] = [
  ["brier", "Occupancy Brier ↓"], ["auroc", "Occupancy AUROC ↑"], ["log_loss", "Log loss ↓"],
  ["precision", "Occupancy precision ↑"], ["recall", "Occupancy recall ↑"], ["f1", "Occupancy F1 ↑"],
  ["local_loss_f1", "Endpoint-loss F1 ↑"], ["local_loss_average_precision", "Endpoint-loss average precision ↑"],
  ["local_loss_brier", "Endpoint-loss Brier ↓"], ["richness_mae", "Richness MAE ↓"],
];
const sources = ["sites", "species", "habitat_by_wave", "surveys", "detector_outputs", "reference_occupancy"];

export function GhostMethods({ data }: { data: GhostDashboard }) {
  const [mode, setMode] = useState<"cross_validation" | "held_out">("cross_validation");
  const evaluation = data.evaluation[mode];
  const quality = data.data_quality;
  return (
    <div className="ghost-stack">
      <section className="ghost-card">
        <div className="ghost-card-header">
          <div><h2>CAL validation</h2><p>{evaluation.rows.toLocaleString()} site–species–wave predictions from held-out sites.</p></div>
          <div className="ghost-segments" aria-label="Validation split">
            <button type="button" aria-pressed={mode === "cross_validation"} onClick={() => setMode("cross_validation")}>All folds</button>
            <button type="button" aria-pressed={mode === "held_out"} onClick={() => setMode("held_out")}>First holdout</button>
          </div>
        </div>
        <div className="ghost-scroll"><table className="ghost-table">
          <thead><tr><th scope="col">Metric</th><th scope="col">Raw baseline</th><th scope="col">Independent</th><th scope="col">Dynamic</th></tr></thead>
          <tbody>{metrics.map(([key, label]) => <tr key={key}><th scope="row">{label}</th>
            {(["naive", "independent", "dynamic"] as const).map((model) => <td className={`ghost-mono ${model === "dynamic" ? "ghost-emphasis" : ""}`} key={model}>
              {evaluation.models[model][key]?.toFixed(3) ?? "—"}
            </td>)}
          </tr>)}</tbody>
        </table></div>
        <p className="ghost-caption">The stricter loss alert flagged {evaluation.loss_alert_count} cases. Precision {percent(evaluation.loss_alert_precision)} · Recall {percent(evaluation.loss_alert_recall)} · {evaluation.true_endpoint_losses} reference endpoint losses.</p>
        <details className="ghost-disclosure"><summary>Loss alert threshold sensitivity</summary>
          <p className="ghost-caption">Each threshold requires at least 60% W3 detectability. The dashboard uses the 75% loss threshold.</p>
          <div className="ghost-scroll"><table className="ghost-table">
            <thead><tr><th scope="col">Loss probability</th><th scope="col">Alerts</th><th scope="col">Precision</th><th scope="col">Recall</th></tr></thead>
            <tbody>{evaluation.loss_sensitivity.map((row) => <tr key={row.probability_threshold}>
              <th scope="row">{percent(row.probability_threshold)}</th><td>{row.flagged}</td><td>{percent(row.precision)}</td><td>{percent(row.recall)}</td>
            </tr>)}</tbody>
          </table></div>
        </details>
        <details className="ghost-disclosure"><summary>Detection calibration by modality</summary>
          <div className="ghost-scroll"><table className="ghost-table">
            <thead><tr><th scope="col">State</th><th scope="col">Modality</th><th scope="col">Eligible rows</th><th scope="col">Observed rate</th><th scope="col">Mean prediction</th></tr></thead>
            <tbody>{data.evaluation.calibration.map((c) => <tr key={`${c.state}/${c.modality}`}>
              <th scope="row">{c.state}</th><td>{c.modality}</td><td>{c.rows.toLocaleString()}</td><td>{percent(c.observed_rate, 2)}</td><td>{percent(c.mean_probability, 2)}</td>
            </tr>)}</tbody>
          </table></div>
        </details>
      </section>
      <section className="ghost-card">
        <div className="ghost-card-header"><div><h2>Data quality audit</h2><p>Record counts after normalization and primary-key checks.</p></div></div>
        <div className="ghost-scroll"><table className="ghost-table">
          <thead><tr><th scope="col">Source</th><th scope="col">Input rows</th><th scope="col">Duplicates</th><th scope="col">Unique rows</th></tr></thead>
          <tbody>{sources.map((name) => <tr key={name}><th scope="row" className="ghost-id">{name}.csv</th>
            {["source_rows", "duplicate_rows", "unique_rows"].map((key) => <td className="ghost-mono" key={key}>{quality[name]?.[key]?.toLocaleString() ?? "—"}</td>)}
          </tr>)}</tbody>
        </table></div>
        <div className="ghost-detail-metrics">
          {[
            ["Eligible detector rows", quality.evidence.usable], ["Contradictory positives excluded", quality.evidence.contradictory_positives],
            ["Zero-uptime surveys", quality.survey_status.zero_uptime], ["Missing / invalid uptime", quality.survey_status.missing_uptime + quality.survey_status.invalid_uptime],
          ].map(([label, value]) => <div key={label}><span>{label}</span><strong>{value.toLocaleString()}</strong></div>)}
        </div>
      </section>
      <section className="ghost-card ghost-evidence-section">
        <h2>Model and uncertainty</h2>
        <p>Calibrated audio and camera likelihoods use survey effort, conditions, firmware and species suitability. Habitat-conditioned transitions and exact inference over 16 possible occupancy paths connect the four survey waves.</p>
        <p>All waves from each validation site stay in the same fold. The final model is refit on all {data.overview.cal_sites} CAL sites and applied to {data.overview.blind_sites} independent BLIND sites.</p>
        <p>Entropy describes uncertainty in a binary occupancy estimate. The 90% bootstrap bands describe how estimated probabilities vary when CAL sites are resampled over {data.overview.bootstrap_replicates} refits. Species IDs are the supplied synthetic taxa.</p>
        <p>Repeated surveys are assumed approximately independent given occupancy and model covariates. Occupancy is assumed closed within a wave. Habitat changes provide ecological context for follow-up.</p>
        <a className="ghost-text-button" href={ghostExport("mission.zip")}><Icon name="download" /> Download methodology, validation, and model outputs</a>
      </section>
    </div>
  );
}
