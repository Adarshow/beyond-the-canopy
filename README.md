# Beyond the Canopy

Beyond the Canopy is a multimodal biodiversity intelligence workspace built for **OOTY HACKS 2026, Mission 02**. It brings wildlife audio, camera-trap imagery, and field metadata into one explainable workflow—helping conservation teams identify wildlife, discover unusual patterns, and prioritize field verification.

## What makes it stand out

| Screen | Workflow |
| --- | --- |
| Overview | See observation totals, detection trends, regional geotagged records, and the scientific investigation queue. |
| Species Recognition | Upload audio or an image, compare ranked candidates, inspect confidence and quality evidence, and capture expert review. |
| Acoustic Intelligence | Play field recordings and inspect waveform, spectrogram, and time intervals for species, unfamiliar signals, and environmental noise. |
| Camera Trap Analysis | Analyse image batches, inspect detections and candidate species for individual animals, and confirm counts when detector evidence is available. |
| Unknown Species Discovery | Rebuild clusters of unfamiliar observations, inspect clusters and outliers, and queue clusters for taxonomic review. |
| Multimodal Intelligence | Link audio and image observations by field event and compare complementary evidence, model agreement, and confidence. |
| Ecological Intelligence | Explore site, habitat, elevation, and time-of-day patterns, with context for unusual observations. |
| Ghost Population | Estimate occupancy under imperfect detection, investigate ecological changes, and optimize site verification within the 30-unit field budget. |
| Data Explorer | Import media and CSV annotations, review metadata coverage, and run analyses on observation collections. |
| Reports & Insights | Export biodiversity, species, and investigation reports as CSV or through the browser's print dialog. |
| Settings | Inspect active encoders, set the confidence floor, and configure accessibility and GPS-input preferences. |

## How it works

1. **Ingest.** FastAPI validates media, reads optional field metadata, and stores observation records in SQLite. Dataset imports use file-content hashes for efficient duplicate detection and provide clear import summaries.
2. **Extract evidence.** In the pretrained profile, BirdNET+ scores acoustic species and produces embeddings, YAMNet supplies sound-event evidence, MegaDetector locates animals, SpeciesNet ranks species from crops, and DINOv2 produces visual embeddings.
3. **Fuse and explain.** The analysis API combines available modality evidence and weighs biological activity, environmental sounds, quality, candidate margin, and reference distance. Results include ranked candidates, evidence summaries, and investigation priorities.
4. **Discover and review.** Cosine-distance DBSCAN groups unfamiliar observations within compatible embedding spaces; PCA projections support visual exploration. Researchers can review findings and link audio and image evidence through shared field events.
5. **Connect detections to ecology.** Site, habitat, elevation, and time metadata support ecological comparisons, occupancy analysis, and targeted survey planning.

The frontend uses React, TypeScript, Vite, Tailwind CSS, and Recharts. The backend uses Python, FastAPI, SQLite, SciPy, scikit-learn, and local model runtimes.

## Verified project highlights

- **Multimodal pipeline:** combines established audio and vision models with quality-aware evidence fusion and interpretable decisions.
- **Human-in-the-loop discovery:** surfaces ranked candidates, novel-pattern clusters, evidence summaries, and expert review workflows.
- **Ecology-to-action planning:** integrates occupancy under imperfect detection with a constrained field verification plan.
- **Ghost Population verification:** the recorded report passed all 7 structural checks across 57,600 detector rows and 4,800 occupancy estimates, including 2,400 blind estimates. Its dynamic-model Brier score was 0.0657 on the held-out calibration panel, compared with 0.255 for the naive baseline. An independent dynamic-programming check matched the 30-unit field plan's utility.
- **Rehearsed workflows:** all 13 core checks passed in the recorded public rehearsal. The backend test suite and frontend production build are runnable from the repository.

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

For a lightweight backend, install `backend/requirements.txt` and run `python -m uvicorn app.main:app` from `backend/` using the same environment. The classical species matcher can be paired with a local reference catalogue. See the [recognition and reference catalogue guide](docs/recognition.md).

## Work with field observations

For the 12th-hour bonus mission, see the [Ghost Population runbook](docs/ghost-population.md). It covers local startup, the judging walkthrough, validation, and reproducible exports.

For both briefs, use the [mission audit and live demo sequence](docs/mission-audit.md). The optional `python -m scripts.run_judge --rehearse` command runs the public media checks in an isolated database and publishes the results in Reports & Insights.

### Automated and panel review

Reports & Insights includes downloadable verification evidence. Automated reviewers can use `GET /api/judging` and the schema at `GET /openapi.json`. From `backend/`, run the following to reproduce the JSON offline:

```powershell
..\.venv\Scripts\python.exe -m scripts.verify_submission
```

Use `--rebuild` to refit the Ghost model and recompute the evidence from the six mission CSVs. The command writes `artifacts/submission_verification.json` and exits successfully when the structural and optimality checks pass. The report includes public-media rehearsal results.

### Upload or import

- **Individual observations.** Use Species Recognition, Acoustic Intelligence, or Camera Trap Analysis. Common supported formats include WAV, FLAC, Ogg, MP3, AIFF, JPEG, PNG, WebP, TIFF, and BMP. The default upload limit is 50 MiB per file, and acoustic analysis processes up to 120 seconds from each recording.
- **A folder of observations.** Place media and optional CSV files under `datasets/` or the directory configured by `OOTY_DATASETS_DIR`. In Data Explorer, select the relative folder and optional annotation and taxonomy CSVs, then import and analyse pending records. Unannotated media is imported as unlabelled.
- **An annotation manifest.** Typical columns are `observation_id,modality,file_path,species_id,event_id,site_id,timestamp,habitat,latitude,longitude`. Relative media paths resolve from the manifest's directory. The optional `species.csv` can supply `species_id,species_name,scientific_name,aliases`. See the [API contract](contracts/api-contract.md) for metadata and import rules.

Optional field metadata includes site, habitat, elevation in metres, coordinates, time, season, conditions, and event ID. Include a timezone offset when available. To fuse existing records, give the audio and image the same event ID and select them in Multimodal Intelligence. Enable **Same animal** when both observations capture the same individual; otherwise, fusion combines them as complementary event evidence.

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

The command writes `evaluation.json` to the artifact directory. Reports & Insights exposes measured results and coverage, including metrics for known species, novelty, noise, multimodal performance, and clustering.

The local public rehearsal included two Indian peafowl recordings, one peafowl photograph, and a rain recording. The pretrained profile identified the peafowl in all three observations and classified the rain as environmental noise. Source attribution and model preparation details are in the [offline evaluation guide](docs/blind-evaluation.md).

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
