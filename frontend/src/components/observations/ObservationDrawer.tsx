import { useCallback, useEffect, useRef } from "react";
import { useAsync } from "../../hooks/useAsync";
import { reviewLabel, useReviewState } from "../../hooks/useReviewState";
import { analysisWarnings, describeAnalysis, inferenceBadge, toneText } from "../../lib/analysis";
import { formatAgo, formatCoordinates, formatRatio, formatScore, shortId } from "../../lib/format";
import { priorityBadge } from "../../lib/status";
import { api, resolveMediaUrl } from "../../services/api";
import type { ObservationDetail } from "../../types/api";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { Skeleton } from "../ui/Skeleton";
import { StatTile } from "../ui/StatTile";

const agreementText: Record<string, string> = {
  supported: "Audio and image evidence agree",
  conflicting: "Audio and image evidence conflict",
  single_modality: "Single modality — no cross-check",
  event_level: "Event-level evidence (different targets)",
  inconclusive: "Cross-modal evidence is inconclusive",
  unavailable: "Fusion unavailable",
};

const ecologyText = { supported: "Habitat supported", unusual: "Unusual for this habitat", insufficient_data: "Insufficient ecological data" } as const;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-gutter-sm">
      <h3 className="font-label text-label-md text-on-surface-variant">{title}</h3>
      {children}
    </section>
  );
}

