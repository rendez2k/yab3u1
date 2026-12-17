# Snapmaker painted and fuzzy gradients

The experimental native Snapmaker fork now keeps independent part domains on
painted and fuzzy volumes. A gradient referenced only by facet paint gets an
internal recipe for that part even when its unpainted base uses a physical
filament. Physical paint and implicit unpainted facets retain their assignments.
The print copy remaps split paint leaves without moving their geometry or
changing the editable source. Fuzzy settings and fuzzy facet masks stay intact.

The existing native `rc` curve and `rp1` fields retain their meaning. This extends
the fork's execution of those fields. Stock Snapmaker exports remain blocked for
advanced gradients. The 64-filament limit includes the internal part recipes;
full-domain and infill subdivision remain required. Material-override
serialization is still outside this feature.

## Actual files and checks

The [committed corpus](../tests/fixtures/native-painted-gradients/README.md)
contains 11 controlled 3MF derivatives of the public Prusa wipe-tower fixture.
Its 36 printable triangles form three separated parts with heights 25, 37.5 and
12.5 mm. Coordinates, topology, component transforms and placement are unchanged.
The cases cover:

- Smooth per-part and object-domain controls.
- A virtual recipe supplied entirely by paint, plus an object-domain control.
- Separate gradient-painted and physical-painted faces on each part.
- External and all-surface fuzzy settings, fuzzy facet paint, combined color
  paint and fuzzy settings, and a fuzzy height range.

All 11 projects slice in the rebuilt Windows fork. Independent G-code checks
measure moving outer-wall extrusion between 5 and 8 mm. Painted gradient shares
match the unchanged per-part reference, while object-domain controls remain
nearly uniform across the parts. Opposite physical-painted faces use only the
requested third physical filament.

The fuzzy checks also require extra perimeter subdivisions and outward
displacement on every part. This detects a lost texture even when gradient
shares remain correct. The measurement tolerance for fuzzy extrusion shares is
four percentage points because the random perimeter lengths differ between
physical passes. This tolerance measures resulting toolpaths; conversion keeps
the exact curve controls.

The previous native build fails both the painted-part and fuzzy-part domain
checks. A separate negative control removes fuzzy facet paint and proves that
the archive checker detects its loss. The checker now includes that annotation
alongside color, support and seam paint.

Production session downloads retain geometry, paint trees, fuzzy facet masks,
effective texture settings, recipes and curve controls. These checks run the
session, client and engine across Node worker threads. They do not establish
browser UI acceptance. Six downloads, including both controls and the parrot,
also slice in the new native build. Painted and fuzzy downloads pass the same
part-domain and texture checks as the direct inputs.

The earlier 18-project gradient corpus and 12-project modifier corpus pass their
G-code checks on this engine. The thick-first-layer positive control and invalid
later-sublayer negative control also pass.

The existing complex painted parrot also passes independent download comparison:
81,686 triangles and five gradients retain their geometry and paint, with maximum
coordinate error below 3e-14 mm after global XY bed centering. Its public source
and preparation are recorded in the [earlier actual-file guide](nonlinear-part-gradients.md#actual-files-and-execution).
Its native CLI logs retain the existing `Potentially lost branch!` tree-support
warning and `Unable to create exclude triangles` message. Both appear in the
previous engine's logs too. The paint and gradient checks do not qualify that
profile's tree supports or make it ready for a physical print.

## Reproduce

Use explicit engine paths and a fresh output directory:

```powershell
python -B tools/slice-gradient-cases.py tests/fixtures/native-painted-gradients <fresh-output> --bambu <bambu-exe> --orca <orca-exe> --snapmaker <native-fork-exe> --timeout 180
python -B tools/verify-painted-gradients.py <fresh-output>
```

The runner validates input hashes and records executable, DLL and G-code hashes.
The verifier checks those G-code hashes before measuring paths. Downloads can
also be compared independently:

```powershell
node tools/check-native-gradient-download.mjs <native-input.3mf> <fresh-download>
python -B tools/verify-native-gradient-archives.py <native-input.3mf> <downloaded.3mf> --same-format
```

Same-format archive comparison is explicit. The default mode still requires one
Bambu/Orca native-array archive and one Snapmaker archive. The comparison permits
one global XY bed translation while retaining Z, relative geometry, paint and
local volume settings.

## Native state and limits

Twenty native cases pass 13,264 assertions. The selected native and legacy run
passes 56 cases with 22,215 assertions. They cover split paint geometry, physical
paint, implicit defaults, fuzzy annotation retention and invalid paint references
that must not acquire a newly allocated alias. Repeated print updates stay
unchanged; an actual paint edit invalidates the cached object even when its
recipe alias stays the same.

All 380 converter cases and 24 acceptance-tool cases pass. Existing generated
curve samples, split-geometry equality and translated measurement cases exercise
invariants. The focused native and CLI cases were selected instead of adding a
fuzzing dependency. Bombadil does not apply to these native slicing and Node
worker boundaries.

The [acceptance record](verification/snapmaker-painted-gradients-2026-12-17.json)
pins source fingerprints, input bytes, runtime hashes, measured toolpaths and
before/after outcomes. Earlier broader native and Python suite failures remain
as documented in the previous records. No physical print or optical color
measurement is claimed. GUI Save As persistence remains outside these checks.
