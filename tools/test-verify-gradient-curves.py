import runpy
from pathlib import Path
import tempfile
import unittest
import json
import zipfile

checker=runpy.run_path(str(Path(__file__).with_name('verify-gradient-curves.py')))


class Checks(unittest.TestCase):
    def write(self,path,shares):
        lines=['M83','; FEATURE: Outer wall']
        for y,share in shares:
            lines += [f'G0 X10 Y{y} Z6','T0',f'G1 X20 E{share}',
                      'T1',f'G1 X10 E{1-share}']
        lines+=['; FEATURE: Prime tower','T2','G1 X50 Y100 E1000']
        path.write_text('\n'.join(lines));return path

    def test_curve_detects_flattening_and_ignores_tower(self):
        with tempfile.TemporaryDirectory() as d:
            a,b=Path(d)/'a',Path(d)/'b'
            self.write(a,[(0,.75)]);self.write(b,[(0,.68)])
            checker['compare'](a,b,'curve')
            with self.assertRaisesRegex(AssertionError,'flattened'):checker['compare'](b,b,'curve')
            self.write(a,[(0,.45)]);checker['compare'](a,b,'custom')
            with self.assertRaisesRegex(AssertionError,'ignored'):checker['compare'](b,b,'custom')

    def test_parts_detects_a_lost_reset(self):
        with tempfile.TemporaryDirectory() as d:
            a,b=Path(d)/'a',Path(d)/'b'
            self.write(a,[(0,.65),(38.4916665,.72),(76.983333,.45)])
            self.write(b,[(0,.72),(38.4916665,.72),(76.983333,.72)])
            checker['compare'](a,b,'parts')
            with self.assertRaisesRegex(AssertionError,'restart'):checker['compare'](b,b,'parts')

    def test_archive_rejects_lost_curve_or_part_flag_before_geometry(self):
        cfg={'filament_colour':['#FF0000','#0000FF','#800080'],'filament_is_mixed':['0','0','1'],
             'filament_mixed_components':['','','1,2'],'filament_mixed_sublayer_ratios':['','','0.5,0.5'],
             'filament_mixed_gradient_curve':['','','0,0.8,0,0|0.4,0.35,0,0|1,0.2,0,0'],
             'filament_mixed_gradient_per_part':['0','0','1']}
        with tempfile.TemporaryDirectory() as d:
            a,b=Path(d)/'a.3mf',Path(d)/'b.3mf'
            def write(path,data):
                with zipfile.ZipFile(path,'w') as z:z.writestr('Metadata/project_settings.config',json.dumps(data))
            write(a,cfg)
            for key,value in [('filament_mixed_gradient_curve',''),('filament_mixed_gradient_per_part','0')]:
                other=json.loads(json.dumps(cfg));other[key][-1]=value;write(b,other)
                with self.assertRaisesRegex(AssertionError,key):checker['archive'](a,b)


if __name__=='__main__':unittest.main()
