# Height-range shell and infill fixture

`cube-with-band.3mf` derives from the Bambu `Test_cube_with_modifiers.3mf`
attachment on [BambuStudio issue #6976](https://github.com/bambulab/BambuStudio/issues/6976).
The original SHA-256 is
`764f3aec0f76f1dee44c0dfddf235cbce242aa462c61a8492dff0b6613ec47ad`.
Its earlier provenance and volume-control acceptance are in
[Prusa control volumes](../../../docs/prusa-control-volumes.md).

The derivative preserves the mesh, paint, placement and existing control volumes.
It replaces object 1's height ranges with a 2..8 mm band containing six walls,
65% grid infill, a 0.2 mm layer height and inherited filament 0.
The fixture SHA-256 is
`6c82f2ca9c919f1513a4cf9f653018553e8947f35bab5de9983a8e8b39bb6d14`.

The preparation tool exports to Prusa, then returns that project to Bambu, Orca
and stock Snapmaker. It creates separate controls that remove only the band's
wall count or only its infill density. See the
[acceptance procedure](../../../docs/height-range-settings.md).
