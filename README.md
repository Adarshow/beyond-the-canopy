# Ooty

Starter structure for an observation analysis project.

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

The API is available at `http://127.0.0.1:8000`; interactive API documentation is at `/docs`.

## Frontend

From `frontend/`, install dependencies and start the development server:

```powershell
npm install
npm run dev
```
