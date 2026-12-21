# Biodiversity Intelligence API

The API is rooted at `/api`. FastAPI serves Swagger UI at `/docs` and the OpenAPI document at `/openapi.json`. The JSON schemas in this directory define the observation and analysis objects.

The blind evaluation profile can identify species from a published taxonomy without project references. In that mode `taxonomy_model` names the classifier, `scientific_name` allows cross-modal taxon matching, and `prototype_distance` stays null when no local distance was measured. `unfamiliar_score` represents weak species coverage supported by independent biological evidence.

Target-level fusion gives zero weight to unusable modalities when another modality provides usable biological evidence. All processed evidence remains in `modalities` for review. The `ecology.strong_mismatches` array identifies habitat, season, or elevation discrepancies supported by at least three independent labelled reference events per field. Two discrepancies can move a borderline match to review.

The offline public rehearsal is available at `GET /api/rehearsal` after running `scripts.run_judge --rehearse`. It reports public examples, controlled stress probes, and local-reference holdout results. `GET /api/evaluation` serves the separately supplied held-out media evaluation.

| Method | Endpoint | Request or response |
|---|---|---|
| GET | `/api/health` | Health status |
| POST | `/api/dataset/import` | JSON with optional dataset-relative `path`, `manifest`, and `taxonomy`. Returns counts and row-level errors. |
| GET | `/api/observations` | Array of observations. Supports `modality`, `status`, `site_id`, `offset`, and `limit`. |
| GET | `/api/observations/{id}` | Observation with its analysis and other observation IDs in the same event. |
| POST | `/api/observations/analyze` | Multipart `audio` and/or `image`, plus optional `metadata` JSON text. Returns a persisted analysis. |
| POST | `/api/observations/{id}/analyze` | Runs inference on stored media. |
| POST | `/api/events/{id}/analyze` | JSON containing `audio_id`, `image_id` and optional `same_target`. Both IDs must belong to the event. |
| GET | `/api/species` | Species catalogue with canonical IDs, names, and aliases. |
| GET | `/api/clusters` | `clusters` and `outliers`, optionally filtered by `modality` and `source`. |
| POST | `/api/clusters/rebuild` | Recomputes the cluster snapshot. Optional query parameters `eps` and `min_samples` default to cosine distance 0.15 and three samples. |
| GET | `/api/dashboard` | Counts, species distribution, temporal and geographic trends, and modality availability. |
| GET | `/api/investigations` | Prioritised observation and cluster queue. |
| GET | `/api/ecology` | Observed history by site, habitat and UTC hour, geotagged records, and unusual observations. |
| GET | `/api/evaluation` | Report from the local held-out evaluation command, or `status: unavailable`. |

Upload metadata accepts `event_id`, `same_target`, `timestamp`, `site_id`, `latitude`, `longitude`, `habitat`, `elevation` in metres, `season`, and `conditions`. Include a timezone offset when known. Timestamps without an offset are interpreted as UTC. Set `same_target` only when the files are known to describe the same target. Independently inferred event species are returned in `identified_species` and the per-modality fields.

Analysis statuses are `known`, `novel_candidate`, `noise`, and `ambiguous`. `inference_source` is `real`, `mock`, `mixed`, or `unavailable`. Dashboard, ecology, and investigation endpoints support `?source=real` and the other source values. The dashboard includes counts by inference source. Resolve media URLs against the API origin. Plot discovery points grouped by `projection_id`. A rebuild updates cluster membership and recurrence-based priorities on subsequent reads.

## Developer 1 model adapter

Implement `analyze_audio(file_path: str) -> dict` in `app.ml.audio_pipeline` and `analyze_image(file_path: str) -> dict` in `app.ml.vision_pipeline`. Each dictionary supplies `quality_score`, `biological_score`, and `noise_score` on a 0–1 scale. Include `prototype_distance` as a cosine distance on a 0–2 scale, or null when no reference distance exists. Supply ranked `candidates` with `species_id`, `species_name`, and `score`. Use the canonical species IDs from the catalogue.

Optional fields include `modality`, `status` (defaults to `processed`), `model_version`, `embedding_space`, `events`, `detections`, `warnings`, and `assets`. To enable clustering, supply a finite embedding as `embedding`, or supply an `embedding_id` whose JSON vector is stored at `artifacts/embeddings/{id}.json`. Set `embedding_space` to an identifier that changes with the encoder or feature representation. Embeddings remain private. Store generated frontend assets under `artifacts/media` and return their paths as `/media/...` URLs. `assets.spectrogram` also appears as `modalities.audio.spectrogram_url`.

