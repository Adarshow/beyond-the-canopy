# Beyond the Canopy

Beyond the Canopy is a local biodiversity intelligence workspace built for **OOTY HACKS 2026, Mission 02**. It analyses wildlife recordings and camera-trap images, combines evidence from linked field events, and helps researchers review unfamiliar biological patterns. The dashboard draws from the local catalogue and real inference results. A fresh catalogue starts empty.

## What the workspace does

| Screen | Workflow |
| --- | --- |
| Overview | See observation totals, detection trends, regional geotagged records, and the scientific investigation queue. |
| Species Recognition | Upload audio or an image, compare ranked candidates, inspect confidence and quality evidence, and record a review decision. |
| Acoustic Intelligence | Play field recordings and inspect waveform, spectrogram, and time intervals for species, unfamiliar signals, and environmental noise. |
| Camera Trap Analysis | Analyse image batches, inspect detections and candidate species for individual animals, and confirm counts when detector evidence is available. |
| Unknown Species Discovery | Rebuild clusters of unfamiliar observations, inspect clusters and outliers, and queue clusters for taxonomic review. |
| Multimodal Intelligence | Upload paired media or analyse existing audio and image observations linked to the same event. Compare agreement, conflicts, and missing evidence. |
| Ecological Intelligence | Explore site, habitat, elevation, and time-of-day patterns. Inspect observations flagged as unusual relative to available references. |
| Ghost Population | Estimate occupancy under imperfect detection, investigate ecological changes, and optimize site verification within the 30-unit field budget. |
| Data Explorer | Import media and CSV annotations, inspect invalid rows and metadata coverage, and run analyses on pending observations. |
| Reports & Insights | Export biodiversity, species, and investigation reports as CSV or through the browser's print dialog. Inspect held-out evaluation results when available. |
| Settings | Inspect the active encoders, set the confidence floor for future analyses, and configure browser preferences for accessibility and GPS input. |

## How it works

1. **Ingest.** FastAPI validates media, reads optional field metadata, and stores observation records in SQLite. Dataset imports use file-content hashes to skip duplicate media and report unreadable files and invalid records.
2. **Extract evidence.** In the pretrained profile, BirdNET+ scores acoustic species and produces embeddings, YAMNet supplies sound-event evidence, MegaDetector locates animals, SpeciesNet ranks species from crops, and DINOv2 produces visual embeddings.
3. **Decide and explain.** The analysis API combines available modality evidence and considers biological activity, noise, quality, candidate margin, and reference distance where available. An observation can be `known`, `novel_candidate`, `noise`, or `ambiguous`. The result includes ranked candidates, explanations, and investigation priority.
4. **Group unfamiliar patterns.** Discovery uses cosine-distance DBSCAN within compatible embedding spaces. PCA projects each space for visualisation. Audio and image clusters can be linked through explicit event membership. A novelty flag or cluster identifies material for review. Confirming a new species requires independent evidence.
5. **Compare with field history.** Ecological checks compare available metadata with labelled reference observations for the candidate taxon. Sparse metadata can yield insufficient support. Maps, trends, and reports reflect the records in the catalogue.

The frontend uses React, TypeScript, Vite, Tailwind CSS, and Recharts. The backend uses Python, FastAPI, SQLite, SciPy, scikit-learn, and local model runtimes.

## Get started

### 1. Prepare the backend

