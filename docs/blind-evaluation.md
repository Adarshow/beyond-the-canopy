# Blind evaluation

The organiser dataset is private. Run the evaluation profile with local public pretrained checkpoints and let the judges supply their files through the normal upload or import routes. No organiser labels, remote inference calls, or seed observations are required.

| Input | Model | Result |
|---|---|---|
| Audio | BirdNET+ 3.0.1 | Published wildlife taxonomy and acoustic embeddings |
| Audio | YAMNet LiteRT | Independent animal and environmental sound evidence |
| Image | MegaDetector and SpeciesNet 4.0.3a | Animal crops and camera-trap species candidates |
| Image | DINOv2 Small | Embeddings for unfamiliar visual patterns |

The system matches scientific names across the acoustic and camera-trap taxonomies. Project catalogue IDs take precedence when supplied. A strong taxonomic prediction can support a known decision without a reference embedding distance. An unfamiliar decision requires independent evidence of animal activity, a weak species match, and usable quality. Review these as unfamiliar observations. The labels and confidence thresholds require local validation before use beyond the event.

## Start the evaluation profile

Use Python 3.11. From `backend/`:

```powershell
python -m pip install -r requirements-judge.txt
python -m scripts.run_judge --check
python -m scripts.run_judge
```

With the prepared workspace environment, use `..\.venv\Scripts\python.exe` in place of `python`. The default profile has been rehearsed with ONNX Runtime 1.26 and LiteRT 2.5. The pinned versions keep the audio and MegaDetector dependencies compatible.

On Windows, you can install PyTorch and Torchvision from the CPU wheel index before installing the requirements if using CPU inference. The evaluation launcher verifies the local files, preloads the configured models, and disables mock inference. Use `--models` to point at a copied model directory. Start with `--check` on the machine you will use for judging. If the acoustic species checkpoint is unavailable, `--audio-events-only` serves the visual models plus YAMNet audio evidence. If the audio runtime is also unavailable, `--classical-audio` keeps camera-trap recognition active alongside the offline acoustic pipeline. Audio species matching in either fallback requires compatible local references.

### Local model directory

Save or copy the following files. Keep this directory with the machine that will run the evaluation. The repository ignores the binaries.

