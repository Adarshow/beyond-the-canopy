"""Offline adapters for the published BirdNET+ and SpeciesNet taxonomies."""

import csv
import json
import re
import zipfile
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image

from app.ml import embeddings
from app.ml.pretrained import ANIMAL_CLASSES, NOISE_CLASSES, device

BIRDNET_NAME = "BirdNET+_V3.0_Global_12K"
BIRDNET_MODEL = f"{BIRDNET_NAME}_FP16.onnx"
BIRDNET_LABELS = f"{BIRDNET_NAME}_Labels.csv"
BIRDNET_FULL_SIZE = 173_871_766
BIRDNET_LIVE_MODEL = "BirdNET+_V3.0_Global_10K_FP16_BNL.onnx"
BIRDNET_LIVE_LABELS = "BirdNET+_V3.0_Global_10K_Labels.csv"
BIRDNET_RATE = 32_000
BIRDNET_LEGACY_RATE = 48_000
LEGACY_MODEL = "BirdNET_GLOBAL_6K_V2.4_Model_FP16.tflite"
LEGACY_LABELS = "BirdNET_GLOBAL_6K_V2.4_Labels_en_us.txt"
NEGATIVE_AUDIO_GROUPS = {"anthropogenic", "geophony", "music"}
NEGATIVE_IMAGE_LABELS = {"blank", "vehicle", "human", "person"}


def birdnet_files(root: Path) -> tuple[Path, Path, int, str]:
    full, labels = root / BIRDNET_MODEL, root / BIRDNET_LABELS
    if full.is_file() and full.stat().st_size == BIRDNET_FULL_SIZE and labels.is_file():
        return full, labels, 11725, "12k"
    live, live_labels = root / BIRDNET_LIVE_MODEL, root / BIRDNET_LIVE_LABELS
    if live.is_file() and live_labels.is_file():
        return live, live_labels, 10064, "10k-live"
    raise FileNotFoundError(f"Stage a full BirdNET+ 12K or BirdNET Live 10K checkpoint and its matching labels under {root}.")


def taxon_candidate(scientific_name: str, common_name: str, score: float) -> dict | None:
    # Binomial IDs align the two published taxonomies without assuming their vendor IDs agree.
    parts = scientific_name.strip().split()
    if len(parts) != 2 or not all(re.fullmatch(r"[A-Za-z][A-Za-z-]*", part) for part in parts):
        return None
    scientific = f"{parts[0].capitalize()} {parts[1].lower()}"
    return {
        "species_id": f"taxon:{'-'.join(parts).lower()}",
        "species_name": common_name.strip() or scientific,
        "scientific_name": scientific,
        "score": float(np.clip(score, 0, 1)),
    }


def speciesnet_result(record: dict) -> tuple[list[dict], float, float, float]:
    candidates = []
    biological = environmental = 0.0
    for label, score in zip(record["classes"], record["scores"], strict=True):
        fields = label.split(";")
        if len(fields) != 7:
            raise ValueError("Unexpected SpeciesNet label format.")
        _, taxon_class, _, _, genus, species, name = fields
        if name.casefold() in NEGATIVE_IMAGE_LABELS or genus.casefold() == "homo":
            environmental = max(environmental, score)
        elif taxon_class:
            # Higher ranks contribute biological evidence while stopping short of a species claim.
            biological = min(1.0, biological + score)
            if genus and species:
                candidate = taxon_candidate(f"{genus} {species}", name.capitalize(), score)
                if candidate:
                    candidates.append(candidate)
    candidates.sort(key=lambda value: (-value["score"], value["species_id"]))
    strongest = candidates[0]["score"] if candidates else 0.0
    return candidates[:5], biological, environmental, strongest


