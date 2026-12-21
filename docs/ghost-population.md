# Ghost Population

The bonus module corrects sampling bias in the six supplementary detector and ecological tables. It runs offline. The existing Mission 02 audio, camera, multimodal, and discovery workflows still operate through their own inputs and endpoints.

## Run the judging workflow

From the repository root in PowerShell, using the prepared environment:

```powershell
npm --prefix frontend run build
Set-Location backend
..\.venv\Scripts\python.exe -m scripts.run_ghost
..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

Open [Ghost Population](http://127.0.0.1:8000/ghost-population). On fresh setups, install `backend/requirements.txt` and run `npm ci` in `frontend` first. The Ghost workflow needs no media checkpoints. For the full species recognition demonstration, use the staged pretrained models and judge launcher in [the main README](../README.md).

The API can also build its cache on first access. `OOTY_GHOST_DATASETS_DIR` overrides the default supplementary dataset directory. The CLI accepts `--datasets`, `--artifacts` and `--rebuild`. Its default result directory is `artifacts/ghost-population/`. The dataset contents and model source files determine the cache fingerprint.

## Demonstrate in four steps

1. Start with regional monitoring uptime. Show the deterioration in NORTH and CENTRAL after W1. Select audio and camera to inspect the denominators separately.
2. Select SOUTH in the richness comparison. Compare raw W2 detections with expected richness. The standardization view holds the monitoring regime at W0 to help interpret the difference.
3. Open a flagged case. Compare all four occupancy estimates, endpoint probabilities, and the W3 survey ledger. Review the eligible observations and the rows excluded for missing output or unreliable uptime.
4. Open Field Verification and mark a selected site unavailable. Require a second site if it has a scheduled visit. Re-optimize to see replacements and the utility difference at the same budget. Expand a suggested survey to compare audio and camera evidence. Export the full mission package or the current scenario CSV.

For a reproducible access scenario, mark `SITE-114` unavailable and require `SITE-005`. At 30 units the reported optimum visits 18 sites, including seven NORTH, six CENTRAL and five SOUTH. Open the scenario through `GET /api/ghost/verification-plan?budget=30&excluded=SITE-114&required=SITE-005`.

## Data and model

- The analysis normalizes identifiers, binary outputs, percent scores and missing tokens before deduplicating. Conflicting primary keys or unmatched references fail explicitly. Survey coverage includes confirmed downtime and excludes missing or impossible durations. An eligible likelihood row requires positive active effort and a reported binary detector output. Scores and event counts remain visible for evidence review.
- The CAL reference defines the split. Regularized logistic models estimate separate survey detection probabilities given occupied and unoccupied states. Covariates include active effort, noise, obstruction, rain, species suitability, firmware, region, wave and modality. Numeric transforms and missing-value imputation are fit on the training sites.
- A habitat-conditioned initial prior and pooled habitat-conditioned colonization and loss rates are learned from CAL labels. Exact enumeration over all 16 W0–W3 state sequences produces smoothed occupancy marginals and joint endpoint probabilities. The model assumes within-wave closure, a first-order transition process and approximately independent replicate outcomes conditional on state and covariates.
- Expected richness sums species occupancy probabilities per site. “Raw detected richness” counts species reported at least once on eligible surveys. Its fixed denominator includes sites with sparse data. With no eligible surveys, the wave contributes zero detections and its detector rate is unavailable.
- Detectability and false-alarm chance are probabilities of at least one respective outcome across the eligible surveys. Zero eligible surveys yield zero opportunity and a neutral likelihood. Posterior entropy describes occupancy ambiguity. The 5th–95th percentiles across 40 region-stratified CAL-site bootstrap refits describe fitted-model sensitivity. They exclude model misspecification and do not describe a range of possible animal counts.
- A likely-loss flag requires at least 75% posterior probability of occupied W0 and unoccupied W3, and W3 detectability of at least 60%. The ghost flag combines a drop of at least 10 percentage points in raw detection rate with at least 65% continued-occupancy probability and declining detectability. The misleading-increase flag requires a raw detection-rate rise of at least 10 points, an absolute occupancy change below 15 points, and a gain probability below 30%. Flags prioritize field follow-up. Endpoint presence can include intermediate absence.
- Standardization combines W0 or later occupancy and monitoring under the fitted model. The symmetric decomposition averages the two possible orders of switching regimes. It describes model-implied differences in expected detections. Habitat changes are descriptive context.
- The field plan maximizes a conservation-weighted average of latest-wave entropy (40%), endpoint loss probability (30%), misleading-trend strength (20%) and detectability deficit (10%). Binary optimization uses the supplied audit costs, BLIND eligibility, a maximum of 30 units and a minimum of two distinct sites per region.
- Each site can be required or excluded in a scenario. The optimizer reports regions with insufficient eligible sites and computes the least feasible budget for the remaining constraints. A scenario comparison uses the budget-only optimum at the same budget.
- A prospective survey recommendation estimates the expected reduction in occupancy entropy from one binary report. It uses CAL-calibrated likelihoods averaged across eligible W3 visits for that species and modality. The regional estimate is used when fewer than two eligible site visits are available. The site recommendation compares conservation-weighted information in bits, and each displayed target shows the occupancy update after a positive or negative report. A recommendation assumes a comparable visit and occupancy closure. The original optimization objective and audit costs govern the site allocation.

## Validation and exports

Each of five folds holds out all waves, species and surveys for 12 CAL sites, stratified by region. The API provides the first 48/12 split and pooled out-of-fold scores for raw, independent Bayesian and dynamic Bayesian occupancy. The production fit uses all 60 CAL sites. BLIND ground truth is unavailable. A 0.5 cutoff defines the reported binary occupancy and endpoint-loss F1. The dashboard additionally reports precision and recall for the stricter investigation rule.

The sensitivity table gives held-out alert precision and recall at four probability thresholds with the same minimum W3 detectability. The operational dashboard and export use the documented 75% probability threshold.

The machine-readable verification report reconciles the site–species–wave panel, CAL folds, survey eligibility, probability identities and field constraints. A separate regional knapsack dynamic program reproduces the default mixed-integer objective and provides the attainable utility for every budget. The CSV exports include the applied budget and access constraints. `verification.json` in the ZIP covers the Ghost checks. Run `python -m scripts.verify_submission` to build the combined report.

The mission ZIP includes all 4,800 occupancy estimates, the 2,400-row BLIND subset, calibrated survey evidence, ecological priors, regional trends, the optimized plan, QA and evaluation reports, and this methodology. Downloads are also available through [the interactive API docs](http://127.0.0.1:8000/docs).
