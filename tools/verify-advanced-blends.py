"""Independent advanced-mixture archive and sliced-path checks.

archive: compares recipes, execution mode, linear gradient samples, paint and geometry.
slice: checks gradient direction or three-tool sublayers against a disabled control.
"""
import argparse
from collections import defaultdict
from hashlib import sha256
from itertools import zip_longest
import json
import math
from pathlib import Path
import re
import runpy
import zipfile

helpers=runpy.run_path(str(Path(__file__).with_name('verify-native-blends.py')))
Archive=helpers['Archive']


def modes(path):
    dialect,materials,cfg=helpers['recipes'](path)
    result={}
    if dialect=='snapmaker':
        active=[r.split(',') for r in cfg['mixed_filament_definitions'].split(';')
                if r and r.split(',')[2]!='0' and 'd1' not in r.split(',')]
        base=len(cfg['filament_colour'])
        for index,row in enumerate(active):
            gradient=next((t[3:].split('/') for t in row if t.startswith('r1/')),None)
            result[base+index+1]={'subdivide':cfg.get('dithering_local_z_mode')=='1' or gradient is not None,
                                  'gradient':tuple(map(float,gradient)) if gradient else None}
    else:
        for index,flag in enumerate(cfg['filament_is_mixed']):
            if str(flag)!='1':continue
            gradient=None
            if str(cfg.get('filament_mixed_gradient',['0']*len(cfg['filament_is_mixed']))[index])=='1':
                curve=cfg.get('filament_mixed_gradient_curve',['']*len(cfg['filament_is_mixed']))[index]
                if curve:
                    points=[list(map(float,p.split(','))) for p in curve.split('|')]
                    assert len(points)==2 and points[0][0]==0 and points[1][0]==1, 'nonlinear gradient'
                    gradient=(points[0][1],points[1][1])
                else:gradient=tuple(map(float,cfg['filament_mixed_gradient_range'][index].split(',')))
            result[index+1]={'subdivide':cfg.get('enable_mixed_color_sublayer')=='1','gradient':gradient}
    return materials,result


def archive_compare(source,output,allow_xy_translation=False):
    before,mix=modes(source);after,other=modes(output)
    assert sorted(before.values())==sorted(after.values()), 'ingredient ratios changed'
    # Resolve each virtual ID through physical ingredients, not its display color.
    def execution(materials,settings):
        return sorted((materials[id],v['subdivide'],tuple(round(v['gradient'][0]+t*(v['gradient'][1]-v['gradient'][0]),8)
                      for t in [0,.25,.5,.75,1]) if v['gradient'] else ()) for id,v in settings.items())
    assert execution(before,mix)==execution(after,other),'subdivision or sampled gradient changed'
    a,b=Archive(source),Archive(output);offset=None;maximum=0;count=0
    try:
        for pair in zip_longest(a.triangles(1),b.triangles(1)):
            assert all(item is not None for item in pair),'triangle count changed'
            (points,attrs),(actual,result)=pair
            if offset is None:offset=tuple(actual[0][i]-points[0][i] if allow_xy_translation and i<2 else 0 for i in range(3))
            error=max(abs(p[i]+offset[i]-q[i]) for p,q in zip(points,actual) for i in range(3))
            maximum=max(maximum,error);assert error<=1e-6,'relative geometry or Z changed'
            assert attrs[0]==result[0] and attrs[2:]==result[2:],'paint topology, control roles or local overrides changed'
            assert tuple(before[id] for id in attrs[1])==tuple(after[id] for id in result[1]),'paint/default recipe reference changed'
            count+=1
        assert count,'no triangles found'
        return {'triangles':count,'translation_mm':offset,'maximum_coordinate_error_mm':maximum,
                'recipes':len(mix),'sampled_execution':execution(before,mix),
                'source_sha256':sha256(Path(source).read_bytes()).hexdigest(),'output_sha256':sha256(Path(output).read_bytes()).hexdigest()}
    finally:
        a.zip.close();b.zip.close();a.model.cache_clear();b.model.cache_clear()


