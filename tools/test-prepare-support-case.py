"""Checks that controlled support cases preserve the printable geometry."""
from pathlib import Path
import runpy
import tempfile
import unittest
import xml.etree.ElementTree as ET
import zipfile

prepare = runpy.run_path(str(Path(__file__).with_name('prepare-support-case.py')))['prepare']
CORE = '{http://schemas.microsoft.com/3dmanufacturing/core/2015/02}'


class PrepareSupportCase(unittest.TestCase):
    def fixture(self, path, shared=False):
        model = ('<model xmlns="' + CORE[1:-1] + '"><resources><object id="1"><mesh><vertices>'
                 + ''.join(f'<vertex x="{i}" y="{i}" z="0"/>' for i in range(9))
                 + '</vertices><triangles>'
                 + ''.join(f'<triangle v1="{0 if shared and i == 1 else i*3}" v2="{i*3+1}" v3="{i*3+2}" paint_supports="4"/>' for i in range(3))
                 + '</triangles></mesh></object></resources><build><item objectid="1"/></build></model>')
        config = '<config><object id="1">' + ''.join(
            f'<volume firstid="{i}" lastid="{i}"><metadata key="volume_type" value="{role}"/></volume>'
            for i, role in enumerate(['ModelPart','SupportBlocker','SupportEnforcer'])) + '</object></config>'
        with zipfile.ZipFile(path, 'w') as out:
            for name, value in [('3D/3dmodel.model', model), ('Metadata/Slic3r_PE_model.config', config),
                                ('Metadata/Slic3r_PE.config', '; support_material = 0\r\n; support_material_auto = 0\r\n')]:
                out.writestr(name, value)

    def test_printable_vertices_and_input_survive_while_support_controls_change(self):
        with tempfile.TemporaryDirectory() as directory:
            source, target = Path(directory)/'source.3mf', Path(directory)/'target.3mf'
            self.fixture(source)
            before = source.read_bytes()
            prepare(source, target, offset_y=90, disable_blocker=True)
            self.assertEqual(source.read_bytes(), before)
            with zipfile.ZipFile(target) as out:
                model = ET.fromstring(out.read('3D/3dmodel.model'))
                vertices = model.findall(f'.//{CORE}vertex')
                self.assertEqual([v.get('y') for v in vertices[:3]], ['0','1','2'])
                self.assertEqual([float(v.get('y')) for v in vertices[3:6]], [93,94,95])
                self.assertTrue(all('paint_supports' not in t.attrib for t in model.findall(f'.//{CORE}triangle')))
                config = ET.fromstring(out.read('Metadata/Slic3r_PE_model.config'))
                self.assertEqual([n.get('value') for n in config.findall('.//metadata')], ['ModelPart','ParameterModifier','ParameterModifier'])
                self.assertEqual(out.read('Metadata/Slic3r_PE.config').decode().splitlines(), ['; support_material = 1','; support_material_auto = 1'])

    def test_shared_vertices_and_source_overwrite_are_refused(self):
        with tempfile.TemporaryDirectory() as directory:
            source, target = Path(directory)/'source.3mf', Path(directory)/'target.3mf'
            self.fixture(source, shared=True)
            with self.assertRaisesRegex(ValueError, 'shares vertices'):prepare(source, target, 90)
            with self.assertRaisesRegex(ValueError, 'differ'):prepare(source, source)
            with self.assertRaisesRegex(ValueError, 'finite'):prepare(source, target, float('nan'))


if __name__ == '__main__':
    unittest.main()