| Path relative to `artifacts/judge-models/` | Official source |
|---|---|
| `BirdNET+_V3.0_Global_12K_FP16.onnx` and `BirdNET+_V3.0_Global_12K_Labels.csv` | [BirdNET+ 3.0.1 model files and acceptable use](https://zenodo.org/records/24362980) |
| `yamnet.tflite` | [Google MediaPipe YAMNet](https://storage.googleapis.com/mediapipe-models/audio_classifier/yamnet/float32/1/yamnet.tflite) |
| `md_v5a.0.0.pt` | [MegaDetector V5a checkpoint](https://github.com/agentmorris/MegaDetector/releases/download/v5.0/md_v5a.0.0.pt) |
| `dinov2-small/config.json`, `preprocessor_config.json`, and `model.safetensors` | [Meta DINOv2 Small](https://huggingface.co/facebook/dinov2-small/tree/main) |
| `speciesnet/` with the unpacked `info.json`, labels and prepared `classifier.torchscript.pt` | [Google SpeciesNet 4.0.3a crop model](https://www.kaggle.com/api/v1/models/google/speciesnet/pyTorch/v4.0.3a/1/download) |

Use the publisher's checkpoints. SpeciesNet and MegaDetector contain serialized Torch graphs and should be staged from trusted sources before the event.

Prepare SpeciesNet once after unpacking the publisher's archive. Its original graph and MegaDetector's YOLO package use different Protocol Buffers versions. Keep the export dependencies in a separate directory. From `backend/`:

```powershell
python -m pip install --target ..\artifacts\speciesnet-export --no-deps onnx2torch==1.5.15 onnx==1.24.0 "protobuf>=6.31.1" "ml-dtypes>=0.5.4"
$previousPythonPath = $env:PYTHONPATH
$env:PYTHONPATH = (Resolve-Path ..\artifacts\speciesnet-export).Path
python -m scripts.prepare_speciesnet ..\artifacts\judge-models\speciesnet
$env:PYTHONPATH = $previousPythonPath
```

The command verifies the exported classifier against the original on a second input and batch size. Copy the prepared classifier with the labels and model info to the evaluation machine.

The smaller BirdNET Live archive from the same release also works. Put `BirdNET+_V3.0_Global_10K_FP16_BNL.onnx` and `BirdNET+_V3.0_Global_10K_Labels.csv` in the model directory. This version has its own embedding space.

When the event allows the noncommercial BirdNET 2.4 model, `--birdnet-legacy` uses `BirdNET_GLOBAL_6K_V2.4_Model_FP16.tflite` and `BirdNET_GLOBAL_6K_V2.4_Labels_en_us.txt` from that release in the same directory. Check the [BirdNET model sources and licenses](https://birdnet-team.github.io/BirdNET-Analyzer/stable/models.html) before distributing its weights.

## Rehearsal and judge flow

1. Open `/docs`. Upload an audio file or image that has never been uploaded before. Confirm `inference_source=real` and inspect the candidate, source model, score, and media.
2. Upload a same-target pair if the judge supplies a valid link. Keep `same_target` false for independent recordings or photos, including public files of the same species taken at different times.
3. Upload an environmental example and a weak or unfamiliar example. Show the reason for the decision and the review queue.
4. For a folder supplied during evaluation, point `OOTY_DATASETS_DIR` at its parent before launching. Use `POST /api/dataset/import` with the relative folder and optional metadata manifest, then run `python -m scripts.run_judge --batch` from a second terminal with the same environment. Keep ground-truth species labels in a separate evaluation file. The batch command also rebuilds clusters.
5. Report coverage and decisions on the public rehearsal separately from judge results. A sample used for the demo is a smoke test, and its prediction does not establish an accuracy estimate.

Public rehearsal examples include [Gypsypkd’s Indian peafowl call, public domain](https://commons.wikimedia.org/wiki/File:Indian_Peafowl.ogg), [Sanjiv Khanna’s Indian peafowl photograph, CC BY-SA 4.0](https://commons.wikimedia.org/wiki/File:Pavo_cristatus_(1).jpg), and the [Orinoquía camera-trap example credited by the MegaDetector project](https://github.com/agentmorris/MegaDetector/blob/main/README-package.md). These sources are independent observations.

The full local API rehearsal passed six expected outcomes. It identified Indian peafowl in two independent recordings and in the photograph, identified a domestic cat in a public sample, and classified rain and a background-only camera crop as environmental noise. The API served the generated media and rejected mock inference. The batch profile also imported and analysed two unlabelled observations. These are public rehearsal cases. The private dataset remains unmeasured.

The second peafowl recording is [Ke4roh’s Denver Zoo recording](https://commons.wikimedia.org/wiki/File:Pavo_cristatus_(call).ogg). The noise test uses [ezwa’s public-domain rain recording](https://commons.wikimedia.org/wiki/File:Rain_(1).ogg), whose Ogg Skeleton metadata is handled by the shared decoder. The cat clip is the [TensorFlow YAMNet example](https://www.tensorflow.org/tutorials/audio/transfer_learning_audio).

Reproduce the current report offline with `python -m scripts.run_judge --rehearse` from `backend/`. The runner expects `peafowl.ogg`, `peafowl-denver.ogg`, `peafowl.jpg`, `rain.ogg` and `miaow.wav` under `datasets/public-rehearsal/`. The prepared workspace also supports `artifacts/model-smoke/miaow.wav`. Use `--rehearsal-media` for another folder. Results appear in Reports & Insights and `artifacts/rehearsal.json`. The workflow uses isolated databases and marks controlled stress probes by name.