Use **Python 3.11** for the pretrained profile. In PowerShell, from the repository root:

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-judge.txt
```

If the workspace already has the prepared virtual environment and model files, go directly to the startup check below. On a fresh machine, follow the [offline model setup guide](docs/blind-evaluation.md) to obtain and prepare the publisher checkpoints under `artifacts/judge-models/`. It includes CPU installation notes, the required directory layout, and reduced-runtime options.

### 2. Build the dashboard

Use Node.js and npm. From the repository root:

```powershell
cd frontend
npm ci
npm run build
cd ..
```

### 3. Start the application

For the full demo, place the six organiser CSVs in the Ghost Population directory or set `OOTY_GHOST_DATASETS_DIR` in `backend/.env`. The `--check-demo` command checks the built dashboard assets, prepares and verifies Ghost Population results, and loads the local models. Use `--check` for models alone.

From the repository root:

```powershell
cd backend
..\.venv\Scripts\python.exe -m scripts.run_judge --check-demo
..\.venv\Scripts\python.exe -m scripts.run_judge
```

Once the models are staged and the frontend is built, the dashboard and inference run locally. Open the [dashboard](http://127.0.0.1:8000/) or the [interactive API docs](http://127.0.0.1:8000/docs). Use `--models` if the checkpoints live in another directory.

For frontend development, keep the backend running and use `npm run dev` from `frontend/`. Vite defaults to port 5173 and the client defaults to the API on port 8000. Set `VITE_API_BASE_URL` before starting Vite or building the frontend if the API runs at a different origin. Configure `OOTY_CORS_ORIGINS` on the backend if the development origin changes.

For a lightweight backend, install `backend/requirements.txt` and run `python -m uvicorn app.main:app` from `backend/` using the same environment. The default classical encoders need a compatible local reference catalogue for species matching. See the [recognition and reference catalogue guide](docs/recognition.md).

## Work with field observations

For the 12th-hour bonus mission, see the [Ghost Population runbook](docs/ghost-population.md). It covers local startup, the judging walkthrough, validation, and reproducible exports.

For both briefs, use the [mission audit and live demo sequence](docs/mission-audit.md). The optional `python -m scripts.run_judge --rehearse` command runs the public media checks in an isolated database and publishes the results in Reports & Insights.

### Automated and panel review

Reports & Insights includes downloadable verification evidence. Automated reviewers can use `GET /api/judging` and the schema at `GET /openapi.json`. From `backend/`, run the following to reproduce the JSON offline:

```powershell
..\.venv\Scripts\python.exe -m scripts.verify_submission
```

Use `--rebuild` to refit the Ghost model and recompute the evidence from the six mission CSVs. The command writes `artifacts/submission_verification.json` and returns a failing exit code if a structural or optimality check fails. The report records available public-media rehearsal results separately.

### Upload or import

- **Individual observations.** Use Species Recognition, Acoustic Intelligence, or Camera Trap Analysis. Common supported formats include WAV, FLAC, Ogg, MP3, AIFF, JPEG, PNG, WebP, TIFF, and BMP. The default upload limit is 50 MiB per file. The default acoustic analysis covers up to 120 seconds per file and reports truncation in the result.
- **A folder of observations.** Place media and optional CSV files under `datasets/` or the directory configured by `OOTY_DATASETS_DIR`. In Data Explorer, select the relative folder and optional annotation and taxonomy CSVs, then import and analyse pending records. Unannotated media is imported as unlabelled.
- **An annotation manifest.** Typical columns are `observation_id,modality,file_path,species_id,event_id,site_id,timestamp,habitat,latitude,longitude`. Relative media paths resolve from the manifest's directory. The optional `species.csv` can supply `species_id,species_name,scientific_name,aliases`. See the [API contract](contracts/api-contract.md) for metadata and import rules.

Optional field metadata includes site, habitat, elevation in metres, coordinates, time, season, conditions, and event ID. Leave unknown fields empty. Include a timezone offset when known. To fuse existing records, give the audio and image the same event ID and select them in Multimodal Intelligence. Enable **Same animal** only when both observations are known to capture the same individual. Otherwise, fusion treats them as separate evidence within the event.

After importing, the pretrained batch CLI can analyse pending media and rebuild clusters. Run from `backend/`:

```powershell
..\.venv\Scripts\python.exe -m scripts.run_judge --batch
```

Use `--limit` to process a subset or `--force` to repeat successful analyses. Keep the same dataset, database, artifact, and model paths when switching between the dashboard and batch commands.

### Review, export, and manage local data

Observation reviews, cluster queue assignments, and the confidence floor persist in SQLite. Researcher display name, contrast, novelty badges, GPS-input preference, and generated report snapshots are stored in the browser. The GPS preference omits entered coordinates from new uploads. Embedded media metadata is retained. Treat the database, datasets, and generated media as local research data.

| Setting or location | Default |
| --- | --- |
| `OOTY_DATASETS_DIR` | `datasets/` at the repository root |
| `OOTY_ARTIFACTS_DIR` | `artifacts/` at the repository root |
| `OOTY_DATABASE` | `ooty.sqlite3` inside the artifact directory |
| Generated media | `artifacts/media/` with default settings |
| Private inference cache | `artifacts/ml-cache/` with default settings |
| `OOTY_THRESHOLDS` | Backend defaults for quality, known match, biological evidence, noise, distance, and candidate margin |

See [backend/.env.example](backend/.env.example) for environment configuration. Model weights, field datasets, databases, and generated artifacts are local files and are excluded from version control.

## Evaluation and verification

Keep training references and held-out ground truth separate. Group related recordings, photo bursts, and linked events within the same split. Hold out entire species from the reference catalogue when evaluating unfamiliar-pattern detection. Run inference and rebuild clusters before scoring a held-out manifest against the same database.

From `backend/`, run the following with a CSV containing `observation_id` and `status`, plus `species_id` for records labelled `known`:

```powershell
..\.venv\Scripts\python.exe -m scripts.evaluate ..\datasets\held-out.csv
```

The command writes `evaluation.json` to the artifact directory. Reports & Insights exposes the measured results and coverage. The evaluator reports metrics for known species, novelty, noise, multimodal performance, and clustering where enough labelled data is available.

The local public rehearsal included two Indian peafowl recordings, one peafowl photograph, and a rain recording. The pretrained profile identified the peafowl in all three observations and classified the rain as environmental noise. These checks exercise the workflow. Performance on the private organiser dataset remains unmeasured. Source attribution and model preparation details are in the [offline evaluation guide](docs/blind-evaluation.md).

To verify a checkout, run the backend tests from `backend/` and the frontend build from `frontend/`:

```powershell
# backend/
..\.venv\Scripts\python.exe -m pip install pytest httpx jsonschema
..\.venv\Scripts\python.exe -m pytest -q

# frontend/
npm ci
npm run build
```

## Repository guide

| Path | Contents |
| --- | --- |
| [backend/app/](backend/app/) | API routes, dataset importer, model pipelines, decision logic, and storage |
| [backend/scripts/](backend/scripts/) | Model startup checks, reference building, batch inference, and evaluation |
| [backend/tests/](backend/tests/) | API, recognition, and evaluation tests |
| [frontend/src/](frontend/src/) | Dashboard screens, visualisations, and API client |
| [contracts/](contracts/) | Endpoint documentation and machine-readable observation and analysis schemas |
| [docs/](docs/) | Detailed model and evaluation setup |
| [datasets/](datasets/) | Local input directory and dataset notes |
| [artifacts/](artifacts/) | Local checkpoints, database, generated media, and evaluation outputs |
