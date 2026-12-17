# Native gradient modifier projects

These controlled projects retain the printable geometry from PrusaSlicer's
[wipe-tower fixture at a765244](https://github.com/prusa3d/PrusaSlicer/blob/a765244dc9b12d8c2c9927596cf2a393bf67ff04/src/slic3r-shared/test/data/wipe_tower.3mf).
The upstream geometry and contributors retain their attribution under AGPL-3.0.
YAB converted it to Snapmaker and added a custom two-ingredient curve with
per-part restart. `source.3mf` is that converted input. It is a test profile.

`manifest.json` pins the tested bytes. It describes two controls and ten cases
with density, physical-filament, introduced-gradient, nested and combined
spatial/height overrides. All three printable meshes and their transforms stay
unchanged. Added cuboids are parameter modifiers, not printable geometry.

Regenerate into a fresh directory:

```powershell
python -B tools/prepare-gradient-modifier-cases.py tests/fixtures/native-gradient-modifiers/source.3mf <fresh-directory>
```

ZIP timestamps and generated UUIDs can change regenerated file hashes. Geometry
and configured overrides must retain their meaning. Run the actual-file checks
in `docs/snapmaker-gradient-modifiers.md` with the experimental native fork.
