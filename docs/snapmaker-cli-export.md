# Snapmaker CLI project export

The companion native fork now exports 3MF projects from the CLI and reloads
them with their geometry, settings and material links intact. Full configuration
serialization no longer needs the reduced-setting workaround used in the
original material tests.

The repair covers static enum-vector lookup tables, GUI dependencies in the
offscreen camera and mesh renderer, and default plate membership for standard
3MF inputs without native plate metadata. The independent reload check caught
the membership loss after the process stopped crashing: the old output kept
36 mesh triangles but declared an empty plate and could not be sliced again.

## Actual-file checks

`tools/check-cli-project-roundtrip.py` uses fresh directories, hashes the input
and runtime, and runs two native exports in sequence. The second export reloads
the first saved project. Each original and both saved projects must also slice.
A successful exit and an archive file alone are insufficient.

The independent archive checker compares world coordinates, filament defaults,
material records and shared references, local overrides, modifier roles, paint
trees and nonlinear curves. The runner also checks height ranges, blending
modes, sublayer bounds, selected process settings, enum-vector names and valid
PNG thumbnails. Original files must remain unchanged.

The controlled [enum-vector project](../tests/fixtures/cli-project-export/README.md)
retains the public three-part wipe-tower geometry and shared material table.
It sets different standard/high-flow nozzle and filament types, cooling modes
and nullable Z-hop overrides across four slots. This catches silent enum-name
loss as well as crashes.

The CLI allowance for native float serialization is 0.00001 mm for relative
coordinates and absolute bed-placement drift. The original converter oracle
still defaults to 0.000001 mm. Explicit negative controls show that the native
allowance accepts 0.000003 mm of synthetic noise and rejects 0.00003 mm of
shape change. Curves, material links, paint and setting comparisons remain exact.

Nine actual projects pass two export/reload rounds each, including the
81,686-triangle parrot. Two projects also pass the combined slice/export path.
The run contains 22 exported archives and 33 standalone source/reload slices;
the four combined exports also retain embedded G-code. All 22 preview images
have nonempty alpha bounds and more than one RGBA color. The maximum measured
coordinate error is 0.0000025 mm. The Python acceptance tools pass 31 cases.

## Reproduce

```powershell
python tools/check-cli-project-roundtrip.py <fork-exe> <fresh-output> tests/fixtures/native-material-overrides/shared-gradient.3mf tests/fixtures/cli-project-export/enum-vectors.3mf
python tools/check-cli-project-roundtrip.py <fork-exe> <another-fresh-output> tests/fixtures/native-material-overrides/shared-gradient.3mf --export-sliced
```

The runner records executable, DLL, input, archive and G-code hashes in
`roundtrips.json`, with a CLI log for every invocation. The
[acceptance receipt](verification/snapmaker-cli-export-2026-12-17.json) records
before/after results and the tested source fingerprints.

The native JSON regression enumerates all default options before saving the
complete configuration. The material integration now saves the full configuration
twice before slicing. These deterministic schema and actual-process checks were
selected instead of adding a fuzzing dependency. Bombadil does not apply to
this CLI workflow. The native/configuration selection passes 72 cases with
24,632 assertions.

The Windows build uses an offscreen OpenGL context. GUI Save As, other operating
systems, physical prints and optical color remain unverified. The complex
parrot retains the previously recorded support-tree and plate-exclusion
diagnostics; successful export and slicing do not qualify its support quality.
Earlier acceptance receipts retain their historical limitations.

The later [GUI Save As acceptance](snapmaker-gui-save-as.md) covers native dialogs,
GUI material import, repeated reopens and independent checks of GUI-produced files.
