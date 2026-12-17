// Versioned printer setups only. Never store a source model, its slot mapping or quantities.
export const TARGET_LIBRARY_KEY = 'yab3d-printer-targets-v1';
export const MAX_TARGET_LIBRARY_BYTES = 1024 * 1024;
const formats = ['snapmaker','bambu','orca','prusa'];
const clone = value => JSON.parse(JSON.stringify(value));
const nameOf = value => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 80 || /[\u0000-\u001f\u007f]/.test(value)) throw Error('Use a name of 1 to 80 characters without control characters.');
  return value.trim();
};
const idOf = value => {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(value)) throw Error('Invalid saved target or group ID.');
  return value;
};
const plain = value => value && typeof value === 'object' && !Array.isArray(value);
const bool = (value, fallback) => value === undefined ? fallback : typeof value === 'boolean' ? value : (()=>{throw Error('Invalid saved target switch.');})();

export function targetSettings(value) {
  if (!plain(value) || !formats.includes(value.target)) throw Error('Choose a supported target format.');
  const capacity = value.capacity ?? null;
  if (capacity !== null && (!Number.isInteger(capacity) || capacity < 1 || capacity > 64)) throw Error('Saved capacity must be 1 to 64 inputs.');
  const width = value.width ?? 270, depth = value.depth ?? 270;
  if (![width,depth].every(n=>Number.isFinite(n) && n>0 && n<=10000)) throw Error('Invalid saved planning area.');
  const u1Nozzle = value.u1Nozzle ?? 'auto', supportMode = value.supportMode ?? 'auto';
  if (!['auto','0.2','0.4','0.6','0.8'].includes(u1Nozzle) || !['auto','on','off'].includes(supportMode)) throw Error('Invalid saved nozzle or support choice.');
  const setup = value.target === 'bambu' ? value.bambuSetup : null;
  if (value.target === 'bambu' && (!plain(setup) || !plain(setup.machine) || !plain(setup.process) || !plain(setup.bed)))
    throw Error('Choose a complete Bambu printer and nozzle before saving a target.');
  if(setup && (typeof setup.machine.name!=='string' || !setup.machine.name || typeof setup.process.name!=='string'
      || !setup.process.name || !plain(setup.materials) || !['width','depth'].every(key=>Number.isFinite(setup.bed[key]) && setup.bed[key]>0 && setup.bed[key]<=10000)))
    throw Error('Saved Bambu profile snapshot is incomplete.');
  if(setup?.bed.keepoutBoxes && (!Array.isArray(setup.bed.keepoutBoxes) || setup.bed.keepoutBoxes.length>100
      || setup.bed.keepoutBoxes.some(box=>!plain(box) || !['min','max'].every(key=>Array.isArray(box[key]) && box[key].length===2 && box[key].every(Number.isFinite))
        || box.min.some((n,i)=>n>box.max[i]))))throw Error('Invalid saved printer exclusion boxes.');
  const profiles = value.filamentProfiles ?? [];
  if (!Array.isArray(profiles) || profiles.length > 64 || profiles.some(p=>p!==null && (!plain(p) || typeof p.name!=='string' || !p.name
      || typeof p.type!=='string' || !p.type || !plain(p.values)))) throw Error('Invalid saved filament profiles.');
  return {target:value.target,capacity:value.target==='snapmaker'?4:capacity,width,depth,u1Nozzle,supportMode,
    nativeGradientFork:bool(value.nativeGradientFork,false),carrySettings:bool(value.carrySettings,true),
    preserveSourceSettings:bool(value.preserveSourceSettings,true),bambuSetup:setup?clone(setup):null,
    filamentProfiles:clone(profiles)};
}

export function capturePrinterTarget(session) {
  if (session.bambuError || session.capacityError || session.layoutProblem) throw Error(session.bambuError || session.capacityError || session.layoutProblem);
  return targetSettings({...session,capacity:session.inputCapacity(),width:session.layout.width,depth:session.layout.depth});
}

export function validateTargetLibrary(value) {
  if (!plain(value) || value.version !== 1 || !Array.isArray(value.targets) || !Array.isArray(value.groups)) throw Error('Unsupported printer-target library.');
  if (value.targets.length>100 || value.groups.length>30) throw Error('The limit is 100 targets and 30 groups.');
  const ids = new Set();
  const unique = id => {idOf(id);if(ids.has(id))throw Error('Duplicate target or group ID.');ids.add(id);return id;};
  const targets = value.targets.map(t=>({id:unique(t.id),name:nameOf(t.name),settings:targetSettings(t.settings)}));
  const targetIds = new Set(targets.map(t=>t.id));
  const groups = value.groups.map(g=>{
    if(!Array.isArray(g.targetIds) || g.targetIds.length>100 || new Set(g.targetIds).size!==g.targetIds.length || g.targetIds.some(id=>!targetIds.has(id)))
      throw Error('A group contains duplicate or missing targets.');
    return {id:unique(g.id),name:nameOf(g.name),targetIds:[...g.targetIds]};
  });
  const result = {version:1,targets,groups};
  if (new TextEncoder().encode(JSON.stringify(result)).length > MAX_TARGET_LIBRARY_BYTES) throw Error('Saved target library exceeds 1 MB.');
  return result;
}

export function createPrinterTargetStore(storage = globalThis.localStorage) {
  let previous;
  return {
    load() {
      const raw = storage.getItem(TARGET_LIBRARY_KEY);
      if(raw!==null && new TextEncoder().encode(raw).length>MAX_TARGET_LIBRARY_BYTES)throw Error('Saved target library exceeds 1 MB.');
      const result = raw === null ? {version:1,targets:[],groups:[]} : validateTargetLibrary(JSON.parse(raw));
      previous = raw;
      return result;
    },
    save(value) {
      const result = validateTargetLibrary(value);
      if(previous===undefined) throw Error('Load saved targets before changing them.');
      if(storage.getItem(TARGET_LIBRARY_KEY)!==previous) throw Error('Saved targets changed in another tab. Refresh saved targets before saving.');
      const raw=JSON.stringify(result);
      storage.setItem(TARGET_LIBRARY_KEY,raw); // Failed writes must leave the previous library usable.
      previous=raw;
      return result;
    },
  };
}

export function removePrinterTarget(library,id) {
  return validateTargetLibrary({...library,targets:library.targets.filter(t=>t.id!==id),
    groups:library.groups.map(g=>({...g,targetIds:g.targetIds.filter(key=>key!==id)}))});
}

export function groupPrinterTargets(library,id) {
  const data=validateTargetLibrary(library), group=data.groups.find(g=>g.id===id);
  if(!group || !group.targetIds.length)throw Error('Choose a saved group containing at least one target.');
  return group.targetIds.map(key=>data.targets.find(t=>t.id===key));
}

// Apply to an isolated export session. Current model selections and layout quantities remain model-specific.
export function configurePrinterTarget(session,value) {
  const settings=targetSettings(value);
  session.setTarget(settings.target);
  session.setBambuSetup(settings.bambuSetup,settings.target==='bambu');
  session.setLayout({width:settings.width,depth:settings.depth});
  session.genericArea={width:settings.width,depth:settings.depth};
  for(const key of ['u1Nozzle','supportMode','nativeGradientFork','carrySettings','preserveSourceSettings','filamentProfiles'])
    session[key]=structuredClone(settings[key]);
  if(settings.target!=='snapmaker')session.setInputCapacity(settings.capacity);
  session.keepAllSignature=null; // A previous model's capacity acknowledgement never belongs to a printer preset.
}
