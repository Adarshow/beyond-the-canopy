from collections import Counter

from app.data.schemas import Candidate, Ecology, Observation


def ecological_support(
    observation: Observation, candidate: Candidate | None, references: list[Observation]
) -> Ecology:
    if candidate is None:
        return Ecology(habitat=observation.habitat)
    history = [
        item for item in references
        if item.species_label == candidate.species_id and item.id != observation.id
        and not (observation.event_id and item.event_id == observation.event_id)
        and not (observation.timestamp and item.timestamp and item.timestamp >= observation.timestamp)
    ]
    checks = []
    evidence = []
    strong_mismatches = []

    def independent(items):
        return len({("event", item.event_id) if item.event_id else ("observation", item.id) for item in items})

    for field, title in (("site_id", "site"), ("habitat", "habitat"), ("season", "season"), ("conditions", "conditions")):
        value = getattr(observation, field)
        if not value:
            continue
        comparable = [item for item in history if getattr(item, field)]
        values = [getattr(item, field).strip().casefold() for item in comparable]
        if values:
            matches = values.count(value.strip().casefold())
            checks.append(matches > 0)
            evidence.append(f"{matches} of {len(values)} reference records with {title} metadata match {value}.")
            if field in {"habitat", "season"} and not matches and independent(comparable) >= 3:
                strong_mismatches.append(title)
    if observation.timestamp:
        hours = [item.timestamp.hour for item in history if item.timestamp]
        if hours:
            hour = observation.timestamp.hour
            matches = sum(min((hour - prior) % 24, (prior - hour) % 24) <= 2 for prior in hours)
            checks.append(matches > 0)
            evidence.append(f"{matches} of {len(hours)} timestamped records fall within two hours of {hour:02d}:00 UTC.")
    if observation.elevation is not None:
        comparable = [item for item in history if item.elevation is not None]
        elevations = [item.elevation for item in comparable]
        if len(elevations) >= 2:
            lower, upper = min(elevations), max(elevations)
            checks.append(lower <= observation.elevation <= upper)
            evidence.append(f"Observed elevation {observation.elevation:g} m compared with recorded range {lower:g} to {upper:g} m.")
            if independent(comparable) >= 3 and not lower - 100 <= observation.elevation <= upper + 100:
                strong_mismatches.append("elevation")
    if observation.latitude is not None and observation.longitude is not None:
        positions = [(item.latitude, item.longitude) for item in history if item.latitude is not None and item.longitude is not None]
        if len(positions) >= 2:
            latitudes, longitudes = zip(*positions)
            # The bounding box is meaningful only for records that do not cross the antimeridian.
            if max(longitudes) - min(longitudes) <= 180:
                inside = (
                    min(latitudes) <= observation.latitude <= max(latitudes)
                    and min(longitudes) <= observation.longitude <= max(longitudes)
                )
                checks.append(inside)
                relation = "inside" if inside else "outside"
                evidence.append(f"Coordinates are {relation} the bounding box of {len(positions)} geotagged reference records.")
    if not checks:
        return Ecology(habitat=observation.habitat, reference_count=len(history))
    score = sum(checks) / len(checks)
    return Ecology(
        habitat=observation.habitat, score=score, reference_count=len(history), evidence=evidence,
        strong_mismatches=strong_mismatches,
        support="supported" if score >= 0.5 and len(strong_mismatches) < 2 else "unusual",
    )


def ecological_trends(items: list[Observation], identified: dict[str, list[str]]) -> dict:
    return {
        "sites": dict(Counter(item.site_id for item in items if item.site_id)),
        "habitats": dict(Counter(item.habitat for item in items if item.habitat)),
        "hours_utc": dict(sorted(Counter(item.timestamp.hour for item in items if item.timestamp).items())),
        "known_species_by_site": {
            site: dict(Counter(
                species_id for item in items if item.site_id == site for species_id in identified.get(item.id, [])
            ))
            for site in sorted({item.site_id for item in items if item.site_id})
        },
        "locations": [
            {"observation_id": item.id, "latitude": item.latitude, "longitude": item.longitude, "site_id": item.site_id}
            for item in items if item.latitude is not None and item.longitude is not None
        ],
    }
