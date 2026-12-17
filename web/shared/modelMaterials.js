// Shared ModelMaterial records in the native fork's model_settings.config.
import {normaliseVolumeSettings,isFeatureFilament,modifierFilaments} from './volumeSettings.js';

const fail=message=>{throw Error(`Material overrides: ${message}`);};
const selectors=new Set(['extruder','wall_filament','sparse_infill_filament','solid_infill_filament','support_filament','support_interface_filament']);
const escape=value=>String(value).replace(/[&<>"'\n\r\t]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;','\n':'&#10;','\r':'&#13;','\t':'&#9;'}[c]));
function decode(value) {
  if(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);)/.test(value))fail('invalid XML entity.');
  return value.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[\da-fA-F]+);/g,(_,entity)=>{
    if(entity[0]!=='#')return {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'"}[entity];
    const n=entity[1]==='x'?parseInt(entity.slice(2),16):Number(entity.slice(1));
    if(!Number.isInteger(n)||n===0||n>0x10ffff||n>=0xd800&&n<=0xdfff)fail('invalid XML character.');
    return String.fromCodePoint(n);
  });
}
function attributes(text) {
  if(text.replace(/([^\s=<>/]+)\s*=\s*(["'])([\s\S]*?)\2/g,'').replace(/\/\s*$/,'').trim())fail('malformed XML attributes.');
  const pairs=[...text.matchAll(/([^\s=<>/]+)\s*=\s*(["'])([\s\S]*?)\2/g)].map(m=>[m[1],decode(m[3])]);
  if(new Set(pairs.map(([key])=>key)).size!==pairs.length)fail('duplicate XML attribute.');
  return Object.fromEntries(pairs);
}

export function materialReference(text) {return attributes(text).material_id||'';}
export const materialIdAttribute=id=>id?` material_id="${escape(id)}"`:'';

export function readModelMaterials(xml) {
  xml=(xml||'').replace(/<!--[\s\S]*?-->/g,'');
  const result=new Map(),tables=[...xml.matchAll(/<materials\b([^>]*)(?:\/>|>([\s\S]*?)<\/materials\s*>)/g)];
  if(tables.length>1)fail('duplicate material table.');
  if(!tables.length){if(/<materials\b/.test(xml))fail('malformed material table.');return result;}
  if(attributes(tables[0][1]).version!=='1')fail('unsupported material table version.');
  const body=tables[0][2]||'';
  const records=[...body.matchAll(/<material\b([^>]*)(?:\/>|>([\s\S]*?)<\/material\s*>)/g)];
  if(body.replace(/<material\b[^>]*(?:\/>|>[\s\S]*?<\/material\s*>)/g,'').trim())fail('unexpected material table contents.');
  for(const record of records) {
    const id=attributes(record[1]).id;
    if(!id||result.has(id))fail('invalid or duplicate material ID.');
    const pairs={attribute:[],config:[]},content=record[2]||'';
    for(const match of content.matchAll(/<metadata\b([^>]*)(?:\/>|>\s*<\/metadata\s*>)/g)) {
      const item=attributes(match[1]);
      if(!['attribute','config'].includes(item.type)||!item.key||item.value===undefined)fail('invalid material metadata.');
      if(pairs[item.type].some(([key])=>key===item.key))fail('duplicate material metadata key.');
      pairs[item.type].push([item.key,item.value]);
    }
    if(content.replace(/<metadata\b[^>]*(?:\/>|>\s*<\/metadata\s*>)/g,'').trim())fail('unexpected material metadata contents.');
    result.set(id,{attributes:Object.fromEntries(pairs.attribute),config:Object.fromEntries(pairs.config)});
  }
  return result;
}

export function applyModelMaterials(project) {
  for(const material of project.materials.values())for(const [key,value] of Object.entries(material.config))
    if(selectors.has(key)&&(!/^\d+$/.test(value)||!Number.isSafeInteger(Number(value))))fail(`invalid material filament selector ${key}.`);
  for(const meta of project.meta.values())for(const part of meta.parts||[]) {
    if(!part.materialId)continue;
    const material=project.materials.get(part.materialId);
    if(!material)fail(`undefined material reference ${part.materialId}.`);
    part.materialOriginal={extruder:part.extruder,settings:{...part.settings}};
    if(['negative_part','support_blocker','support_enforcer'].includes(part.subtype))continue;
    const settings={...part.settings},overrides=normaliseVolumeSettings(material.config);
    if(Number(overrides.extruder)>0) {
      part.extruder=Number(overrides.extruder);
      for(const key of Object.keys(settings))if(isFeatureFilament(key))delete settings[key];
    }
    for(const [key,value] of Object.entries(overrides)) {
      if(key==='extruder')continue;
      if(isFeatureFilament(key)&&Number(value)<=0)continue;
      settings[key]=value;
    }
    part.settings=settings;
  }
}

export const originalMaterialPart=part=>part?.materialOriginal?{...part,...part.materialOriginal}:part;

export function modelMaterialFilaments(project) {
  const ids=new Set();
  for(const material of project.materials?.values()||[])for(const [key,value] of Object.entries(material.config))
    if(selectors.has(key)&&Number.isInteger(Number(value))&&Number(value)>0)ids.add(Number(value));
  for(const meta of project.meta.values())for(const part of meta.parts||[])if(part.materialOriginal) {
    if(Number(part.materialOriginal.extruder)>0)ids.add(Number(part.materialOriginal.extruder));
    modifierFilaments(part.materialOriginal.settings).forEach(id=>ids.add(id));
  }
  return ids;
}

export function writeModelMaterials(materials,remap) {
  if(!materials?.size)return '';
  const body=[...materials].map(([id,material])=>{
    const items=[];
    for(const [key,value] of Object.entries(material.attributes))items.push(`<metadata type="attribute" key="${escape(key)}" value="${escape(value)}"/>`);
    for(const [key,value] of Object.entries(material.config)) {
      const mapped=selectors.has(key)&&Number(value)>0?String(remap(Number(value))):value;
      items.push(`<metadata type="config" key="${escape(key)}" value="${escape(mapped)}"/>`);
    }
    return `<material id="${escape(id)}">${items.join('')}</material>`;
  }).join('\n');
  return `<materials version="1">\n${body}\n</materials>\n`;
}

