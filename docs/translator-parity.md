# YAB3D replacement progress

The goal is a maintained, local, open-source alternative to 3MF Translator.
This branch has tested conversion behavior beyond the public YAB release, but
it does not yet replace the commercial app's complete printer-target workflow.
The contribution remains in [PR #81](https://github.com/rendez2k/yab3u1/pull/81).

## Conversion coverage

| Capability | Current evidence and remaining limits |
| --- | --- |
| Multipart models, colors and paint | Actual archive comparisons and slicing across the four core targets. See [multivolume conversion](prusa-multi-volume.md). |
| Cutouts, mesh modifiers, support blockers and enforcers | Actual role-loss controls and downstream slices in Prusa, Orca, Bambu and Snapmaker. See [native acceptance](native-slicer-acceptance-2026-12-16.md). |
| Incoming native blends and cross-format mixing | Bounded ingredient, assignment and gradient preservation. Unsupported representations fail explicitly. See [incoming blends](incoming-native-blends.md) and [nonlinear gradients](nonlinear-part-gradients.md). |
| Exact nonlinear curves and independent part domains in Snapmaker | Requires the explicit companion fork. Modifier, painted/fuzzy and shared-material cases have measured acceptance. Stock Snapmaker remains limited to representable cases. See [native gradients](snapmaker-native-gradients.md). |
| Native project persistence | CLI export and GUI Save As have separate actual-file acceptance in the companion fork. See [GUI persistence](snapmaker-gui-save-as.md). This does not expand converter target coverage. |
| Height-range wall and infill overrides | Now translated between Prusa and the Bambu family. Twelve actual slices distinguish wall-count and density losses in all four core slicers. Unknown settings remain reported omissions. See [height-range acceptance](height-range-settings.md). |
| Saved printer targets and named groups | Local setup snapshots, membership, backup/restore and one project per saved printer for the selected plate. Browser persistence/download tests, independent archive checks and real slices are in [saved-target acceptance](saved-printer-targets.md). Same-slicer printers retain distinct profiles. |
| Printer profiles and filament capacity | Existing Bambu official and U1 profile paths and explicit capacity handling. Generic installed-preset discovery and independently qualified adapters for every listed alias remain gaps. |

These are bounded test cases, not a guarantee for arbitrary archives, every
setting or every slicer version. Direct gradient authoring in the Snapmaker
blend editor, additional setting mappings and reflected Prusa component export
still need work.

## Next product gaps

1. Deliberate target/profile adapters. Qualify the Orca profile path and the
   current generic Orca aliases independently. Add missing format writers with
   real import, save/reload and slice controls. Target labels alone do not count.
2. Remaining conversion fidelity. Extend height-range settings and feature
   selectors, handle mirrored painted components in Prusa export, and qualify
   painting behavior beyond the current cases.
3. Optional desktop integration for installed presets and slicer launch. Keep
   pure conversion available locally in the browser without uploads.
4. Extend target groups with per-target model rotation and automatic all-plate
   export. The implemented group workflow deliberately exports the selected plate.

The dated [December 16 assessment](translator-parity-2026-12-16.md) retains the
original commercial documentation references and baseline. Its earlier missing
blend and range entries are superseded by the acceptance guides above. The
commercial application was not executed. Attempts to refresh its shop and
support pages on December 17 failed, so this update does not claim a newly
verified commercial feature list.

The AMD OpenGL stall remains an unresolved observation in the companion fork.
Record recurrence during future native GUI acceptance with the existing response
probe and native thread stacks. It is separate from the converter roadmap.
No background monitor or driver change was installed.
