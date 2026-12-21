import { formatClock, formatCount, formatDuration, formatRatio, formatScore } from "../lib/format";
import type { AnalysisResponse, ModalityView, Observation } from "../types/api";
import type { ConfidenceBar, EvidenceColumn, MultimodalView } from "../types/multimodal";
import { resolveMediaUrl } from "./api";

export function caseLabel(observationId: string): string {
  return `MM-${observationId.replace(/^OBS-(E-)?/, "").slice(0, 4).toUpperCase()}`;
}

const topScore = (view?: ModalityView) => view?.species?.score ?? view?.candidates[0]?.score ?? null;

function statusHeadline(view: ModalityView | undefined, kind: "Audio" | "Visual"): string {
  if (!view?.available) return `No ${kind.toLowerCase()} evidence`;
  if (view.species) return view.species.species_name;
  if (view.status === "novel_candidate") return `Unfamiliar ${kind === "Audio" ? "Acoustic" : "Visual"} Pattern`;
  if (view.status === "noise") return kind === "Audio" ? "Environmental Noise" : "Non-target Frame";
  return view.candidates[0] ? `Possible ${view.candidates[0].species_name}` : `Unresolved ${kind} Signal`;
}

function modelFooter(view?: ModalityView): string {
  if (!view?.available) return "Model: not run";
  return `Model: ${view.taxonomy_model ?? (view.source === "mock" ? "mock fixture" : "unavailable")}`;
}

function confidence(view?: ModalityView): string {
  const score = topScore(view);
  if (score != null) return `${formatRatio(score)} conf`;
  return view?.biological_score != null ? `${formatRatio(view.biological_score)} bio` : "—";
}

function audioColumn(view?: ModalityView): EvidenceColumn {
  const strongest = [...(view?.events ?? [])].filter((event) => event.type !== "noise").sort((a, b) => b.score - a.score)[0];
  const description = strongest
    ? `Strongest ${strongest.type === "unfamiliar" ? "unfamiliar" : "species"} event: ${strongest.label} at ${formatDuration(strongest.start)}–${formatDuration(strongest.end)} (${formatRatio(strongest.score)}).`
    : view?.available
      ? `Biological ${formatScore(view.biological_score)} · noise ${formatScore(view.noise_score)} · quality ${formatScore(view.quality)}. No timed events passed the thresholds.`
      : "The audio pipeline produced no usable evidence for this pair.";
  return {
    confidence: confidence(view),
    image: resolveMediaUrl(view?.assets.spectrogram ?? view?.spectrogram_url),
    imageAlt: "Audio spectrogram evidence",
    headline: statusHeadline(view, "Audio"),
    description,
    footer: modelFooter(view),
  };
}

function visualColumn(view: ModalityView | undefined, observation: Observation, localImage?: string): EvidenceColumn {
  const animals = (view?.detections ?? []).filter((detection) => detection.category === "animal");
  const description = animals.length
    ? `${animals.length} animal detection${animals.length === 1 ? "" : "s"}; strongest box ${formatRatio(Math.max(...animals.map((item) => item.score)))}. Frame quality ${formatScore(view?.quality)}.`
    : view?.available
      ? `No detector boxes. Biological ${formatScore(view.biological_score)} · frame quality ${formatScore(view.quality)}.`
      : "The image pipeline produced no usable evidence for this pair.";
  return {
    confidence: confidence(view),
    image: resolveMediaUrl(view?.assets.annotated_image ?? view?.assets.thumbnail) ?? localImage ?? resolveMediaUrl(observation.media.image ?? view?.media_url),
    imageAlt: "Visual camera-trap evidence",
    headline: statusHeadline(view, "Visual"),
    description,
    footer: modelFooter(view),
  };
}

const ecologySummary = {
  supported: "Habitat and season are consistent with reference records for the leading candidate.",
  unusual: "The leading candidate is rarely recorded in this habitat or season; treat the match with caution.",
  insufficient_data: "Not enough reference records here to judge ecological fit.",
};

