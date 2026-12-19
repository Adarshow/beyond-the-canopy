import langur from "../assets/images/nilgiri-langur.png";
import spectrogram from "../assets/images/spectrogram-ac-007.png";
import type { MultimodalView } from "../types/multimodal";

export const multimodalMock: MultimodalView = {
  caseLabel: "MM-021",
  status: { label: "Conflict Detected · MM-021", variant: "warning" },
  audio: {
    confidence: "68.4% conf",
    image: spectrogram,
    imageAlt: "Audio Spectrogram Evidence",
    headline: "Avian Alarm Call",
    description: "High-frequency 4.1–5.9 kHz staccato call detected 1.2s prior to camera trigger.",
    footer: "Sensor: WG-AUD-19",
  },
  visual: {
    confidence: "74.2% conf",
    image: langur,
    imageAlt: "Visual Camera Trap Evidence",
    headline: "Nilgiri Langur",
    description: "Canopy primate silhouette partially occluded by shola mist.",
    footer: "Sensor: WG-CAM-19",
  },
  ecology: {
    prior: "Prior: 0.62",
    tiles: [
      { label: "Elevation", value: "1,480 m", mono: true },
      { label: "Time", value: "05:42 UTC", mono: true },
      { label: "Habitat", value: "Shola Edge", mono: false },
      { label: "Humidity", value: "88% RH", mono: true },
    ],
    description: "Both avian alarm callers and Nilgiri Langurs co-occur in this elevation band at dawn.",
    footer: "Grid: WG-SHOLA-08",
  },
  fused: { label: "Fused Multimodal Confidence (Conflict Penalty)", value: 0.589, tone: "error" },
  bars: [
    { label: "Audio-Only Confidence (Avian)", value: 0.684, tone: "primary" },
    { label: "Visual-Only Confidence (Primate)", value: 0.742, tone: "primary" },
  ],
  explain: {
    title: "Explainable AI Conflict Resolution",
    body: "The cross-modal fusion layer detected a taxonomic mismatch: the acoustic signature lacks primate vocal harmonic structure, while the visual frame shows a clear arboreal primate silhouette. Likely cause: concurrent bird alarm call triggered by primate movement.",
    footer: "Human verification required before logging",
    footerTone: "warning",
    action: "split",
    tone: "warning",
  },
};
