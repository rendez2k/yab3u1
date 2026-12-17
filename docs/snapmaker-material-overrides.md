# Snapmaker material override serialization

The native-gradient fork now saves shared `ModelMaterial` records and part
references in 3MF. Reload retains their typed configuration, attributes,
unused records and shared identities. Local part settings remain separate.
Importing into a model with an occupied material ID creates a suffixed ID and
remaps the imported references without changing the existing material.

YAB preserves these records through conversion and worker downloads when the
Snapmaker Orca Native Gradients fork is selected. Filament references follow
the conversion mapping, including unused records and original local settings.
Zero retains inheritance. Stock Snapmaker, Bambu, Orca and Prusa output refuse
these shared records because those writers cannot preserve this extension.
This does not add cross-format material-table compatibility.

## Format

`Metadata/model_settings.config` contains an optional table before its objects:

```xml
<materials version="1">
  <material id="shared">
    <metadata type="attribute" key="name" value="Shared cyan"/>
    <metadata type="config" key="extruder" value="5"/>
    <metadata type="config" key="wall_loops" value="4"/>
  </material>
</materials>
```

A part binds to it with `<part id="1" material_id="shared" ...>`. Configuration
values use native option serialization. Attributes are strings. IDs and values
escape XML entities and preserve tabs and line breaks with character references.
The native reader rejects unknown option keys, invalid typed values, duplicate
identities or keys, unsupported table versions and undefined references.

## Verification

The [eight committed projects](../tests/fixtures/native-material-overrides/README.md)
retain the public three-part wipe-tower geometry and contain actual serialized
material tables. All eight slice in the rebuilt Windows fork. Independent
moving-extrusion measurements establish these effects:

- Each unequal-height part retains its own nonlinear gradient domain.
- Four walls produce about four times the wall extrusion of one wall.
- 80% infill produces more than four times the sparse extrusion of 15% infill.
- A material's physical filament override selects the third physical tool.
- A material feature selector matches an equivalent local selector in both
  outer-wall and sparse-infill extrusion.

The feature control compares equivalent settings. It does not establish that
whole-domain mixed-filament mode isolates infill from a wall-only assignment.
The original fixture assumption of physical infill failed that check and was
replaced with the explicit local-setting control.

Two production-session downloads preserve materials, local settings, geometry
and gradient definitions under the independent archive checker. Both slice.
A discovered ordinary-part selector loss was fixed in the shared reader; the
archive checker rejected that loss before the fix.

Native tests save and reload twice through `store_bbs_3mf` and `load_bbs_3mf`,
then slice the restored model. They cover shared and unused materials, escaped
text, whitespace, precedence, invalid archives and occupied IDs. The retained
native saves also pass an independent archive comparison. The exporter test
uses the committed project's serializable setting subset and full defaults for
slicing. It does not exercise the GUI Save As flow.

The CLI `--export-3mf` path crashes on the unchanged control project in both the
previous and new builds. This existing export-path problem remains unresolved;
these results do not qualify CLI full-project export. Initial headless attempts
with the entire default configuration also crashed in the existing JSON writer
before the test was narrowed to the actual fixture's setting subset.

YAB passes 386 engine cases, 143 Workbench cases and its build. The Python
acceptance tools pass 27 cases.

The [receipt](verification/snapmaker-material-overrides-2026-12-17.json) records
input, runtime, source and G-code hashes, measured results and test totals.
No physical-print, optical-color or browser-UI acceptance is claimed.

## Reproduce

```powershell
python tools/prepare-material-override-cases.py tests/fixtures/native-gradient-modifiers/parts-reference.3mf <fresh-cases>
python tools/slice-gradient-cases.py <fresh-cases> <fresh-output> --bambu <fork-exe> --orca <fork-exe> --snapmaker <fork-exe>
python tools/verify-material-overrides.py <fresh-output>
node --test web/tests/material-overrides.test.mjs
```

For retained native save artifacts, set `SNAPMAKER_MATERIAL_TEST_OUTPUT` to a
fresh directory before running the native tests. Generated XML value pairs
exercise 49 combinations; malformed input and archive-loss controls cover
parser failures. Focused native and Node integration tests cover the runtime
boundaries. A new fuzzing dependency was unnecessary for this bounded format.
Bombadil does not apply to these C++, CLI and Node-worker checks.
