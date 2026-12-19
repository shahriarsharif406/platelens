# PlateLens

Two photos of a plate (before / after eating) -> how much of **each dish** was eaten, as an **honest range**.
Runs fully in the browser. Photos never leave the device. No GPU, no server.

Built for the Arbiter Hacks V1 **Rethinking Waste** track.

## The problem
Canteens and schools waste a lot of served food on the plate (US school studies: 27-53% of food served; Sweden: 23%, Penn State 2021). Managers cannot see *which dish* is left, so menus do not change. Commercial plate-waste trackers exist (e.g. Leanpath, Winnow) but are sales-led. Open tools exist too (plate-waste detectors, an in-browser before/after demo, "ProofPlate"). PlateLens is **not the first**. What it adds:

1. **Validated against weighed plates**, error reported openly (`eval/`), including where it loses.
2. **Per dish**, not one number per plate.
3. **Kitchen view**: waste by dish + a rule-based suggestion that prints the numbers it used.
4. **Open source** (MIT), private by design.

## How it works
1. Find the plate outline (ellipse fit) in each photo. The plate is the ruler.
2. Segment food on the plate by colour distance from the plate colour (Lab space, Otsu threshold).
3. Cluster the BEFORE food into dishes (k-means); match AFTER food to the same dishes by colour.
4. Share = dish area / plate area, so camera distance and tilt cancel out.
5. Eaten = 1 - (share_after / share_before)^k. A photo cannot see height, so k is a **range** (1.0 flat food ... 1.5 heaped). The default range is an uncalibrated prior; `eval/evaluate.py` fits k on weighed data.

## Success metric
% of each dish left on the plate, before vs after a menu change, measured by PlateLens and checked against weighed ground truth.

## Run
```
npm test            # geometry tests on synthetic images
python3 -m http.server 8000   # then open http://localhost:8000
```

## Benchmark (status: NOT YET RUN on real weighed plates)
- Synthetic unit tests only check geometry (tilt, distance, empty plate). They are **not** an accuracy claim.
- Real accuracy: weigh a plate before/after, photograph both, export CSV from the app, fill grams, run `python3 eval/evaluate.py data/weighed.csv`. It prints MAE in percentage points for naive area ratio, default k, fitted k (in-sample) and **leave-one-out** fitted k, plus how often the range contains the truth.
- Results table goes here once measured: _pending_.

## Known limits
Food the same colour as the plate, shiny reflections, mixed dishes (curry on rice), plates touching the frame edge, dark/uneven light. The app warns on a non-round or edge-touching plate.

## Credits / prior art
Before/after photo + plate-area share + range idea is also described in the "ProofPlate" post on AWS Builder Center (Oct 2026). Weighed-plate datasets we plan to compare on: aihpi food-waste dataset (CC BY 4.0); FLIC (license unstated, so only if cleared).

MIT License.


## Status of validation (read this first)
Real-world accuracy is **not yet measured**. The engine is tested only on drawn plates (geometry). The benchmark script `eval/evaluate.py` is ready and expects weighed before/after data in `data/weighed_example.csv` format.

Public datasets with measured weights that could be used for it (check each licence before publishing results):
- LeFood-Set (Mendeley Data): 524 before/after pairs with scale weights, CC BY 4.0.
- FLIC (Applied Sciences 2026): 401 full/leftover tray pairs with measured mass; check the dataset's own licence.
- EcoPlate (IEEE DataPort): 313 paired plates, segmented areas only.

Related work: ProofPlate (AWS Builder Center post, Oct 2026) uses a similar plate-area idea. PlateLens is not the first; it adds per-dish results, a kitchen view and open code.
