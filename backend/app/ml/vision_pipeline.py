"""Camera-trap quality, animal detections, and crop-level recognition."""

import math
import os
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageOps
from scipy.ndimage import laplace

from app.ml import embeddings, pretrained, public_taxonomy
from app.ml.classifier import load_catalogue, reference_signal

PIPELINE_VERSION = "camera-trap-v9"
MAX_PIXELS = 48_000_000
MAX_ANIMALS = 20


def encoder_config() -> tuple[str, str, str]:
    backend = os.getenv("OOTY_IMAGE_ENCODER", "classical").strip().lower()
    if backend == "classical":
        return "color-hog-v1", "", ""
    if backend == "dinov2":
        handle = os.getenv("OOTY_DINOV2_MODEL", pretrained.DINOV2_DEFAULT)
        revision = os.getenv("OOTY_DINOV2_REVISION", "")
        fingerprint = embeddings.cache_key(handle, revision)[:12]
        return f"dinov2-cls-{fingerprint}", handle, revision
    raise ValueError("OOTY_IMAGE_ENCODER must be classical or dinov2.")


def load_image(path: Path) -> Image.Image:
    with Image.open(path) as original:
        if original.width * original.height > MAX_PIXELS:
            raise ValueError("Image exceeds the vision pipeline pixel limit.")
        return ImageOps.exif_transpose(original).convert("RGB")


def classical_vector(image: Image.Image) -> np.ndarray:
    rgb = np.asarray(image.resize((64, 64), Image.Resampling.BILINEAR), dtype=np.float32) / 255
    gray = rgb @ np.array([0.299, 0.587, 0.114])
    dy, dx = np.gradient(gray)
    magnitude = np.hypot(dx, dy)
    direction = ((np.arctan2(dy, dx) % np.pi) * 8 / np.pi).astype(int).clip(0, 7)
    features = []
    for row in range(0, 64, 16):
        for col in range(0, 64, 16):
            region = np.s_[row:row + 16, col:col + 16]
            histogram = np.bincount(direction[region].ravel(), weights=magnitude[region].ravel(), minlength=8)
            strength = np.linalg.norm(histogram)
            features.extend(histogram / max(0.1, strength))
    # Center the color histogram so unrelated colors do not all have high similarity.
    color = []
    for channel in np.moveaxis(rgb, -1, 0):
        histogram = np.histogram(channel, bins=12, range=(0, 1))[0] / channel.size
        color.extend(histogram - 1 / 12)
    return embeddings.normalize(np.concatenate((np.asarray(features) / 4, np.asarray(color))))


def encode(images: list[Image.Image], handle: str, revision: str) -> list[np.ndarray]:
    if handle:
        model = pretrained.load_dino(handle, revision, pretrained.device())
        return model.encode(images)
    return [classical_vector(image) for image in images]


def quality(image: Image.Image) -> tuple[float, dict]:
    gray = image.convert("L")
    gray.thumbnail((512, 512))
    pixels = np.asarray(gray, dtype=np.float32) / 255
    brightness = float(pixels.mean())
    blur = float(np.var(laplace(pixels)))
    resolution = min(1, min(image.size) / 256)
    exposure = float(np.clip(min(brightness / 0.23, (1 - brightness) / 0.23), 0, 1))
    sharpness = float(np.clip(math.sqrt(blur / 0.012), 0, 1))
    value = (0.55 * sharpness + 0.25 * exposure + 0.20 * resolution) * (0.55 + 0.45 * exposure)
    return value, {"brightness": brightness, "laplacian_variance": blur, "width": image.width, "height": image.height}


def bbox_pixels(image: Image.Image, box) -> tuple[int, int, int, int]:
    if len(box) != 4 or not all(math.isfinite(value) for value in box):
        raise ValueError("Bounding boxes require four finite normalized values.")
    x, y, width, height = box
    x0 = max(0, math.floor(x * image.width))
    y0 = max(0, math.floor(y * image.height))
    x1 = min(image.width, math.ceil((x + width) * image.width))
    y1 = min(image.height, math.ceil((y + height) * image.height))
    if width <= 0 or height <= 0 or x0 >= x1 or y0 >= y1:
        raise ValueError("Bounding box has no image area.")
    return x0, y0, x1, y1


def detector_config() -> tuple[str, float]:
    weights = os.getenv("OOTY_MEGADETECTOR_MODEL", "").strip()
    threshold = float(os.getenv("OOTY_DETECTION_THRESHOLD", "0.25"))
    if not 0 < threshold <= 1:
        raise ValueError("OOTY_DETECTION_THRESHOLD must be greater than zero and at most one.")
    return weights, threshold


def detect(image: Image.Image, weights: str, threshold: float) -> list[dict]:
    items = pretrained.load_detector(weights, pretrained.device()).detect(image, threshold)
    detections = []
    for item in sorted(items, key=lambda item: -item["score"]):
        try:
            x0, y0, x1, y1 = bbox_pixels(image, item["bbox"])
        except ValueError:
            continue
        bbox = [x0 / image.width, y0 / image.height, (x1 - x0) / image.width, (y1 - y0) / image.height]
        detections.append({**item, "bbox": bbox, "_pixels": (x0, y0, x1, y1)})
    return detections


