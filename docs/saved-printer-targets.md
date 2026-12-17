# Saved printer targets and groups

The main converter now has a local target library under **Write a project**.
Save a printer setup once, assign it to named groups, and export one project per
saved target for the selected source plate. Two printers using the same slicer
remain separate jobs with separate settings and filenames.

## Use the library

1. Open a 3MF and configure its destination format and printer controls.
2. Expand **Saved printer targets and groups**, enter a target name and choose
   **Save current setup as new target**.
3. Repeat for other printers or nozzle setups. **Use target setup** restores a
   saved setup into the existing controls. Rename or replace it explicitly.
4. Enter a group name, tick its targets and choose **Save group**.
5. Choose **Export saved group for this plate**. The ZIP contains each accepted
   project and `export-report.txt`. Unsupported targets appear as explicit skips.

![Saved targets and a named group in the converter](images/saved-printer-targets.png)

Targets retain the format, resolved Bambu machine/process/material snapshot,
U1 nozzle and native-fork choice, optional filament presets, support/settings
choices, capacity and planning area. Models, source filenames, source-to-slot
mappings and copy quantities are excluded from the target library. Exports use
the loaded model's current assignments and quantities without changing the setup
currently shown on the page.

The versioned library uses this origin's browser storage. It survives reloads
and can be backed up/restored as JSON. Restore replaces the library after schema
and size validation. Invalid imports, failed storage writes and stale writes
from another tab preserve the existing library. Deleting a target removes its
group references. Unsaved group changes disable group export.

Bambu snapshots remain pinned when restored; **Load current printer choices**
returns to the existing official-profile picker. Orca and Prusa targets save
portable planning setups. Their actual printer must still be selected in the
destination slicer. Capacity records the intended input count; it does not
configure physical AMS slots or a connected printer.

## Actual-file acceptance

The production session, worker client and real worker threads loaded the
committed height-range cube and the earlier 81,686-triangle nonlinear painted
parrot. The target library was saved and reloaded before exporting a group with
an X1 Carbon, P1S and two stock U1 nozzle setups, 0.4 and 0.6 mm.

- The cube produced four distinct projects with the expected machine/nozzle IDs.
- The parrot produced both Bambu projects. Both stock U1 targets were explicitly
  skipped because its advanced curves require the companion fork.
- A real Edge 159.0.4402.55 browser ran the built site with Playwright 1.58.2.
  It saved targets/groups, reloaded the page and source, exported two- and
  four-printer groups, used both restored Bambu snapshots, downloaded a backup,
  restored it after an edit and rejected a future-version import without data loss.
  It used real browser workers and rendered output thumbnails. No page errors occurred.

The six worker exports and six browser downloads pass twelve independent archive
comparisons. Geometry, placement, paint, roles and local settings survive. The
parrot also retains its ingredients, nonlinear anchors, tangents and part flags.
All twelve browser plate PNGs decode and contain more than one color. All twelve
accepted projects slice in Bambu Studio 2.9.1.70 or stock Snapmaker Orca 2.4.2.
The parrot retains model paths on four physical tools. Both source hashes remain
unchanged. The [receipt](verification/saved-printer-targets-2026-12-17.json)
records the exact artifacts and checks.

## Tower-placement defect found by slicing

The initial parrot outputs generated G-code but Bambu returned `-104`: the tower
reached Y=260.981 on a 256 mm bed. Native Bambu export had never called the
existing tower-placement helper. Calling it then exposed a second failure,
`-64`, because its front-left candidate overlapped the printer's excluded area.

Native Bambu export now places the tower against the final transformed model
bounds and the selected profile's exclusion boxes. A printer with no candidate
outside its exclusions fails explicitly. The archive-level regression failed
before the call was added; the exclusion regression failed before the helper
handled keepouts. The final X1 and P1S parrot slices return zero. The automatic
placement remains a bounded corner search, not a general nesting solver.

## Reproduce

```powershell
node tools/check-saved-printer-targets.mjs tests/fixtures/height-range-settings/cube-with-band.3mf <native-parrot.3mf> <fresh-worker-output> <Bambu-resources-profiles>
npm install --prefix analysis-previews/saved-target-browser-runtime --no-audit --no-fund --ignore-scripts playwright@1.58.2
npm --prefix experiments/workbench run build
node tools/check-printer-targets-browser.mjs analysis-previews/saved-target-browser-runtime/node_modules/playwright/index.mjs dist tests/fixtures/height-range-settings/cube-with-band.3mf <fresh-browser-output> <Edge-exe> <worker-output>/target-library.json
python -B tools/verify-saved-printer-targets.py <worker-output> <browser-output> <Bambu-exe> <stock-Snapmaker-exe>
node --test web/tests/printer-targets.test.mjs web/tests/saved-target-export.test.mjs web/tests/bambu-profiles.test.mjs web/tests/prime-tower.test.mjs
```

The parrot's provenance and native preparation remain in the earlier
[painted-gradient acceptance](snapmaker-painted-gradients.md). The browser check
starts an ephemeral loopback server for built public assets and a fresh headless
browser profile. Both close afterward. It uses no existing browser session or
physical printer. The extra Playwright installation is test tooling under an
ignored directory, not an application dependency.

The final engine and Workbench selections, build and browser results are recorded
in the receipt. Focused tests cover failed writes, concurrent tabs, membership
cleanup, duplicate slicer formats, stale source/settings replies, partial failure
and all-target failure. A bounded state sequence checks deletion and membership
integrity through 25 library sizes. Bombadil was considered for browser exploration;
this increment uses those direct state properties and a deterministic full browser
journey, without adding an exploration service or dependency to the app.

## Remaining scope

Group export operates on the selected plate. Per-target model rotation, automatic
all-plate group export, generic installed-preset discovery and slicer launch remain
future work. No physical-print, optical-color or new native-GUI acceptance is
claimed. The AMD OpenGL stall remains tracked for later GUI recurrence. This branch
has not been merged or deployed to the public site.
