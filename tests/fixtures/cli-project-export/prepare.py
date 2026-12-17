"""Create an enum-vector save/reload case without changing source geometry."""
from pathlib import Path
import json
import sys
import zipfile
source=Path(__file__).resolve().parent.parent/'native-material-overrides/shared-gradient.3mf'
output=Path(sys.argv[1])
assert not output.exists(), 'use a fresh output file'
with zipfile.ZipFile(source) as archive:entries={n:archive.read(n) for n in archive.namelist()}
key='Metadata/project_settings.config';settings=json.loads(entries[key])
settings.update(nozzle_volume_type=['standard','high_flow','standard','high_flow'],
                filament_volume_type=['high_flow','standard','standard','high_flow'],
                cooling_slowdown_logic=['consistent_surface','uniform_cooling','consistent_surface','uniform_cooling'],
                filament_z_hop_types=['nil','Slope Lift','Normal Lift','Spiral Lift'])
entries[key]=json.dumps(settings).encode()
with zipfile.ZipFile(output,'w',zipfile.ZIP_DEFLATED) as archive:
    for name,data in entries.items():archive.writestr(name,data)