def sliced(path,layer_height=.2):
    feature='custom';tool=0;z=0;relative=False;previous=0
    by_z=defaultdict(lambda:defaultdict(float))
    for line in Path(path).read_text(encoding='utf-8').splitlines():
        marker=re.match(r';\s*(?:TYPE:|FEATURE:)\s*(.*)',line)
        if marker:feature=marker[1].lower()
        command=line.split(';',1)[0].strip()
        if command=='M83':relative=True
        elif command=='M82':relative=False
        change=re.match(r'T(\d+)\b',command)
        if change and int(change[1])<255:tool=int(change[1])
        e=re.search(r'\bE(-?[\d.]+)',command)
        if command.startswith('G92') and e:previous=float(e[1]);continue
        if not re.match(r'G[0123]\b',command):continue
        height=re.search(r'\bZ(-?[\d.]+)',command)
        if height:z=float(height[1])
        if not e:continue
        value=float(e[1]);delta=value if relative else value-previous;previous=value
        if delta>0 and re.search(r'\b[XY]-?[\d.]',command) and re.search(r'wall|perimeter|infill|surface|bridge',feature):
            by_z[round(z,5)][tool]+=delta
    assert by_z,'no model paths found'
    lo,hi=min(by_z),max(by_z);lower=defaultdict(float);upper=defaultdict(float)
    bins=defaultdict(set);totals=defaultdict(float)
    for height,tools in by_z.items():
        for tool,value in tools.items():
            if height<=lo+(hi-lo)/3:lower[tool]+=value
            if height>=hi-(hi-lo)/3:upper[tool]+=value
        if height>layer_height+1e-5:
            bins[math.ceil(height/layer_height-1e-6)].update(tools)
            for tool,value in tools.items():totals[tool]+=value
    share=lambda values:values.get(0,0)/(values.get(0,0)+values.get(1,0))
    return {'model_z_mm':[lo,hi],'lower_third_tool0_share':share(lower),'upper_third_tool0_share':share(upper),
            'gradient_drop':share(lower)-share(upper),'maximum_tools_per_nominal_layer':max(map(len,bins.values())),
            'layers_with_three_tools':sum(len(tools)>=3 for tools in bins.values()),'model_z_levels':len(by_z),
            'model_extrusion_shares_after_first_layer':{str(k):v/sum(totals.values()) for k,v in sorted(totals.items())}}


def slice_compare(present,disabled,kind):
    before,after=sliced(present),sliced(disabled)
    if kind=='gradient':
        assert set(before['model_extrusion_shares_after_first_layer'])=={'0','1'},'gradient used an unexpected physical tool'
        assert before['gradient_drop']>.15,'linear gradient did not change material share with height'
        assert abs(after['gradient_drop'])<.05,'disabled gradient unexpectedly varies with height'
    else:
        assert set(before['model_extrusion_shares_after_first_layer'])=={'0','1','2'},'three-component mixture used an unexpected physical tool'
        assert all(abs(before['model_extrusion_shares_after_first_layer'][str(tool)]-expected)<.03
                   for tool,expected in enumerate([.25,.35,.4])),'material shares do not match the 25/35/40 acceptance recipe'
        assert before['layers_with_three_tools']>10,'three-component subdivision is missing'
        assert after['maximum_tools_per_nominal_layer']==1,'disabled control still subdivides model layers'
    return {'kind':kind,'present':before,'disabled':after,'present_gcode_sha256':sha256(Path(present).read_bytes()).hexdigest(),
            'disabled_gcode_sha256':sha256(Path(disabled).read_bytes()).hexdigest()}


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);sub=parser.add_subparsers(dest='mode',required=True)
    a=sub.add_parser('archive');a.add_argument('source');a.add_argument('output');a.add_argument('--allow-xy-translation',action='store_true')
    s=sub.add_parser('slice');s.add_argument('present');s.add_argument('disabled');s.add_argument('--kind',choices=['gradient','subdivision'],required=True)
    args=parser.parse_args()
    print(json.dumps(archive_compare(args.source,args.output,args.allow_xy_translation) if args.mode=='archive'
                     else slice_compare(args.present,args.disabled,args.kind),indent=2))
