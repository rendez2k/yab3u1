"""Exercise actual Snapmaker CLI project export, reload, archive checks and slicing.

python tools/check-cli-project-roundtrip.py <slicer.exe> <fresh-output> <input.3mf> ...
"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import runpy
import subprocess
import struct
import time
import zipfile
import xml.etree.ElementTree as E

verify = runpy.run_path(str(Path(__file__).with_name('verify-native-gradient-archives.py')))['verify']


def digest(path):
    return sha256(Path(path).read_bytes()).hexdigest()


def profile(path):
    with zipfile.ZipFile(path) as archive:
        settings=json.loads(archive.read('Metadata/project_settings.config'))
    keys={'nozzle_volume_type','filament_volume_type','cooling_slowdown_logic','filament_z_hop_types',
          'fuzzy_skin','fuzzy_skin_thickness','fuzzy_skin_point_distance','layer_height','initial_layer_print_height',
          'wall_loops','sparse_infill_density'}
    return {key:value for key,value in settings.items() if key in keys or key.startswith(('mixed_','dithering_'))}


def height_ranges(path):
    with zipfile.ZipFile(path) as archive:
        name='Metadata/layer_config_ranges.xml'
        if name not in archive.namelist():return []
        root=E.fromstring(archive.read(name))
    return [(int(obj.get('id')),[(float(band.get('min_z')),float(band.get('max_z')),
             sorted((option.get('opt_key'),option.text or '') for option in band.findall('option')))
             for band in obj.findall('range')]) for obj in root.findall('object')]


def run(executable, output, sources, rounds=2, timeout=180, export_sliced=False):
    executable, output = Path(executable).resolve(), Path(output).resolve()
    sources = [Path(source).resolve() for source in sources]
    assert not output.exists(), 'use a fresh output directory'
    assert len({source.stem for source in sources}) == len(sources), 'use distinct input stems'
    assert rounds >= 2, 'test at least two export/reload rounds'
    output.mkdir(parents=True)
    receipt = {'executable':executable.name, 'executable_sha256':digest(executable),
               'dll_sha256':{p.name:digest(p) for p in sorted(executable.parent.glob('*.dll'))},
               'rounds':rounds, 'export_sliced':export_sliced, 'cases':[]}

    def save():
        (output/'roundtrips.json').write_text(json.dumps(receipt,indent=2)+'\n',encoding='utf8')

    def command(folder, arguments, expected):
        folder.mkdir()
        started = time.monotonic()
        with (folder/'cli.log').open('wb') as log:
            try:
                result = subprocess.run([str(executable),*arguments],cwd=folder,stdout=log,stderr=subprocess.STDOUT,timeout=timeout)
                code = result.returncode
            except subprocess.TimeoutExpired:
                code = 'timeout'
        row = {'exit_code':code,'seconds':round(time.monotonic()-started,2),
               'output_exists':expected.exists(),'output_sha256':digest(expected) if expected.exists() else None}
        return row

    try:
        for source in sources:
            case = {'file':source.name,'source_sha256':digest(source),'exports':[],'slices':[]}
            receipt['cases'].append(case)
            directory = output/source.stem
            directory.mkdir()
            baseline = directory/'slice-source'
            case['slices'].append(command(baseline,['--slice','1','--outputdir',str(baseline),str(source)],baseline/'plate_1.gcode'))
            save()
            assert case['slices'][-1]['exit_code']==0 and case['slices'][-1]['output_exists'], source.name+' source failed slicing'
            current = source
            for index in range(1,rounds+1):
                folder = directory/f'export-{index}'
                exported = folder/'saved.3mf'
                row = command(folder,[*(['--slice','1'] if export_sliced else []),'--export-3mf',exported.name,'--outputdir',str(folder),str(current)],exported)
                case['exports'].append(row)
                save()
                assert row['exit_code']==0 and row['output_exists'], source.name+' CLI export failed'
                with zipfile.ZipFile(exported) as archive:
                    assert archive.testzip() is None, 'corrupt exported archive'
                    if export_sliced:
                        assert archive.getinfo('Metadata/plate_1.gcode').file_size>0, 'sliced export lost G-code'
                    thumbnail=archive.read('Metadata/plate_1.png')
                    assert thumbnail.startswith(b'\x89PNG\r\n\x1a\n'), 'missing generated PNG thumbnail'
                    row['thumbnail_sha256']=sha256(thumbnail).hexdigest()
                    row['thumbnail_size']=struct.unpack('>II',thumbnail[16:24])
                    assert min(row['thumbnail_size'])>0, 'empty thumbnail'
                    assert {'3D/3dmodel.model','Metadata/model_settings.config','Metadata/project_settings.config'} <= set(archive.namelist()), 'incomplete project export'
                row['archive_check'] = verify(source,exported,allow_same_format=True,coordinate_tolerance_mm=1e-5)
                assert max(abs(v) for v in row['archive_check']['xy_translation_mm'])<=1e-5, 'absolute bed placement changed'
                assert profile(source)=={key:profile(exported).get(key) for key in profile(source)}, 'profile settings changed'
                row['preserved_profile'] = profile(source)
                assert height_ranges(source)==height_ranges(exported), 'height-range overrides changed'
                row['height_ranges'] = height_ranges(source)
                sliced = directory/f'slice-reload-{index}'
                case['slices'].append(command(sliced,['--slice','1','--outputdir',str(sliced),str(exported)],sliced/'plate_1.gcode'))
                save()
                assert case['slices'][-1]['exit_code']==0 and case['slices'][-1]['output_exists'], source.name+' reloaded project failed slicing'
                current = exported
            assert digest(source)==case['source_sha256'], 'source project changed'
            print(source.name,rounds,'export/reload rounds and',rounds+1,'slices PASS',flush=True)
    finally:
        save()
    return receipt


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('slicer',type=Path);parser.add_argument('output',type=Path);parser.add_argument('sources',type=Path,nargs='+')
    parser.add_argument('--export-sliced',action='store_true');parser.add_argument('--rounds',type=int,default=2);parser.add_argument('--timeout',type=float,default=180)
    args=parser.parse_args()
    run(args.slicer,args.output,args.sources,args.rounds,args.timeout,args.export_sliced)
