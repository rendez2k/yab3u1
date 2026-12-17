# GUI project save fixtures

These controlled projects retain the geometry, paint, material records and
setting values of their existing source fixtures. Only
`different_settings_to_system` changes, so the native GUI treats the intended
values as overrides instead of replacing them with installed preset defaults.

- `painted-zones-part.3mf` and `fuzzy-painted-part.3mf` derive from
  `../native-painted-gradients/`. Their declarations include fuzzy skin mode,
  thickness and point distance.
- `enum-vectors.3mf` derives from `../cli-project-export/`. Its declarations
  include nozzle flow type on the printer and filament flow type, cooling mode
  and nullable Z-hop type on every filament slot.

Regenerate into a fresh directory with
`python tests/fixtures/gui-project-save/prepare.py <fresh-output>`.
`tools/test-gui-saved-project.py` verifies that all other archive members and
all setting values remain unchanged. The painted-fixture generator also marks
its fuzzy overrides for future corpora. Original fixtures are retained for
their existing CLI receipts. These files retain their sources' public Prusa
wipe-tower geometry and attribution; see the source fixture READMEs.
