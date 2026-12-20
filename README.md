# Beyond the Canopy

Biodiversity observation analysis and discovery for Beyond the Canopy.

## Project layout

- `backend/` contains the Python API, ML and intelligence modules, data layer, tests, and scripts.
- `frontend/` contains the TypeScript client application.
- `contracts/` contains JSON API schemas and contract documentation.
- `datasets/`, `artifacts/`, and `docs/` are reserved for project data and documentation.

## Backend

For wildlife recognition with the staged pretrained models, run from the repository root:

```powershell
cd backend
..\.venv\Scripts\python.exe -m scripts.run_judge
```

For a new machine, install the model runtime and stage the checkpoints as described in the [offline setup guide](docs/blind-evaluation.md). The lightweight API can also run with `uvicorn app.main:app` and the dependencies in `requirements.txt`. Species recognition in that configuration needs a compatible reference catalogue.

After building the frontend with `npm ci` and `npm run build` in `frontend/`, the same server serves the dashboard at `http://127.0.0.1:8000/`.

The API is available at `http://127.0.0.1:8000`. Open `/docs` for interactive requests or see the [API contract](contracts/api-contract.md) for the importer, inference adapter, and evaluation workflow.

Place organiser media and annotation CSVs under `datasets/`. Run `POST /api/dataset/import` to register them and `python -m scripts.analyze_dataset` from `backend/` to analyse imported records with the Developer 1 models. The database and generated media are stored under `artifacts/`.

See the [recognition guide](docs/recognition.md) to select the offline or pretrained encoders, build a training-only species catalogue, and run audio and camera-trap recognition.

For judging on a private dataset, use the [blind evaluation profile](docs/blind-evaluation.md). It runs the published species taxonomies locally and accepts organiser media at evaluation time.

Use Data Explorer to import the configured dataset directory and analyse pending records. Use Settings to inspect the active encoders and adjust the confidence floor for future inference. Observation uploads accept optional field metadata. Leave unknown fields empty.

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