The running application accepts real inference only. If a real pipeline is unavailable, the response records the unavailable modality and gives an ambiguous decision when neither modality succeeds.

## Dataset import and evaluation

The importer scans the configured dataset directory for audio, images, and CSV manifests. Annotate files with columns `observation_id,modality,file_path,species_id,event_id,site_id,timestamp,habitat,latitude,longitude` as available. A manifest's relative media paths resolve from that manifest's directory. Optional `species.csv` columns are `species_id,species_name,scientific_name,aliases`. Separate aliases with `|`. Media with no annotation is imported as unlabelled. The import response reports duplicates, unreadable files, and invalid records.

From `backend/`, run `python -m scripts.analyze_dataset` to analyse imported media and rebuild clusters. Use `--limit` for a representative subset and `--force` to repeat previously successful real analysis. Run `python -m scripts.evaluate PATH_TO_HELD_OUT_CSV` to generate the evaluation report. The CSV requires `observation_id,status`, with `species_id` for known-species accuracy or optional unknown cluster purity and `cohort` for groups such as clean or noise-added clips. Build the model reference catalogue separately and keep repeated recordings, image bursts, and linked observations together during splitting. Exclude entire species from the reference catalogue for the held-out novelty cohort. Evaluation excludes mock, missing, and unavailable predictions and reports coverage.

### Workspace controls

GET /api/settings returns the configured encoders and decision floor. POST /api/settings accepts a numeric known threshold. Updates persist in the workspace database and apply to subsequent inference.

GET /api/reviews lists observation decisions and queued clusters. POST /api/observations/{id}/review accepts a decision (verified, flagged, count_confirmed or split) or null to clear it. POST /api/clusters/{id}/review accepts an assigned boolean.

## Ghost Population

The bonus mission endpoints share a cached analysis derived from the six mission CSVs. The first request may build the cache. A missing input folder returns 503. Conflicting keys or invalid joins return 422. All routes below use the `/api/ghost` prefix.

| GET path | Response |
| --- | --- |
| `/dashboard` | Overview, audit, coverage, trends, attribution, evaluation and default field plan. |
| `/overview` | Panel and alert counts, with regional utility ranking. |
| `/data-quality` | Source and unique counts, missing or invalid fields, and eligibility totals. |
| `/coverage` | Uptime by region, wave, split and modality, with active and scheduled minutes. |
| `/trends` | Detected and expected richness by region, wave and split. |
| `/attribution` | Change in modeled detected richness under W0 and later monitoring regimes. |
| `/occupancy` | Site–species cases with four wave records. Filter by `split`, `region`, `site_id`, `species_id`, `guild` or `classification`. Set `compact=true` for a smaller case index. |
| `/investigations` | Cases sorted by utility. Filters include `split` (default BLIND) and `region`. |
| `/evidence/{site_id}/{species_id}/{wave}` | Full case and survey ledger for the requested wave. |
| `/verification-plan?budget=30` | Exact allocation for budgets from 0 to 30. Repeat `required` and `excluded` for BLIND-site constraints. An infeasible scenario returns its minimum budget or blocked regions. A feasible scenario includes its change from the budget-only optimum and calibrated survey options. |
| `/verification-sites` | Eligible BLIND site IDs, regions and audit costs. |
| `/evaluation` | Region-stratified CAL folds, held-out and pooled metrics, and detector calibration. |
| `/exports/occupancy.csv` | All occupancy estimates, or only the supplied `split`. |
| `/exports/verification-plan.csv?budget=30` | CSV for a feasible plan. Pass the same repeated site constraints used for the plan. |
| `/exports/mission.zip` | Complete analysis package with the default plan. |

Probabilities use the interval [0, 1]. A missing detector rate or unavailable reference value is `null`. Occupancy remains estimated for waves without eligible detector evidence.

## Submission verification

`GET /api/judging` returns the versioned review manifest. It includes the run fingerprint and runtime versions, structural check outcomes and evidence, the independently computed budget frontier, CAL comparison metrics, and the status of the public-media rehearsal. `GET /api/judging/export` downloads the same JSON. The offline `scripts.verify_submission` command generates it without a running server.
