# Feature parity with 3MF Translator

Historical baseline. See the [current replacement progress](translator-parity.md)
for later blend, native-fork persistence and cross-format height-range acceptance.
The original table below is retained as the dated assessment.

Follow-up: [incoming native blends](incoming-native-blends.md) now has bounded
preservation and real-file slice evidence. The table below records the earlier
baseline; native mixed-filament import is no longer a blanket refusal. Advanced
cross-dialect mixing and Prusa mixed output remain gaps.

The tested four-slicer conversion core now preserves multicolor parts and the
reviewed control volumes through actual slicing. Full product parity still needs
several substantial capabilities, especially native mixed-filament input,
additional native formats and printer/profile workflow coverage.

This assessment covers the Workbench/browser engine we have been contributing.
The older local Python tools have a different feature set. The commercial app
was not run: its reference behavior comes from its official documentation,
retrieved December 16, 2026. Its
[overview](https://support.3mftranslator.com/getting-started/overview/),
[translation details](https://support.3mftranslator.com/guides/what-carries-over/)
and [target setup](https://support.3mftranslator.com/getting-started/targets/)
describe a broader workflow than the four native writers tested here.

## Coverage

| Capability | Current Workbench evidence | Parity status |
| --- | --- | --- |
| Parts, solid colors and paint | Independent saved-file geometry/color checks; multicolor model paths in all four core slicers | Verified tested cases |
| Negative volumes and reviewed shell/infill modifiers | Actual projects, role-loss controls and downstream slices | Verified tested cases |
| Support blockers and enforcers | Both roles affect supports in Prusa, Orca, Bambu and Snapmaker | Verified tested cases |
| Filament reorder/recolor/merge and unused-slot handling | Engine regression coverage; explicit capacity limits remain | Implemented with limits |
| Multiple plates and additional output formats per run | Batch/per-plate export exists; this is not saved groups of printer targets | Partial workflow match |
| Destination printer/material presets | Bambu official profiles and bundled U1 profiles; imported material values | Partial; not generic installed-preset discovery |
| Layer actions and height-range overrides | Color changes, pauses and tool changes are translated; across format families, ranges retain height/extruder while other options can be omitted | Partial |
| Mesh preview | Painted colors are shown; pre-export layer-change colors are not derived by the mesh preview | Partial |
| Support/seam/fuzzy painting | Support/seam translation has archive coverage; equivalent fuzzy-skin painting is not established | Partial |
| Existing native Full Spectrum blends | Conversion deliberately refuses these inputs, although recoloring can create new blends | Missing roundtrip support |
| Per-feature wall/infill filaments | Reviewed Prusa/Orca paths exist; Bambu/Snapmaker selectors are still refused | Partial |
| Mirrored components to Prusa | Explicitly refused until winding and subdivided paint can be preserved | Unsupported case |
| Saved printer groups, per-target rotation and slicer launch | Some multi-output and object-orientation tools exist; no equivalent complete browser workflow | Missing workflow pieces |

The first rows describe bounded acceptance cases, not a guarantee for arbitrary
archives, every setting, every printer or every slicer version. The commercial
reference also documents substitutions and omissions; parity is not lossless
translation of settings with no equivalent.

## Slicer breadth

Translator lists 12 slicer names. Workbench has four primary engine targets:
`bambu`, `orca`, `snapmaker` and `prusa`. All four now have actual runtime evidence,
at the versions recorded in the acceptance notes. This does not verify every
printer supported by those applications.

Five additional labels route to the same generic Orca writer: Creality, Anycubic,
Elegoo, Flashforge and QIDI Studio. They are compatibility aliases, not five
independently verified native adapters. In particular, the Flashforge label is
not proof of current Flash Studio Desktop compatibility.

There are no dedicated Cura, QIDISlicer or SuperSlicer output targets. Some
Prusa-family inputs may be readable, but that does not establish native output
or printer-preset parity. The reference's new PrusaSlicer 3.0 project format is
also outside the tested 2.9 writer. Count these separately from generic geometry
import. A percentage based on target labels would not measure feature parity.

## What was closed in this follow-up

[Native acceptance](native-slicer-acceptance-2026-12-16.md) adds 18 successful Bambu
and Snapmaker slices: four enabled/disabled control pairs per runtime, plus one
multicolor project per runtime. The independent archive checks also distinguish
intentional Bambu XY plate centering from changes to relative geometry.

Three prerequisite review findings were addressed while checking the gap:

- Local anchors use Bambu's `sparse_infill_anchor*` names and the other targets'
  `infill_anchor*` names.
- Prusa local pattern options are validated against 2.9.7's exposed choices.
  Unrepresentable patterns such as crosshatch fail explicitly. The singular/native
  and plural/Prusa monotonic-line spellings are translated. Prusa has no selectable
  internal-solid pattern; its redundant rectilinear override is omitted and other
  internal-solid patterns are refused.
- Reflected component matrices are refused before Prusa mesh baking could reverse
  winding. Native formats retain their original component matrices.

These fixes prevent false success. They do not turn the refused cases into
supported features. The existing runtime cases do not exercise these settings;
the fixes have focused regression tests.

## Next work

1. Read incoming native mixed-filament definitions into a canonical model and
   roundtrip their ingredients, ratios, gradients and painted references.
2. Add deliberate native target/profile adapters rather than relying on aliases.
   Include the new Prusa format and the currently missing output targets.
3. Complete setting/painting fidelity: per-feature filament selectors for Bambu
   and Snapmaker, fuzzy-skin paint, broader range/local settings and mirrored paint.
4. Add persistent printer-target groups and a desktop integration for installed
   presets and destination-specific launch. Keep that outside the pure conversion
   engine so browser conversion can remain local.

The branch is more capable than the public release until the contribution is
merged and published. This acceptance does not establish deployment to yab3d.uk.
