# Advanced cross-format mixed filaments

For editable nonlinear curves and per-part execution checks in Bambu and Orca,
see [nonlinear curves and per-part gradients](nonlinear-part-gradients.md).

Native mixtures can now translate subdivision and supported linear gradients
between Snapmaker Orca and the Bambu/Orca format. Standard OrcaSlicer 2.5.3 is
included in the actual-file slicing checks, alongside Bambu Studio 2.9.1.70 and
Snapmaker Orca 2.4.2.

This extends [incoming native blends](incoming-native-blends.md). It preserves
the supported recipe and execution parameters. It does not make different slicers
generate identical toolpaths or establish printed color accuracy.

## Supported translations

| Setting or recipe | Cross-format behavior |
| --- | --- |
| Two-ingredient subdivision | Snapmaker full-domain/infill subdivision maps to Bambu/Orca mixed sublayers, and back |
| Three ingredients with subdivision | Exact whole-percent weights and component order map to native grouped components with Snapmaker's direct multicolor solver |
| Two-ingredient linear gradient | First-component start/end shares retain their direction; subdivision stays enabled |
| Two-point Bambu/Orca curve | Empty curve, legacy linear endpoints or explicit collinear tangents can map to Snapmaker linear endpoints |
| Source Local-Z height bounds | Every requested static share or gradient endpoint must fit the destination nominal height; incompatible exports stop |
| Bambu/Orca to Snapmaker sublayers | Requests below Snapmaker's 0.01 mm minimum stop |

Snapmaker's global subdivision switch must cover the full domain and infill.
Three-ingredient subdivision also requires its direct multicolor solver. A
per-row sublayer cap is accepted only when absent or equal to the component count.
Portable Bambu/Orca output retains an explicit nominal height for subdivision;
a selected native printer's resolved height takes precedence.

Adaptive profiles, layer-height ranges and differing object-specific heights
are refused for advanced cross-format mixing. Snapmaker output still has four
physical inputs, and the existing logical palette limits remain unchanged.
Fractional recipe percentages cannot be reduced to Snapmaker integer rows.

Explicit layer/perimeter sequences, same-layer pointillism, nonzero bias/offsets,
custom height cadence, partial subdivision domains, nonlinear curves and
per-part gradients remain refused. Stored inactive curves/ranges are also refused
when Snapmaker cannot retain them. Prusa 2.9 mixed output remains refused.

Snapmaker can subdivide gradient rows automatically while leaving other rows on
whole layers. Bambu/Orca has one global subdivision switch. A table containing
both behaviors is refused instead of enabling subdivision for every recipe.
The unmodified sea-slug input from the previous acceptance remains such a refusal.

Destination engines still choose first-layer treatment, gradient-run segmentation,
region joining and pass ordering. Export reports this limit. Gradient progress
over disconnected Z regions is not established as equivalent. Recheck sublayer
bounds after changing layer height in the destination application.

## Actual files and controlled cases

