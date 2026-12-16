// The recolour page's heavy work, off the UI thread.
//
// Reading the ZIP, parsing the project, assessing a selection, preparing preview
// geometry and writing the export are all whole-XML jobs; on a 1.3M-triangle
// project they take seconds and would freeze the page if they ran on the UI
// thread.  This worker keeps the archive and the parsed project to itself and
// hands back only what the page draws or shows: lightweight metadata once, and
// transferable typed arrays for the geometry.
//
// Same-origin module worker: no CDN, no uploads, nothing leaves the machine.

import { readZip, writeZip } from "../zip.js";
import * as project from "./project.js";
import { cluster, clusterWithinBudget } from "./simplify.js";
import { encodePng } from "./png.js";
import { downscale, renderIso } from "./raster.js";
import { applyDualWall } from "./dualWall.js";
import { applyTopInterweave } from "./topInterweave.js";
import { applyFineBlend } from "./fineBlend.js";
import { applyInnerWallMix } from "./innerWallMix.js";
import { applySpeckCleanup, inspectPaint } from "./paintSpecks.js";
import { layoutOffsets, planLayout } from "./layout.js";
import { surfaceAreas } from './surfaceWeights.js';
import {exportComparisonJob} from './comparisonExport.js';
import {focusFingerprint} from './focusRegions.js';
import {planProjectPlates,projectPalette,buildProjectPlate,mergeNativePlates} from './multiPlateProject.js';

async function plateThumbnail(job,size=512) {
  const current=instanceView(job.plateId,job.ids,job.settings.layout);
  const colours=Object.fromEntries(job.plan.physical.map((r,i)=>[i+1,r.color]));
  const image=renderIso(current.positions,colourFacets(current.states,colours,job.plan.mapping),{size});
  const small=downscale(image,128);
  return {main:await encodePng(image.data,image.width,image.height),small:await encodePng(small.data,small.width,small.height),plateName:job.name};
}

// Preview detail level, in triangles: a small fixture is drawn verbatim, a big
// model is clustered down to this so the picture stays a recognisable surface
// instead of a scatter of kept triangles.
let PREVIEW_TARGET = 60000, previewBudget=120000;

let loaded = null;            // {entries, project, meta}
let geometry = null;          // {key, positions, states, meta} of the last preview
let geometrySeq = 0;          // identity the page acks with `haveGeometry`

function post(message, transfer) {
  self.postMessage(message, transfer || []);
}

function metaOf(parsed) {
  return {
    kind: parsed.kind,
    sourcePrinter: parsed.sourcePrinter || '',
    title: parsed.title || "",
    paletteCount: parsed.paletteCount,
    paletteSource: parsed.paletteSource,
    colors: parsed.colors.slice(),
    types: parsed.types.slice(),
    nativeBlends: parsed.mixtures?.present ? parsed.mixtures : null,
    baseExtruder: parsed.baseExtruder,
    warnings: parsed.warnings.slice(),
    negativeVolumes: project.hasNegativeVolumes(parsed),
    // Modifier volumes that name a filament: a logo or inlay coloured without paint.
    filamentModifiers: [...parsed.meta.values()].reduce((n,meta)=>n+(meta.parts||[]).filter(part=>part.subtype==='modifier_part'&&Number(part.extruder)>0).length,0),
    customLayerActions: [...parsed.entries].some(([name,bytes])=>/custom_gcode_per_(?:layer|print_z)\.xml$/i.test(name) && /<(?:layer|code)\b/.test(new TextDecoder().decode(bytes))),
    // The narrow slice the optional preservation control may carry; null when the
    // source states nothing.
    sourceSettings: parsed.sourceSettings || null,
    filamentProfiles: parsed.filamentProfiles || [],
    colourPlan:parsed.colourPlan || null,
    // Per-object intent, for files whose settings live on the objects (our own
    // standard output does this): the opt-in must stay usable on reimport.
    objectSettings: [...parsed.meta.values()]
      .filter((entry) => entry.settings)
      .map((entry) => ({ id: String(entry.id), name: entry.name || "",
                         settings: entry.settings })),
    plates: parsed.plates.map((plate) => ({
      id: plate.id, name: plate.name,
      objectIds: (plate.entries && plate.entries.length
        ? plate.entries.map((entry) => entry.id) : plate.objectIds).slice(),
      entries: (plate.entries || []).map((entry) => ({
        id: entry.id, instanceId: entry.instanceId === undefined ? null
          : entry.instanceId,
      })),
    })),
    objects: [...parsed.objects.values()].map((object) => ({
      id: String(object.id), hasMesh: Boolean(object.hasMesh),
      components: object.components.map((component) => ({
        path: component.path, objectid: component.objectid,
        transform: component.transform,
      })),
    })),
    meta: [...parsed.meta.values()].map((entry) => ({
      id: String(entry.id), name: entry.name || "",
      extruder: entry.extruder === undefined ? null : entry.extruder,
      subtype: entry.subtype || "normal_part",
      parts: (entry.parts || []).map((part) => ({
        id: String(part.id), name: part.name || "",
        extruder: part.extruder === undefined ? null : part.extruder,
        subtype: part.subtype || "normal_part",
        firstid: part.firstid === undefined ? null : part.firstid,
        lastid: part.lastid === undefined ? null : part.lastid,
      })),
    })),
    items: parsed.items.map((item) => ({
      objectid: String(item.objectid), transform: item.transform,
      printable: item.printable !== false,
    })),
  };
}

