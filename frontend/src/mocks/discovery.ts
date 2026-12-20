import spectrogram from "../assets/images/spectrogram-ac-007.png";
import type { ClusterSummary, SelectedClusterView } from "../types/discovery";

export const discoveryCountsMock = { unfamiliar: 34, activeClusters: 4 };

export const clusterQueueMock: ClusterSummary[] = [
  { id: "AC-007", label: "AC-007", kind: "Unknown Acoustic Cluster", novelty: 0.87, tone: "novel", description: "Nocturnal 4.2–6.8 kHz harmonic cluster in Silent Valley.", highlight: true },
  { id: "VC-014", label: "VC-014", kind: "Unknown Visual Cluster", novelty: 0.74, tone: "warning", description: "Nocturnal IR civet morph with atypical tail banding.", highlight: true },
  { id: "AC-019", label: "AC-019", kind: "Unknown Acoustic Cluster", novelty: 0.81, tone: "novel", description: "Unmapped riparian amphibian chorus after monsoon rain.", highlight: false },
  { id: "VC-023", label: "VC-023", kind: "Unknown Visual Cluster", novelty: 0.68, tone: "warning", description: "Canopy passerine plumage outlier at 1,800m elevation.", highlight: false },
];

export const selectedClusterMock: SelectedClusterView = {
  id: "AC-007",
  label: "Acoustic Cluster AC-007",
  novelty: 0.87,
  tone: "novel",
  image: spectrogram,
  imageAlt: "Spectrogram of Acoustic Cluster AC-007",
  nearestTaxon: "Myophonus (0.39 dist)",
  detections: "7 recordings · 3 nights",
  uncertainty:
    "Uncertainty Analysis: Out-of-distribution nocturnal harmonic whistle (4.2–6.8 kHz). Could represent an unrecorded regional dialect, juvenile call, or uncatalogued taxon.",
};