def reference_vector(path: Path, bbox: list[float] | None = None, *, wildlife: bool = True) -> tuple[str, np.ndarray]:
    image = load_image(path)
    space, handle, revision = encoder_config()
    weights, threshold = detector_config()
    region = None
    if bbox is not None:
        region = bbox_pixels(image, bbox)
    elif weights and wildlife:
        animals = [item for item in detect(image, weights, threshold) if item["category"] == "animal"]
        if len(animals) != 1:
            raise ValueError("Provide a reference bounding box when the detector finds zero or multiple animals.")
        region = animals[0]["_pixels"]
    target = image.crop(region) if region is not None else image
    return f"{space}:{'crop' if region else 'frame'}", encode([target], handle, revision)[0]


def supported_species(candidates: list[dict], quality_score: float) -> bool:
    """Apply the default quality, confidence and margin gates to individual crops."""
    if not candidates or quality_score < 0.4:
        return False
    lead = candidates[0]["score"]
    runner_up = candidates[1]["score"] if len(candidates) > 1 else 0.0
    return lead >= 0.72 and lead - runner_up >= 0.12


def image_assets(key: str, image: Image.Image, detections: list[dict]) -> dict[str, str]:
    directory = embeddings.media_dir() / "ml" / key
    thumbnail = image.copy()
    thumbnail.thumbnail((1024, 768))
    embeddings.save_png(thumbnail, directory / "thumbnail.png")
    assets = {"thumbnail": f"/media/ml/{key}/thumbnail.png"}
    if detections:
        draw = ImageDraw.Draw(thumbnail)
        for detection in detections:
            bbox = bbox_pixels(thumbnail, detection["bbox"])
            color = "#57e6bd" if detection["category"] == "animal" else "#ffc68b"
            draw.rectangle(bbox, outline=color, width=3)
            candidates = detection.get("candidates", [])
            label = detection["category"]
            if supported_species(candidates, detection.get("quality_score", 0)):
                label = candidates[0]["species_name"]
            draw.text((bbox[0] + 4, bbox[1] + 4), label, fill=color, stroke_width=2, stroke_fill="black")
        embeddings.save_png(thumbnail, directory / "annotated.png")
        assets["annotated_image"] = f"/media/ml/{key}/annotated.png"
    return assets


