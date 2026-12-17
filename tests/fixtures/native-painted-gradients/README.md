# Painted and fuzzy gradient projects

These 11 projects derive from the committed
[unequal-part source](../native-gradient-modifiers/source.3mf). That source retains
the public PrusaSlicer wipe-tower geometry and upstream AGPL-3.0 attribution
recorded in its [README](../native-gradient-modifiers/README.md).

The preparer preserves all vertex coordinates, triangle indices, components and
build transforms. It adds controlled color paint, fuzzy facet paint, fuzzy
settings or a height range. Part heights are 25, 37.5 and 12.5 mm. Physical paint
uses filament 3 and the two-ingredient gradient uses virtual filament 5.

The manifest pins the tested bytes. These are test profiles for the experimental
native Snapmaker fork, not production printer profiles. Regenerate into a fresh
directory:

```powershell
python -B tools/prepare-painted-gradient-cases.py tests/fixtures/native-gradient-modifiers/source.3mf <fresh-directory>
```

See the [acceptance guide](../../../docs/snapmaker-painted-gradients.md) for runtime
checks and their limits. ZIP timestamps can change regenerated archive hashes.
