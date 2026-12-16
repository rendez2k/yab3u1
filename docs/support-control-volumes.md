# Support blockers and enforcers

The Workbench browser engine retains support-control geometry and roles when
converting between Prusa, Orca, Bambu and Snapmaker native projects.

| Prusa volume type | Native part subtype |
| --- | --- |
| `SupportBlocker` | `support_blocker` |
| `SupportEnforcer` | `support_enforcer` |

Support controls stay out of printable mesh previews, model bounds and filament
usage. Their paint and filament annotations cannot demand an extra reel. Bambu
exports with controls use native project metadata, since a standard color model
cannot represent these roles. Copies and component transforms retain the controls.

`readProject` callers must opt in with `allowSupportControls: true`. The Workbench
worker does this and reports that the controls are hidden. Unknown support roles
and unreviewed control-local settings fail explicitly. Source-unit descriptors
are accepted as provenance rather than print overrides. Geometry edits that
cannot preserve control roles remain blocked. The legacy Python converter is
unchanged.

Workbench blocks edits to Prusa projects containing multiple volume ranges or
hidden volumes until the project is converted to Orca. This applies even when
editing a different object: native edit metadata cannot retain untouched inline
Prusa ranges. The conversion also retains feature-filament selectors on printable
parts and includes them in palette planning. These guards address review findings
on the prerequisite control-volume work.

A retained enforcer does not guarantee support generation under every destination
process. Check support enablement, automatic/manual mode, painting and style after
conversion. Optional global print-setting carryover and the destination process
still determine those decisions. The acceptance checks use an automatic-support
case to separate the blocker effect from manually enforced supports.

## Saved-project acceptance, December 16, 2026

Three public saved projects supplied 12 native exports. The independent Python
reader checked world coordinates, resolved filament, support/seam paint, local
overrides and control roles on every triangle. All 12 comparisons passed with zero
coordinate difference. The original files are downloaded separately and are not
committed to this repository.

