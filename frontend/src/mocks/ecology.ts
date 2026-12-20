import type { EcologicalData } from "../types/ecology";

export const ecologyMock: EcologicalData = {
  mapTitle: "Habitat & Elevation Occurrence Map",
  mapSubtitle: "Biodiversity density across elevation gradients (300m – 2,400m)",
  biomeLabel: "4 Biome Zones",
  mapMode: "demo",
  markers: [],
  elevationPoints: [],
  habitats: [
    { label: "Evergreen Rainforest", valueLabel: "46%", percent: 46, tone: "primary" },
    { label: "Montane Shola", valueLabel: "24%", percent: 24, tone: "primary" },
    { label: "Moist Deciduous", valueLabel: "19%", percent: 19, tone: "secondary" },
    { label: "Riparian Corridors", valueLabel: "11%", percent: 11, tone: "novel" },
  ],
  habitatEmpty: "No habitat records in the illustrative dataset.",
  correlationAside: "r = +0.78 (Rainfall vs Activity)",
  correlations: [
    { label: "Mean Canopy Temp", value: "21.4 °C", caption: "Peak dawn vocalisation", tone: "default" },
    { label: "Relative Humidity", value: "86.2%", caption: "High amphibian activity" },
    { label: "Shannon Diversity (H')", value: "3.42", caption: "+0.14 vs 2025 baseline", tone: "novel" },
  ],
  hours: [],
  anomalyLabel: "2 Shifts Flagged",
  anomalies: [
    {
      id: "amphibian-peak",
      title: "Delayed Post-Monsoon Amphibian Peak",
      description: "Chorus onset shifted +14 days relative to 5-year historical baseline.",
    },
    {
      id: "corridor-wg09",
      title: "Nocturnal Corridor Shift · Sector WG-09",
      description: "Increased mammal transit density along eastern riparian edge.",
    },
  ],
  anomalyEmpty: "No ecological shifts flagged.",
  species: [],
};
