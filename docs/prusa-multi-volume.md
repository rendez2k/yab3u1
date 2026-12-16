# Prusa multi-volume conversion

The Workbench browser engine can import printable PrusaSlicer volumes stored as
triangle ranges and export multi-part projects as native Prusa volume ranges.
Each volume retains its filament, name and painted faces. Exported meshes retain
their faces; vertex indices change when volumes are separated or combined.
Component transforms are applied once, and object instances retain their placement.

Prusa exports include the native project version marker. Source plate wipe-tower
coordinates are written in Prusa's separate tower metadata, with the exported bed
index reset to zero. Check tower clearance on the destination printer after
conversion or layout changes. This does not establish that a tower fits a different bed.

Negative volumes and supported local shell, infill and filament modifiers are now
covered by [control-volume conversion](prusa-control-volumes.md). Support enforcers
and blockers are covered by [support-control conversion](support-control-volumes.md).
Unsupported overrides produce an explicit error. Gaps,
overlaps, fractional indices and ranges outside the mesh are rejected. The legacy
Python converter still refuses multi-volume Prusa imports; this change is in the
browser engine used by the production Workbench.

## Real-file acceptance, December 16, 2026

Four public source archives supplied six plates. Each plate was converted to
Snapmaker, native Bambu, Orca and Prusa, for 24 exports. An independent ElementTree
reader and the existing independent paint decoder checked every triangle's world
coordinates, resolved filament, paint subdivisions, seam paint and support paint.
All 24 comparisons passed. The largest coordinate difference was below
0.000000008 mm on these inputs.
A deliberately changed filament assignment failed at triangle zero.

- Prusa's three-color `wipe_tower.3mf`: 36 triangles, one object, three volumes.
  [Pinned source](https://github.com/prusa3d/PrusaSlicer/blob/a765244dc9b12d8c2c9927596cf2a393bf67ff04/src/slic3r-shared/test/data/wipe_tower.3mf).
- Creality Print 7 multicolor flower: 15,892 triangles, two objects with 16 total volumes.
  [Source fixture](https://github.com/retarget3mf/retarget3mf/blob/main/packages/core/test/fixtures/creality/creality-print-7-multicolor.3mf).
- Kuwait: two painted plates with 13,408 and 147,672 triangles, four filaments.
- Turkey: two plates with 47,648 and 181,912 triangles, two filaments and inherited part assignments.
  [Pinned samples and MIT provenance](https://github.com/SamiSalah221/3mf-to-glb/tree/1c71fdad13573e11c834ca3d07adb8a2a5f91ca4/samples).

PrusaSlicer 2.9.7 sliced the first plate of each source to G-code with distinct
tools: three, four, four and two respectively. The source Prusa multi-material
profile was loaded with its wipe tower enabled. Support and bed-fit warnings
still require review. No physical print was performed.

Real slicer checks exposed two failures that archive roundtrips missed. Without
the native version marker, Prusa loaded merged volumes with incorrect dimensions.
Without tower metadata, its G-code export crashed under the tested wipe-tower
profile. The corrected exports loaded and sliced successfully.

## Reproduce

Download the original archives separately. They are not included in this repository.
The output manifest records the SHA-256 of every input and output.

```powershell
node tools/check-multivolume.mjs analysis-previews/volume-check path/to/project.3mf
python tools/verify-volume-colours.py path/to/project.3mf analysis-previews/volume-check/project-plate1-prusa.3mf --plate 1
node --test web/tests/prusa-volumes.test.mjs
npm test --prefix experiments/workbench
npm run build --prefix experiments/workbench
```

The verifier reads the archives independently of the JavaScript project reader.
Run it on each output listed in the manifest, using the original source plate.
It uses a coordinate tolerance of 0.000001 mm and checks exact paint topology and
resolved filament assignments. It supports the native dialect outputs made by
the acceptance command, rather than generic material-extension color models.

The focused tests cover valid and invalid partitions, reordered volumes,
component rotation and translation, repeated instances, source immutability,
native Bambu assignments, paint and source tower placement. Deterministic cases
at the parser/export boundary and independent real-file comparisons were chosen
for this change. Bombadil was considered; no interactive state exploration or
new browser-fuzzing dependency was needed for these geometry rules.

The full Python suite retains four pre-existing site-build test failures involving
its asset inventory and extension ZIP. Keep those separate from conversion checks.
