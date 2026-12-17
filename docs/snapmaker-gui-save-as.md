# Snapmaker GUI Save As

The native fork now imports shared material tables into its GUI model before
background slicing uses the copied parts. Previously, opening the shared-material
fixture terminated in `flatten_material_overrides`: part IDs survived import,
but the GUI had omitted their material records.

The repair copies each source table once, retains unused records and shared
bindings, and remaps collisions without replacing existing materials. Starting
a new project clears the old table. A focused native regression checks these
ownership rules, independent copies and subsequent gradient preparation.

## Actual-file results

Windows Computer Use drove the native Open and Save As dialogs. Each project
was saved to a new file, reopened, saved again and reopened again. The first
shared-material reload also used a fresh application process. Original input
files remain unchanged.

| Project | GUI saves | GUI reopens | Source/reload slices |
| --- | ---: | ---: | ---: |
| Shared materials | 2 | 2 | 3 |
| Enum profiles | 2 | 2 | 3 |
| Height ranges and modifier | 2 | 2 | 3 |
| Painted zones | 2 | 2 | 3 |
| Fuzzy-painted parts | 2 | 2 | 3 |
| Production-session parrot | 2 | 2 | 3 |

All 12 accepted archives retain their material records and bindings, geometry,
local settings, modifier roles, paint, nonlinear curves, independent part flags
and height ranges. Selected process, fuzzy and enum settings survive. The
maximum coordinate error is 0.0000025 mm, within the explicit native allowance
of 0.00001 mm. Absolute bed placement is checked separately. All 36 saved plate
thumbnails decode and contain more than one RGBA color.

The 18 G-code files also pass independent behavior checks. Unequal-height parts
retain their distinct gradient shares. Opposite painted faces retain their
physical tool. Fuzzy parts retain extra subdivisions and outward displacement.
The 81,686-triangle parrot retains five gradients and all four physical tools;
its maximum outer-wall tool-share difference is 0.013 percentage points.

After the first GUI load, every project-setting value is identical between the
first and second saved generations. The
[acceptance receipt](verification/snapmaker-gui-save-as-2026-12-17.json) records
runtime/source hashes, input and saved-file hashes, GUI actions, G-code hashes,
profile changes, thumbnails, measurements and failures encountered before repair.
The native reference includes a
[screenshot of the second-generation parrot reopened in the GUI](https://github.com/cdracars/snapmaker-orca/blob/eee1b2e37bcf4fdabc832e07569e483032cd4dc7/doc/developer-reference/GuiProjectSave.md).
Its public model provenance remains in the
[earlier actual-file guide](nonlinear-part-gradients.md#actual-files-and-execution).

## Preset declarations

Native GUI loading honors `different_settings_to_system`. Undeclared base values
can follow installed preset updates. The old painted test generator set fuzzy
thickness to 0.3 mm and point distance to 0.6 mm without declaring those overrides.
The first GUI save therefore contained the installed defaults, 0.2 and 0.3 mm.
The independent checker rejected it. The generator now declares all three fuzzy
settings. Its regression failed on all 11 generated cases before the repair and
passes afterward.

The separate [GUI fixtures](../tests/fixtures/gui-project-save/README.md) retain
the original geometry, paint, materials and setting values. They correct only
the override declarations. The enum derivative likewise declares its controlled
nozzle and filament enum values in their proper preset scopes. Tests compare all
other archive members and every setting value with the originals. Existing
fixtures and historical CLI receipts are unchanged.

The GUI also writes additional decimal digits in recipe strings. The checker
compares parsed ingredients, curve anchors, tangents, ranges and part flags;
it does not require the raw numeric text to remain identical. Other selected
setting comparisons remain exact. Material-table and process-setting negative
controls fail as expected.

## Reproduce

Use the native fork's GUI to save both generations into separate files, then run:

```powershell
python -B tools/check-gui-saved-project.py <fork-exe> <fresh-check-output> <input.3mf> <gui-saved-1.3mf> <gui-saved-2.3mf>
```

This checker validates GUI-produced files and slices them. It never invokes the
CLI exporter. For the six-case directory arrangement recorded in the receipt:

```powershell
python -B tools/check-gui-saved-toolpaths.py <gui-acceptance-directory>
```

The final Windows build returns zero. The focused native/configuration selection
passes 39 cases with 15,710 assertions, including 14 assertions in the new material
import case. Related Python checks pass 23 cases across eight tool test files.
Deterministic ownership, collision and actual-file checks target this defect;
no fuzzing dependency was added. Bombadil targets browser workflows, so this
wxWidgets desktop journey used Windows Computer Use. YAB production JavaScript
is unchanged; its earlier engine and Workbench totals were not rerun here.

## Remaining limits

One process stalled after its first save in the AMD OpenGL driver's `SwapBuffers`
path. That file passed the archive checks and reopened in a fresh process. The
subsequent matrix completed without another stall. The material import repair
does not claim to fix this graphics-driver stall.

The GUI can update undeclared base-preset values on initial import. This result
qualifies the retained project features and declared overrides, rather than
freezing every installed base-preset value. The receipt lists the changed keys.
No other-OS, physical-print or optical-color acceptance is claimed. The parrot's
pre-existing support-tree and plate-exclusion diagnostics remain; its support
quality is unqualified.
