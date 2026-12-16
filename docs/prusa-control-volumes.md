# Negative volumes and modifiers

The Workbench browser engine imports and exports Prusa `NegativeVolume` and
`ParameterModifier` triangle ranges alongside printable `ModelPart` ranges.
Native Orca, Bambu and Snapmaker projects retain their corresponding part roles.
Cutters and modifiers stay out of printable geometry counts and the mesh preview.
The original project entries remain unchanged.

Local overrides survive even when optional global print-setting carryover is off.
Supported overrides cover wall counts, top and bottom shell counts, infill density,
named infill patterns, infill anchors and overlap. Prusa names are translated to
the corresponding native names. Absolute Prusa overlap lengths remain absolute
on Prusa export; other targets reject them because conversion requires line width.
Separate skin and skeleton densities must equal sparse density for Prusa export.

Per-feature filament selectors are supported between Prusa and OrcaSlicer 2.5.
Prusa's perimeter selector becomes both inner and outer wall selectors. Its solid
infill selector becomes internal solid, top and bottom selectors. Slot changes
remap these IDs, including filament 1. Inherited selectors remain zero. Prusa
export rejects different selectors that its single option cannot represent.
Bambu and Snapmaker export reject nonzero per-feature selectors pending verification
of their supported versions. Whole-region filament modifiers retain existing support.

Support enforcers and blockers are covered by
[support-control conversion](support-control-volumes.md). Unreviewed modifier
settings still fail explicitly. Feature-specific colors require a slice check; the mesh preview
does not show individual toolpaths. Pattern availability and global process
translation still depend on the destination slicer. Prusa fuzzy-skin triangle
attributes retain their namespace and bytes; this does not establish equivalent
fuzzy-skin behavior in other slicers. The legacy Python converter is unchanged.

## Real-file acceptance, December 16, 2026

Three saved public projects supplied eight native exports. An independent Python
XML reader compared every triangle's world coordinates, paint, resolved filament,
control role and local overrides. All eight comparisons passed with zero
coordinate difference on these inputs. Input archives are downloaded separately
and are not redistributed in this repository.

| Source | Controls | Exports |
| --- | --- | --- |
| Prusa `fdm_roundtrip1.3mf` | One cutout, two modifiers, five filaments | Prusa, Orca |
| Prusa `fdm_roundtrip2.3mf` | One cutout, two modifiers, five filaments | Prusa, Orca |
| Bambu `Test_cube_with_modifiers.3mf` | One cutout, one shell/infill modifier | Prusa, Orca, Bambu, Snapmaker |

The Prusa projects are official regression archives at
[PrusaSlicer commit a765244](https://github.com/prusa3d/PrusaSlicer/tree/a765244dc9b12d8c2c9927596cf2a393bf67ff04/src/slic3r-shared/test/data).
Their SHA-256 values are:

```text
fdm_roundtrip1.3mf b5d27c590f33c662a1b36f440669c347835bcab2a66eb9f8056072a66aadfbb3
fdm_roundtrip2.3mf c3c51baf4bad5fe7b122e608909e5025b6d9ed664237fcffd21ba1b3b4d3dbf7
```

The Bambu project is the original attachment on
[BambuStudio issue #6976](https://github.com/bambulab/BambuStudio/issues/6976).
Its SHA-256 is
`764f3aec0f76f1dee44c0dfddf235cbce242aa462c61a8492dff0b6613ec47ad`.
The body has a gyroid override. The modifier sets grid infill and zero wall,
top-shell and bottom-shell counts.

PrusaSlicer 2.9.7 sliced the original first Prusa project and its converted Prusa
export with the same source MMU preset. Positive model extrusion grouped by tool
and feature differed by at most 0.07727 mm of filament. Infill totals matched.
Three deliberate changes to the converted archive proved that this check detects
lost controls:

- Replacing the negative role with an empty modifier added 602.44818 mm of model extrusion.
- Removing `perimeter_extruder` eliminated filament 2's wall extrusion.
- Removing `top_solid_layers=9` reduced solid infill by 38.49968 mm and total model
  extrusion by 42.54313 mm.

OrcaSlicer 2.5.3 sliced the original Bambu project and the converted Orca project
with identical positive extrusion totals for every model feature. To hold the
printer and process constant, the comparison archive used the original source's
`Metadata/project_settings.config`; geometry and volume metadata came from the
converter. This isolates control preservation from destination preset differences.
The converted Bambu-to-Prusa and Snapmaker exports also sliced successfully.

A separate Orca slice of the first Prusa conversion verified filament 2 only on
inner and outer walls. Removing those two modifier selectors eliminated filament 2.
This used a five-filament version of the Bambu source preset, with the tower off
and a matching 5-by-5 flush matrix. It tests feature selectors, not printer readiness
or equivalence to the Prusa process. The source Bambu preset produces an existing
`ensure_vertical_shell_thickness` enum warning on Orca; it uses `ensure_all`.
No physical prints were performed.

## Reproduce

```powershell
node tools/check-multivolume.mjs analysis-previews/controls path/to/fdm_roundtrip1.3mf path/to/fdm_roundtrip2.3mf --controls --targets=prusa,orca
node tools/check-multivolume.mjs analysis-previews/bambu-controls path/to/Test_cube_with_modifiers.3mf --controls
python tools/verify-volume-colours.py source.3mf converted.3mf --plate 1
python tools/verify-slice-features.py original.gcode converted.gcode
node --test web/tests/prusa-controls.test.mjs web/tests/negative-volume.test.mjs web/tests/modifier-volume.test.mjs
```

The manifest records input and output hashes. Run the archive verifier on every
export. For sliced comparisons, use identical printer and process settings and
export text G-code. The G-code verifier excludes custom code, towers, skirts,
brims and stationary extrusion, and compares positive XY extrusion by tool and
feature with an absolute 0.25 mm tolerance. It does not prove spatial toolpath
identity or physical print quality.

For Prusa CLI checks, extract the source `Slic3r_PE.config` into an INI file and
remove the leading semicolon only on configuration assignment lines. Commented
INI files otherwise leave slicer defaults active. Export text with
`--load profile.ini --no-binary-gcode --export-gcode --output result.gcode project.3mf`.
For Orca use `--slice 1 --outputdir output project.3mf`.
Do not use Orca's `--load-settings` for an embedded project-config JSON; the tested
version rejects that format.

Focused tests cover role preservation, local overrides with global carryover off,
filament remapping, inherited selectors, cutter paint, unsupported roles/settings,
overlap units, incompatible selector groups and retained XML namespaces.
Existing geometry tests cover transforms, copies and range partitions.
Deterministic boundary tests and independent saved-file/slicer checks were selected.
Property-based testing and fuzzing were considered; the finite setting mappings
have explicit cases, and Bombadil would not verify downstream slicer semantics.

The browser engine has 330 passing test-runner entries, excluding the manual
`real_file.test.mjs` command that requires a file argument. Workbench has 142
passing tests and builds successfully. The full Python suite has the same four
pre-existing site-build failures concerning its stale asset inventory and missing
extension ZIP, with 178 tests run and 12 skipped.
