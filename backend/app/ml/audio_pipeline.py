"""Acoustic features, overlapping detections, and frontend audio assets."""

import math
import os
from collections import defaultdict
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.fft import dct, rfft
from scipy.signal import resample_poly

from app.data.audio_io import open_audio
from app.ml import embeddings, pretrained, public_taxonomy
from app.ml.classifier import Match, load_catalogue, reference_signal

RATE = 16000
FRAME = 400
HOP = 160
FFT = 512
MELS = 64
WINDOW_SECONDS = 3.0
STRIDE_SECONDS = 1.5
PIPELINE_VERSION = "acoustic-v7"
PUBLIC_MIN_MATCH = 0.72
PUBLIC_MIN_MARGIN = 0.12


@dataclass
class Audio:
    samples: np.ndarray
    duration: float
    quality: float
    warnings: list[str]
    rate: int = RATE


@dataclass
class RepresentativeWindow:
    rank: tuple[bool, float, float]
    vector: np.ndarray
    distance: float | None
    uses_public_taxonomy: bool
    candidates: list[dict]
    unfamiliar_score: float | None


def encoder_config() -> tuple[str, str]:
    backend = os.getenv("OOTY_AUDIO_ENCODER", "mfcc").strip().lower()
    if backend == "mfcc":
        return "mfcc-logmel-v1", ""
    if backend == "yamnet":
        handle = os.getenv("OOTY_YAMNET_MODEL", pretrained.YAMNET_DEFAULT)
        default_revision = "google-v1" if handle == pretrained.YAMNET_DEFAULT else embeddings.cache_key(handle)[:12]
        version = os.getenv("OOTY_YAMNET_REVISION", default_revision)
        return f"yamnet-mean-{version}", handle
    if backend == "birdnet":
        folder = Path(os.getenv("OOTY_BIRDNET_DIR", embeddings.artifact_dir() / "judge-models")).resolve()
        _, _, _, variant = public_taxonomy.birdnet_files(folder)
        return f"birdnet-plus-v3.0.1-{variant}", str(folder)
    if backend == "birdnet24":
        folder = Path(os.getenv("OOTY_BIRDNET_DIR", embeddings.artifact_dir() / "judge-models")).resolve()
        return "birdnet-v2.4-fp16", str(folder)
    raise ValueError("OOTY_AUDIO_ENCODER must be mfcc, yamnet, birdnet, or birdnet24.")


