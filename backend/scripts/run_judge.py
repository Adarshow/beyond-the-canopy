"""Run the offline evaluation profile with the public pretrained models."""

import argparse
import os
from pathlib import Path

from app import config
from app.ml import pretrained, public_taxonomy


def configure(root: Path, *, audio_encoder: str = "birdnet", yamnet_lite: bool = True) -> None:
    if (root / "inat21" / "model.safetensors").is_file():
        os.environ["OOTY_INAT21_DIR"] = str(root / "inat21")
    paths = {
        "OOTY_BIRDNET_DIR": root,
        "OOTY_YAMNET_LITE_MODEL": root / "yamnet.tflite",
        "OOTY_DINOV2_MODEL": root / "dinov2-small",
        "OOTY_MEGADETECTOR_MODEL": root / "md_v5a.0.0.pt",
        "OOTY_SPECIESNET_DIR": root / "speciesnet",
    }
    expected = {
        paths["OOTY_MEGADETECTOR_MODEL"]: 280_766_885,
        paths["OOTY_DINOV2_MODEL"] / "model.safetensors": 88_249_960,
        paths["OOTY_DINOV2_MODEL"] / "config.json": None,
        paths["OOTY_DINOV2_MODEL"] / "preprocessor_config.json": None,
        paths["OOTY_SPECIESNET_DIR"] / "info.json": None,
        paths["OOTY_SPECIESNET_DIR"] / "classifier.torchscript.pt": None,
    }
    if yamnet_lite:
        expected[paths["OOTY_YAMNET_LITE_MODEL"]] = 4_126_810
    else:
        paths.pop("OOTY_YAMNET_LITE_MODEL")
        os.environ.pop("OOTY_YAMNET_LITE_MODEL", None)
    if audio_encoder == "birdnet":
        public_taxonomy.birdnet_files(root)
    if audio_encoder == "birdnet24":
        expected.update({root / public_taxonomy.LEGACY_MODEL: None, root / public_taxonomy.LEGACY_LABELS: None})
    missing = [
        str(path) for path, size in expected.items()
        if not path.is_file() or (size is not None and path.stat().st_size != size)
    ]
    if missing:
        raise ValueError("Missing or incomplete model files:\n  " + "\n  ".join(missing))
    os.environ.update({name: str(path) for name, path in paths.items()})
    os.environ.update(OOTY_AUDIO_ENCODER=audio_encoder,
                      OOTY_IMAGE_ENCODER="dinov2", OOTY_ALLOW_MOCK="0")
    os.environ.setdefault("OMP_NUM_THREADS", "4")


def warm_models() -> None:
    if folder := os.getenv("OOTY_INAT21_DIR"):
        public_taxonomy.load_naturalist(folder)
        print("iNaturalist field classifier ready", flush=True)
    device = pretrained.device()
    models = (
        ("MegaDetector", pretrained.load_detector, (os.environ["OOTY_MEGADETECTOR_MODEL"], device)),
        ("SpeciesNet", public_taxonomy.load_speciesnet, (os.environ["OOTY_SPECIESNET_DIR"],)),
        ("DINOv2", pretrained.load_dino, (os.environ["OOTY_DINOV2_MODEL"], os.getenv("OOTY_DINOV2_REVISION", ""), device)),
    )
    if lite_path := os.getenv("OOTY_YAMNET_LITE_MODEL"):
        models = (("YAMNet LiteRT", public_taxonomy.load_yamnet_lite, (lite_path,)), *models)
    if os.environ["OOTY_AUDIO_ENCODER"] == "birdnet":
        models = (("BirdNET+", public_taxonomy.load_birdnet, (os.environ["OOTY_BIRDNET_DIR"],)), *models)
    if os.environ["OOTY_AUDIO_ENCODER"] == "birdnet24":
        models = (("BirdNET 2.4", public_taxonomy.load_birdnet_legacy, (os.environ["OOTY_BIRDNET_DIR"],)), *models)
    for name, load, arguments in models:
        load(*arguments)
        print(f"{name} ready", flush=True)


