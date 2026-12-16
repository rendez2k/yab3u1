# Incoming native mixed filaments

Follow-up: [advanced cross-format blends](advanced-cross-format-blends.md) adds
bounded subdivision and linear-gradient translations with actual runtime checks
in standard OrcaSlicer, Bambu Studio and Snapmaker Orca. The refusal descriptions
below record the initial import implementation.

The converter can now read incoming native recipes instead of treating virtual
filaments as physical reels or refusing every mixed project. Physical ingredients,
virtual IDs and recipe references have separate representations. Conversion keeps
all physical reels and recipes, even when unused-color cleanup is selected.

This is bounded support, not full mixing parity across every target.

## Supported paths

- Snapmaker input retains its original recipe rows, deleted rows, stable IDs,
  local-Z settings, patterns and gradient controls on Snapmaker output. The
  destination still uses its own printer/process and supported source-setting
  controls. Mixing settings do not depend on optional process carryover.
- Bambu/Orca input separates physical and virtual palette entries. It retains
  exact ratios, gradient curves/ranges, per-part gradient flags and subdivision
  settings on Bambu/Orca output. Interleaved virtual entries are normalized after
  physical reels, with ingredient and model references remapped together.
- Basic two-filament whole-layer recipes can cross between Snapmaker and
  Bambu/Orca. Snapmaker output requires whole percentages. Advanced cross-dialect
  modes fail explicitly instead of substituting a simple blend.
  Cross-dialect output reports that Snapmaker's region-collapse switch is not
  transferred; the destination decides how same-tool regions are joined.
- The existing Prusa Full Spectrum metadata description can be read. Incoming
  mixed projects are refused on Prusa 2.9 output because that writer cannot
  establish native mixing behavior in stock PrusaSlicer. This does not add the
  new Prusa 3.0 project format.

Malformed or nested recipes, more than three ingredients, unknown Bambu mixed
options and contradictory dialects are refused. Incoming slot rearrangement,
merging and PETG interface reassignment remain refused. The converter loads these
files in preservation mode and counts physical inputs separately from virtual
colors. Multi-file batch conversion retains its existing refusal.
Existing output limits remain 24 logical filaments for Bambu and 16 for Orca
and Snapmaker; Snapmaker has at most four physical reels.

Snapmaker omits virtual display colors from its physical arrays. The reader adds
predicted swatches for preview without adding physical reels. Swatches do not
establish printed color accuracy or reproduce a height-dependent gradient preview.

## Actual files

The source archives were downloaded and left unchanged. Models are not committed.
Their hashes, export results and runtime evidence are in
[the acceptance record](verification/incoming-native-blends-2026-12-16.json).

| Input | Native recipes | Acceptance scope |
| --- | ---: | --- |
| Snapmaker `CubeLines.3mf` | 3 active, with deleted rows before them | Snapmaker local-Z preservation and slicing |
| U1 parrot project | 5 active, two plates | Snapmaker output and basic translation to Bambu/Orca; actual Snapmaker and Bambu slices |
| U1 sea-slug project | 11 active, including gradients | Exact Snapmaker recipe/control preservation and successful slice; advanced cross-dialect exports refused |
| Orca issue #17350 `test.3mf` | 1 Bambu-style recipe | Bambu/Orca archive preservation, including its stored inactive gradient curve |

Sources:

