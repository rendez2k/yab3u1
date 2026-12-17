# Snapmaker gradient modifiers

The experimental Snapmaker native-gradient fork now supports parameter modifiers,
height ranges and native material overrides with per-part curves. Each modifier
resolves its virtual filament against the printable part it overlaps. A shared
or nested modifier therefore retains independent gradients on unequal-height
parts. Physical overrides do not restart or truncate those gradients.

YAB imports Snapmaker's grouped wall, sparse-infill and solid-infill selectors
and remaps them through its filament plan. Exporting those selectors to Snapmaker
requires `nativeGradientFork: true`. Stock Snapmaker and Bambu exports retain
their previous refusal. Different outer/inner wall selectors or different solid
subfeature selectors remain rejected because Snapmaker has only grouped fields.

The [committed corpus](../tests/fixtures/native-gradient-modifiers/README.md)
contains 12 actual 3MF projects derived from the public Prusa wipe-tower model.
Its three printable parts have heights 25, 37.5 and 12.5 mm. Added cuboids carry
spatial settings; height settings use native range XML. The printable meshes,
component transforms and build placement remain unchanged.

## Actual-file checks

All 12 projects produced G-code in the rebuilt Windows fork. Independent moving
outer-wall measurements in the 5 through 8 mm band match the unmodified per-part
reference within 2.5 percentage points. The object-domain control has nearly
equal shares across all parts. Bottom physical overrides and physical base
assignments use only the requested third physical filament in the 1 through
3 mm band. Gradients introduced only inside a modifier or height band retain
the full part domain. Both 80% density cases produce more than twice the sparse
infill extrusion of their 15% controls on every part.

The previous fork fails the same modifier cases. Its introduced-gradient and
nested projects produce G-code with lost independent part domains, which the
new oracle rejects. Other valid modifier cases terminate on the old explicit
guards. Invalid earlier fixture attempts are recorded separately from those
feature failures.

Five projects also passed the production session and worker download path,
including the density, introduced-height and nested selector cases plus two
controls. Stock conversion was refused and explicit fork conversion succeeded.
All five downloads sliced, and the modified cases retained their independent
gradient shares and physical base assignments. YAB centers these downloads
31 mm farther in Y, so their comparisons use downloaded controls too.
These checks execute Node workers and do not establish browser UI acceptance.

The previous 18-project gradient corpus and its G-code behavior checks pass on
the new engine. The thick-first-layer positive control and the invalid later
sublayer negative control also pass. Converter tests pass 379 cases, Workbench
passes 143 cases and its build, and Python acceptance tools pass 20 cases.

The native material test loads an actual 3MF and assigns a `ModelMaterial`
override through the native API. The 3MF importer does not populate
`ModelMaterial.config`. This boundary does not establish native material-override
serialization in 3MF.

## Reproduce

Use explicit executable paths and a fresh output directory:

```powershell
python -B tools/slice-gradient-cases.py tests/fixtures/native-gradient-modifiers <fresh-output> --bambu <bambu-exe> --orca <orca-exe> --snapmaker <native-fork-exe> --timeout 180
python -B tools/verify-gradient-modifiers.py <fresh-output>
```

The corpus manifest pins source bytes. The runner records executable, DLL and
G-code hashes. The verifier checks those G-code hashes before measuring paths.
The [acceptance record](verification/snapmaker-gradient-modifiers-2026-12-16.json)
contains the measured shares, density amounts, before/after outcomes and runtime
hashes. Regeneration uses the source file and preparer documented with the corpus.

All 17 native cases passed 13,223 assertions. The combined native and legacy
selection passed 53 cases with 22,174 assertions. Focused tests cover shared
and nested modifiers, height overrides,
material precedence and inheritance, invalid source filament IDs and cached
print updates. The existing generated curve samples exercise interpolation
properties. Two palette permutations exercise converter remapping. Deterministic
overlap and domain cases were selected instead of adding a fuzzing dependency.
Bombadil does not apply to these C++/CLI and Node worker boundaries.

The fork retains its 64-filament capacity and full-domain/infill requirements.
The later [painted/fuzzy extension](snapmaker-painted-gradients.md) removes that
object-domain fallback. No physical print or optical color measurement is claimed. The broader native and Python suite failures documented
in the earlier acceptance record remain outside this increment.
