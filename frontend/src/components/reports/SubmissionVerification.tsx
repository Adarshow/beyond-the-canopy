import { Link } from "react-router-dom";
import { useAsync } from "../../hooks/useAsync";
import { request, resolveMediaUrl } from "../../services/api";
import { Badge } from "../ui/Badge";
import { Card } from "../ui/Card";
import { Icon } from "../ui/Icon";

interface VerificationReport {
  ghost_population: {
    status: "passed" | "failed";
    fingerprint: string;
    checks: { id: string; status: "pass" | "fail"; evidence: Record<string, unknown> }[];
    cal_validation: { rows: number; brier: Record<"naive" | "independent" | "dynamic", number> };
    budget_frontier: Array<{ budget: number; maximum_utility: number | null }>;
  };
  public_media_rehearsal: { status: "recorded"; core_passed: number; core_checks: number } | { status: "unavailable" };
  public_benchmark?: {
    status: "recorded";
    total: number;
    exact_matches: number;
    accuracy_percent: number;
    known_exact_matches: number;
    known_cases: number;
    noise_exact_matches: number;
    noise_cases: number;
  } | { status: "unavailable" };
}

const load = () => request<VerificationReport>("/api/judging", {}, 180_000);
const labels: Record<string, string> = {
  cleaned_source_reconciliation: "Source row counts reconcile",
  complete_occupancy_panel: "Complete, unique occupancy panel",
  cal_blind_separation: "CAL folds and BLIND labels are separated",
  normalized_probabilities: "Posterior probabilities and uncertainty are valid",
  eligible_survey_likelihoods: "Survey likelihoods reconcile with eligible evidence",
  budget_and_regional_constraints: "Field plan meets budget and regional constraints",
  independent_optimality: "Independent knapsack check reproduces the optimum",
};

export function SubmissionVerification() {
  const report = useAsync(load);
  if (report.status === "loading") return <Card role="status">Checking submission evidence…</Card>;
  if (report.status === "error") return <Card role="alert">
    <h2 className="font-headline text-headline-md">Submission verification</h2>
    <p className="text-body-sm text-on-surface-variant mt-gutter-xs">{report.error.message}</p>
    <button className="text-body-sm text-primary mt-gutter-sm hover:underline" type="button" onClick={report.reload}>Retry verification</button>
  </Card>;

  const { ghost_population: ghost, public_media_rehearsal: media, public_benchmark: benchmark } = report.value;
  const checked = ghost.checks.filter((check) => check.status === "pass").length;
  return (
    <Card className="space-y-gutter-md">
      <div className="flex flex-wrap items-start justify-between gap-gutter-sm">
        <div>
          <h2 className="font-headline text-headline-md">Submission verification</h2>
          <p className="text-body-sm text-on-surface-variant mt-gutter-xs">Reproduced from the local analysis snapshot.</p>
        </div>
        <a href={resolveMediaUrl("/api/judging/export")} className="inline-flex items-center gap-gutter-xs rounded border border-outline px-gutter-md py-gutter-sm text-label-md hover:bg-surface-container-high">
          <Icon name="download" /> Verification JSON
        </a>
      </div>
      <div className="grid @[28rem]:grid-cols-3 gap-gutter-sm">
        <div className="rounded border border-outline bg-surface-container-low p-gutter-md">
          <p className="text-body-sm text-on-surface-variant">Structural checks</p>
          <span className="font-mono text-headline-md">{checked} / {ghost.checks.length}</span>
        </div>
        <div className="rounded border border-outline bg-surface-container-low p-gutter-md">
          <p className="text-body-sm text-on-surface-variant">CAL occupancy Brier</p>
          <span className="font-mono text-headline-md">{ghost.cal_validation.brier.naive.toFixed(3)} → {ghost.cal_validation.brier.dynamic.toFixed(3)}</span>
        </div>
        <div className="rounded border border-outline bg-surface-container-low p-gutter-md">
          <p className="text-body-sm text-on-surface-variant">Public media core checks</p>
          <span className="font-mono text-headline-md">{media.status === "recorded" ? `${media.core_passed} / ${media.core_checks}` : "Unavailable"}</span>
        </div>
        {benchmark?.status === "recorded" && <div className="rounded border border-outline bg-surface-container-low p-gutter-md">
          <p className="text-body-sm text-on-surface-variant">Unseen public benchmark</p>
          <span className="font-mono text-headline-md">{benchmark.accuracy_percent.toFixed(1)}%</span>
          <p className="text-body-sm text-on-surface-variant mt-gutter-xs">{benchmark.noise_exact_matches}/{benchmark.noise_cases} noise · {benchmark.known_exact_matches}/{benchmark.known_cases} known</p>
        </div>}
      </div>
      <ul className="grid @[40rem]:grid-cols-2 gap-gutter-sm text-body-sm">
        {ghost.checks.map((check) => <li className="flex items-center gap-gutter-sm" key={check.id}>
          <Badge variant={check.status === "pass" ? "known" : "warning"}>{check.status === "pass" ? "Pass" : "Fail"}</Badge>
          {labels[check.id] ?? check.id}
        </li>)}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-gutter-sm text-body-sm text-on-surface-variant">
        <span>Run fingerprint <code title={ghost.fingerprint} className="text-on-surface">{ghost.fingerprint.slice(0, 16)}</code></span>
        <Link to="/ghost-population?view=field" className="inline-flex gap-gutter-xs items-center text-primary hover:underline">Explore field scenarios <Icon name="arrow_outward" /></Link>
      </div>
    </Card>
  );
}
