# Material override fixtures

These eight 3MF projects derive from the committed
[`parts-reference.3mf`](../native-gradient-modifiers/parts-reference.3mf), whose
public source and attribution are recorded in that directory. Geometry,
component transforms and placement remain unchanged. The manifest pins each
file and the source.

The material table is a versioned native-fork extension. Cases exercise a
shared gradient, one versus four walls, 15% versus 80% infill, a physical
filament override and a feature selector with an equivalent local control.
Every material case includes an unused record and escaped attributes.

Regenerate into a fresh directory with
`python tools/prepare-material-override-cases.py tests/fixtures/native-gradient-modifiers/parts-reference.3mf <fresh-output>`.
These are controlled acceptance inputs, not qualified printer profiles.
See the [acceptance guide](../../../docs/snapmaker-material-overrides.md).
