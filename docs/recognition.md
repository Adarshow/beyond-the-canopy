# Audio and camera-trap recognition

Run the commands from `backend/` in a Python 3.11 environment. Install `requirements.txt` for the offline baseline. It uses log-mel and MFCC audio features and color and oriented-gradient image features. Those encoders work on CPU without downloads. A labelled reference catalogue is required for species matching.

## Pretrained encoders

Choose the encoders before building the catalogue. Use the same settings for training, batch analysis, and the API process.

```powershell
python -m pip install -r requirements-yamnet.txt
python -m pip install -r requirements-vision.txt
$env:OOTY_AUDIO_ENCODER = "yamnet"
$env:OOTY_IMAGE_ENCODER = "dinov2"
$env:OOTY_MEGADETECTOR_MODEL = "MDV5A"
```

- YAMNet uses AudioSet classes for broad animal and environmental evidence and emits 1024-dimensional feature vectors. The species candidates come from the project catalogue. `OOTY_YAMNET_MODEL` accepts a local SavedModel directory or a Hub model handle. [TensorFlow YAMNet guide](https://www.tensorflow.org/tutorials/audio/transfer_learning_audio)
- DINOv2 uses the CLS token from the small ViT checkpoint for self-supervised visual features. Set `OOTY_DINOV2_MODEL` to a local Transformers model directory or use the default `facebook/dinov2-small`. Set `OOTY_DINOV2_REVISION` to pin the upstream revision. [DINOv2 model card](https://huggingface.co/facebook/dinov2-small)
- MegaDetector supplies animal, person, and vehicle bounding boxes. Set `OOTY_MEGADETECTOR_MODEL` to the official model alias or a trusted local weights file. `OOTY_DETECTION_THRESHOLD` defaults to 0.25. `OOTY_ML_DEVICE` defaults to `cpu` for image models. [MegaDetector documentation](https://megadetector.readthedocs.io/en/latest/)
- Switch back to `OOTY_AUDIO_ENCODER=mfcc` and `OOTY_IMAGE_ENCODER=classical` to use the offline encoders. Clear `OOTY_MEGADETECTOR_MODEL` to enable full-frame matching. Full-frame results cannot give an animal count or bounding boxes. If a configured pretrained model fails to load, the API reports that modality as unavailable. An explicit configuration change keeps the reference catalogue and embedding space consistent.

The first inference may download model weights. Set `HF_HOME` and `TFHUB_CACHE_DIR` to local cache directories if sharing or prewarming model artifacts. When replacing a custom model locally, set a new `OOTY_YAMNET_REVISION`, `OOTY_DINOV2_REVISION` or `OOTY_MEGADETECTOR_REVISION` as applicable and rebuild the catalogue. For a local DINOv2 directory, the revision is an application cache identifier.

## Build the reference catalogue

Create a training-only CSV with `file_path`, `species_id`, `species_name`, and optional `modality`. Use the same species IDs as the backend taxonomy. Add background examples using `kind=noise` and a `noise_label`. Wildlife is the default kind.

```csv
file_path,modality,kind,species_id,species_name,noise_label
training/owl-call.wav,audio,wildlife,SP001,Example species,
training/owl-camera.jpg,image,wildlife,SP001,Example species,
training/rain.wav,audio,noise,,,rain
```

For audio, `start_seconds` and `end_seconds` can point to a labelled interval within a recording. For images, `bbox_x,bbox_y,bbox_width,bbox_height` accepts normalized coordinates. Supply a box for a labelled animal when MegaDetector finds more than one animal. Crop and full-frame encodings have separate reference spaces.

```powershell
python -m scripts.build_references ..\datasets\training.csv --exclude-species SP042
```

The default output is `artifacts/recognition-reference.json`. Use `OOTY_REFERENCE_CATALOGUE` to point at another catalogue. The builder reports duplicate samples and invalid rows and publishes the catalogue only if the build succeeds. Add one representative file per row and include variation across sites and recording conditions. To evaluate novelty, hold out entire species and keep related bursts and recordings together when splitting. Exclusions apply to both modalities.

## Run inference

Start the backend and upload files using `POST /api/observations/analyze` in `/docs`. For imported media, run `python -m scripts.analyze_dataset`. Reference scores are cosine similarity evidence on a 0–1 scale. Calibrate the backend decision thresholds on held-out organiser observations.

Audio uses mono and 3-second windows with 1.5-second overlap. BirdNET+ uses 32 kHz and BirdNET 2.4 uses 48 kHz. YAMNet and the classical encoder use 16 kHz. The response contains time ranges for species, noise, and unfamiliar biological evidence when supported. Species events can overlap and adjacent events of the same type and label are merged. For BirdNET, repeated clear species leads take priority over one isolated score peak when choosing the headline candidate. The waveform and log-mel spectrogram are PNG URLs in `modalities.audio.assets`. The default audio coverage is 120 seconds per file, configurable with `OOTY_AUDIO_MAX_SECONDS`. Truncation and poor signal quality produce warnings.

Set `OOTY_AUDIO_REFERENCE_ONLY=1` with a BirdNET encoder to use its acoustic embeddings and the local species catalogue while suppressing the public species outputs. Keep YAMNet available for independent animal and environmental evidence. This mode is useful when the set of locally documented taxa defines an open-set evaluation. Unfamiliar acoustic windows contribute a weighted embedding for discovery. Discovery groups compatible embeddings after removing identical files and checks recurrence across independent events.

If combining recorded channels substantially cancels the signal, analysis uses the strongest channel and reports the choice in the observation warnings.

Camera-trap processing evaluates sharpness, exposure, resolution, and available crop size. Each animal detection carries its own ranked species candidates and reference distance. The modality-level fields describe a representative crop for the backend decision. Bounding boxes use normalized `[x, y, width, height]` relative to the EXIF-oriented image. Use `modalities.image.assets.thumbnail` and `annotated_image` to show the frame. Unmatched species remain candidates for review.

Inference caches are private files under `artifacts/ml-cache`, keyed by file content, pipeline settings, and reference catalogue revision. Public renderings are stored under `artifacts/media/ml`. The API keeps embedding vectors private. The offline encoders and confidence cues are a starting point and require validation with organiser media.
