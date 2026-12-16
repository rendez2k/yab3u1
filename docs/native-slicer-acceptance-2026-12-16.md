# Bambu and Snapmaker runtime acceptance

The Workbench conversion engine's cutouts, shell/infill modifiers, support blockers
and support enforcers were exercised in both Bambu Studio and Snapmaker Orca.
All eight control-loss checks passed. A multicolor, multipart source also sliced
with three model tools in each application. This closes the runtime coverage gap
left in the initial [support-control acceptance](support-control-volumes.md).

This checks engine exports consumed by real slicer CLIs. It does not automate the
browser UI, run the paid Translator application or establish physical print quality.
The native cases were generated from engine commit `b8d06e1`. Subsequent fixes to
local anchor aliases, Prusa pattern validation and reflected-component refusal
have focused regression coverage. They do not change the tested native case data.

## Environment and inputs

| Runtime | Printer/process used | Result |
| --- | --- | --- |
| Installed Bambu Studio 2.9.1.70 | X1 Carbon, 0.4 mm nozzle, 0.20 mm Standard, Generic PLA | 9 successful slices |
| Official Snapmaker Orca 2.4.2 | U1, 0.4 mm nozzle, 0.20 mm Standard, PLA | 9 successful slices |

Versions were read from generated G-code headers. The Snapmaker installer came
from the [official 2.4.2 release](https://github.com/Snapmaker/OrcaSlicer/releases/tag/v2.4.2).
Its SHA-256 matched the release asset digest. It was extracted into the ignored
acceptance directory, without running the installer. Existing app installations
and the live Orca API were not used to select or save presets.

The inputs are the IG-88 project with both support controls, its documented
automatic-support variant, the saved Bambu cube with a cutout and shell/infill
modifier, and Prusa's multipart wipe-tower project. Input provenance and hashes
are in [support-control volumes](support-control-volumes.md),
[Prusa control volumes](prusa-control-volumes.md) and
[Prusa multi-volume conversion](prusa-multi-volume.md).

Bambu export used `BambuProfiles` with its installed official profile directory
and `bambuSetup` passed to `convertProject`. Snapmaker used the U1 export path.
The controlled cases set explicit object support decisions: enabled, normal/manual
and snug for enforcers; enabled, normal/automatic and snug for blockers; disabled
for the cube. This isolates volume behavior from optional source-process carryover.

## Observed effects

Values are positive moving XY filament extrusion in millimeters. Support values
include interface/transition features. Other rows exclude support, flush, tower,
undefined and custom features. Compare each enabled/disabled pair within one
runtime; the two runtimes have different destination presets and toolpaths.

| Case | Bambu enabled | Bambu disabled | Snapmaker enabled | Snapmaker disabled |
| --- | ---: | ---: | ---: | ---: |
| Enforcer, support extrusion | 99.93425 | 64.72151 | 112.03407 | 70.60990 |
| Blocker, support extrusion | 2,603.68854 | 3,591.70399 | 4,564.11424 | 6,458.31741 |
| Cutout, model extrusion | 4,011.08378 | 4,404.98652 | 4,019.03500 | 4,417.50723 |
| Shell/infill modifier, model extrusion | 4,011.08378 | 4,305.74981 | 4,019.03500 | 4,306.32694 |

Disabled helpers become empty parameter modifiers, not extra printable solids.
The settings-modifier negative control removes its local overrides while retaining
the same mesh. Thus the tests can detect a lost role or ignored local settings.
Every pair changed by more than the existing 0.25 mm comparator tolerance in the
expected direction. Exit status alone was not treated as success.

The multipart source defines five filament slots and uses three. Both slicers
emitted model paths on tools 0, 1 and 2, matching source filaments 1, 2 and 3.
The tower was placed at X=50, Y=180 for this test. This does not test physical
AMS/toolhead mappings or every supported palette size.

Eight independent archive comparisons checked geometry, roles, resolved filament,
paint and local overrides. Snapmaker retained world coordinates exactly. Selecting
the Bambu printer recentered the plate: one shared XY offset was verified across
all model and helper triangles, with no Z change. The largest residual error was
below 0.000000022 mm, within the unchanged 0.000001 mm tolerance.

The independent verifier now has an explicit `--allow-xy-translation` option.
Default checks remain strict. New tests prove that this option still rejects a
helper moving relative to the model or a plate changing height.

## Reproduce

Use the existing source-download and controlled-case instructions in
[support-control volumes](support-control-volumes.md). Export manual, automatic
and cube cases to each native target, using the printer/process choices above.
For Bambu's local official profiles, the same profile resolver used by the browser
can read installed files during this acceptance check:

```javascript
const profiles = new BambuProfiles(async path =>
  JSON.parse(readFileSync(join(profileDirectory, path), 'utf8')));
const setup = await profiles.setup('Bambu Lab X1 Carbon 0.4 nozzle', ['PLA']);
const built = convertProject(project, 1, null, {
  target: 'bambu', nativeProject: true, bambuSetup: setup,
  carrySettings: false, preserveSourceSettings: false,
});
```

For each role negative control, change only the corresponding native part subtype
to `modifier_part`, remove its print overrides, and set its helper extruder to 0.
Keep mesh geometry, transforms and the rest of the preset constant. For the
settings modifier, keep its modifier role and remove only the local print overrides.

```powershell
bambu-studio.exe --slice 1 --outputdir output project.3mf
snapmaker-orca.exe --slice 1 --outputdir output project.3mf
python tools/verify-volume-colours.py source.3mf bambu.3mf --allow-xy-translation
python tools/verify-volume-colours.py source.3mf snapmaker.3mf
python tools/test-verify-volume-colours.py
```

Summarize the G-code with `tools/verify-slice-features.py`'s `summarize` function.
The controlled role pairs are expected to differ, rather than pass its equality
comparison. Full precision, binary hashes, project/G-code hashes and measured
results are retained in [the acceptance record](verification/native-slicers-2026-12-16.json).
Source binaries and G-code are not committed.

Both native CLIs rejected `--threads`; the passing commands above omit it.
Snapmaker logged `calc_exclude_triangles:Unable to create exclude triangles` on
the tested projects. Each exited 0 with complete G-code, but this test does not
establish bed-exclusion handling or print readiness. These diagnostics are retained
with the local evidence. No physical prints were performed.

## Regression checks

The final changes pass 351 engine test-runner entries, 142 Workbench tests and
six Python tool tests. The Workbench build passes. The argument-based
`real_file.test.mjs` harness is excluded from the engine test glob. The full
Python suite ran 178 tests with 12 skipped and retained its four pre-existing
site-build failures for the published-file inventory and missing extension ZIP.

Property-based testing and fuzzing were considered. The new tests directly cover
reflection parity, destination enum boundaries, anchor aliases and allowed plate
translation versus relative helper movement. Bombadil does not apply to these
CLI and archive checks; no browser journey changed.
