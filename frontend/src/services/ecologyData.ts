import { fieldPresent, hourLabel, prettyTaxon, shannonIndex } from "../lib/ecology";
import { formatCount, formatCoordinates, percentOf, shortId } from "../lib/format";
import { ecologyMock } from "../mocks/ecology";
import type { DashboardResponse, EcologyResponse, Observation, Species } from "../types/api";
import type { EcologicalData, EcologyAnomaly, HabitatSlice } from "../types/ecology";
import type { DataSourceInfo, MapMarker } from "../types/overview";
import { api, ApiError } from "./api";
import { projectToMap } from "./overviewData";
import { demoSource, liveSource } from "./sourceInfo";

export interface EcologyResult {
  data: EcologicalData;
  source: DataSourceInfo;
}

function demo(detail: string): EcologyResult {
  return { data: ecologyMock, source: demoSource(detail) };
}

function slices(counts: Record<string, number>): HabitatSlice[] {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([label, count], index) => ({
      label,
      valueLabel: `${Math.round(percentOf(count, total))}%`,
      percent: percentOf(count, total),
      tone: index === 0 ? "primary" : index === Object.keys(counts).length - 1 && Object.keys(counts).length > 2 ? "novel" : index > 1 ? "secondary" : "primary",
    }));
}

function markerKind(status: Observation["analysis_status"]): MapMarker["kind"] | null {
  if (status === "known") return "known";
  if (status === "novel_candidate") return "novel";
  if (status === "ambiguous") return "conflict";
  return null;
}

function speciesName(id: string, catalogue: Map<string, Species>): string {
  return catalogue.get(id)?.species_name ?? prettyTaxon(id);
}

export async function loadEcology(): Promise<EcologyResult> {
  let dashboard: DashboardResponse;
  let ecology: EcologyResponse;
  let observations: Observation[];
  let species: Species[];
  try {
    [dashboard, ecology, observations, species] = await Promise.all([api.dashboard(), api.ecology(), api.observations(), api.species()]);
  } catch (error) {
    return demo(error instanceof ApiError ? `${error.message} Showing illustrative demo data.` : "Showing illustrative demo data.");
  }
  if (dashboard.total_observations === 0) {
    return demo("The API is online but no observations have been imported yet. Showing illustrative demo data.");
  }

  const byId = new Map(observations.map((item) => [item.id, item]));
  const catalogue = new Map(species.map((item) => [item.species_id, item]));
  const markers: MapMarker[] = [];
  for (const location of ecology.locations) {
    const kind = markerKind(byId.get(location.observation_id)?.analysis_status ?? "pending");
    const point = projectToMap(location.latitude, location.longitude);
    if (point && kind) markers.push({ id: location.observation_id, ...point, kind });
  }

  const elevations = observations
    .filter((item) => item.elevation != null)
    .map((item) => ({ id: item.id, elevation: item.elevation as number, label: item.habitat ?? item.site_id ?? shortId(item.id) }));
  const elevationMin = elevations.length ? Math.min(...elevations.map((item) => item.elevation)) : null;
  const elevationMax = elevations.length ? Math.max(...elevations.map((item) => item.elevation)) : null;

  const habitatCounts = Object.keys(ecology.habitats).length > 0 ? ecology.habitats : ecology.sites;
  const habitats = slices(habitatCounts);
  const habitatEmpty =
    Object.keys(ecology.habitats).length > 0
      ? "No habitat records in the current catalogue."
      : Object.keys(ecology.sites).length > 0
        ? "Habitat labels are missing; site occurrence is shown instead."
        : "No habitat, site, or elevation metadata is recorded on the current observations.";

  const hours = Object.entries(ecology.hours_utc)
    .map(([hour, count]) => ({ hour: Number(hour), label: hourLabel(Number(hour)), count }))
    .sort((a, b) => a.hour - b.hour);
  const peakHour = hours.reduce<(typeof hours)[number] | undefined>((best, bucket) => (!best || bucket.count > best.count ? bucket : best), undefined);
  const timestamped = observations.filter((item) => fieldPresent(item.timestamp)).length;
  const shannon = shannonIndex(dashboard.species_distribution);
  const geotagged = ecology.locations.length;
  const habitatFilled = observations.filter((item) => fieldPresent(item.habitat)).length;

  const anomalies: EcologyAnomaly[] = ecology.unusual_observation_ids.map((id) => {
    const observation = byId.get(id);
    return {
      id,
      title: `Unusual ecological support · ${shortId(id)}`,
      description: observation?.habitat
        ? `Recorded habitat ${observation.habitat} does not match earlier records for the identified taxon.`
        : "Available site, time, or location metadata does not match earlier records for the identified taxon.",
      observationId: id,
    };
  });

  const mapMode = markers.length > 0 ? "geo" : elevations.length > 0 ? "elevation" : "empty";
  const firstLocation = ecology.locations[0];

  return {
    source: liveSource(dashboard.inference_sources),
    data: {
      mapTitle: "Habitat & Elevation Occurrence Map",
      mapSubtitle:
        elevationMin != null && elevationMax != null
          ? `Recorded elevations from ${formatCount(Math.round(elevationMin))}m to ${formatCount(Math.round(elevationMax))}m`
          : geotagged > 0
            ? `${formatCount(geotagged)} geotagged observations`
            : "Occurrence is plotted only when habitat, elevation, or coordinates are present",
      biomeLabel: habitats.length > 0 ? `${formatCount(habitats.length)} ${Object.keys(ecology.habitats).length > 0 ? "Habitat" : "Site"} Zones` : "No biome metadata",
      mapMode,
      markers,
      callout:
        firstLocation && mapMode === "geo"
          ? {
              title: firstLocation.site_id ?? "Geotagged observation",
              coordinates: formatCoordinates(firstLocation.latitude, firstLocation.longitude),
              description: `${formatCount(geotagged)} observations include coordinates`,
            }
          : undefined,
      elevationPoints: elevations,
      habitats,
      habitatEmpty,
      correlationAside: peakHour ? `Peak activity ${peakHour.label}` : "No timestamped activity",
      correlations: [
        {
          label: "Peak Activity Hour",
          value: peakHour ? peakHour.label : "—",
          caption: peakHour ? `${formatCount(peakHour.count)} timestamped records` : "Timestamps are missing",
          tone: "primary",
        },
        {
          label: "Metadata Coverage",
          value: `${Math.round(percentOf(habitatFilled + geotagged, Math.max(observations.length * 2, 1)))}%`,
          caption: `${formatCount(habitatFilled)} habitat · ${formatCount(geotagged)} geotagged · ${formatCount(timestamped)} timed`,
        },
        {
          label: "Shannon Diversity (H')",
          value: shannon == null ? "—" : shannon.toFixed(2),
          caption: `${formatCount(dashboard.unique_identified_species)} identified taxa`,
          tone: "novel",
        },
      ],
      hours,
      anomalyLabel: anomalies.length === 0 ? "No Shifts Flagged" : `${formatCount(anomalies.length)} ${anomalies.length === 1 ? "Shift Flagged" : "Shifts Flagged"}`,
      anomalies,
      anomalyEmpty: "No ecological shifts flagged from the current records. Support checks need habitat, site, time, elevation, or coordinates.",
      species: Object.entries(dashboard.species_distribution)
        .sort((a, b) => b[1] - a[1])
        .map(([id, count]) => ({ id, name: speciesName(id, catalogue), count })),
    },
  };
}
