"""Lazy adapters for explicitly enabled pretrained models."""

import csv
import os
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image

from app.ml.embeddings import artifact_dir, model_lock, normalize

YAMNET_DEFAULT = "https://tfhub.dev/google/yamnet/1"
DINOV2_DEFAULT = "facebook/dinov2-small"
ANIMAL_CLASSES = frozenset({
    "animal", "wild animals", "roaring cats (lions, tigers)", "roar", "growling",
    "bird", "bird vocalization, bird call, bird song", "chirp, tweet", "squawk", "pigeon, dove",
    "coo", "crow", "caw", "owl", "hoot", "insect", "cricket", "mosquito", "fly, housefly",
    "buzz", "frog", "croak", "snake", "rattle", "whale vocalization", "dog", "bark", "howl",
    "cat", "meow", "purr", "cattle, bovinae", "moo", "sheep", "bleat", "horse",
})
NOISE_CLASSES = frozenset({
    "wind", "wind noise (microphone)", "rain", "raindrop", "rain on surface", "thunder",
    "thunderstorm", "water", "stream", "waterfall", "waves, surf", "vehicle", "engine",
    "motor vehicle (road)", "car", "traffic noise, roadway noise", "train", "aircraft",
    "truck", "motorcycle", "speech", "conversation", "music", "silence", "white noise", "pink noise",
    "chainsaw", "power tool", "jackhammer", "drill", "mechanical fan", "air conditioning",
})


class Yamnet:
    def __init__(self, handle: str):
        import tensorflow as tf
        import tensorflow_hub as hub

        self.tensor = tf.convert_to_tensor
        self.model = hub.load(handle)
        with Path(self.model.class_map_path().numpy().decode("utf-8")).open(encoding="utf-8", newline="") as file:
            self.labels = [row["display_name"] for row in csv.DictReader(file)]
        self.animal = [i for i, name in enumerate(self.labels) if name.casefold() in ANIMAL_CLASSES]
        self.noise = [i for i, name in enumerate(self.labels) if name.casefold() in NOISE_CLASSES]

    def analyze(self, samples: np.ndarray):
        with model_lock:
            scores, embeddings, _ = self.model(self.tensor(samples.astype(np.float32)))
        return scores.numpy(), embeddings.numpy()


class Dino:
    def __init__(self, handle: str, revision: str, device: str):
        import torch
        from transformers import AutoImageProcessor, AutoModel

        self.torch = torch
        self.device = device
        options = {"revision": revision} if revision else {}
        self.processor = AutoImageProcessor.from_pretrained(handle, use_fast=False, trust_remote_code=False, **options)
        self.model = AutoModel.from_pretrained(handle, use_safetensors=True, trust_remote_code=False, **options).eval().to(device)

    def encode(self, images: list[Image.Image]) -> list[np.ndarray]:
        vectors = []
        with model_lock, self.torch.inference_mode():
            for start in range(0, len(images), 8):
                inputs = self.processor(images=images[start:start + 8], return_tensors="pt").to(self.device)
                encoded = self.model(**inputs).last_hidden_state[:, 0].cpu().numpy()
                vectors.extend(normalize(vector) for vector in encoded)
        return vectors


class MegaDetector:
    def __init__(self, weights: str, device: str):
        settings = artifact_dir() / "ultralytics"
        settings.mkdir(parents=True, exist_ok=True)
        os.environ.setdefault("YOLO_CONFIG_DIR", str(settings))
        os.environ.setdefault("YOLOV5_CONFIG_DIR", str(settings))
        from megadetector.detection.run_detector import load_detector

        self.model = load_detector(weights, force_cpu=device == "cpu")

    def detect(self, image: Image.Image, threshold: float) -> list[dict]:
        with model_lock:
            response = self.model.generate_detections_one_image(image, "observation", detection_threshold=threshold)
        if response.get("failure"):
            raise RuntimeError("MegaDetector failed to process the image.")
        categories = {"1": "animal", "2": "person", "3": "vehicle"}
        return [
            {"category": categories[str(item["category"])], "score": float(item["conf"]), "bbox": item["bbox"]}
            for item in response.get("detections", [])
            if str(item["category"]) in categories and float(item["conf"]) >= threshold
        ]


@lru_cache(maxsize=2)
def load_yamnet(handle: str) -> Yamnet:
    return Yamnet(handle)


@lru_cache(maxsize=2)
def load_dino(handle: str, revision: str, device: str) -> Dino:
    return Dino(handle, revision, device)


@lru_cache(maxsize=2)
def load_detector(weights: str, device: str) -> MegaDetector:
    return MegaDetector(weights, device)


def device() -> str:
    return os.getenv("OOTY_ML_DEVICE", "cpu")
