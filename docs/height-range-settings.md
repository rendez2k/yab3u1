# Cross-format height-range settings

Converting between Prusa and the Bambu family previously retained a height
band's bounds, layer height and filament while omitting its wall and infill
overrides. The converter now translates reviewed shell counts, infill density,
patterns, anchors and overlap through the existing volume-setting translator.

Known incompatible values fail explicitly. Examples include Prusa output with
crosshatch infill, unequal skin/skeleton density and absolute Prusa overlap
converted without a line-width conversion. Unknown cross-family settings remain
reported omissions. Same-family pass-through behavior is unchanged. This does
not establish arbitrary-setting parity or feature-filament selector support in
height ranges.

## Actual-file acceptance

The committed [cube fixture](../tests/fixtures/height-range-settings/README.md)
retains the existing Bambu cutout and mesh modifier. A controlled 2..8 mm height
band requests six walls and 65% grid infill. It converts to Prusa and then back
to Bambu, Orca and stock Snapmaker. All four retain the exact expected range
options. Independent archive checks retain all 36 triangles, paint, filament
assignment, control roles and local overrides. Bambu applies one recorded XY
offset; its maximum residual error is below 0.000000022 mm, within the unchanged
0.000001 mm allowance. The other three preserve coordinates exactly.

Each target was sliced with both overrides, without only its wall override and
without only its density override. All 12 slices completed. Measurements count
moving inner-wall and sparse-infill extrusion strictly between Z=3 and Z=7 mm.

| Runtime | Wall extrusion with / without wall override, mm | Infill extrusion with / without density override, mm |
| --- | ---: | ---: |
| PrusaSlicer 2.9.7 | 253.86212 / 121.65892 | 649.54502 / 233.13860 |
| Bambu Studio 2.9.1.70 | 234.77312 / 60.12721 | 581.01164 / 150.65993 |
| OrcaSlicer 2.5.3 | 227.27649 / 59.92350 | 574.69262 / 152.07505 |
| Snapmaker Orca 2.4.2 | 247.12859 / 63.29185 | 609.03280 / 158.58540 |

Every isolated loss changes its measured feature by more than 0.25 mm of
filament. Substituting each loss control for the accepted result also makes the
toolpath oracle fail, eight deliberate failures in total. Four focused Python
tests verify both detectors and exclusion of changes outside the height band.

The Orca comparison uses a complete Bambu printer/process profile base, as in
earlier acceptance. It does not qualify a generic Orca printer-profile adapter.
These are CLI and archive checks. No new browser, native GUI, physical-print or
optical-color acceptance is claimed. The AMD GUI stall remains recorded in the
[companion investigation](https://github.com/cdracars/snapmaker-orca/blob/23e471e5c331155f369ca9021526ccb08d9d6cba/doc/developer-reference/AmdOpenGLStall.md).

## Reproduce

```powershell
node tools/prepare-height-range-cases.mjs tests/fixtures/height-range-settings/cube-with-band.3mf <fresh-output> <Bambu-resources-profiles-directory>
python -B tools/check-height-range-toolpaths.py <output> <engines.json>
python -B tools/check-height-range-toolpaths.py <output> --verify-only
python -B tools/test-height-range-toolpaths.py
node --test web/tests/layer-features.test.mjs
```

The engine JSON maps `prusa`, `bambu`, `orca` and `snapmaker` to absolute CLI
executable paths. Preparation refuses existing output directories. The slice
tool checks input fingerprints and writes separate logs and G-code. Verification
rechecks those fingerprints and G-code hashes before measuring behavior.

Four focused JavaScript cases failed before the repair. The final engine
selection passes 390 cases, excluding the separate `real_file.test.mjs` CLI
harness that requires a model argument. Workbench passes 143 cases and its build.
A deterministic grid checks roundtrip values and source immutability for 25 wall
counts, three densities and three native destinations. This parser/translation
boundary uses that bounded property check and focused integration cases.
Bombadil is not needed for this increment because no browser interaction changed.

The [receipt](verification/height-range-settings-2026-12-17.json) records the
source and runtime hashes, prepared archives, measurements, controls and limits.