const fusedLabel: Record<AnalysisResponse["fusion"]["agreement"], string> = {
  conflicting: "Conflict Penalty",
  supported: "Cross-Modal Agreement",
  event_level: "Event-Level, Separate Targets",
  inconclusive: "Inconclusive",
  single_modality: "Single Modality",
  unavailable: "Unavailable",
};

const statusBadge: Record<AnalysisResponse["fusion"]["agreement"], { prefix: string; variant: MultimodalView["status"]["variant"] }> = {
  conflicting: { prefix: "Conflict Detected", variant: "warning" },
  supported: { prefix: "Evidence Agrees", variant: "known" },
  event_level: { prefix: "Event-Level Fusion", variant: "outline" },
  inconclusive: { prefix: "Inconclusive", variant: "warning" },
  single_modality: { prefix: "Single Modality", variant: "outline" },
  unavailable: { prefix: "Fusion Unavailable", variant: "error" },
};

export function multimodalFromAnalysis(observation: Observation, analysis: AnalysisResponse, localImage?: string): MultimodalView {
  const { fusion, ecology } = analysis;
  const label = caseLabel(observation.id);
  const audio = analysis.modalities.audio;
  const image = analysis.modalities.image;
  const conflict = fusion.agreement === "conflicting";
  const fusedTone: ConfidenceBar["tone"] = conflict ? "error" : fusion.agreement === "supported" ? "primary" : "warning";
  const tagged = (view: ModalityView | undefined) => view?.species?.species_name ?? (view?.available ? "No species match" : "Not available");
  const season = observation.season ?? observation.conditions;

  return {
    observationId: observation.id,
    caseLabel: label,
    status: { label: `${statusBadge[fusion.agreement].prefix} · ${label}`, variant: statusBadge[fusion.agreement].variant },
    audio: audioColumn(audio),
    visual: visualColumn(image, observation, localImage),
    ecology: {
      prior: `Field compatibility ${formatScore(ecology.score)}`,
      tiles: [
        { label: "Elevation", value: observation.elevation != null ? `${formatCount(Math.round(observation.elevation))} m` : "—", mono: true },
        { label: "Time", value: formatClock(observation.timestamp), mono: true },
        { label: "Habitat", value: ecology.habitat ?? observation.habitat ?? "—", mono: false },
        { label: "Season", value: season ?? "—", mono: false },
      ],
      description: ecology.evidence.length ? ecology.evidence.join(" ") : ecologySummary[ecology.support],
      footer: `Site: ${observation.site_id ?? "not recorded"} · ${formatCount(ecology.reference_count)} reference records`,
    },
    fused: { label: `Fused Multimodal Confidence (${fusedLabel[fusion.agreement]})`, value: fusion.fusion_score, tone: fusedTone },
    bars: [
      { label: `Audio-Only Confidence (${tagged(audio)})`, value: topScore(audio), tone: "primary" },
      { label: `Visual-Only Confidence (${tagged(image)})`, value: topScore(image), tone: "primary" },
    ],
    weights: `Quality-weighted fusion · audio ${formatScore(fusion.audio_weight)} · image ${formatScore(fusion.image_weight)} · ${fusion.scope}-level`,
    explain: {
      title: conflict ? "Explainable AI Conflict Resolution" : "Explainable AI Fusion Summary",
      body: analysis.explanations.join(" ") || analysis.investigation.reason,
      footer: conflict
        ? "Human verification required before logging"
        : fusion.agreement === "supported"
          ? "Audio and visual evidence agree on the same taxon"
          : fusion.agreement === "event_level"
            ? "Paired at event level; the two files may show different animals"
            : "Evidence is inconclusive; review before logging",
      footerTone: conflict || fusion.agreement === "inconclusive" ? "warning" : fusion.agreement === "supported" ? "primary" : "muted",
      action: conflict ? "split" : "verify",
      tone: conflict || fusion.agreement === "inconclusive" ? "warning" : "default",
    },
  };
}