class SpeciesNet:
    def __init__(self, folder: str):
        import torch
        from torch.jit._serialization import load as load_trace

        root = Path(folder)
        info = json.loads((root / "info.json").read_text(encoding="utf-8"))
        if info["type"] != "always_crop":
            raise ValueError("Expected SpeciesNet's published crop classifier.")
        self.labels = (root / Path(info["classifier_labels"]).name).read_text(encoding="utf-8").splitlines()
        self.device = device()
        self.torch = torch
        self.model = load_trace(str(root / "classifier.torchscript.pt"), map_location=self.device).eval()
        self.version = f"SpeciesNet {info['version']}"

    def predict(self, crops: list[Image.Image]) -> list[tuple[list[dict], float, float, float]]:
        output = []
        torch = self.torch
        with embeddings.model_lock, torch.inference_mode():
            for start in range(0, len(crops), 4):
                batch = []
                for crop in crops[start:start + 4]:
                    pixels = torch.from_numpy(np.array(crop)).permute(2, 0, 1).float()[None] / 255
                    resized = torch.nn.functional.interpolate(
                        pixels, size=(480, 480), mode="bilinear", align_corners=False, antialias=False,
                    )
                    # The publisher quantizes resized crops to uint8 before inference.
                    batch.append((resized[0] * 255.999).byte().permute(1, 2, 0).float() / 255)
                logits = self.model(torch.stack(batch).to(self.device))
                if logits.shape[-1] != len(self.labels):
                    raise ValueError("SpeciesNet classifier and label counts differ.")
                scores, indices = torch.softmax(logits, dim=-1).topk(min(15, len(self.labels)))
                for probabilities, labels in zip(scores.cpu().tolist(), indices.cpu().tolist(), strict=True):
                    output.append(speciesnet_result({"classes": [self.labels[index] for index in labels], "scores": probabilities}))
        return output


class Naturalist:
    """Independent field-photo classifier using the staged publisher taxonomy."""

    def __init__(self, folder):
        import torch
        import timm
        from timm.data import create_transform

        root = Path(folder)
        cfg = json.loads((root / "config.json").read_text(encoding="utf-8"))
        self.labels = cfg["label_names"]
        self.descriptions = cfg["label_descriptions"]
        self.torch = torch
        self.device = device()
        self.model = timm.create_model("convnext_large_mlp", num_classes=len(self.labels),
                                       checkpoint_path=str(root / "model.safetensors")).eval().to(self.device)
        preprocessing = cfg["pretrained_cfg"]
        self.transform = create_transform(**{key: preprocessing[key] for key in
                                              ("input_size", "mean", "std", "interpolation", "crop_pct")})

    def predict(self, crop):
        with embeddings.model_lock, self.torch.inference_mode():
            logits = self.model(self.transform(crop)[None].to(self.device))
            scores, indices = logits.softmax(-1)[0].topk(5)
        ranked = []
        for score, index in zip(scores.tolist(), indices.tolist()):
            name = self.labels[index]
            common, _, group = self.descriptions[name].rpartition(", ")
            if group.lower() in {"plant", "fungus", "alga"}:
                continue
            candidate = taxon_candidate(name, common, score)
            if candidate:
                ranked.append(candidate)
        return ranked


@lru_cache(maxsize=1)
def load_naturalist(folder):
    return Naturalist(folder)


class BirdNet:
    def __init__(self, model: Path, labels_path: Path, count: int, variant: str):
        import onnxruntime as ort

        self.version = f"BirdNET+ 3.0.1 {variant}"
        with labels_path.open(encoding="utf-8-sig", newline="") as labels:
            self.labels = list(csv.DictReader(labels))
        if len(self.labels) != count or any("ix" in row and int(row["ix"]) != ix for ix, row in enumerate(self.labels)):
            raise ValueError("BirdNET+ label count or order does not match the pinned acoustic model.")
        options = ort.SessionOptions()
        options.intra_op_num_threads = 2
        self.session = ort.InferenceSession(str(model), options, providers=["CPUExecutionProvider"])
        self.input_name = self.session.get_inputs()[0].name
        self.negative = np.array([
            row["taxon_group"].casefold() in NEGATIVE_AUDIO_GROUPS or row["scientific_name"].casefold() == "homo sapiens"
            for row in self.labels
        ])

    def predict(self, samples: np.ndarray) -> tuple[np.ndarray, list[dict], float, float, str | None]:
        signal = np.zeros((1, 3 * BIRDNET_RATE), dtype=np.float32)
        signal[0, :len(samples)] = samples
        scores, vector = None, None
        for output in self.session.run(None, {self.input_name: signal}):
            if output.shape[-1] == 1280:
                vector = output[0]
            elif output.shape[-1] == len(self.labels):
                scores = output[0]
        if vector is None or scores is None or not np.all(np.isfinite(scores)):
            raise ValueError("BirdNET+ returned invalid acoustic evidence.")
        scores = np.clip(scores, 0, 1)
        top = np.argsort(np.where(self.negative, -1, scores))[-8:][::-1]
        candidates = [
            candidate for ix in top
            if (candidate := taxon_candidate(self.labels[ix]["scientific_name"], self.labels[ix]["common_name"], scores[ix]))
        ]
        animal = float(max((candidate["score"] for candidate in candidates), default=0))
        noise_ix = int(np.argmax(np.where(self.negative, scores, -1)))
        return embeddings.normalize(vector), candidates[:5], animal, float(scores[noise_ix]), self.labels[noise_ix]["common_name"]