function DrawerBody({ detail }: { detail: ObservationDetail }) {
  const [decisions, decide, reviewError] = useReviewState();
  const analysis = detail.analysis;
  const headline = analysis ? describeAnalysis(analysis) : null;
  const image = analysis?.modalities.image;
  const audio = analysis?.modalities.audio;
  const imageUrl = resolveMediaUrl(image?.assets.annotated_image ?? detail.media.image ?? image?.media_url);
  const audioUrl = resolveMediaUrl(detail.media.audio ?? audio?.media_url);
  const spectrogramUrl = resolveMediaUrl(audio?.assets.spectrogram ?? audio?.spectrogram_url);
  const decision = decisions[detail.id];
  const meta: [string, string][] = [
    ["Site", detail.site_id ?? "—"],
    ["Recorded", detail.timestamp ? formatAgo(detail.timestamp) : "Unknown"],
    ["Added", formatAgo(detail.created_at)],
    ["Coordinates", detail.latitude != null && detail.longitude != null ? formatCoordinates(detail.latitude, detail.longitude) : "—"],
    ["Habitat", detail.habitat ?? "—"],
    ["Elevation", detail.elevation != null ? `${Math.round(detail.elevation)} m` : "—"],
    ["Modality", detail.modality],
  ];

  return (
    <div className="flex flex-col gap-gutter-lg">
      {reviewError && <p role="alert">Review status unavailable. {reviewError}</p>}
      {(imageUrl || spectrogramUrl || audioUrl) && (
        <div className="flex flex-col gap-gutter-sm">
          {imageUrl && <img src={imageUrl} alt={`Media for observation ${shortId(detail.id)}`} className="w-full max-h-72 object-contain rounded border border-outline bg-surface-container-low" />}
          {spectrogramUrl && <img src={spectrogramUrl} alt="Spectrogram of the recording" className="w-full h-28 object-fill rounded border border-outline" />}
          {audioUrl && <audio controls preload="none" src={audioUrl} className="w-full h-10" />}
        </div>
      )}

      {analysis && headline ? (
        <>
          <div className="flex flex-wrap items-start justify-between gap-gutter-md pb-gutter-md border-b border-outline-variant">
            <div className="flex flex-col gap-gutter-xs min-w-0">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <Badge variant={headline.badge.variant}>{headline.badge.label}</Badge>
                <Badge variant={inferenceBadge[analysis.inference_source].variant}>{inferenceBadge[analysis.inference_source].label}</Badge>
              </div>
              <h3 className="font-headline text-headline-md text-on-surface">{headline.name}</h3>
              <p className="font-mono text-mono-sm text-on-surface-variant">{headline.subtitle}</p>
            </div>
            <div className="flex flex-col items-end gap-gutter-xs bg-surface-container-low border border-outline rounded px-gutter-md py-gutter-sm">
              <span className="font-label text-label-sm text-on-surface-variant">{headline.scoreKind}</span>
              <span className={`font-mono text-headline-md tabular-nums ${toneText[headline.tone]}`}>{headline.scoreLabel}</span>
            </div>
          </div>

          <Section title="Evidence Scores">
            <div className="grid grid-cols-2 @[28rem]:grid-cols-3 gap-gutter-sm">
              <StatTile label="Known match" value={formatScore(analysis.scores.known_match)} tone="primary" />
              <StatTile label="Novelty" value={formatScore(analysis.scores.novelty)} tone="novel" />
              <StatTile label="Biological" value={formatScore(analysis.scores.biological)} />
              <StatTile label="Noise" value={formatScore(analysis.scores.noise)} />
              <StatTile label="Quality" value={formatScore(analysis.scores.quality)} />
              <StatTile label="Candidate margin" value={formatScore(analysis.scores.candidate_margin)} />
            </div>
          </Section>

          {analysis.candidates.length > 0 && (
            <Section title="Candidate Species">
              <ul className="flex flex-col gap-gutter-sm">
                {analysis.candidates.slice(0, 5).map((candidate) => (
                  <li key={candidate.species_id} className="flex flex-col gap-gutter-xs">
                    <div className="flex items-center justify-between gap-gutter-sm">
                      <span className="font-body text-body-sm text-on-surface truncate">
                        {candidate.species_name}
                        {candidate.scientific_name && <span className="font-mono text-mono-sm text-on-surface-variant"> · {candidate.scientific_name}</span>}
                      </span>
                      <span className="font-mono text-mono-sm text-on-surface-variant tabular-nums">{formatRatio(candidate.score)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-surface-container-high overflow-hidden">
                      <div className="h-full bg-primary rounded-full" style={{ width: `${candidate.score * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="Why did the model decide this?">
            <ul className="flex flex-col gap-gutter-xs list-disc pl-gutter-lg font-body text-body-sm text-on-surface">
              {analysis.explanations.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </Section>

          <div className="grid grid-cols-1 @[28rem]:grid-cols-2 gap-gutter-md">
            <div className="bg-surface-container-low border border-outline-variant rounded p-gutter-md flex flex-col gap-gutter-xs">
              <div className="flex items-center justify-between gap-gutter-sm">
                <span className="font-label text-label-sm text-on-surface-variant">Investigation</span>
                <Badge variant={priorityBadge[analysis.investigation.priority].variant}>{priorityBadge[analysis.investigation.priority].label}</Badge>
              </div>
              <span className="font-mono text-mono-sm text-on-surface tabular-nums">Score {analysis.investigation.score}/100</span>
              <p className="font-body text-body-sm text-on-surface-variant">{analysis.investigation.reason}</p>
            </div>
            <div className="bg-surface-container-low border border-outline-variant rounded p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-on-surface-variant">Ecology &amp; Fusion</span>
              <span className="font-body text-body-sm text-on-surface">{ecologyText[analysis.ecology.support]}</span>
              <span className="font-body text-body-sm text-on-surface-variant">{agreementText[analysis.fusion.agreement]}</span>
              {analysis.cluster_id && <span className="font-mono text-mono-sm text-lime-highlight">Cluster {shortId(analysis.cluster_id)}</span>}
            </div>
          </div>

          {analysisWarnings(analysis).length > 0 && (
            <div className="bg-surface-container-low border border-warning/35 rounded p-gutter-md flex flex-col gap-gutter-xs">
              <span className="font-label text-label-sm text-warning">Pipeline Warnings</span>
              {analysisWarnings(analysis).map((warning) => (
                <p key={warning} className="font-body text-body-sm text-on-surface-variant">
                  {warning}
                </p>
              ))}
            </div>
          )}
        </>
      ) : (
        <p className="font-body text-body-md text-on-surface-variant">This observation has not been analysed yet.</p>
      )}

      <Section title="Field Metadata">
        <dl className="grid grid-cols-2 gap-gutter-sm">
          {meta.map(([label, value]) => (
            <div key={label} className="flex flex-col">
              <dt className="font-label text-label-sm text-on-surface-variant">{label}</dt>
              <dd className="font-mono text-mono-sm text-on-surface truncate">{value}</dd>
            </div>
          ))}
        </dl>
      </Section>

      <footer className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-md border-t border-outline-variant">
        <span className="font-body text-body-sm text-on-surface-variant">{decision ? `${reviewLabel[decision]} in the catalogue.` : "Sign-off is saved to the catalogue."}</span>
        <div className="flex items-center gap-gutter-sm">
          <Button onClick={() => decide(detail.id, decision === "flagged" ? null : "flagged")} aria-pressed={decision === "flagged"}>
            {decision === "flagged" ? "Unflag" : "Flag for Review"}
          </Button>
          <Button variant="primary" onClick={() => decide(detail.id, decision === "verified" ? null : "verified")} aria-pressed={decision === "verified"}>
            {decision === "verified" ? "Undo Verify" : "Verify & Log"}
          </Button>
        </div>
      </footer>
    </div>
  );
}

export function ObservationDrawer({ observationId, onClose }: { observationId: string; onClose: () => void }) {
  const panel = useRef<HTMLDivElement>(null);
  const load = useCallback(() => api.observation(observationId), [observationId]);
  const detail = useAsync(load);

  useEffect(() => {
    panel.current?.focus();
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <div className="fixed inset-0 z-40 bg-deep-charcoal/70" onClick={onClose} aria-hidden="true" />
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`Observation ${shortId(observationId)}`}
        className="@container fixed inset-y-0 right-0 z-50 w-full max-w-xl bg-surface-container border-l border-outline flex flex-col outline-none"
      >
        <header className="flex items-center justify-between gap-gutter-md px-gutter-lg py-gutter-md border-b border-outline">
          <div className="flex flex-col min-w-0">
            <span className="font-label text-label-sm text-on-surface-variant">Observation Detail</span>
            <h2 className="font-mono text-mono-md text-on-surface truncate" title={observationId}>
              {shortId(observationId)}
            </h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close observation detail" className="w-9 h-9 rounded flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high">
            <Icon name="close" className="text-headline-md" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-gutter-lg">
          {detail.status === "loading" && (
            <div aria-busy="true" className="flex flex-col gap-gutter-md">
              <Skeleton className="h-56" />
              <Skeleton className="h-24" />
              <Skeleton className="h-40" />
            </div>
          )}
          {detail.status === "error" && (
            <div className="flex flex-col items-start gap-gutter-md">
              <p className="font-body text-body-md text-on-surface">This observation could not be loaded: {detail.error.message}</p>
              <Button icon="refresh" onClick={detail.reload}>
                Retry
              </Button>
            </div>
          )}
          {detail.status === "ready" && <DrawerBody detail={detail.value} />}
        </div>
      </div>
    </>
  );
}
