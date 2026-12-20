import macaque from "../assets/images/lion-tailed-macaque.png";
import langur from "../assets/images/nilgiri-langur.png";
import squirrel from "../assets/images/malabar-giant-squirrel.png";
import type { HistoryRow, RecognitionView } from "../types/recognition";

export const recognitionMock: RecognitionView = {
  specimen: {
    kind: "image",
    src: macaque,
    alt: "Lion-tailed Macaque in Western Ghats canopy",
    fileName: "SPECIMEN_WG_1842.jpg",
    meta: "Silent Valley · 1,380m",
  },
  badges: [
    { label: "Known Species", variant: "known" },
    { label: "IUCN: Endangered", variant: "warning" },
  ],
  name: "Lion-tailed Macaque",
  subtitle: "Macaca silenus · Linnaeus, 1758",
  scoreKind: "Model Confidence (Illustrative)",
  scoreLabel: "97.6%",
  tone: "primary",
  gridTitle: "Taxonomic Classification",
  grid: [
    { label: "Class", value: "Mammalia" },
    { label: "Order", value: "Primates" },
    { label: "Family", value: "Cercopithecidae" },
    { label: "Genus", value: "Macaca" },
    { label: "Endemism", value: "Western Ghats", tone: "primary" },
  ],
  noteTitle: "Key Diagnostic Features Detected",
  note: "Distinctive silver-white facial mane framing dark hairless face, glossy black pelage, and arboreal canopy posture. Prediction requires researcher sign-off for sensitive endangered-species logging.",
  warnings: [],
  similarSubtitle: "Top candidate taxa ranked by visual embedding similarity",
  similar: [
    { id: "macaque", name: "Lion-tailed Macaque", scientific: "Macaca silenus", scoreLabel: "97.6% match", description: "Silver-white mane around face, black coat, tufted tail tip.", image: macaque, top: true },
    { id: "langur", name: "Nilgiri Langur", scientific: "Semnopithecus johnii", scoreLabel: "1.8% match", description: "Golden-brown crown rather than silver cheek ruff; longer tail.", image: langur, top: false },
    { id: "squirrel", name: "Malabar Giant Squirrel", scientific: "Ratufa indica", scoreLabel: "0.6% match", description: "Arboreal canopy overlap, distinct chestnut-maroon pelage.", image: squirrel, top: false },
  ],
};

export const recognitionHistoryMock: HistoryRow[] = [
  { id: "WG-1842", specimenId: "WG-1842", modality: "Camera Trap", predicted: "Lion-tailed Macaque", tone: "primary", confidence: "97.6%", status: { label: "Pending Sign-off", variant: "known" }, time: "11:04 UTC" },
  { id: "WG-1839", specimenId: "WG-1839", modality: "Bioacoustic", predicted: "Malabar Whistling Thrush", tone: "primary", confidence: "96.4%", status: { label: "Verified", variant: "known" }, time: "10:48 UTC" },
  { id: "WG-1835", specimenId: "WG-1835", modality: "Camera Trap", predicted: "Indian Gaur", tone: "primary", confidence: "96.8%", status: { label: "Verified", variant: "known" }, time: "09:52 UTC" },
  { id: "AC-007", specimenId: "AC-007", modality: "Bioacoustic", predicted: "Unfamiliar Pattern Cluster", tone: "novel", confidence: "72.3%", status: { label: "Requires Review", variant: "warning" }, time: "09:15 UTC" },
];