class YamnetLite:
    def __init__(self, path: str):
        from ai_edge_litert.interpreter import Interpreter

        with zipfile.ZipFile(path) as archive:
            self.labels = archive.read("yamnet_label_list.txt").decode("utf-8").splitlines()
        if len(self.labels) != 521:
            raise ValueError("YAMNet LiteRT requires an index-aligned AudioSet class map.")
        self.animal = [i for i, name in enumerate(self.labels) if name.casefold() in ANIMAL_CLASSES]
        self.noise = [i for i, name in enumerate(self.labels) if name.casefold() in NOISE_CLASSES]
        self.model = Interpreter(model_path=path, num_threads=2)
        self.model.allocate_tensors()
        self.input = self.model.get_input_details()[0]
        self.output_index = self.model.get_output_details()[0]["index"]

    def predict(self, samples: np.ndarray) -> tuple[float, float, str | None]:
        size = int(np.prod(self.input["shape"]))
        scores = np.zeros(len(self.labels), dtype=np.float32)
        with embeddings.model_lock:
            for start in range(0, len(samples), size):
                chunk = samples[start:start + size]
                if start and len(chunk) < size // 3:
                    break
                frame = np.zeros(size, dtype=np.float32)
                frame[:len(chunk)] = chunk
                self.model.set_tensor(self.input["index"], frame.reshape(self.input["shape"]))
                self.model.invoke()
                scores = np.maximum(scores, self.model.get_tensor(self.output_index).ravel())
        strongest = max(self.noise, key=lambda index: scores[index], default=None)
        return (
            float(np.max(scores[self.animal], initial=0)),
            float(scores[strongest]) if strongest is not None else 0.0,
            self.labels[strongest] if strongest is not None else None,
        )



class BirdNetLegacy:
    version = "BirdNET 2.4"

    def __init__(self, folder: str):
        from ai_edge_litert.interpreter import Interpreter

        root = Path(folder)
        self.labels = (root / LEGACY_LABELS).read_text(encoding="utf-8-sig").splitlines()
        if len(self.labels) != 6522:
            raise ValueError("BirdNET 2.4 requires the official ordered set of 6,522 labels.")
        self.model = Interpreter(model_path=str(root / LEGACY_MODEL), num_threads=2,
                                 experimental_preserve_all_tensors=True)
        self.model.allocate_tensors()
        self.input = self.model.get_input_details()[0]
        self.output = self.model.get_output_details()[0]
        self.embedding_index = next(
            (item["index"] for item in self.model.get_tensor_details()
             if "GLOBAL_AVG_POOL" in item["name"] and tuple(item["shape"][-1:]) == (1024,)), None
        )

    def predict(self, samples: np.ndarray) -> tuple[np.ndarray, list[dict], float, float, str | None]:
        frame = np.zeros(3 * BIRDNET_LEGACY_RATE, dtype=np.float32)
        frame[:len(samples)] = samples
        with embeddings.model_lock:
            self.model.set_tensor(self.input["index"], frame.reshape(self.input["shape"]))
            self.model.invoke()
            logits = self.model.get_tensor(self.output["index"]).ravel()
            vector = self.model.get_tensor(self.embedding_index).ravel() if self.embedding_index is not None else logits
        scores = 1 / (1 + np.exp(-np.clip(logits, -100, 70).astype(np.float64)))
        candidates = []
        for index in np.argsort(scores)[-8:][::-1]:
            scientific, _, common = self.labels[index].partition("_")
            if scientific.casefold() == "homo sapiens":
                continue
            candidate = taxon_candidate(scientific, common, scores[index])
            if candidate:
                candidates.append(candidate)
        return embeddings.normalize(vector), candidates[:5], max(
            (candidate["score"] for candidate in candidates), default=0.0
        ), 0.0, None


@lru_cache(maxsize=2)
def load_birdnet_legacy(folder: str) -> BirdNetLegacy:
    return BirdNetLegacy(folder)


@lru_cache(maxsize=2)
def load_yamnet_lite(path: str) -> YamnetLite:
    return YamnetLite(path)


def load_birdnet(folder: str) -> BirdNet:
    return _load_birdnet(*birdnet_files(Path(folder)))


@lru_cache(maxsize=2)
def _load_birdnet(model: Path, labels: Path, count: int, variant: str) -> BirdNet:
    return BirdNet(model, labels, count, variant)


@lru_cache(maxsize=2)
def load_speciesnet(folder: str) -> SpeciesNet:
    return SpeciesNet(folder)
