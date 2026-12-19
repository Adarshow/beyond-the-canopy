import elephants from "../assets/images/asian-elephants.png";
import civet from "../assets/images/civet-nocturnal-ir.png";
import gaur from "../assets/images/indian-gaur.png";
import squirrel from "../assets/images/malabar-giant-squirrel.png";
import type { FrameView, GalleryItem } from "../types/cameraTrap";

// Box geometry converted from the Stitch overlay (800×450 viewBox) to frame fractions.
export const frameMock: FrameView = {
  subtitle: "Frame WG-CAM-12-0841 · 2 individuals detected · 06:42 IST",
  image: elephants,
  alt: "Asian Elephants captured on Western Ghats camera trap",
  boxes: [
    { id: "e1", x: 130 / 800, y: 110 / 450, width: 260 / 800, height: 240 / 450, label: "Asian Elephant #1 · 96.2%", tone: "primary" },
    { id: "e2", x: 430 / 800, y: 135 / 450, width: 230 / 800, height: 210 / 450, label: "Asian Elephant #2 · 93.8%", tone: "novel" },
  ],
  telemetry: [
    { label: "Sharpness Score", value: "0.91", tone: "primary" },
    { label: "Illumination", value: "Daylight" },
    { label: "Foliage Occlusion", value: "12%" },
    { label: "Animals Detected", value: "2", tone: "novel" },
  ],
  warnings: [],
  animalCount: 2,
};

export const galleryMock: GalleryItem[] = [
  { id: "elephant", image: elephants, alt: "Asian Elephants", badge: { label: "2 Individuals", variant: "known" }, scoreLabel: "96.2%", tone: "primary", title: "Asian Elephant", meta: "WG-CAM-12 · Sharp" },
  { id: "civet", image: civet, alt: "Nocturnal Civet IR Capture", badge: { label: "Low Confidence", variant: "warning" }, scoreLabel: "64.1%", tone: "warning", title: "Civet Morph (CV-014)", meta: "WG-CAM-07 · Nocturnal IR" },
  { id: "gaur", image: gaur, alt: "Indian Gaur", badge: { label: "Known Species", variant: "known" }, scoreLabel: "96.8%", tone: "primary", title: "Indian Gaur", meta: "WG-CAM-11 · Dawn" },
  { id: "squirrel", image: squirrel, alt: "Malabar Giant Squirrel", badge: { label: "Known Species", variant: "known" }, scoreLabel: "98.4%", tone: "primary", title: "Malabar Giant Squirrel", meta: "WG-CAM-04 · Canopy" },
];