def analyze_image(file_path: str) -> dict:
    path = Path(file_path)
    catalogue = load_catalogue()
    space, handle, revision = encoder_config()
    weights, threshold = detector_config()
    speciesnet_folder = os.getenv("OOTY_SPECIESNET_DIR", "")
    naturalist_folder = os.getenv("OOTY_INAT21_DIR", "")
    detector_fingerprint = embeddings.cache_key(
        weights, threshold, os.getenv("OOTY_MEGADETECTOR_REVISION", ""), speciesnet_folder, naturalist_folder,
        os.getenv("OOTY_SPECIESNET_REVISION", "4.0.3a"),
    )[:10]
    version = f"{PIPELINE_VERSION}-{space}-{detector_fingerprint}-{catalogue.revision}"
    key = embeddings.cache_key(version, embeddings.media_digest(path))
    cache, previous = embeddings.cached_result("image", key)
    if previous is not None:
        return previous

    image = load_image(path)
    score, metrics = quality(image)
    warnings = []
    detections = detect(image, weights, threshold) if weights else []
    animals = [item for item in detections if item["category"] == "animal"]
    non_target = max((item["score"] for item in detections if item["category"] != "animal"), default=0)
    biological, noise, representative, candidates = 0.0, 0.0, None, {}
    taxonomy_model, unfamiliar_score = None, None
    cross_model_conflict = False
    space_key = f"{space}:crop" if animals else f"{space}:frame"
    if animals:
        if len(animals) > MAX_ANIMALS:
            warnings.append(f"Species matching covers the {MAX_ANIMALS} strongest animal detections.")
        animals_to_match = animals[:MAX_ANIMALS]
        crops = [image.crop(item["_pixels"]) for item in animals_to_match]
        speciesnet = public_taxonomy.load_speciesnet(speciesnet_folder) if speciesnet_folder else None
        public = speciesnet.predict(crops) if speciesnet else [([], 0.0, 0.0, 0.0)] * len(crops)
        for index, (item, crop, vector, recognition) in enumerate(zip(animals_to_match, crops, encode(crops, handle, revision), public, strict=True)):
            match = catalogue.match(space_key, vector)
            pretrained_candidates, public_bio, public_noise, public_score = recognition
            model_name = speciesnet.version if speciesnet else None
            conflict = False
            # Verify the strongest boxes independently while bounding CPU work per frame.
            if naturalist_folder and speciesnet and index < 3 and item["score"] >= .65:
                field = public_taxonomy.load_naturalist(naturalist_folder).predict(crop)
                if field:
                    field_lead = field[0]
                    speciesnet_lead = pretrained_candidates[0] if pretrained_candidates else None
                    disagreement = speciesnet_lead and field_lead["species_id"] != speciesnet_lead["species_id"]
                    robust_speciesnet = supported_species(pretrained_candidates, 1.0)
                    robust_field = supported_species(field, 1.0)
                    uncertain_agreement = max(field_lead["score"], speciesnet_lead["score"] if speciesnet_lead else 0) < 0.75
                    both_credible = robust_speciesnet and robust_field
                    both_weak = not robust_speciesnet and not robust_field
                    strong_speciesnet = (speciesnet_lead["score"] if speciesnet_lead else 0) >= 0.85
                    strong_field = field_lead["score"] >= 0.75
                    baboon_risk = (
                        (speciesnet_lead and speciesnet_lead["scientific_name"].split()[0] == "Papio")
                        or (field_lead["scientific_name"].split()[0] == "Papio")
                    )
                    conflict_decision = (
                        both_credible
                        or (both_weak and uncertain_agreement)
                        or baboon_risk
                    )
                    if disagreement and conflict_decision:
                        conflict = True
                        cross_model_conflict = True
                        warnings.append(f"Animal {index + 1}: SpeciesNet suggests {speciesnet_lead['species_name']}; "
                                        f"iNaturalist suggests {field_lead['species_name']}. Review this crop.")
                        pretrained_candidates = sorted([speciesnet_lead, field_lead], key=lambda c: -c["score"])
                        pretrained_candidates = [{**c, "score": c["score"] / 2} for c in pretrained_candidates]
                        public_score = pretrained_candidates[0]["score"]
                        model_name = "SpeciesNet + iNaturalist 2021"
                    elif robust_field:
                        pretrained_candidates = field
                        public_score = field_lead["score"]
                        model_name = "SpeciesNet + iNaturalist 2021"
            use_public = bool(speciesnet) and (not match.candidates or public_score >= match.known)
            ranked = pretrained_candidates if use_public else match.candidates[:5]
            known = public_score if use_public else match.known
            distance = None if use_public else match.distance
            unfamiliar = 1 - public_score if use_public and not conflict and item["score"] >= 0.65 and public_noise < 0.55 else None
            crop_quality, _ = quality(crop)
            _, _, width, height = item["bbox"]
            area_factor = min(1, math.sqrt(width * height / 0.06))
            adjusted = (0.45 * score + 0.55 * crop_quality) * (0.65 + 0.35 * area_factor) * (0.75 + 0.25 * item["score"])
            item.update(quality_score=adjusted, candidates=ranked, prototype_distance=distance,
                        taxonomy_model=model_name if use_public else None, unfamiliar_score=unfamiliar)
            reference_biology, _, _ = reference_signal(match)
            rank = (use_public and model_name == "SpeciesNet + iNaturalist 2021" and adjusted >= .4,
                    supported_species(ranked, adjusted), item["score"] * adjusted, known)
            if representative is None or rank > representative[0]:
                representative = (rank, vector, distance, adjusted)
                candidates = {candidate["species_id"]: candidate for candidate in ranked}
                taxonomy_model, unfamiliar_score = item["taxonomy_model"], unfamiliar
            biological = max(biological, item["score"], reference_biology * math.sqrt(item["score"]))
            if use_public:
                biological = max(biological, public_bio * math.sqrt(item["score"]))
        score = representative[3]
        noise = non_target
    elif weights:
        noise = max(0.55 + 0.35 * score, non_target)
        warnings.append("The detector did not report an animal above the configured threshold.")
    else:
        vector = encode([image], handle, revision)[0]
        match = catalogue.match(space_key, vector)
        biological, noise, _ = reference_signal(match)
        candidates = {candidate["species_id"]: candidate for candidate in match.candidates[:5]}
        representative = ((), vector, match.distance, score)
        warnings.append("Using full-image matching. Animal count and location are unavailable without the detector.")
    if not handle:
        warnings.append("Using classical color and gradient features for visual matching.")
    if taxonomy_model and candidates:
        warnings.append("SpeciesNet uses visual evidence alone. Check the proposed species against the site's range records.")
    if not taxonomy_model and not catalogue.has_wildlife(space_key) and (animals or not weights):
        warnings.append("No compatible wildlife image prototypes are loaded.")
    if score < 0.4:
        warnings.append("Image quality is limited by exposure, sharpness, resolution, or animal crop size.")
    for detection in detections:
        detection.pop("_pixels")
    ranked = sorted(candidates.values(), key=lambda item: (-item["score"], item["species_id"]))[:5]
    result = {
        "modality": "image", "status": "processed", "quality_score": score, "quality_metrics": metrics,
        "biological_score": biological, "noise_score": noise, "prototype_distance": representative[2] if representative else None,
        "taxonomy_model": taxonomy_model, "unfamiliar_score": unfamiliar_score,
        "cross_model_conflict": cross_model_conflict,
        "candidates": ranked, "embedding": representative[1].tolist() if representative else None,
        "embedding_space": f"image:{space_key}", "model_version": version, "detections": detections,
        "warnings": warnings, "assets": image_assets(key, image, detections),
    }
    embeddings.write_json(cache, result)
    return result
