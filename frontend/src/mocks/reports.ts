import type { ReportsData } from "../types/reports";

export const reportsMock: ReportsData = {
  cards: [
    {
      id: "biodiversity",
      category: "Biodiversity Analytics",
      title: "Western Ghats Q4 Summary",
      summary: "24,860 illustrative observations across 48 stations with 3.42 Shannon diversity index.",
    },
    {
      id: "species",
      category: "Species Recognition",
      title: "Taxonomic Verification Audit",
      summary: "186 known species logged with 94.2% researcher sign-off rate and masked Schedule I GPS.",
    },
    {
      id: "novelty",
      category: "Unknown Observations",
      title: "Novelty & Investigation Brief",
      summary: "34 unfamiliar pattern clusters and 12 pending investigations awaiting expert review.",
      highlight: true,
    },
  ],
  archive: [
    { id: "ac-007", title: "Silent Valley Acoustic Cluster AC-007 Dossier", scope: "Unknown Observation", date: "2026-12-19", kind: "novelty" },
    { id: "primate", title: "Western Ghats Endemic Primate Occurrence Brief", scope: "Species Recognition", date: "2026-12-15", kind: "species" },
  ],
  csv: {
    biodiversity: {
      filename: "western-ghats-q4-summary.csv",
      header: ["metric", "value"],
      rows: [
        ["observations", "24860"],
        ["stations", "48"],
        ["shannon", "3.42"],
      ],
    },
    species: {
      filename: "taxonomic-verification-audit.csv",
      header: ["metric", "value"],
      rows: [
        ["known_species", "186"],
        ["sign_off_rate", "94.2%"],
      ],
    },
    novelty: {
      filename: "novelty-investigation-brief.csv",
      header: ["metric", "value"],
      rows: [
        ["clusters", "34"],
        ["pending_investigations", "12"],
      ],
    },
  },
  pdf: {
    biodiversity: {
      title: "Western Ghats Q4 Summary",
      html: "<h1>Western Ghats Q4 Summary</h1><p>24,860 illustrative observations across 48 stations with 3.42 Shannon diversity index.</p>",
    },
    species: {
      title: "Taxonomic Verification Audit",
      html: "<h1>Taxonomic Verification Audit</h1><p>186 known species logged with 94.2% researcher sign-off rate and masked Schedule I GPS.</p>",
    },
    novelty: {
      title: "Novelty & Investigation Brief",
      html: "<h1>Novelty &amp; Investigation Brief</h1><p>34 unfamiliar pattern clusters and 12 pending investigations awaiting expert review.</p>",
    },
  },
};