// ------------------------------------------------------------ simplification --

const rgb = (hex) => [parseInt(hex.slice(1, 3), 16) / 255,
                      parseInt(hex.slice(3, 5), 16) / 255,
                      parseInt(hex.slice(5, 7), 16) / 255];

/** Colours for a cached geometry under one palette/mapping: no XML, no parsing. */
function colourFacets(states, colours, mapping) {
  const out = new Float32Array(states.length * 9);
  let at = 0;
  for (let i = 0; i < states.length; i += 1) {
    const state = states[i];
    let channels;
    if (state < 0) {
      channels = [0.69, 0.19, 0.38];
    } else {
      const target = state === 0 ? 1 : (mapping ? (mapping[state] ?? state) : state);
      channels = rgb(colours[target] || "#FFFFFF");
    }
    for (let corner = 0; corner < 3; corner += 1) {
      out[at] = channels[0];
      out[at + 1] = channels[1];
      out[at + 2] = channels[2];
      at += 3;
    }
  }
  return out;
}

/** The soup the page draws: simplified once per selection, recoloured after that.
 *
 * A palette, recipe or Original/Result change reuses the geometry and the facet
 * state list, so it costs one pass over ~60k facets instead of another whole-XML
 * parse.  Only a different plate/object selection re-reads the model.
 */
function preparePreview(plateId, objectIds, mode, colors, mapping, haveGeometry,
                        estimate, layout) {
  const original = mode === "original";
  let current, layoutWarning = '';
  try {
    current = instanceView(plateId, objectIds,
                           layout ? { ...layout, estimate } : null);
  } catch (error) {
    if (error.code !== 'LAYOUT_DOES_NOT_FIT') throw error;
    // A rejected print arrangement must not hide the source model. This is
    // deliberately only an interactive preview: export and saved thumbnails
    // still call the strict layout path. Do not restore removed objects.
    const visible = project.selectionFootprints(loaded.project, plateId, objectIds)
      .filter(part => (layout?.quantities?.[part.objectId] ?? 1) > 0)
      .map(part => part.objectId);
    if (!visible.length) throw error;
    current = instanceView(plateId, visible, null);
    layoutWarning = 'Layout does not fit this plate. Showing the remaining source objects in their original positions; extra copies are not arranged. Choose a different printer or adjust Layout before exporting.';
  }
  const had = current.reused;
  // One colour lookup per facet: a palette, recipe, layout or Original/Result
  // change is a pass over the view's facets, never another parse.
  const colours = colourFacets(current.states, colors || {},
                               original ? null : mapping);
  // The page says which geometry it already holds.  Only when that is *this*
  // geometry can the positions be left out; otherwise they are sent (and then
  // the buffer is detached here, which is why this is driven by the page's ack
  // rather than by a "sent once" flag).
  // Sending a *copy* keeps the worker's own geometry intact: a transferred
  // buffer is detached, and a later request (or a request whose reply the page
  // discarded) must still be able to supply the positions again.
  const sendPositions = haveGeometry !== current.id;
  return {
    geometryId: current.id,
    layoutWarning,
    pickRanges: current.pickRanges || [],
    positions: sendPositions ? current.positions.slice() : null,
    sourceFaces: sendPositions ? current.sourceFaces.slice() : null,
    sourceStates: sendPositions ? current.states.slice() : null,
    colors: colours,
    triangles: current.triangles,
    subdivided: current.subdivided,
    unknown: current.unknown,
    simplified: current.simplified,
    total: current.total,
    full: current.total,
    soup_triangles: current.soupTriangles,
    reused: had,
    prepare_ms: current.ms,
  };
}

