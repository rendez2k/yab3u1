"""Measure nonlinear curves and independent part domains in prepared acceptance files.

Only moving outer-wall extrusion counts. The prepared fixture contains three
separated boxes in ascending Y order, with heights 25, 37.5 and 12.5 mm.
Both endpoints of a segment must remain inside one box's Y interval.
"""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import re
from hashlib import sha256
from itertools import zip_longest
import runpy


def archive(source,output):
    helpers=runpy.run_path(str(Path(__file__).with_name('verify-native-blends.py')))
    kind,before,cfg=helpers['recipes'](source);target,after,converted=helpers['recipes'](output)
    assert kind==target=='bambu','expected Bambu/Orca native arrays'
    assert before==after,'recipe ingredients or reference IDs changed'
    for key in cfg:
        if key.startswith('filament_mixed_') or key=='enable_mixed_color_sublayer':
            assert cfg[key]==converted.get(key),f'{key} changed'
    a,b=helpers['Archive'](source),helpers['Archive'](output);offset=None;count=0;maximum=0
    try:
        for pair in zip_longest(a.triangles(1),b.triangles(1)):
            assert all(item is not None for item in pair),'triangle count changed'
            (ps,attrs),(qs,other)=pair
            if offset is None:offset=(qs[0][0]-ps[0][0],qs[0][1]-ps[0][1],0)
            error=max(abs(p[i]+offset[i]-q[i]) for p,q in zip(ps,qs) for i in range(3))
            maximum=max(maximum,error)
            assert error<=1e-6,'relative geometry or Z changed'
            assert attrs==other,'paint, defaults, controls or local settings changed'
            count+=1
        assert count,'no triangles'
        return {'triangles':count,'xy_translation_mm':offset[:2],'maximum_coordinate_error_mm':maximum,
                'source_sha256':sha256(Path(source).read_bytes()).hexdigest(),
                'output_sha256':sha256(Path(output).read_bytes()).hexdigest()}
    finally:
        a.zip.close();b.zip.close();a.model.cache_clear();b.model.cache_clear()


def paths(file, *, expected_tools=(0, 1), features=('outer wall', 'external perimeter')):
    xyz=dict(X=0.,Y=0.,Z=0.);tool=0;feature='custom';relative=False;previous=0
    result=[]
    for line in Path(file).read_text(encoding='utf8').splitlines():
        marker=re.match(r';\s*(?:TYPE:|FEATURE:)\s*(.*)',line)
        if marker:feature=marker[1].lower()
        command=line.split(';',1)[0].strip()
        if command=='M83':relative=True
        elif command=='M82':relative=False
        change=re.match(r'T(\d+)\b',command)
        if change and int(change[1])<255:tool=int(change[1])
        v={k:float(n) for k,n in re.findall(r'([XYZE])(-?[\d.]+)',command)}
        if command.startswith('G92'):
            if 'E' in v:previous=v['E']
            xyz.update({k:v[k] for k in 'XYZ' if k in v});continue
        if not re.match(r'G[0123]\b',command):continue
        start=dict(xyz);xyz.update({k:v[k] for k in 'XYZ' if k in v})
        delta=v.get('E',0) if relative else v.get('E',previous)-previous
        if 'E' in v:previous=v['E']
        if delta>0 and sum((end-start[k])**2 for k,end in xyz.items() if k in 'XY')>1e-12 and feature in features:
            result.append((start,dict(xyz),tool,delta))
    assert result,'no moving outer-wall extrusion'
    if expected_tools is not None:
        assert {r[2] for r in result}==set(expected_tools),'expected both ingredients and no extra tools'
    return result


def shares(file,kind):
    moves=paths(file);minimum=min(end['Y'] for _,end,_,_ in moves)
    buckets=defaultdict(lambda:defaultdict(float))
    for start,end,tool,amount in moves:
        if not 5<end['Z']<8:continue
        if kind=='cube':name='cube'
        else:
            # Derive the global bed translation from the paths. The pinned
            # source boxes have 38.4916665 mm Y separation and 25 mm width.
            classify=lambda y: 0 if y-minimum<31.5 else 1 if y-minimum<70 else 2
            if classify(start['Y'])!=classify(end['Y']):continue
            name=['25mm','37.5mm','12.5mm'][classify(end['Y'])]
        buckets[name][tool]+=amount
    expected={'cube'} if kind=='cube' else {'25mm','37.5mm','12.5mm'}
    assert set(buckets)==expected,'missing fixture region'
    return {name:values[0]/sum(values.values()) for name,values in buckets.items()}


def compare(enabled,control,kind):
    a=shares(enabled,'cube' if kind in ('curve','custom') else 'parts')
    b=shares(control,'cube' if kind in ('curve','custom') else 'parts')
    if kind=='curve':
        assert a['cube']-b['cube']>.04,'smooth curve was flattened to linear'
    elif kind=='custom':
        assert b['cube']-a['cube']>.12,'custom stop was ignored or flattened to its endpoints'
    else:
        assert max(b.values())-min(b.values())<.015,'object-domain control already differs by part'
        assert a['37.5mm']-a['25mm']>.03,'25 mm part did not restart its own gradient'
        assert a['25mm']-a['12.5mm']>.10,'12.5 mm part did not restart its own gradient'
    return {'kind':kind,'enabled':a,'control':b,
            'enabled_sha256':sha256(Path(enabled).read_bytes()).hexdigest(),
            'control_sha256':sha256(Path(control).read_bytes()).hexdigest()}


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('enabled');p.add_argument('control')
    p.add_argument('--kind',choices=['curve','custom','parts','archive'],required=True);a=p.parse_args()
    print(json.dumps(archive(a.enabled,a.control) if a.kind=='archive' else compare(a.enabled,a.control,a.kind),indent=2))
