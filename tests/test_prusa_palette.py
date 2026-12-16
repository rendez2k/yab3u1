"""Empty Prusa tool colours must not mask the source filament colours."""

import io
import unittest
import zipfile

import u1convert


class PrusaPalette(unittest.TestCase):
    def read(self, tools, filaments):
        data = io.BytesIO()
        config = f'; filament_colour = {";".join(filaments)}\n'
        if tools is not None:
            config += f'; extruder_colour = {tools}\n'
        with zipfile.ZipFile(data, 'w') as archive:
            archive.writestr('Metadata/Slic3r_PE.config', config)
        data.seek(0)
        with zipfile.ZipFile(data) as archive:
            return u1convert.read_prusa_palette(archive)

    def test_empty_tool_palette_preserves_filament_colours_and_slot_count(self):
        colours = ['#FF8000', '#123456', '#00FF00', '#FF00FF']
        for count in (1, 2, 4):
            for empty in (None, '', ';'.join(['""'] * count), ';' * (count - 1)):
                with self.subTest(count=count, empty=empty):
                    source = self.read(empty, colours[:count])
                    self.assertEqual(colours[:count], source.colors)
                    self.assertEqual(count, source.palette_count)

    def test_populated_tool_palette_keeps_its_slot_indices(self):
        source = self.read('#112233;;#445566', ['#FF8000'] * 3)
        self.assertEqual(['#112233', '', '#445566'], source.colors)