/** The simplified surface for one selection, colours computed later by facet.
 *
 * The *whole* selection is streamed into typed arrays: clustering has to start
 * from the real surface, not from something already thrown away.  The result is
 * cached, so a palette change and a thumbnail both reuse one preparation.
 */
function buildGeometry(key, plateId, objectIds, estimate) {
  const started = Date.now();
  const soup = project.previewSoup(loaded.project, plateId, objectIds, {}, null,
                                   Infinity, { full: true, estimate });
  const simple = cluster(soup.positions, soup.colors, soup.states, PREVIEW_TARGET);
  const positions=floatsOf(simple.positions),states=Int32Array.from(simple.states || []);
  return {
    id: (geometrySeq += 1),
    surfaceAreas: surfaceAreas(soup.positions, soup.states),
    key,
    positions,focusKey:`${key}|${focusFingerprint(positions,states)}`,
    // The buffer is detached the moment it is transferred, so the count has to
    // be remembered here rather than read back from the array later.
    triangleCount: simple.positions.length / 9,
    states,
    simplified: simple.simplified,
    subdivided: soup.subdivided,
    unknown: soup.unknown,
    total: soup.total,
    soupTriangles: soup.triangles,
    ms: Date.now() - started,
  };
}

/** The cached *single-copy* geometry for a selection.
 *
 * The key deliberately excludes the layout: a spacing or copy change must reuse
 * this, never re-read the model.  Copies are assembled from it by `instanceView`.
 */
/** Painted surface area per source colour for a selection, summed from each object's own
 * cached geometry: removing or restoring an object reads no mesh again. */
function selectionSurfaceAreas(plateId, objectIds) {
  const ids = objectIds && objectIds.length ? objectIds.map(String) : project.eligibleObjects(loaded.project, plateId);
  const total = {};
  for (const objectId of ids) {
    const id = `${plateId}|${objectId}`;
    if (!objectGeometry.has(id)) { objectGeometry.set(id, buildGeometry(id, plateId, [objectId])); self.__geometryBuilds = ++geometryBuilds; }
    for (const [state, area] of Object.entries(objectGeometry.get(id).surfaceAreas)) total[state] = (total[state] || 0) + area;
  }
  return total;
}
function ensureGeometry(plateId, objectIds, estimate) {
  const key = `${plateId}|${(objectIds || []).join(",")}`;
  if (geometry && geometry.key === key) return geometry;
  geometry = buildGeometry(key, plateId, objectIds, estimate);
  geometryBuilds += 1;
  self.__geometryBuilds = geometryBuilds;
  return geometry;
}

let geometryBuilds = 0;
let boundsCache = null;
let viewCache = null;
let detailCache = null;
let objectGeometry = new Map();
let simplifiedCache = new Map();