| Saved project | Printable triangles | Controls | Source |
| --- | ---: | --- | --- |
| `SupportBlockerFail.3mf` | 27,936 | Blocker | [OrcaSlicer issue #1819](https://github.com/OrcaSlicer/OrcaSlicer/issues/1819) |
| `good-generic-as-supportenforcer.3mf` | 3,968 | Enforcer | [PrusaSlicer issue #1362](https://github.com/prusa3d/PrusaSlicer/issues/1362) |
| `IG-88-Middle.3mf` | 12,596 | Blocker, enforcer, painted supports | [PrusaSlicer issue #6240](https://github.com/prusa3d/PrusaSlicer/issues/6240) |

Input SHA-256 values, in table order:

```text
809e01b92a5aee45768d33fd09d102ad578253be1a2ad18b8cf2f75f4fa4b4c9
651c2fdba21ff121ad32d9ad6a254afbe0b117d7d78abfaca3ccd6dc577d2ec3
769491001aa459e9478480d936750cd9bb7ecf62fb0a55a46c0164a73e0c55e3
```

The 2018 Prusa file exposed `transform =` attribute spacing that the reader had
missed. Build-item parsing now accepts that spacing. Transform serialization also
retains parsed precision, including small rotation terms and long translations.

## Actual support generation

PrusaSlicer 2.9.7 sliced the IG-88 source and its Prusa conversion with the same
source process. A second case isolates the blocker using the same real printable
mesh. It enables automatic supports, clears support painting, changes the enforcer
to an empty parameter modifier and moves the original blocker by 90 mm along the
object's Y axis. These changes are test setup, not changes made by the converter.

The conversion used `--no-source-settings` to isolate geometry and roles from
optional global setting translation. Both sides received the same extracted Prusa
INI file. Each final slice used `--threads 1` and matched explicit presets.
Exploratory comparisons differed slightly; the final recipe below has identical
totals for every tool/feature combination, including all model features. This
does not establish equivalence under arbitrary destination defaults. The existing
0.25 mm absolute comparison tolerance was not increased.

| Prusa check | Support filament, mm | Support interface filament, mm |
| --- | ---: | ---: |
| Original manual-support project | 951.03567 | 21.90275 |
| Converted manual-support project | 951.03567 | 21.90275 |
| Original with enforcer disabled | 534.71648 | 15.20681 |
| Automatic-support source case | 8,087.31185 | 254.58663 |
| Converted automatic-support case | 8,087.31185 | 254.58663 |
| Automatic case with blocker disabled | 14,326.58824 | 530.12396 |

Disabled controls become empty modifiers, so these checks do not add printed
solids. The sliced-extrusion checker detects both deliberate losses. These are
positive moving XY extrusion totals, excluding custom code, towers, skirts,
brims and stationary retraction recovery. They do not prove identical spatial
toolpaths or physical print quality.

OrcaSlicer 2.5.3 also sliced the converted automatic-support case. With an explicit
object-level `enable_support=1`, `support_type=normal(auto)` and `support_style=snug`,
the blocker retained 2,422.39799 mm of support extrusion and 120.69398 mm of interface.
Disabling it raised those totals to 3,253.12799 mm and 313.98997 mm. Both runs used
the same printer/process from the saved Orca project. Updating its project JSON
alone did not activate supports in the tested import, so this check uses the
explicit object settings that the slicer actually applied.

In a separate Orca manual-support check, the converted enforcer produced
77.83797 mm of support extrusion and 32.24265 mm of interface. Disabling the enforcer
reduced those totals to 50.61944 mm and 20.21130 mm. This check retained the source's
support painting and used explicit `normal(manual)` object settings with the same
printer/process on both sides.

The untouched Orca sample also loaded and sliced before and after conversion with
matching support totals. Disabling its blocker did not change those totals, so it
is archive/import coverage rather than a positive blocker-effect check. Other
model-feature totals differed under optional print-setting translation. Bambu and
Snapmaker outputs have archive checks, not an independent runtime support check.
No physical prints were performed.

## Reproduce

Download the three attachments from their linked issues and extract the `.3mf`
files. Ignore macOS `__MACOSX/` resource forks and `._` files when extracting.
Each export manifest records input/output hashes.

```powershell
node tools/check-multivolume.mjs analysis-previews/support-check path/to/project.3mf --controls
python tools/verify-volume-colours.py source.3mf converted.3mf --plate 1
python tools/prepare-support-case.py IG-88-Middle.3mf automatic.3mf --blocker-offset-y 90
python tools/prepare-support-case.py IG-88-Middle.3mf automatic-disabled.3mf --blocker-offset-y 90 --disable-blocker
node tools/check-multivolume.mjs analysis-previews/automatic automatic.3mf --controls --targets=prusa,orca --no-source-settings
```

Extract `Metadata/Slic3r_PE.config` from the source into an INI file. Remove the
leading semicolon on assignment lines, using horizontal whitespace rather than
`\s` so an empty value cannot consume the next line. Preserve empty values and
deduplicate legacy keys. Leave post-processing scripts disabled for validation.
The automatic case needs `support_material=1` and `support_material_auto=1`.
Use identical presets, including their migration defaults, on both sides.

```powershell
prusa-slicer-console.exe --threads 1 --load profile.ini --no-binary-gcode --export-gcode --output original.gcode source.3mf
prusa-slicer-console.exe --threads 1 --load profile.ini --no-binary-gcode --export-gcode --output converted.gcode converted.3mf
python tools/verify-slice-features.py original.gcode converted.gcode
node --test web/tests/support-controls.test.mjs
python tools/test-prepare-support-case.py
```

For the enforcer negative control, replace only its `SupportEnforcer` metadata
with `ParameterModifier` in a source copy. For the Orca blocker check, add the
object support settings above to the converted archive and use the same embedded
printer/process config for the enabled and disabled cases. Slice with
`orca-slicer.exe --slice 1 --outputdir output project.3mf`.

The focused tests cover both roles, all four targets, API opt-in, hidden geometry,
palette pruning, invalid helper paint, manual support-mode transfer, transforms,
copies, immutable source entries, unknown roles, local overrides and edit guards.
The preparation tool is checked for unchanged printable vertices, CRLF settings,
source preservation and refusal to move shared vertices. Property-based testing
and fuzzing were considered. The finite role/target matrix and transform/copy
cases provide direct boundary coverage; Bombadil would not verify downstream
slicer support generation.

The [Bambu/Snapmaker follow-up](native-slicer-acceptance-2026-12-16.md) adds actual
runtime checks for both support roles, cutouts, modifiers and multicolor parts.
Its [parity assessment](translator-parity-2026-12-16.md) records remaining gaps.

Initial validation had 348 passing browser-engine test-runner entries and 142 Workbench
tests, plus two preparation-tool tests. The Workbench build passes. The manual
`real_file.test.mjs` command requires a path and is excluded from the test glob.
Python still has four pre-existing site-build failures, with 178 tests run and
12 skipped.
