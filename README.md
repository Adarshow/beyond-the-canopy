# Ooty

Biodiversity observation analysis and discovery for Beyond the Canopy.

## Project layout

- `backend/` contains the Python API, ML and intelligence modules, data layer, tests, and scripts.
- `frontend/` contains the TypeScript client application.
- `contracts/` contains JSON API schemas and contract documentation.
- `datasets/`, `artifacts/`, and `docs/` are reserved for project data and documentation.

## Backend

From `backend/`, install the dependencies and start the API:

```powershell
python -m pip install -r requirements.txt
uvicorn app.main:app --reload
```

The API is available at `http://127.0.0.1:8000`. Open `/docs` for interactive requests or see the [API contract](contracts/api-contract.md) for the importer, inference adapter, and evaluation workflow.

Place organiser media and annotation CSVs under `datasets/`. Run `POST /api/dataset/import` to register them and `python -m scripts.analyze_dataset` from `backend/` to analyse imported records with the Developer 1 models. The database and generated media are stored under `artifacts/`.

See the [recognition guide](docs/recognition.md) to select the offline or pretrained encoders, build a training-only species catalogue, and run audio and camera-trap recognition.

For judging on a private dataset, use the [blind evaluation profile](docs/blind-evaluation.md). It runs the published species taxonomies locally and accepts organiser media at evaluation time.

For a local workflow demonstration, set `$env:OOTY_ALLOW_MOCK = "1"` before starting Uvicorn. In `POST /api/observations/analyze`, upload valid audio or image media and select an explicit `mock_case`. Rebuild clusters after importing or analysing a batch. Baseline decision thresholds are configurable using `OOTY_THRESHOLDS` and require calibration on held-out organiser data.

Run the backend tests from `backend/`.

```powershell
python -m pip install pytest httpx jsonschema
python -m pytest -q
```

## Frontend

From `frontend/`, install dependencies and start the development server:

```powershell
npm install
npm run dev
```
