# CLI project export fixture

`enum-vectors.3mf` derives from the committed native material `shared-gradient`
project. Its public wipe-tower geometry, transforms, material table and local
settings remain unchanged. The project settings select different nozzle and
filament flow types, cooling modes and nullable Z-hop overrides across four
physical slots.

Regenerate into a fresh file with
`python tests/fixtures/cli-project-export/prepare.py <fresh-output.3mf>`.
The CLI acceptance harness checks that these enum names and the `nil` entry
survive repeated native exports. This is a controlled acceptance input, not a
qualified printer profile.