def check_dashboard():
    """Catch incomplete offline copies before loading the large checkpoints."""
    import json

    from app.ghost_population.data import SCHEMAS

    dist = config.ROOT / "frontend" / "dist"
    manifest = dist / ".vite" / "manifest.json"
    if not (dist / "index.html").is_file() or not manifest.is_file():
        raise ValueError("Dashboard missing. Run npm --prefix frontend run build from the repository root.")
    chunks = json.loads(manifest.read_text(encoding="utf-8"))
    if "index.html" not in chunks:
        raise ValueError("Dashboard entry missing. Rebuild the frontend.")
    for chunk in chunks.values():
        for path in [chunk["file"], *chunk.get("css", []), *chunk.get("assets", [])]:
            if not (dist / path).is_file():
                raise ValueError(f"Missing dashboard asset {path}. Rebuild the frontend.")
    missing = [f"{name}.csv" for name in SCHEMAS if not (config.GHOST_DATASETS / f"{name}.csv").is_file()]
    if missing:
        raise ValueError(f"Set OOTY_GHOST_DATASETS_DIR in backend/.env. Missing from {config.GHOST_DATASETS}: {', '.join(missing)}")


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--models", type=Path, default=config.ARTIFACTS / "judge-models")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", default=8000, type=int)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="Load all local weights without starting the server.")
    mode.add_argument("--check-demo", action="store_true", help="Check the dashboard, Ghost results and local models.")
    mode.add_argument("--batch", action="store_true", help="Analyse imported observations and rebuild clusters.")
    mode.add_argument("--rehearse", action="store_true", help="Run isolated public-media and local-catalogue checks.")
    parser.add_argument("--rehearsal-media", type=Path, default=config.DATASETS / "public-rehearsal",
                        help="Directory containing the public rehearsal media.")
    parser.add_argument("--limit", type=int, help="Maximum number of observations for --batch.")
    parser.add_argument("--force", action="store_true", help="Repeat previously successful analyses during --batch.")
    audio_mode = parser.add_mutually_exclusive_group()
    audio_mode.add_argument("--audio-events-only", action="store_true",
                        help="Use YAMNet sound evidence and skip the public acoustic species classifier.")
    audio_mode.add_argument("--birdnet-legacy", action="store_true",
                            help="Use the smaller BirdNET 2.4 model under its non-commercial terms.")
    audio_mode.add_argument("--classical-audio", action="store_true",
                            help="Use the offline acoustic baseline when pretrained audio runtimes are unavailable.")
    args = parser.parse_args()
    if not args.batch and (args.limit is not None or args.force):
        parser.error("--limit and --force require --batch.")
    try:
        audio_encoder = "mfcc" if args.audio_events_only or args.classical_audio else "birdnet24" if args.birdnet_legacy else "birdnet"
        if args.check_demo:
            from app.ghost_population.service import GhostStore
            from app.ghost_population.verification import verify_snapshot

            check_dashboard()
            snapshot = GhostStore(config.GHOST_DATASETS, config.ARTIFACTS).get()
            verification = verify_snapshot(snapshot)
            if verification["status"] != "passed":
                failed = [row["id"] for row in verification["checks"] if row["status"] != "pass"]
                raise ValueError(f"Ghost verification failed: {', '.join(failed)}")
            print("Dashboard and Ghost Population checks passed.", flush=True)
        configure(args.models.resolve(), audio_encoder=audio_encoder, yamnet_lite=not args.classical_audio)
        warm_models()
    except (ImportError, OSError, RuntimeError, ValueError) as error:
        parser.exit(1, f"Evaluation profile could not start. {error}\n")
    if args.rehearse:
        from scripts.rehearse import run

        try:
            return run(args.rehearsal_media.resolve())
        except (OSError, ValueError) as error:
            parser.exit(1, f"Rehearsal could not run. {error}\n")
    if args.batch:
        from scripts.analyze_dataset import main as analyze_dataset

        batch_args = ["--limit", str(args.limit)] if args.limit is not None else []
        if args.force:
            batch_args.append("--force")
        return analyze_dataset(batch_args)
    if not args.check and not args.check_demo:
        import uvicorn

        uvicorn.run("app.main:app", host=args.host, port=args.port)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
