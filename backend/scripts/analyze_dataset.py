import argparse
import json

from app.api.analysis import analyze_stored
from app.data import repository as data
from app.intelligence.clustering import rebuild
from app.main import app


def main(argv=None):
    parser = argparse.ArgumentParser(description="Run real inference on imported observations.")
    parser.add_argument("--limit", type=int)
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args(argv)
    if args.limit is not None and args.limit < 1:
        parser.error("--limit must be positive.")
    state = app.state
    state.repository.initialize()
    state.media.mkdir(parents=True, exist_ok=True)
    with state.repository.session() as connection:
        references = data.observations(connection)
        catalogue = data.species_catalogue(connection)
        existing = {result.observation_id for result in data.analyses(connection) if result.inference_source == "real"}
    selection = [item for item in references if item.file_path and (args.force or item.id not in existing)]
    unavailable = 0
    for item in selection[:args.limit]:
        result = analyze_stored(app, item.id, context=(references, catalogue))
        unavailable += result.inference_source == "unavailable"
        print(json.dumps({
            "observation_id": item.id, "status": result.status,
            "inference_source": result.inference_source, "inference_ms": result.inference_ms,
        }), flush=True)
    with state.repository.session(write=True) as connection:
        discovery = rebuild(connection, eps=0.15, min_samples=3)
    print(json.dumps({"clusters": len(discovery["clusters"]), "outliers": len(discovery["outliers"])}))
    return int(unavailable > 0)


if __name__ == "__main__":
    raise SystemExit(main())
