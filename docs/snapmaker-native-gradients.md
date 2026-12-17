# Snapmaker native nonlinear gradients

The converter's U1 export settings include **Use the Snapmaker Orca Native
Gradients fork**. This opt-in preserves incoming Bambu/Orca Hermite curves and
per-part flags for the [experimental native fork](https://github.com/cdracars/snapmaker-orca/tree/feat/native-gradient-curves-and-parts).
The converter API accepts `nativeGradientFork: true` with `target: 'snapmaker'`.
The stock export path keeps its existing refusals for unsupported curves.

The fork evaluates each cubic in its Local-Z planner. Conversion retains the
anchors and tangent controls; it does not approximate them with color bands or
split the meshes. Missing tangents use Orca's default slopes. The fork clamps
curve shares to 10% through 90%, matching Orca's native representation. Native
layer progress and toolpath planning still belong to the destination slicer.
This does not promise identical G-code across different slicers.

Fork projects use `Snapmaker_Orca-2.5.0-native-gradients.1` and configuration
version `2.5.0.0`. This is an experimental version, not an official Snapmaker
release. A stock Snapmaker 2.4.2 CLI probe rejected a custom-curve project with
exit code -24 and produced no G-code.

## Supported domains and limits

The fork offers linear and smooth transitions, preserves imported custom
curves, and exposes restart for each part. Active advanced gradients require
two ingredients without a manual pattern. Its print-only model assigns
internal virtual recipes to eligible parts and their wall/infill selectors.
The editable geometry and recipe assignments remain unchanged. Painted and
fuzzy volumes now retain independent part domains in the native fork. Its print
copy remaps painted gradient references while preserving physical paint, split
triangles and fuzzy settings. See the [painted/fuzzy checks](snapmaker-painted-gradients.md).
The native fork also resolves
parameter modifiers, height ranges and material overrides against each part's
gradient aliases. See the [modifier acceptance checks](snapmaker-gradient-modifiers.md).
Native material overrides are tested through the API after loading a real 3MF;
the importer does not deserialize `ModelMaterial.config`.
The existing 64-filament engine limit includes the temporary internal recipes.
Full domain and infill subdivision are required. Incompatible sublayer height
bounds produce an error instead of clipping the requested function.
The existing native planner leaves layer zero unsplit. Its nominal first-layer
height is exempt from sublayer bounds; later generated sublayers are checked.

The converter can return active fork gradients to Bambu/Orca native fields.
Inactive stored curves still require their source format for cross-format
conversion. Direct Snapmaker gradient authoring in YAB's blend editor is outside
this change; the fork's dialog provides its own controls.

## Validation

The [existing actual-file corpus](nonlinear-part-gradients.md#actual-files-and-execution)
supplies the cube, three unequal-height native parts and painted parrot.
`tools/prepare-snapmaker-native-gradients.mjs` prepares 18 fork cases, including
inactive controls, reversed ingredients, wall-only assignments and legacy
linear controls. Original downloads remain unchanged.

`tools/verify-native-gradient-archives.py` independently compares recipe
ingredients, anchors, tangents, part flags, relative geometry, Z, paint and
local settings. It passed all ten source conversions and six return conversions,
including the 81,686-triangle painted parrot. Its negative controls detect changed anchors,
lost per-part flags and reversed ingredients.

The converter has passed 377 engine tests and 143 Workbench tests. The
Workbench build passes. The Python suite ran 178 tests with 12 skips and the
same four pre-existing site-build failures. Both legacy linear controls sliced
in stock Snapmaker 2.4.2. The standalone native curve target passed 13,134
assertions. The full native target passed all ten new cases with 13,178
assertions; native and legacy serialization/gradient/resolution selections
passed 22,129 assertions in 46 cases. A wider tagged run includes six failures
from assertion-free legacy sections under the required warning flag, one
unchanged hidden test labelled CURRENT BUG, one skip and two expected failures.
Six qualified return conversions also sliced in Bambu Studio 2.9.1.70 and
OrcaSlicer 2.5.3. The return harness uses the pinned Bambu destination-profile
base for both targets, as in the earlier corpus; it does not establish a
production Orca profile adapter.

All 18 prepared projects produced G-code in the Windows native fork. Independent
toolpath checks passed for nonlinear behavior, independent domains on unequal-height
parts, wall-only assignments, reversed ingredients, disabled stored curves and
the painted parrot. Both legacy linear controls had equal measured physical
shares in stock 2.4.2 and the fork. The deliberately incompatible sublayer bounds
case failed with the expected error and no G-code. All 17 Python tool tests pass.

The native editor displayed the imported custom curve. Applying per-part restart
and reopening the editor retained both controls. Windows Save As automation timed
out, so GUI saved-file persistence remains unverified. Automated serialization
tests cover the stored fields.

The first application build identified itself as 2.4.2 because an upstream source
header duplicated the package version. That build rejected the new projects.
The rebuilt fork generates one identity header from `version.inc`; qualification
checks its executable and engine DLL hashes and the actual G-code version.
The fork also skips official binary updates so it cannot offer a stock binary
that lacks these fields.

The [machine-readable acceptance record](verification/snapmaker-native-gradients-2026-12-16.json)
pins the tested inputs, runtimes, results and remaining limits.

A review found that the initial fork validated a thick first layer before
following its unsplit path. The actual smooth cube reproduced the failure with
a 0.3 mm first layer, 0.2 mm later layers and a 0.2 mm sublayer upper bound.
The fix preserves native gradient progress and skips that check only on layer
zero. The paired regression verifies the unsplit first layer and bounded later
subdivision, while a 0.15 mm upper bound still fails without G-code. The native
repository keeps this reusable check in `tests/gradient_curve/check_first_layer.py`.

Two download/session regressions failed before repair. The fork selection now
survives the download snapshot and worker-client message. Unvisited native-blend
plates default to preservation mode and retain saved per-plate choices. The
download test executes the production session, worker client and worker engine
across real Node worker threads. An actual cube download passed independent
archive verification and produced G-code in the native fork. DOM/browser UI
acceptance remains outside these checks.

```powershell
node tools/check-native-gradient-download.mjs <advanced-native.3mf> <fresh-download-directory>
```

This writes the downloaded project and a manifest that the slice runner accepts.

Run the prepared corpus against explicit executable paths in a fresh directory:

```powershell
python -B tools/slice-gradient-cases.py <cases> <fresh-output> --bambu <bambu-exe> --orca <orca-exe> --snapmaker <native-fork-exe> --timeout 180
python -B tools/verify-snapmaker-native-gradients.py <fresh-output> --stock <stock-linear-control-output>
```

The case preparer writes separate `roundtrips` and `rejections` manifests.
Run the former with the same slice command. Run the latter with
`--expect-error 'Native gradient curve exceeds the configured sublayer height bounds'`.
`--only cube-linear-object-stock-control.3mf parts-linear-object-stock-control.3mf`
selects the stock linear controls from the main manifest. Keep the stock and
fork output directories separate. Each run records input hashes, G-code hashes,
exit codes and the executable and DLL hashes.

The native curve tests enumerate generated curves and sample positions, check
anchor interpolation and bounds, and reject malformed input. Focused native
integration tests cover part domains, feature selectors, inactive data,
modifiers and capacity. These checks target the parser and slicing engine.
Bombadil was not selected because these checks target native C++, slicer CLI
execution and the Node worker protocol. No browser acceptance, physical print or optical color
measurement is claimed.

The later [material serialization extension](snapmaker-material-overrides.md)
adds shared native material tables, part bindings and explicit fork-only
conversion with actual-file and save/reload checks.
