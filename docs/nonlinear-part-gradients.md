# Nonlinear curves and per-part gradients

The blend editor now creates gradients for Bambu Studio and OrcaSlicer. Alongside
linear and smooth endpoint transitions, Custom smooth stops accepts 2 to 16
ordered height/share pairs. Each interval eases between its stops. Reverse
direction reverses the stops and their positions. Restart for each part writes
the native per-part gradient flag.

For example, these stops use 80% of the first ingredient at the bottom, 35% at
40% height and 20% at the top:

```text
0, 80
40, 35
100, 20
```

Shares must stay between 10% and 90%. The first and last shares must match the
Bottom and Top fields. Custom curves can return to their starting share, but
cannot be constant. Two ingredients and Mixed Colour Sublayer remain required.
The editor enables subdivision when applying a gradient. Its shade estimate
samples the same curve as the writer; the mesh preview uses a midpoint shade.

Native output stores every stop as `x,y,0,0` in
`filament_mixed_gradient_curve`. Zero Hermite tangents produce smoothstep on
each interval. Incoming Bambu/Orca projects retain their original curves,
including native tangent controls, ranges and per-part flags. Incoming mixtures
remain in preservation mode; this change does not make them editable.

The interpolation and native volume domains follow the pinned Orca
[curve implementation](https://github.com/OrcaSlicer/OrcaSlicer/blob/580338b4b534a4bf68f01e56ef797e42aa1ca424/src/libslic3r/FilamentMixer.cpp),
[tool ordering](https://github.com/OrcaSlicer/OrcaSlicer/blob/580338b4b534a4bf68f01e56ef797e42aa1ca424/src/libslic3r/GCode/ToolOrdering.cpp)
and [G-code emitter](https://github.com/OrcaSlicer/OrcaSlicer/blob/580338b4b534a4bf68f01e56ef797e42aa1ca424/src/libslic3r/GCode.cpp).
These source references explain the representation. Runtime claims below come
from the installed binaries, rather than an assumption that they match that commit.
Orca's painted, modifier and fuzzy regions can use its object-domain fallback.
Restart for each part does not promise a separate domain for every painted patch.

## Actual files and execution

Original downloads were unchanged. Controlled derivatives isolate the settings
being tested. Models, installers, G-code and local runtime logs remain ignored.

- [Official Snapmaker CubeLines](https://github.com/Snapmaker/OrcaSlicer/blob/e8f1aa06d6881c87083fcb79c674479dae22b6a7/tests/data/local_z/CubeLines.3mf)
  supplies the 27 mm cube. Its paint is removed and its default assignment uses
  one controlled native gradient.
- [Prusa's multipart wipe-tower fixture](https://github.com/prusa3d/PrusaSlicer/blob/a765244dc9b12d8c2c9927596cf2a393bf67ff04/src/slic3r-shared/test/data/wipe_tower.3mf)
  supplies three boxes. The derivative grounds them and changes their heights
  to 25, 12.5 and 37.5 mm, retaining the 36 triangles and separate native parts.
  This tests independent domains without floating parts.
- The painted parrot in the [pinned U1 collection](https://github.com/SamiSalah221/3mf-to-glb/tree/1c71fdad13573e11c834ca3d07adb8a2a5f91ca4/samples)
  supplies 81,686 triangles on plate 1. Its five existing blends receive full
  subdivision and the custom curve above. Paint, default assignments, relative
  geometry and local settings, including fuzzy skin, survive the next export.
  Plate 2 is outside this acceptance run.

Bambu Studio 2.9.1.70 and standard OrcaSlicer 2.5.3 passed 18 cube/multipart export
slices and two painted-parrot export slices. Snapmaker Orca 2.4.2 passed two
linear object-domain regressions. All 22 accepted export slices exited 0 and
produced G-code. One Bambu attempt timed out after producing G-code; its unchanged
input passed in a fresh directory. The failed attempt remains in the record.

Ten behavior comparisons count moving outer-wall extrusion between Z5 and Z8,
excluding tower and other features. Part classification accounts for the
slicers' different bed translations and rejects cross-part segments.

| Check | Bambu, first ingredient | Orca, first ingredient |
| --- | ---: | ---: |
| Cube, linear | 67.57% | 67.57% |
| Cube, smooth | 73.07% | 73.07% |
| Cube, custom stop at 40% height | 53.82% | 53.82% |
| Smooth, 12.5 mm part | 51.37% | 51.37% |
| Smooth, 25 mm part | 71.86% | 71.86% |
| Smooth, 37.5 mm part | 76.76% | 76.76% |

With per-part mode disabled, all three smooth parts use approximately 76.76%
in that band. Linear and custom curves also pass separate reset checks. These
are extrusion shares, not optical color measurements or physical print results.

Twenty-two independent archive comparisons check the native execution fields,
ingredient references, triangle attributes and geometry. One global XY
translation is allowed; relative coordinates and Z use the unchanged 1e-6 mm
tolerance. The two parrot comparisons each cover all 81,686 plate-1 triangles.

The painted Bambu reference and converted file match feature/tool extrusion
within 0.18883 mm, below the existing 0.25 mm threshold. Orca's fuzzy project
exceeds that threshold at 0.54796 mm; repeating the identical native input also
changes outer-wall extrusion by 0.50200 mm. A controlled pair with the local
fuzzy override disabled matches exactly, with maximum difference 0 mm. The
original fuzzy override remains preserved in the production output and archive
checks. The tolerance was not widened. Exact fuzzy toolpath repeatability is
outside this result.

Orca initially refused the native Bambu reference's newer Application version,
exit -24. Its acceptance reference changes only Application/config version
labels to Orca 2.5. Conversion output already has Orca labels and slices normally.
The runtime profiles are the same X1 Carbon 0.4 mm/0.20 mm Standard/Generic PLA
setup used in [advanced blend acceptance](advanced-cross-format-blends.md).
This does not add a production Orca printer-profile adapter. Snapmaker uses U1
profiles. Bed-exclusion diagnostics remain; no physical prints were performed.

## Snapmaker limit

Snapmaker 2.4.2's
[native row format](https://github.com/Snapmaker/OrcaSlicer/blob/e8f1aa06d6881c87083fcb79c674479dae22b6a7/src/libslic3r/MixedFilament.hpp)
has a linear endpoint pair and no per-volume gradient flag. Its
[planner](https://github.com/Snapmaker/OrcaSlicer/blob/e8f1aa06d6881c87083fcb79c674479dae22b6a7/src/libslic3r/PrintObjectSlice.cpp)
uses that row's object-wide layer domain. Nonlinear and per-part conversions
therefore remain refused. The generator checks 16 such refusals on actual
prepared archives. This change adds no quantization, mesh splitting or gradient
baking. Full three-slicer gradient parity remains unfinished.

## Reproduce and checks

```powershell
node tools/prepare-gradient-cases.mjs CubeLines.3mf wipe_tower.3mf cases selected-profile.json parrot.3mf
python tools/slice-gradient-cases.py cases slices --bambu path/to/bambu-studio.exe --orca path/to/orca-slicer.exe --snapmaker path/to/snapmaker-orca.exe
python tools/verify-gradient-curves.py cases/parts-custom-part-source.3mf cases/parts-custom-part-orca.3mf --kind archive
python tools/verify-gradient-curves.py slices/cube-custom-object-orca/plate_1.gcode slices/cube-linear-object-orca/plate_1.gcode --kind custom
python tools/verify-gradient-curves.py slices/parts-smooth-part-orca/plate_1.gcode slices/parts-smooth-object-orca/plate_1.gcode --kind parts
node --test web/tests/editable-blends.test.mjs
python tools/test-verify-gradient-curves.py
```

Use a fresh slicing directory. The runner verifies case hashes, records failures
and supports `--only filename.3mf` for an isolated retry. The optional parrot
argument also prepares native references and the two no-fuzzy controls. Slice
those references directly with the named runtime, then compare them with
`tools/verify-slice-features.py`. Its comparator now excludes Bambu's `Prime
tower` feature name as well as `Wipe tower`.

Validation passed 371 engine tests, 143 Workbench tests, 14 Python tool tests and
the Workbench build. The full Python suite ran 178 tests, skipped 12 and retained
the same four site-build failures recorded before this change. Generated tracked
fixtures were restored. See the [revision-bound evidence](verification/nonlinear-part-gradients-2026-12-16.json).

Generated tests cover 60 nonconstant curves at 101 positions each, exact stops,
segment bounds, provenance roundtrips and independent copies. Negative controls
detect flattened curves, lost resets and altered native fields. A DOM test
exercises stop editing, rejection and reversal. Bombadil was considered; the
bounded DOM transition test and generated numerical checks cover this change's
selected editor behavior. No browser runtime acceptance was performed.
