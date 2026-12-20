import type { ExplorerData } from "../types/explorer";

export const explorerMock: ExplorerData = {
  metrics: [
    { label: "Total Records", value: "24,860", caption: "Audio, image & tabular" },
    { label: "Schema Completeness", value: "99.2%", caption: "Metadata validated", tone: "primary" },
    { label: "Missing Values Flagged", value: "184", caption: "Elevation / humidity fields", tone: "warning" },
    { label: "Duplicate Hashes", value: "42", caption: "Quarantined automatically" },
  ],
  datasets: [
    {
      id: "audio",
      name: "Western_Ghats_Audio_Q4.parquet",
      modality: "audio",
      modalityLabel: "Audio (96 kHz)",
      records: 14210,
      quality: 99.6,
      qualityLabel: "99.6%",
      preprocessing: "Denoised & Indexed",
      preprocessingTone: "known",
    },
    {
      id: "image",
      name: "Silent_Valley_Traps_Batch12.tar",
      modality: "image",
      modalityLabel: "Camera Trap (JPG)",
      records: 8420,
      quality: 98.9,
      qualityLabel: "98.9%",
      preprocessing: "GPS Masked (5km)",
      preprocessingTone: "known",
    },
    {
      id: "tabular",
      name: "Ecological_Metadata_Grid.csv",
      modality: "tabular",
      modalityLabel: "Tabular",
      records: 2230,
      quality: 94.1,
      qualityLabel: "94.1%",
      preprocessing: "184 Missing Fields",
      preprocessingTone: "warning",
    },
  ],
  observations: [],
  missingFields: [
    { field: "elevation", missing: 112 },
    { field: "humidity", missing: 72 },
  ],
};