The primary input is Snapmaker's official
[`CubeLines.3mf` at e8f1aa0](https://github.com/Snapmaker/OrcaSlicer/blob/e8f1aa06d6881c87083fcb79c674479dae22b6a7/tests/data/local_z/CubeLines.3mf).
Its three active recipes use local-Z subdivision, with deleted rows before them.
The unchanged file converts to Bambu/Orca and slices in both applications.

Additional acceptance cases use that real 12-triangle, 27 mm cube mesh with
documented changes. Source vertices and relative geometry remain intact:

- The gradient derivative removes facet assignments, assigns the cube to virtual
  filament 5 and uses a first-component share of 80% at the bottom and 20% at the top.
  Full-domain/infill subdivision stays enabled. Its Bambu export is read again
  as native Bambu input and converted back to Snapmaker.
- The three-ingredient derivative uses native Bambu component weights of
  25%, 35% and 40%, with subdivision enabled. It converts to all three runtimes.
- Gradient controls disable only the gradient. Three-ingredient controls disable
  only subdivision. Ingredients, geometry and destination presets remain constant
  within each enabled/disabled pair.

These are controlled derivatives of a real project, not independently sourced
user-authored gradient and three-ingredient models. The original source file is
unchanged. The preparation tool records hashes and refuses to overwrite it.

Eight independent archive comparisons check physical ingredients, exact weights,
subdivision, five analytical gradient samples, every triangle's recipe/default
assignment, paint topology, support/seam paint, roles and inspected local settings.
They allow one explicitly recorded shared XY offset for Bambu plate centering;
all Z values and relative placement remain strict at 0.000001 mm tolerance.

The compatibility decisions follow the pinned
[Snapmaker native parser](https://github.com/Snapmaker/OrcaSlicer/blob/e8f1aa06d6881c87083fcb79c674479dae22b6a7/src/libslic3r/MixedFilament.cpp),
[Snapmaker local-Z planner](https://github.com/Snapmaker/OrcaSlicer/blob/e8f1aa06d6881c87083fcb79c674479dae22b6a7/src/libslic3r/PrintObjectSlice.cpp)
and [Orca mixed-tool ordering](https://github.com/SoftFever/OrcaSlicer/blob/580338b4b534a4bf68f01e56ef797e42aa1ca424/src/libslic3r/GCode/ToolOrdering.cpp).
These establish that gradient endpoints describe the first physical component,
not the second component's percentage stored in Snapmaker's basic recipe field.

## Sliced behavior

All 15 selected CLI runs exited 0 and produced G-code. Six enabled/disabled checks
verify behavior, rather than treating the presence of configuration keys as proof.
Model extrusion excludes tower, flushing, custom G-code and support features.

| Runtime | First ingredient, lower third | First ingredient, upper third | Three-ingredient layers |
| --- | ---: | ---: | ---: |
| Bambu Studio 2.9.1.70 | 73.53% | 27.82% | 134 |
| OrcaSlicer 2.5.3 | 73.50% | 27.83% | 134 |
| Snapmaker Orca 2.4.2 | 72.41% | 28.38% | 134 |

Each disabled gradient stays within five percentage points of a flat share across
height. Each disabled subdivision control uses only one physical tool per nominal
layer. Enabled three-ingredient extrusion shares after the first layer are within
three percentage points of 25/35/40; the observed values are approximately
25.00/35.00/40.00 for Bambu and Orca, and 25.73/34.85/39.41 for Snapmaker.

The native Snapmaker gradient reference and its Bambu-to-Snapmaker return match
tool/feature extrusion within 0.05495 mm, below the unchanged 0.25 mm comparator
tolerance. This comparison uses one runtime; no equal-path claim is made between
different slicers. Snapmaker's observed model-path Z range is 0.1 to 27.1 mm on
both reference and return despite the 27 mm mesh. Its bed-exclusion diagnostic
also remains. No physical prints or bed-exclusion acceptance were performed.

Bambu/Orca runtime checks use resolved X1 Carbon 0.4 mm, 0.20 mm Standard and
Generic PLA profiles. The production Orca writer remains printer-agnostic; the
acceptance tool inserts the same resolved printer/process into both Orca controls
for CLI testing. Snapmaker uses its U1 0.4 mm profiles. Towers are placed at
X50/Y180 in controlled copies. Installed profiles were not modified.

## Reproduce and validation

```powershell
node tools/prepare-advanced-blend-cases.mjs CubeLines.3mf output selected-profile.json
python tools/verify-advanced-blends.py archive output/source-gradient-snapmaker.3mf output/gradient-bambu.3mf --allow-xy-translation
orca-slicer.exe --slice 1 --outputdir sliced output/gradient-orca.3mf
python tools/verify-advanced-blends.py slice enabled.gcode disabled.gcode --kind gradient
python tools/verify-advanced-blends.py slice enabled.gcode disabled.gcode --kind subdivision
node --test web/tests/advanced-native-blends.test.mjs web/tests/native-blends.test.mjs
python tools/test-verify-advanced-blends.py
```

`selected-profile.json` is a resolved `BambuProfiles.setup` result, as in
[native slicer acceptance](native-slicer-acceptance-2026-12-16.md).
Use an isolated working directory for each slicer; Snapmaker writes local-Z
debug files. Source models and G-code are not committed. The
[machine-readable record](verification/advanced-cross-format-blends-2026-12-16.json)
contains hashes, diagnostics, configuration cases and measurements.

Generated endpoint/component-order tests check gradient direction and analytical
roundtrips. Negative controls calibrate the independent checks against lost
subdivision, reversed/flat gradients, a missing third tool and wrong material
shares. Focused parser tests retain refusals for incompatible controls.
Property-based testing was considered; this finite generated matrix directly
tests the known representation boundaries. Bombadil does not apply to archive
conversion and slicer CLI checks.