def load_audio(path: Path, start: float = 0, end: float | None = None, *, rate: int = RATE) -> Audio:
    limit = int(os.getenv("OOTY_AUDIO_MAX_SECONDS", "120"))
    if limit < 1:
        raise ValueError("OOTY_AUDIO_MAX_SECONDS must be positive.")
    if not math.isfinite(start) or start < 0 or (end is not None and not math.isfinite(end)):
        raise ValueError("Audio interval must use finite, nonnegative timestamps.")
    with open_audio(path) as clip:
        sample_rate = clip.samplerate
        first = round(start * sample_rate)
        last = min(len(clip), round(end * sample_rate)) if end is not None else len(clip)
        if not 0 <= first < last:
            raise ValueError("Selected audio interval is empty or outside the recording.")
        clip.seek(first)
        frames = clip.read(min(last - first, limit * sample_rate), dtype="float32", always_2d=True)
    if not frames.size or not np.all(np.isfinite(frames)):
        raise ValueError("Audio samples are empty or nonfinite.")
    warnings = []
    if len(frames) < last - first:
        warnings.append(f"Analysis covers the first {limit} seconds of the selected audio.")
    clipped = float(np.mean(np.abs(frames) >= 0.995))
    mono = frames.mean(axis=1)
    mono -= mono.mean()
    rms = float(np.sqrt(np.mean(np.square(mono))))
    if frames.shape[1] > 1:
        centered = frames - frames.mean(axis=0)
        channel_levels = np.sqrt(np.mean(np.square(centered), axis=0))
        strongest = int(np.argmax(channel_levels))
        if rms < .25 * channel_levels[strongest]:
            mono = centered[:, strongest]
            rms = float(channel_levels[strongest])
            warnings.append("Channel cancellation reduced the mono mix. Analysis uses the strongest channel.")
    duration = len(mono) / sample_rate
    level = np.clip((20 * math.log10(max(rms, 1e-8)) + 65) / 31, 0, 1)
    quality = float(level * (1 - min(0.75, clipped * 4)) * min(1, duration / 0.8))
    if rms < 1e-4:
        warnings.append("The recording is silent or nearly silent.")
    if clipped > 0.01:
        warnings.append(f"Clipping affects {clipped:.1%} of input samples.")
    if sample_rate != rate:
        factor = math.gcd(sample_rate, rate)
        mono = resample_poly(mono, rate // factor, sample_rate // factor)
    peak = float(np.max(np.abs(mono), initial=0))
    if peak >= 1e-5:
        mono = mono / peak
    return Audio(np.asarray(mono, dtype=np.float32), duration, quality, warnings, rate)


@lru_cache(maxsize=1)
def mel_filters() -> np.ndarray:
    low, high = 2595 * np.log10(1 + np.array([35, RATE / 2]) / 700)
    points = 700 * (10 ** (np.linspace(low, high, MELS + 2) / 2595) - 1)
    frequencies = np.fft.rfftfreq(FFT, 1 / RATE)
    left = (frequencies - points[:-2, None]) / (points[1:-1] - points[:-2])[:, None]
    right = (points[2:, None] - frequencies) / (points[2:] - points[1:-1])[:, None]
    return np.maximum(0, np.minimum(left, right)).astype(np.float32)


def spectrum(samples: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    frames = np.lib.stride_tricks.sliding_window_view(np.pad(samples, (FRAME // 2, FRAME // 2)), FRAME)[::HOP]
    power = np.abs(rfft(frames * np.hanning(FRAME).astype(np.float32), n=FFT, axis=1)) ** 2
    mel = np.log(np.maximum(power @ mel_filters().T, 1e-8))
    flatness = np.exp(np.mean(np.log(np.maximum(power, 1e-8)), axis=1)) / np.maximum(power.mean(axis=1), 1e-8)
    return mel, flatness


def mfcc_vector(logmel: np.ndarray) -> np.ndarray:
    centered = np.maximum(-16, logmel - logmel.max(axis=1, keepdims=True))
    cepstra = dct(centered, type=2, norm="ortho", axis=1)[:, 1:21]
    shape = centered.reshape(-1, 16, 4).mean(axis=2)
    color = shape.mean(axis=0)
    color -= color.mean()
    vector = np.concatenate((cepstra.mean(axis=0), 0.6 * cepstra.std(axis=0), 0.6 * color))
    return embeddings.normalize(vector)


def intervals(duration: float):
    count = max(1, math.ceil((duration - WINDOW_SECONDS) / STRIDE_SECONDS) + 1)
    for index in range(count):
        start = index * STRIDE_SECONDS
        yield start, min(duration, start + WINDOW_SECONDS)


def window_features(audio: Audio, logmel: np.ndarray, flatness: np.ndarray, handle: str):
    birdnet = acoustic_species_model(handle, audio.rate)
    local_taxonomy = bool(birdnet and reference_only())
    lite_path = os.getenv("OOTY_YAMNET_LITE_MODEL", "") if birdnet or not handle else ""
    lite = public_taxonomy.load_yamnet_lite(lite_path) if lite_path else None
    yamnet = pretrained.load_yamnet(handle) if handle and not birdnet else None
    if yamnet:
        scores, vectors = yamnet.analyze(audio.samples)
        centers = np.arange(len(scores)) * 0.48 + 0.48
    for start, end in intervals(audio.duration):
        samples = audio.samples[round(start * audio.rate): round(end * audio.rate)]
        if not samples.size or float(np.sqrt(np.mean(np.square(samples)))) < 0.007:
            continue
        frame_start = round(start * RATE / HOP)
        frame_end = max(frame_start + 1, math.ceil(end * RATE / HOP))
        if birdnet:
            vector, candidates, biological, noise, noise_label = birdnet.predict(samples)
            if local_taxonomy:
                candidates, biological = [], 0.0
            unfamiliar = None
            environmental_agreement = False
            if lite:
                broad_bio, environmental, environmental_label = lite.predict(samples[::audio.rate // RATE])
                environmental_agreement = (not local_taxonomy and min(noise, environmental) >= .15
                                           and noise > 2 * biological and environmental > 2 * broad_bio)
                if environmental > noise:
                    noise, noise_label = environmental, environmental_label
                if broad_bio >= 0.68 and noise < 0.55 and biological < 0.40:
                    unfamiliar = min(broad_bio, 1 - biological)
                biological = max(biological, broad_bio)
            yield start, end, vector, biological, noise, noise_label, candidates, unfamiliar, environmental_agreement
            continue
        if yamnet:
            rows = np.flatnonzero((centers >= start) & (centers < end))
            if not rows.size:
                rows = np.array([int(np.argmin(np.abs(centers - (start + end) / 2)))])
            classes = np.max(scores[rows], axis=0)
            biological = float(np.max(classes[yamnet.animal], initial=0))
            noise_index = max(yamnet.noise, key=lambda i: classes[i], default=None)
            noise = float(classes[noise_index]) if noise_index is not None else 0.0
            noise_label = yamnet.labels[noise_index] if noise_index is not None else None
            vector = embeddings.normalize(vectors[rows].mean(axis=0))
        else:
            try:
                vector = mfcc_vector(logmel[frame_start:frame_end])
            except ValueError:
                continue
            # Broadband texture is a weak cue. Strong biological/noise evidence requires references.
            biological = 0.0
            noise = min(0.60, float(np.median(flatness[frame_start:frame_end])))
            noise_label = "Broadband sound"
            if lite:
                biological, environmental, environmental_label = lite.predict(samples)
                if environmental >= noise:
                    noise, noise_label = environmental, environmental_label
        yield start, end, vector, biological, noise, noise_label, [], None, False


def acoustic_species_model(handle: str, rate: int):
    if rate == public_taxonomy.BIRDNET_RATE:
        return public_taxonomy.load_birdnet(handle)
    if rate == public_taxonomy.BIRDNET_LEGACY_RATE:
        return public_taxonomy.load_birdnet_legacy(handle)
    return None


def reference_only() -> bool:
    return os.getenv("OOTY_AUDIO_REFERENCE_ONLY", "").strip().lower() in {"1", "true", "yes"}


def read_features(path: Path, space: str, start: float = 0, end: float | None = None):
    rate = RATE
    if space.startswith("birdnet-plus-"):
        rate = public_taxonomy.BIRDNET_RATE
    elif space.startswith("birdnet-v2.4-"):
        rate = public_taxonomy.BIRDNET_LEGACY_RATE
    audio = load_audio(path, start, end, rate=rate)
    logmel, flatness = spectrum(audio.samples[::rate // RATE])
    return audio, logmel, flatness


def reference_vector(path: Path, start: float = 0, end: float | None = None) -> tuple[str, np.ndarray]:
    space, handle = encoder_config()
    clip, logmel, flatness = read_features(path, space, start, end)
    vectors = [item[2] for item in window_features(clip, logmel, flatness, handle)]
    if not vectors or clip.quality < 0.15:
        raise ValueError("Audio reference has insufficient signal.")
    return space, embeddings.normalize(np.mean(vectors, axis=0))


def audio_assets(key: str, samples: np.ndarray, logmel: np.ndarray) -> dict[str, str]:
    directory = embeddings.media_dir() / "ml" / key
    width, height = 1000, 180
    waveform = Image.new("RGB", (width, height), "#10202d")
    draw = ImageDraw.Draw(waveform)
    draw.line((0, height // 2, width - 1, height // 2), fill="#567688")
    for index, chunk in enumerate(np.array_split(samples, min(len(samples), width))):
        x = round(index * (width - 1) / max(1, min(len(samples), width) - 1))
        low, high = float(chunk.min()), float(chunk.max())
        draw.line((x, round((1 - high) * 85 + 5), x, round((1 - low) * 85 + 5)), fill="#51d6c6")
    embeddings.save_png(waveform, directory / "waveform.png")
    decibels = (logmel - logmel.max()) * (10 / math.log(10))
    image = Image.fromarray(np.uint8(np.clip((decibels.T[::-1] + 65) / 65, 0, 1) * 255))
    embeddings.save_png(image.resize((width, 256), Image.Resampling.BILINEAR), directory / "spectrogram.png")
    return {kind: f"/media/ml/{key}/{kind}.png" for kind in ("waveform", "spectrogram")}


def merge_events(events: list[dict]) -> list[dict]:
    merged = []
    active = {}
    for event in sorted(events, key=lambda item: (item["start"], item["end"])):
        key = (event["type"], event.get("species_id") or event["label"])
        prior = active.get(key)
        if prior and event["start"] <= prior["end"] + 0.05:
            prior["end"] = max(prior["end"], event["end"])
            prior["score"] = max(prior["score"], event["score"])
        else:
            active[key] = dict(event)
            merged.append(active[key])
    return merged


def public_headline(clear_windows: dict[str, list[RepresentativeWindow]]) -> RepresentativeWindow | None:
    """Prefer a repeated, clear species lead to an isolated confidence peak."""
    if not clear_windows:
        return None
    strongest = [
        (len(windows), max(windows, key=lambda window: window.candidates[0]["score"]))
        for windows in clear_windows.values()
    ]
    return max(strongest, key=lambda item: (item[0], item[1].candidates[0]["score"]))[1]


def resolve_short_calls(audio, model, events, sound_model):
    """Look for brief calls masked by a stronger, longer foreground call."""
    known = [event for event in events if event["type"] == "species"]
    if not known:
        return
    step = audio.rate // 4
    length = 2 * step
    offsets = range(0, len(audio.samples) - length + 1, step)
    # Bound latency even on long recordings and sample across the whole clip.
    for index in np.linspace(0, len(offsets) - 1, min(48, len(offsets)), dtype=int):
        offset = offsets[index]
        start, end = offset / audio.rate, (offset + length) / audio.rate
        concurrent = {e["species_id"] for e in known if e["start"] < end and e["end"] > start}
        if not concurrent:
            continue
        _, ranked, _, noise, _ = model.predict(audio.samples[offset:offset + length])
        if not ranked or ranked[0]["species_id"] in concurrent:
            continue
        lead = ranked[0]
        rival = ranked[1]["score"] if len(ranked) > 1 else 0.0
        if lead["score"] >= PUBLIC_MIN_MATCH and lead["score"] - max(noise, rival) >= PUBLIC_MIN_MARGIN:
            if sound_model:
                context = audio.samples[offset:offset + audio.rate:audio.rate // RATE]
                animal, ambient, _ = sound_model.predict(context)
                if animal < .25 or animal <= ambient:
                    continue
            events.append({"type": "species", "start": start, "end": end,
                           "label": lead["species_name"], **lead})


def analyze_audio(file_path: str) -> dict:
    path = Path(file_path)
    catalogue = load_catalogue()
    space, handle = encoder_config()
    lite_path = os.getenv("OOTY_YAMNET_LITE_MODEL", "") if not handle or space.startswith("birdnet-") else ""
    event_model = "-yamnet-lite" if lite_path else ""
    mode = "-reference-only" if space.startswith("birdnet-") and reference_only() else ""
    version = f"{PIPELINE_VERSION}-{space}{event_model}{mode}-{catalogue.revision}"
    key = embeddings.cache_key(
        version, handle, lite_path, os.getenv("OOTY_AUDIO_MAX_SECONDS", "120"),
        embeddings.media_digest(path),
    )
    cache, previous = embeddings.cached_result("audio", key)
    if previous is not None:
        return previous

    audio, logmel, flatness = read_features(path, space)
    using_birdnet = space.startswith("birdnet-")
    candidates, events = {}, []
    has_sound_model = bool(handle or lite_path)
    clear_public_windows = defaultdict(list)
    representative = None
    unfamiliar_vectors = []
    strongest_bio, strongest_noise = 0.0, 0.0
    environmental_windows = 0
    for start, end, vector, biological, noise, noise_label, public, unfamiliar, agreement in window_features(audio, logmel, flatness, handle):
        environmental_windows += int(agreement)
        match: Match = catalogue.match(space, vector)
        ref_bio, ref_noise, ref_label = reference_signal(match)
        # A weak species prototype match cannot override independent sound evidence.
        use_reference_biology = not has_sound_model or biological >= .65 or (match.known >= .85 and noise < .75)
        bio = max(biological, ref_bio) if use_reference_biology else biological
        if ref_noise > noise:
            noise, noise_label = ref_noise, ref_label
        strongest_bio, strongest_noise = max(strongest_bio, bio), max(strongest_noise, noise)
        # Use one taxonomy basis per window so a candidate and its distance stay aligned.
        use_public = bool(public) and (not match.candidates or public[0]["score"] >= match.known)
        ranked_window = public if use_public else match.candidates
        distance = None if use_public else match.distance
        top_score = ranked_window[0]["score"] if ranked_window else 0.0
        minimum_biology = .65 if has_sound_model and not use_public else .50
        supported_match = top_score if bio >= minimum_biology and not (noise >= .75 and bio < .65) else 0
        rank = (supported_match >= PUBLIC_MIN_MATCH, max(supported_match, unfamiliar or 0), bio - 0.5 * noise)
        window = RepresentativeWindow(rank, vector, distance, use_public, ranked_window, unfamiliar if use_public else None)
        if representative is None or rank > representative.rank:
            representative = window
        runner_up = ranked_window[1]["score"] if len(ranked_window) > 1 else 0.0
        if use_public and supported_match >= PUBLIC_MIN_MATCH and top_score - runner_up >= PUBLIC_MIN_MARGIN:
            clear_public_windows[ranked_window[0]["species_id"]].append(window)
        period = {"start": round(start, 3), "end": round(end, 3)}
        if supported_match:
            for candidate in ranked_window[:5]:
                species_id = candidate["species_id"]
                if species_id not in candidates or candidate["score"] > candidates[species_id]["score"]:
                    candidates[species_id] = candidate
                if candidate["score"] >= (PUBLIC_MIN_MATCH if use_public else max(0.74, top_score - 0.10)):
                    events.append({**period, "type": "species", "label": candidate["species_name"], **candidate})
        if (noise >= 0.65 or agreement) and noise_label:
            events.append({**period, "type": "noise", "label": noise_label, "score": noise})
        if bio >= .65 and supported_match < PUBLIC_MIN_MATCH and (noise < .75 or bio >= noise) and (
            (distance is not None and distance > .30) or (unfamiliar or 0) >= .60
        ):
            events.append({**period, "type": "unfamiliar", "label": "Unfamiliar biological sound", "score": bio})
            unfamiliar_vectors.append(vector * bio)

    if not using_birdnet and not catalogue.has_wildlife(space):
        audio.warnings.append("No compatible wildlife audio prototypes are loaded.")
    if not handle and not lite_path:
        audio.warnings.append("Using classical acoustic features. Noise and wildlife labels depend on the audio reference catalogue.")
    if not handle and lite_path:
        audio.warnings.append("YAMNet supplies animal and environmental sound evidence. Species labels require compatible audio references.")
    ranked = sorted(candidates.values(), key=lambda item: (-item["score"], item["species_id"]))[:5]
    if using_birdnet and representative is not None and representative.uses_public_taxonomy:
        representative = public_headline(clear_public_windows) or representative
    if representative is not None:
        # BirdNET windows may contain different species. Preserve them in events and
        # keep the headline candidate margin tied to the representative window.
        if using_birdnet or not ranked:
            ranked = representative.candidates[:5]
    if using_birdnet and not mode and representative and representative.uses_public_taxonomy:
        sound_model = public_taxonomy.load_yamnet_lite(lite_path) if lite_path else None
        resolve_short_calls(audio, acoustic_species_model(handle, audio.rate), events, sound_model)
    detected_species = {event["species_id"] for event in events if event["type"] == "species"}
    if len(detected_species) > 1:
        audio.warnings.append(
            "Multiple species reached the event threshold. The headline describes one window. "
            "Review the timeline before assigning a species to the recording."
        )
    discovery_vector = representative.vector if representative else None
    if unfamiliar_vectors and (not ranked or ranked[0]["score"] < PUBLIC_MIN_MATCH):
        mean = np.mean(unfamiliar_vectors, axis=0)
        if np.any(mean):
            discovery_vector = embeddings.normalize(mean)
    support = sorted((len(windows) for windows in clear_public_windows.values()), reverse=True)
    environmental_score, environmental_label = 0.0, None
    if lite_path and using_birdnet:
        sound_model = public_taxonomy.load_yamnet_lite(lite_path)
        _, environmental_score, environmental_label = sound_model.predict(
            audio.samples[::max(1, audio.rate // RATE)]
        )
    result = {
        "environmental_windows": environmental_windows,
        "environmental_score": environmental_score,
        "environmental_label": environmental_label,
        "multiple_leaders": len(support) > 1 and support[1] >= 2 and support[0] < 2 * support[1],
        "modality": "audio", "status": "processed", "quality_score": audio.quality,
        "biological_score": strongest_bio, "noise_score": strongest_noise,
        "prototype_distance": representative.distance if representative is not None else None,
        "taxonomy_model": acoustic_species_model(handle, audio.rate).version
        if using_birdnet and not mode and (representative is None or representative.uses_public_taxonomy) else None,
        "unfamiliar_score": representative.unfamiliar_score if representative else None,
        "candidates": ranked, "embedding": discovery_vector.tolist() if discovery_vector is not None else None,
        "embedding_space": f"audio:{space}{mode}:v3", "model_version": version, "events": merge_events(events),
        "warnings": audio.warnings, "assets": audio_assets(key, audio.samples, logmel),
    }
    embeddings.write_json(cache, result)
    return result
