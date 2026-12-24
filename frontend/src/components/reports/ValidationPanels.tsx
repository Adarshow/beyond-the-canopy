import { Link } from "react-router-dom";
import { formatRatio } from "../../lib/format";
import type { ApiStatus, EvaluationReport, RehearsalReport } from "../../types/api";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { Icon } from "../ui/Icon";

const labels: Record<ApiStatus, string> = {
  known: "Known", novel_candidate: "Unfamiliar", noise: "Noise", ambiguous: "Ambiguous",
};

export function EvaluationPanel({ data }: { data: EvaluationReport }) {
  const values = [
    ["Species accuracy", data.known_species?.accuracy],
    ["Unfamiliar F1", data.unknown_detection?.f1],
    ["Noise F1", data.noise_detection?.f1],
    ["End-to-end status accuracy", data.end_to_end_status_accuracy ?? data.classification_accuracy],
    ["Cluster purity", data.cluster_purity],
    ["Unfamiliar observations clustered", data.cluster_novel_coverage],
  ] as const;
  const statuses = Object.keys(labels) as ApiStatus[];
  return (
    <Card className="space-y-gutter-md">
      <h2 className="font-headline text-headline-md">Held-out media evaluation</h2>
      {data.status !== "completed" ? <p className="text-body-sm text-on-surface-variant">{data.reason ?? "No scored held-out observations are available."}</p> : <>
        <p className="text-body-sm text-on-surface-variant">{data.sample_count ?? 0} scored of {data.requested_count ?? data.sample_count ?? 0} labelled observations.</p>
        <dl className="grid grid-cols-2 @[40rem]:grid-cols-3 gap-gutter-sm">
          {values.map(([label, value]) => <div className="p-gutter-md rounded border border-outline bg-surface-container-low" key={label}>
            <dt className="text-body-sm text-on-surface-variant">{label}</dt>
            <dd className="font-mono text-headline-md">{formatRatio(value)}</dd>
          </div>)}
        </dl>
        {!!data.species_score_reliability?.length && <table className="w-full text-left text-body-sm">
          <caption className="text-left">Top species match reliability on labelled targets</caption>
          <thead><tr><th>Score band</th><th>Targets</th><th>Mean score</th><th>Observed accuracy</th></tr></thead>
          <tbody>{data.species_score_reliability.map(row => <tr key={row.lower}>
            <td>{formatRatio(row.lower)}–{formatRatio(row.upper)}</td><td>{row.count}</td>
            <td>{formatRatio(row.mean_score)}</td><td>{formatRatio(row.accuracy)}</td>
          </tr>)}</tbody>
        </table>}
        {data.status_confusion && <div className="overflow-auto">
          <table className="w-full text-body-sm text-left">
            <caption className="text-left text-on-surface-variant mb-gutter-sm">Reference status by predicted status</caption>
            <thead><tr><th scope="col">Reference</th>{statuses.map((status) => <th scope="col" className="p-2" key={status}>{labels[status]}</th>)}</tr></thead>
            <tbody>{statuses.map((actual) => <tr className="border-t border-outline" key={actual}>
              <th scope="row">{labels[actual]}</th>
              {statuses.map((predicted) => <td className={`p-2 font-mono ${predicted === actual ? "text-primary" : ""}`} key={predicted}>
                {data.status_confusion?.[actual][predicted]}
              </td>)}
            </tr>)}</tbody>
          </table>
        </div>}
        <details className="text-body-sm text-on-surface-variant"><summary className="cursor-pointer">Full metric and coverage data</summary><pre className="overflow-auto">{JSON.stringify(data, null, 2)}</pre></details>
      </>}
    </Card>
  );
}

export function RehearsalPanel({ data }: { data: RehearsalReport }) {
  return (
    <Card className="space-y-gutter-md">
      <div className="flex flex-wrap justify-between items-center gap-gutter-sm">
        <h2 className="font-headline text-headline-md">Offline public-media rehearsal</h2>
        {data.status === "completed" && <Badge variant={data.core_passed === data.core_cases ? "known" : "warning"}>
          {data.core_passed} / {data.core_cases} core checks passed
        </Badge>}
      </div>
      {data.status === "unavailable" ? <p className="text-body-sm text-on-surface-variant">{data.reason}</p> : <>
        <p className="text-body-sm text-on-surface-variant">Results from public source media, named controlled variations and a local reference-catalogue holdout.</p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-body-sm">
            <thead><tr>{["Check", "Evidence", "Observed", "Result"].map((title) => <th scope="col" key={title} className="p-2">{title}</th>)}</tr></thead>
            <tbody>{data.cases.map((row) => <tr key={row.case} className="border-t border-outline align-top">
              <th scope="row" className="p-2 font-medium">{row.case}
                {row.note && <span className="font-normal block text-on-surface-variant mt-1">{row.note}</span>}
              </th>
              <td className="p-2 min-w-28">{row.cohort}</td>
              <td className="p-2 min-w-28">{labels[row.observed]} {row.species && <em className="block">{row.species}</em>}</td>
              <td className="p-2"><Badge variant={row.passed ? "known" : "warning"}>{row.passed ? "Pass" : "Review"}</Badge></td>
            </tr>)}</tbody>
          </table>
        </div>
        <details className="text-body-sm">
          <summary className="cursor-pointer text-on-surface-variant">Acoustic clustering sensitivity</summary>
          <ul className="grid gap-gutter-xs mt-gutter-sm">
            {data.clustering.map((row) => <li key={row.epsilon}>Cosine limit {row.epsilon} · minimum {row.minimum_events} independent events · {row.clusters} clusters · {row.outliers} outliers</li>)}
          </ul>
        </details>
      </>}
      <Link to="/ghost-population?view=methods" className="inline-flex gap-gutter-xs items-center text-primary text-label-md hover:underline">
        Ghost Population CAL validation <Icon name="arrow_outward" />
      </Link>
    </Card>
  );
}
