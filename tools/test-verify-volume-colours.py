"""Verify that optional plate centering cannot hide relative geometry changes."""
from pathlib import Path
import runpy
import tempfile
import unittest
import zipfile

compare = runpy.run_path(str(Path(__file__).with_name('verify-volume-colours.py')))['compare']


def fixture(path, translation=(0, 0, 0), helper_offset=0, fuzzy=""):
    points = [(0,0,0), (1,0,0), (0,1,0),
              (0,0,10+helper_offset), (1,0,10+helper_offset), (0,1,10+helper_offset)]
    mesh = ('<mesh><vertices>' + ''.join(f'<vertex x="{x}" y="{y}" z="{z}"/>' for x,y,z in points)
            + f'</vertices><triangles><triangle v1="0" v2="1" v3="2" {fuzzy}/>'
            + '<triangle v1="3" v2="4" v3="5"/></triangles></mesh>')
    model = ('<model xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>'
             + '<object id="1" type="model">' + mesh + '</object></resources>'
             + f'<build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 {translation[0]} {translation[1]} {translation[2]}"/></build></model>')
    config = ('<config><object id="1"><volume firstid="0" lastid="0">'
              + '<metadata key="volume_type" value="ModelPart"/></volume><volume firstid="1" lastid="1">'
              + '<metadata key="volume_type" value="SupportBlocker"/></volume></object></config>')
    with zipfile.ZipFile(path, 'w') as out:
        out.writestr('3D/3dmodel.model', model)
        out.writestr('Metadata/Slic3r_PE_model.config', config)


class PlateCentering(unittest.TestCase):
    def test_xy_translation_requires_explicit_permission_and_records_the_offset(self):
        with tempfile.TemporaryDirectory() as directory:
            source, output = Path(directory)/'source.3mf', Path(directory)/'output.3mf'
            fixture(source)
            for offset in [(3,7,0), (-10.5,0.125,0)]:
                fixture(output, translation=offset)
                with self.assertRaises(AssertionError):compare(source, output)
                result = compare(source, output, allow_xy_translation=True)
                self.assertEqual(tuple(result['translation_mm']), offset)
                self.assertEqual(result['max_coordinate_error_mm'], 0)

    def test_fuzzy_paint_loss_is_detected_independently_of_color_paint(self):
        with tempfile.TemporaryDirectory() as directory:
            source, output = Path(directory)/'source.3mf', Path(directory)/'output.3mf'
            fixture(source, fuzzy='paint_fuzzy_skin="4"')
            fixture(output, fuzzy='paint_fuzzy_skin="4"')
            compare(source, output)
            fixture(output)
            with self.assertRaisesRegex(AssertionError, 'paint'):
                compare(source, output)

    def test_xy_translation_cannot_hide_a_shifted_helper_or_a_lifted_plate(self):
        with tempfile.TemporaryDirectory() as directory:
            source, output = Path(directory)/'source.3mf', Path(directory)/'output.3mf'
            fixture(source)
            fixture(output, translation=(3,7,0), helper_offset=1)
            with self.assertRaises(AssertionError):compare(source, output, allow_xy_translation=True)
            fixture(output, translation=(3,7,1))
            with self.assertRaises(AssertionError):compare(source, output, allow_xy_translation=True)


if __name__ == '__main__':
    unittest.main()
