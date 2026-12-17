"""Check the prepared native-fork slices with physical-tool G-code measurements."""
import argparse
from collections import defaultdict
from hashlib import sha256
import json
from pathlib import Path
import runpy

HERE = Path(__file__).parent
curve = runpy.run_path(str(HERE / 'verify-gradient-curves.py'))
features = runpy.run_path(str(HERE / 'verify-slice-features.py'))


def verify(directory, stock=None):
    root = Path(directory)
    runs = json.loads((root / 'runs.json').read_text())
    assert len(runs['runs']) == 18, 'expected the complete prepared corpus'
    for record in runs['runs']:
        path = root / Path(record['file']).stem / 'plate_1.gcode'
        assert record['exit_code'] == 0 and record['gcode_exists'], 'slice did not complete successfully'
        assert sha256(path.read_bytes()).hexdigest() == record['gcode_sha256'], 'G-code changed after slicing'
        header='\n'.join(path.read_text(encoding='utf8').splitlines()[:10])
        assert '2.5.0-native-gradients.1' in header, 'runtime identity is not the qualified native fork'
    gcode = lambda name: root / name / 'plate_1.gcode'
    results = []
    for mode, kind in [('smooth', 'curve'), ('custom', 'custom')]:
        results.append(curve['compare'](gcode('cube-' + mode + '-object'), gcode('cube-linear-object'), kind))
        moves = curve['paths'](gcode('cube-' + mode + '-object-disabled'))
        tools, layers = defaultdict(float), defaultdict(float)
        for start, end, tool, amount in moves:
            tools[tool] += amount
            layers[end['Z']] += amount
        total = sum(tools.values())
        control, quantization_bound = tools[0] / total, max(layers.values()) / total
        # r0 retains native m0 LayerCycle. A narrow Z band can contain an odd
        # number of alternating layers; bound the whole-model result by one
        # measured layer rather than assuming 50/50 inside every window.
        assert abs(control - .5) <= quantization_bound + 1e-9, 'disabled curve changed the static recipe'
        results.append({'disabled_curve': mode, 'whole_model_first_ingredient_share': control,
                        'one_layer_quantization_bound': quantization_bound})
    assert curve['paths'](gcode('cube-smooth-object-disabled')) == curve['paths'](gcode('cube-custom-object-disabled')), \
        'inactive curve anchors changed the physical outer-wall paths'
    for mode in ['linear', 'smooth', 'custom']:
        results.append(curve['compare'](gcode('parts-' + mode + '-part'), gcode('parts-' + mode + '-object'), 'parts'))
    results.append(curve['compare'](gcode('parts-custom-part-walls'), gcode('parts-custom-object-walls'), 'parts'))
    normal = curve['shares'](gcode('cube-custom-object'), 'cube')['cube']
    reversed_share = curve['shares'](gcode('cube-custom-reversed'), 'cube')['cube']
    assert abs(normal + reversed_share - 1.) < .01, 'curve share did not follow the ordered first ingredient'
    results.append({'normal_tool_0_share': normal, 'reversed_tool_0_share': reversed_share})
    totals = []
    for name in ['painted-custom', 'painted-custom-linear-control']:
        raw = features['summarize'](gcode(name))
        outer = {key: value for key, value in raw.items() if key.split('|')[0].lower() in ['outer wall', 'external perimeter']}
        assert outer, 'no painted-model outer walls'
        total = sum(outer.values())
        totals.append({key: value / total for key, value in outer.items()})
    assert totals[0].keys() == totals[1].keys(), 'painted-model physical tools changed'
    difference = max(abs(totals[0][key] - totals[1][key]) for key in totals[0])
    assert difference > .01, 'painted-model nonlinear curve did not change physical extrusion shares'
    results.append({'painted_outer_wall_shares': totals, 'maximum_share_change': difference})
    if stock:
        for name, kind in [('cube-linear-object-stock-control', 'cube'), ('parts-linear-object-stock-control', 'parts')]:
            before = curve['shares'](Path(stock) / name / 'plate_1.gcode', kind)
            after = curve['shares'](gcode(name), kind)
            maximum = max(abs(before[key] - after[key]) for key in before)
            assert maximum < .015, 'legacy linear material shares changed'
            results.append({'legacy_linear': name, 'stock': before, 'fork': after, 'maximum_share_change': maximum})
    return {'runtime': runs['engines']['snapmaker'], 'accepted_slices': len(runs['runs']), 'comparisons': results}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory')
    parser.add_argument('--stock')
    args = parser.parse_args()
    print(json.dumps(verify(args.directory, args.stock), indent=2))