function objectView(plateId, objectIds, layout) {
  const key = `${plateId}|${(objectIds||[]).join(',')}|${JSON.stringify(layout)}`;
  if (viewCache?.key === key) return {...viewCache.view,reused:true};
  const {instances,plan,bounds} = project.layoutInstances(loaded.project,plateId,objectIds,layout);
  const visibleIds=[...new Set(instances.map(([id])=>id))];
  const footprints=project.selectionFootprints(loaded.project,plateId,visibleIds);
  const offsets=plan && !plan.placements ? layoutOffsets(bounds,plan,layout.centre || [0,0]) : [[0,0,0]];
  const placements=plan?.placements || offsets.flatMap(offset=>footprints.map(f=>({objectId:f.objectId,offset})));
  const parts = placements.map(p=>{
    const id = `${plateId}|${p.objectId}`;
    if (!objectGeometry.has(id)) {
      objectGeometry.set(id,buildGeometry(id,plateId,[p.objectId]));
      self.__geometryBuilds=++geometryBuilds;
    }
    const base = objectGeometry.get(id);
    return {base,offset:p.offset,objectId:p.objectId};
  });
  const total = parts.reduce((n,p)=>n+p.base.triangleCount,0), meshes = new Map();
  for (const p of parts) {
    const budget = Math.max(1,Math.floor(previewBudget*p.base.triangleCount/Math.max(1,total)));
    const id = `${p.base.id}|${budget}`;
    if (!meshes.has(id)) {
      // Removing an object or changing a quantity shifts every other object's share of the
      // preview budget a little. A mesh already simplified to between half of the new budget
      // and all of it is kept, so the remaining objects are not simplified again.
      const kept = simplifiedCache.get(p.base.id);
      if (kept && kept.budget <= budget && kept.budget >= budget / 2) meshes.set(id, kept.mesh);
      else { const mesh = clusterWithinBudget(p.base.positions,p.base.states,budget); simplifiedCache.set(p.base.id,{budget,mesh}); meshes.set(id,mesh); }
    }
    p.mesh = meshes.get(id);
  }
  const length = parts.reduce((n,p)=>n+p.mesh.positions.length,0);
  const positions = new Float32Array(length), states = new Int32Array(length/9), sourceFaces=new Uint32Array(length/9);
  let at = 0;
  const pickRanges=[];
  for (const {mesh,offset,objectId,base} of parts) {
    pickRanges.push({objectId,focusKey:base.focusKey,start:at/3,count:mesh.positions.length/3});
    for(let i=0;i<mesh.positions.length;i++) positions[at+i] = mesh.positions[i]+offset[i%3];
    for(let f=0;f<mesh.states.length;f++)sourceFaces[at/9+f]=mesh.sourceFaces?.[f]??f;
    states.set(mesh.states,at/9); at+=mesh.positions.length;
  }
  const view = {id:++geometrySeq,positions,states,sourceFaces,pickRanges,triangles:length/9,simplified:true,
    subdivided:parts.reduce((n,p)=>n+p.base.subdivided,0),unknown:parts.reduce((n,p)=>n+p.base.unknown,0),
    total:parts.reduce((n,p)=>n+p.base.total,0),soupTriangles:length/9,ms:0,reused:false,
    copies:plan?.copies || 1,capacity:plan?.capacity,planCopies:plan?.copies || 1};
  viewCache = {key,view}; return view;
}

/** The selection's exact bounds, cached per selection. */
function ensureBounds(plateId, objectIds) {
  const key = `${plateId}|${(objectIds || []).join(",")}`;
  if (boundsCache && boundsCache.key === key) return boundsCache.box;
  const box = project.selectionBounds(loaded.project, plateId, objectIds);
  boundsCache = { key, box };
  return box;
}

/**
 * The per-copy view of the cached geometry: the copies come from the shared
 * layout plan, applied to the *simplified* preview data, so a big copy count can
 * never expand the source mesh before simplification.  Every copy is represented;
 * a facet budget selects a rebuilt surface for each copy.
 */
function instanceView(plateId, objectIds, layout) {
  return objectView(plateId,objectIds,layout);
}

/** The layout part of a geometry cache key: a spacing edit must not reuse a
 *  picture drawn for a different number of copies. */
function layoutKey(layout) {
  if (!layout) return "single";
  return `${layout.copies}|${layout.spacing}|${layout.width}|${layout.depth}`
    + `|${layout.tower ? 1 : 0}|${JSON.stringify(layout.towerBox || null)}`
    + `|${layout.padding || 0}|${layout.extraHeight || 0}`;
}

function floatsOf(array) {
  return array instanceof Float32Array ? array : Float32Array.from(array);
}

/** Buffers to hand over with a preview: colours always, positions only once. */
function transferOf(preview) {
  const out = [];
  if (preview.positions) out.push(preview.positions.buffer);
  if (preview.colors) out.push(preview.colors.buffer);
  if (preview.sourceFaces) out.push(preview.sourceFaces.buffer);
  if (preview.sourceStates) out.push(preview.sourceStates.buffer);
  return out;
}

