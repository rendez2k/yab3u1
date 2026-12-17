"""Check gradient domains, physical paint and fuzzy texture after GUI saves."""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import runpy

helpers = runpy.run_path(str(Path(__file__).with_name('verify-painted-gradients.py')))


def run(root):
    root = Path(root)
    output = root / 'toolpath-checks.json'
    assert not output.exists(), 'use a fresh result file'
    results = {}
    smooth = helpers['measure'](helpers['paths'](root / 'verify-painted/slice-0/plate_1.gcode', expected_tools=None))
    for name in ['shared', 'height', 'painted', 'fuzzy', 'enums']:
        rows = []
        for index in range(3):
            moves = helpers['paths'](root / f'verify-{name}/slice-{index}/plate_1.gcode', expected_tools=None)
            actual = helpers['measure'](moves, zone='right' if name == 'painted' else None)
            shares = actual['shares']
            assert shares['37.5mm'] - shares['25mm'] > .03, name + ' lost its tall part domain'
            assert shares['25mm'] - shares['12.5mm'] > .10, name + ' lost its short part domain'
            assert all(tools == [0, 1] for tools in actual['tools'].values()), name + ' lost its gradient tools'
            row = {'first_ingredient_share': shares, 'physical_tools': actual['tools']}
            if name == 'painted':
                physical = helpers['measure'](moves, zone='left')
                assert all(tools == [2] for tools in physical['tools'].values()), 'physical paint was overwritten'
                row['opposite_physical_zone_tools'] = physical['tools']
            if name == 'fuzzy':
                texture = {}
                for part, points in actual['samples'].items():
                    ordinary = smooth['samples'][part]
                    low, high = min(x for x, y in ordinary), max(x for x, y in ordinary)
                    outside = sum(x < low - .03 or x > high + .03 for x, y in points)
                    assert len(points) > 2 * len(ordinary), 'fuzzy subdivisions lost'
                    assert outside > 20, 'fuzzy displacement lost'
                    texture[part] = {'vertices': len(points), 'smooth_vertices': len(ordinary), 'outward_displaced_vertices': outside}
                row['texture'] = texture
            rows.append(row)
        results[name] = rows
    parrot = []
    for index in range(3):
        totals = defaultdict(float)
        moves = helpers['paths'](root / f'verify-parrot/slice-{index}/plate_1.gcode', expected_tools=None)
        for _, _, tool, amount in moves:
            totals[tool] += amount
        del moves
        parrot.append({tool: amount / sum(totals.values()) for tool, amount in sorted(totals.items())})
    assert all(set(row) == {0, 1, 2, 3} for row in parrot), 'parrot lost a physical tool'
    maximum = max(abs(row[tool] - parrot[0][tool]) for row in parrot[1:] for tool in row)
    assert maximum < .001, 'parrot outer-wall tool shares changed by over 0.1 percentage points'
    results['parrot'] = {'outer_wall_tool_shares': parrot, 'maximum_share_difference': maximum}
    output.write_text(json.dumps(results, indent=2) + '\n', encoding='utf8')
    print('All 18 source/GUI-save slices retain measured domains, paint and texture')
    return results


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    run(parser.parse_args().directory)
