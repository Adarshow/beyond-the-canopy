# OOTY HACKS Mission 02 readiness audit

This audit follows the main Mission 02 brief in `PS2_1.pdf` and the bonus brief in `PS2_THE_GHOST_POPULATION_Participant_Mission.pdf`.

## Main mission

| Requirement | Where judges can verify it | Evidence and limits |
| --- | --- | --- |
| A. Preprocess and integrate media, taxonomy, and ecological records | Data Explorer and Settings | Import files with optional annotation and taxonomy CSVs. The importer validates media, deduplicates by content, and preserves missing field metadata. Audio analysis extracts features from recordings. A supplied acoustic-feature table would need an encoder and column specification. |
| B. Identify known species, handle overlapping signals, noise, and poor-quality frames | Species Recognition, Acoustic Intelligence, Camera Trap Analysis | Local BirdNET+ and SpeciesNet recognized the public peafowl samples. The rain and degraded-image checks passed. MegaDetector resolved two targets in a controlled composite, and the image pipeline identified the partially occluded target. The overlapping waveform timeline can display multiple species when supported. The controlled peafowl-and-cat mixture still recovered only the peafowl event. |
| C. Fuse audio, imagery, and ecological evidence | Multimodal Intelligence | Controlled agreement, conflict, and environmental-interference checks passed. A usable modality can support a result when the other is unavailable or noise-dominated. Two independently documented ecological discrepancies can move a borderline decision to review. Strong matches surface in the queue when field context conflicts. |
| D. Learn representations and group unfamiliar observations | Unknown Species Discovery | DINOv2 supplies self-supervised visual features. BirdNET+ supplies acoustic embeddings. DBSCAN uses cosine distance within compatible embedding spaces, and the dashboard projects each space with PCA. Exact duplicate media and single-event bursts cannot establish recurrence. The real-audio holdout reports two outliers at the conservative setting and one exploratory group at the looser setting. |
| E. Handle known, unfamiliar, noise, and ambiguous observations | Species Recognition and Reports & Insights | The main profile rehearses known taxa, environmental sound and weak evidence. In a separate local-catalogue experiment, two independent peafowl calls were held out from the cat-only reference catalogue and flagged as unfamiliar. The frozen acoustic encoder may already have seen peafowl during pretraining. |
| F. Explain decisions and prioritize ecological anomalies | Observation evidence drawer, Ecological Intelligence, and the investigation queue | Inspect candidate scores, audio time intervals, animal crops, habitat comparisons, and reasons for investigation. Reference support describes compatibility with recorded conditions. |
| 5. Interactive visualization | Overview and the modality pages | The dashboard exposes upload, playback, spectrograms, crop evidence, clusters, field conditions and biodiversity trends. Reports distinguish the public rehearsal, labelled held-out media, and the bonus CAL evaluation. |

## Ghost Population

| Objective or constraint | Evidence |
| --- | --- |
| Reconcile supplementary inputs | The data audit reconciles six CSVs and 57,600 unique detector rows. The model uses 51,992 eligible detector records. Zero or invalid uptime contributes no occupancy likelihood. |
| Estimate presence in every wave | Exact inference over all 16 possible W0–W3 occupancy paths produces 4,800 estimates. CAL reference labels define the training split. The 2,400 BLIND predictions have no reference occupancy attached. |
| Explain local losses and misleading trends | The dashboard exposes joint endpoint probabilities, raw detector rates, modeled detectability, false-alarm chance and the survey ledger. SOUTH raw richness rises from 6.65 to 8.80 at W2 against a W2 occupancy-based estimate of 5.20. |
| Quantify uncertainty and regional priority | Inspect posterior entropy, 40 site-level bootstrap refits, regional risk rankings and held-out loss-alert sensitivity. The operational CAL loss rule had about 80% precision and 37% recall. |
| Validate with labelled CAL sites | Five site-stratified held-out folds reduce occupancy Brier score from 0.255 for raw detections to 0.066 for the dynamic model. BLIND field outcomes remain unknown. |
| Optimize field verification | The default optimum assigns 30 units to 20 BLIND sites, with nine NORTH, five CENTRAL and six SOUTH. A separate dynamic program verifies the objective. Access scenarios can require or close sites and show the best feasible replacement plan. Audio and camera recommendations compare expected occupancy information per visit. |
| Integrate and run offline | The main dashboard links to the Ghost Population module. The API, CSV exports, mission ZIP, model weights and fonts operate locally once staged. |

## Live judging sequence

1. Upload the public peafowl call in Species Recognition. Open its spectrogram and timed events. Compare it with the peafowl photograph and its detector box.
2. Open Reports & Insights. Show the controlled conflict and noise checks, then the two held-out unfamiliar detections. Explain the distinct local-catalogue profile and review the overlap probe.
3. Open Ghost Population on SOUTH at W2. Show the contrast between raw and corrected richness, select a case, and inspect its W0 and W3 survey ledgers.
4. Open Field verification. Close a selected site and re-optimize within 30 units. Expand a survey recommendation to show how a positive or negative report would change occupancy. Open Reports & Insights for the independent verification and downloadable JSON.

Start with the staged judge profile in the [offline evaluation guide](blind-evaluation.md). Generate and refresh the bonus artifacts using the [Ghost Population runbook](ghost-population.md). The private organiser media and BLIND field outcomes need their own evaluation when released.