self.onmessage = async (event) => {
  const message = event.data || {};
  const { id, type } = message;
  try {
    if (type === "load") {
      PREVIEW_TARGET=message.detailedPreview?150000:60000;previewBudget=message.detailedPreview?600000:120000;
      const started = Date.now();
      const entries = await readZip(new Uint8Array(message.bytes));
      post({ type: "progress", id, stage: "zip", ms: Date.now() - started });
      const parsed = project.readProject(entries, {allowNegative: true, allowModifiers: true, allowSupportControls: true});
      post({ type: "progress", id, stage: "parse", ms: Date.now() - started });
      loaded = { entries, project: parsed };
      geometry = null;                    // a new file has new geometry
      boundsCache = viewCache = detailCache = null;
      objectGeometry.clear();simplifiedCache.clear();
      geometryBuilds = self.__geometryBuilds = 0;
      const meta = metaOf(parsed);
      const plateId = parsed.plates.length ? parsed.plates[0].id : null;
      // Conversion checks filament usage off the UI thread, but avoids building
      // preview geometry until requested. The usage result is cached for export.
      if (message.light === true) {
        meta.filamentUsage = project.conversionUsage(parsed);
        const summary = project.summary(parsed, plateId);
        summary.footprints = project.selectionFootprints(parsed,plateId,null);
        post({ type: "loaded", id, meta, light: true, summary,
               ms: Date.now() - started });
        return;
      }
      const assessed = project.analyse(parsed, plateId, null);
      // Prepared for the selection the page will actually open with, so the
      // first preview is reused rather than prepared a second time.
      const initial = parsed.plates.length
        ? (parsed.plates[0].objectIds || []).map(String) : [];
      const preview = preparePreview(plateId, initial, "result", {}, null, null, 0);
      assessed.surfaceAreas = selectionSurfaceAreas(plateId, initial);
      post({ type: "loaded", id, meta, assessed, preview, ms: Date.now() - started },
           transferOf(preview));
      return;
    }
    if (!loaded) throw new Error("no project is loaded yet");
    const { project: parsed } = loaded;
    if(type==='comparison-export') {
      post({type:'progress',id,message:'Building plate geometry and checking settings'});
      const built=exportComparisonJob(parsed,message.plateId,message.job,message.options);
      post({type:'progress',id,message:'Compressing the 3MF project'});
      const bytes=await writeZip([...built.entries].map(([name,data])=>({name,data})));
      post({type:'comparison-exported',id,bytes},[bytes.buffer]);return;
    }
    if (type === "prepare-swaps") {
      const { prepareSwapProject } = await import("./swapProject.js");
      const built = prepareSwapProject(parsed, message.plateId, message.objects,
                                       message.thumbnails || null);
      const bytes = await writeZip([...built.entries].map(([name, data]) => ({ name, data })));
      post({ type: "prepared-swaps", id, bytes }, [bytes.buffer]);
      return;
    }
    if (type === "bounds") {
      // The selection's own bounds, for the layout box: measured on the plate the
      // user picked, never a printer bed.  The reply carries the selection's
      // painted support enforcers too: supports follow the *selection*, so a plate
      // switch has to refresh what the page says about them.
      const bounds = project.selectionBounds(parsed, message.plateId, message.objects);
      post({ type: "bounds", id,
             footprints: project.selectionFootprints(parsed,message.plateId,message.objects),
             supportsPainted:
               project.supportPaintPresent(parsed, message.plateId, message.objects),
             bounds: Number.isFinite(bounds.min[0])
               ? { min: bounds.min.slice(), max: bounds.max.slice(),
                   size: bounds.max.map((n, i) => n - bounds.min[i]) } : null });
      return;
    }
    if (type === "assess") {
      const assessed = project.analyse(parsed, message.plateId, message.objects);
      assessed.surfaceAreas = selectionSurfaceAreas(message.plateId, message.objects);
      post({ type: "assessed", id, assessed });
      return;
    }
    if (type === "preview") {
      const started = Date.now();
      const preview = preparePreview(message.plateId, message.objects, message.mode,
                                     message.colors || {}, message.mapping,
                                     message.haveGeometry, message.estimate,
                                     message.layout || null);
      post({ type: "preview", id, preview, ms: Date.now() - started },
           transferOf(preview));
      return;
    }
    if (type === "thumbnail") {
      // The saved image, rendered here from the cached surface and the *output*
      // colours.  No canvas and no WebGL are involved, so this still works when
      // the interactive preview cannot start.
      const started = Date.now();
      const current = instanceView(message.plateId, message.objects,
                                   message.layout || null);
      const colors = colourFacets(current.states, message.colors || {},
                                  message.mapping);
      const image = renderIso(current.positions, colors,
                              { size: message.size || 512 });
      const main = await encodePng(image.data, image.width, image.height);
      let small = null;
      if (message.small) {
        const scaled = downscale(image, message.small);
        small = await encodePng(scaled.data, scaled.width, scaled.height);
      }
      post({ type: "thumbnail", id, main, small, width: image.width,
             triangles: image.triangles, drawn: image.drawn,
             ms: Date.now() - started },
           small ? [main.buffer, small.buffer] : [main.buffer]);
      return;
    }
    if (type === "export") {
      const started = Date.now();
      const built = project.exportProject(parsed, message.plateId, message.objects,
                                          { ...message.options,
                                            layout: message.options.layout || null });
      if (built.problems.length) {
        post({ type: "error", id, message: built.problems[0] });
        return;
      }
      // Stray specks go before anything reads the paint, so later steps see the cleaned surface.
      const specks = message.options.specks ? applySpeckCleanup(built.entries, { width: message.options.specks.width }) : null;
      // Top surface interweave first: it reads the blends the export assigned, before dual-wall fills in bases.
      const interweave = message.options.interweave
        ? applyTopInterweave(built.entries, { target: message.options.target, cell: message.options.interweave.cell,
            recipes: message.options.recipes || [], physical: (message.options.physical || message.options.reels || []).length })
        : null;
      // Dual-wall mixing rewrites the finished project: explicit paint outside, one filament inside.
      const dualWall = message.options.dualWall
        ? applyDualWall(built.entries, { target: message.options.target, innerSlot: message.options.dualWall.slot, depth: message.options.dualWall.depth })
        : null;
      // Fine blend profile last: wall-aware layer patterns and the walls to show them.
      const fineBlend = message.options.fineBlend
        ? applyFineBlend(built.entries, { target: message.options.target, recipes: message.options.recipes || [] })
        : null;
      // Inner-wall mixing replaces the blend rows the fine profile left alone.
      if (fineBlend && message.options.fineBlend.innerWall)
        fineBlend.innerWall = applyInnerWallMix(built.entries, { target: message.options.target, recipes: message.options.recipes || [],
          reels: (message.options.reelTds || []).map(td => ({ td })) });
      const bytes = await writeZip([...built.entries].map(([name, data]) =>
        ({ name, data })));
      post({ type: "exported", id, bytes, ms: Date.now() - started,
             recipes: built.recipes.length, thumbnails: built.thumbnails, dualWall, interweave, fineBlend, specks },
           [bytes.buffer]);
      return;
    }
    if(type==='review-plates') {
      const jobs=planProjectPlates(parsed,message.jobs,message.options),plates=[];
      for(const job of jobs){
        const thumbnail=job.plan ? await plateThumbnail(job,128) : null;
        plates.push({plateId:job.plateId,name:job.name,objectCount:job.objectCount,problem:job.problem,
          colours:job.activeSlots?.map(id=>({slot:id,...job.plan.physical[id-1]})) || [],thumbnail:thumbnail?.main || null});
      }
      post({type:'reviewed-plates',id,plates});return;
    }
    if(type==='export-plates') {
      const started=Date.now(),options=message.options,jobs=planProjectPlates(parsed,message.jobs,options);
      if(!jobs.length)throw Error('Keep at least one plate to export.');
      const failure=jobs.find(job=>!job.plan || message.format==='zip'&&job.blocked);
      if(failure)throw Error(`${failure.name}: ${failure.problem}`);
      const merged=message.format==='project'?projectPalette(parsed,jobs,options.target):null;
      const outputs=[],files=[],report={version:1,target:options.target,plates:[],notes:[
        'Each file has its own filament assignments. Load the listed reels before each job.',
        'Open as a project, slice and check supports, prime tower and clearances before printing.'
      ]};
      for(let index=0;index<jobs.length;index++){
        const job=jobs[index];post({type:'progress',id,stage:`Preparing plate ${index+1} of ${jobs.length}`,ms:Date.now()-started});
        const thumbnails=await plateThumbnail(job);
        const built=buildProjectPlate(parsed,job,merged?.physical || job.plan.physical,merged?.mappings[index] || job.plan.mapping,thumbnails);
        if(built.problems.length)throw Error(`${job.name}: ${built.problems.join(' ')}`);
        if(merged)outputs.push({built,name:job.name,plateId:job.plateId});
        const stem=job.name.replace(/[^\w.-]+/g,'-').slice(0,70)||'plate',name=`${String(index+1).padStart(2,'0')}-${stem}-${options.target}.3mf`;
        report.plates.push({name:job.name,file:name,sourcePlate:job.plateId,objects:job.objectCount,filaments:job.activeSlots.map(slot=>({slot,...job.plan.physical[slot-1]})),settings:built.settings});
        if(message.format==='zip')files.push({name,data:await writeZip([...built.entries].map(([name,data])=>({name,data})))});
      }
      let bytes,notes=report.notes;
      if(merged){
        notes=['Editable multi-plate project. Plate names, objects, copies and colours are retained.',
          ...(options.target==='snapmaker'&&merged.physical.length>4?['This project has more than four logical filaments. Use Export print jobs for independently mapped U1 slots; do not send this whole palette to the printer unchanged.']:[]),
          ...jobs.filter(j=>j.blocked).map(j=>`${j.name}: ${j.problem}`)];
        const built=mergeNativePlates(outputs,{title:options.title,target:options.target,width:jobs[0].settings.layout.width,depth:jobs[0].settings.layout.depth,notes});
        bytes=await writeZip([...built.entries].map(([name,data])=>({name,data})));
      }else{
        files.push({name:'print-jobs.json',data:new TextEncoder().encode(JSON.stringify(report,null,2))});
        files.push({name:'READ-ME.txt',data:new TextEncoder().encode(report.notes.join('\n')+'\n\n'+report.plates.map(p=>`${p.file}\n${p.filaments.map(f=>`Slot ${f.slot}: ${f.color} ${f.type}`).join('\n')}`).join('\n\n'))});
        bytes=await writeZip(files);
      }
      post({type:'exported-plates',id,bytes,notes,plates:report.plates.length,ms:Date.now()-started},[bytes.buffer]);return;
    }
    if (type === "convert") {
      // Portable conversion: identity painting, every source filament definition,
      // no mixtures and no machine settings.
      const started = Date.now();
      const built = project.convertProject(parsed, message.plateId, message.objects,
                                           { target: message.target,
                                             mapping: message.mapping || {},
                                             removeUnused: message.removeUnused === true,
                                             selectionAware:message.selectionAware === true,
                                             includeUnused: message.includeUnused || [],
                                             assignmentMode: message.assignmentMode
                                               || null,
                                             title: message.title,
                                             layout: message.layout || null,
                                             bambuSetup: message.bambuSetup || null,
                                             preserveSourceSettings:
                                               message.preserveSourceSettings === true,
                                             carrySettings:
                                               message.carrySettings !== false,
                                             supportMode: message.supportMode || "auto",
                                     supportInterface:Boolean(message.supportInterface),
                                     interfaceSlot:message.interfaceSlot ?? 4,
                                     interfaceColor:message.interfaceColor ?? "#FFFFFF",
                                               u1Nozzle: message.u1Nozzle || "auto",
                                               nativeGradientFork: message.nativeGradientFork===true,
                                             layerHeight: message.layerHeight || null,
                                             filamentProfiles: message.filamentProfiles || [],
                                             thumbnails: message.thumbnails || null });
      if (built.problems.length) {
        post({ type: "error", id, message: built.problems[0] });
        return;
      }
      // The paint check reads the project that would be written and writes nothing.
      if (message.check) {
        post({ type: "paint-check", id, report: inspectPaint(built.entries, { width: message.check.width }), ms: Date.now() - started });
        return;
      }
      const specks = message.specks && built.entries.has("Metadata/model_settings.config")
        ? applySpeckCleanup(built.entries, { width: message.specks.width }) : null;
      const bytes = await writeZip([...built.entries].map(([name, data]) =>
        ({ name, data })));
      post({ type: "converted", id, bytes, ms: Date.now() - started, specks,
             thumbnails: built.thumbnails, settings: built.settings || null, layers: built.layers || null,
             colours: Object.values(built.colours) },
           [bytes.buffer]);
      return;
    }
    throw new Error(`unknown worker request ${type}`);
  } catch (error) {
    post({ type: "error", id, message: error && error.message ? error.message
      : String(error) });
  }
};
