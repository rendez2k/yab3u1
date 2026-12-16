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
curves, and exposes restart for each part. Its print-only model assigns
internal virtual recipes to eligible parts and their wall/infill selectors.
The editable geometry and recipe assignments remain unchanged. Painted and
fuzzy volumes retain the object-domain fallback. Parameter modifiers, height
modifiers and material overrides combined with per-part mode fail explicitly.
The existing 64-filament engine limit includes the temporary internal recipes.
Full domain and infill subdivision are required. Incompatible sublayer height
bounds produce an error instead of clipping the requested function.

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
local settings. It passed all ten source conversions, including the
81,686-triangle painted parrot. Its negative controls detect changed anchors,
lost per-part flags and reversed ingredients.

The converter has passed 375 engine tests and 143 Workbench tests. The
Workbench build passes. The Python suite ran 178 tests with 12 skips and the
same four pre-existing site-build failures. Both legacy linear controls sliced
in stock Snapmaker 2.4.2. The standalone native curve target passed 13,134
assertions. Full native application and actual-file runtime acceptance are
still in progress.

The native curve tests enumerate generated curves and sample positions, check
anchor interpolation and bounds, and reject malformed input. Focused native
integration tests cover part domains, feature selectors, inactive data,
modifiers and capacity. These checks target the parser and slicing engine.
Bombadil was not selected because this acceptance boundary is native C++ and
slicer CLI execution. No browser acceptance, physical print or optical color
measurement is claimed.