- [Official Snapmaker test project at e8f1aa0](https://github.com/Snapmaker/OrcaSlicer/blob/e8f1aa06d6881c87083fcb79c674479dae22b6a7/tests/data/local_z/CubeLines.3mf).
  Its [native parser](https://github.com/Snapmaker/OrcaSlicer/blob/e8f1aa06d6881c87083fcb79c674479dae22b6a7/src/libslic3r/MixedFilament.cpp)
  distinguishes enabled rows from deleted rows and assigns visible recipes in order.
- [Pinned U1 sample collection](https://github.com/SamiSalah221/3mf-to-glb/tree/1c71fdad13573e11c834ca3d07adb8a2a5f91ca4/samples).
  Local aliases `parrot.3mf` and `sea-slug.3mf` retain the downloaded bytes.
- [OrcaSlicer issue #17350](https://github.com/OrcaSlicer/OrcaSlicer/issues/17350).
  Its attached project has Gradient Effect disabled and the model assigned to a
  physical filament. It tests retained recipe data, not active gradient slicing.

Independent Python inspection checks JSON recipes and resolves every triangle's
paint/default filament through its physical ingredients. Coordinates, paint-tree
structure, support/seam paint and control roles remain strict. Ten accepted
source/plate/target exports cover these files. Unsupported combinations are
recorded as refusals, not passing exports.

The parrot exposed an omitted local `fuzzy_skin=external` override. The converter
now retains the reviewed `none`, `external` and `all` choices on local volumes.
All ten final archive checks preserve the inspected local overrides as well as
recipes and geometry, without allowing setting omissions. This does not establish
full-file parity. Text editing metadata and arbitrary printer/process settings
are outside the inspection scope. Painted fuzzy-skin equivalence remains untested.

The independent XML reader binds a known undeclared `slic3rpe` prefix found in
the saved parrot metadata for inspection. It does not rewrite the input. Its mesh
cache is now per archive, and recipe verification streams triangle comparisons
so repeated large-file checks do not retain every prior archive.

## Sliced behavior

Bambu Studio 2.9.1.70 and official Snapmaker Orca 2.4.2 were used through their
CLIs. The Bambu destination was X1 Carbon, 0.4 mm, 0.20 mm Standard, Generic PLA.
Snapmaker used the U1 0.4 mm destination profiles. Existing installed presets were
not modified. These are engine/archive/CLI checks, not browser automation or
physical prints.

Eight slice runs exited 0 and produced G-code:

- Snapmaker CubeLines blend and deliberately flattened control.
- Snapmaker parrot blend and flattened control.
- Bambu parrot blend and flattened control, with the tower moved inside the bed.
- Snapmaker sea-slug export with its original advanced rows and gradients.
- Bambu reimport of the native parrot blend archive after a second conversion.

Each flattened control assigns every virtual region to its first physical
ingredient and removes recipes. All three comparisons detect changed model
extrusion by physical tool. For CubeLines, model extrusion on T1 is 297.02406 mm
with blends and absent in the flattened control. Tower, flushing, support and
custom features are excluded from these material comparisons.

The final Bambu native reimport retains tool/feature extrusion within 0.24850 mm,
below the unchanged 0.25 mm tolerance. This exercises native Bambu-style input with
active virtual regions derived from the real parrot model.

Three other attempts failed and are retained in the record. Bambu initially
returned -104 for both parrot variants because the default wipe tower extended
beyond the bed. Setting `wipe_tower_x=["50"]`, `wipe_tower_y=["180"]` in both test
copies resolved it. The unmodified official CubeLines input crashed Snapmaker
with exit 3221225477; there is no successful original-file G-code equivalence
claim for that case. The converted destination-profile version sliced. Snapmaker
also emits a bed-exclusion diagnostic, and its sea-slug log contains
`Error: Potentially lost branch!, critical: 1` despite exit 0 and G-code output.
These slices do not establish print readiness or resolve those slicer diagnostics.

## Reproduce

```powershell
node tools/check-native-blends.mjs output input.3mf
node tools/check-native-blends.mjs runtime input.3mf --targets=snapmaker,bambu --bambu-setup=selected-profile.json --controls
python tools/verify-native-blends.py input.3mf output/input-plate1-snapmaker.3mf
python tools/verify-native-blends.py parrot.3mf output/parrot-plate1-bambu.3mf
snapmaker-orca.exe --slice 1 --outputdir sliced runtime/input-plate1-snapmaker.3mf
bambu-studio.exe --slice 1 --outputdir sliced runtime/input-plate1-bambu.3mf
node --test web/tests/native-blends.test.mjs web/tests/prusa-volumes.test.mjs
python tools/test-verify-native-blends.py
```

The optional Bambu setup is the resolved `BambuProfiles.setup` result, as in
[native slicer acceptance](native-slicer-acceptance-2026-12-16.md). Commands write
only outputs; they refuse to overwrite named inputs. Slicer CLIs can also create
debug files in their working directory, so use an isolated evidence directory.

Property-based testing was considered. A finite generated test covers every
possible virtual-slot position in the five-slot fixture, with exact fractional
shares and source-byte preservation. Focused tests cover invalid ratios, nested
recipes, mode refusal, global mixing controls, gradient data and converter
capacity/load state. The independent checker is calibrated against wrong ratios
and a flattened assignment. Bombadil does not apply to this archive/CLI boundary.

A single-part Prusa default assignment found during this work now survives export.
This has its own regression test and does not enable mixed output to Prusa.

The final regression run passes 363 engine test-runner entries, 142 Workbench
tests and eight Python tool tests. Workbench builds. The argument-based
`real_file.test.mjs` is excluded from the engine test glob. The full Python suite
retains four pre-existing site-build failures, with 178 tests run and 12 skipped.
