// Race-safe orchestration for the homepage converter.
//
// The page holds no conversion state of its own: it renders what this session
// reports, and asks the session to change the assignment or export.  The session
// owns the worker, an *epoch* that invalidates every reply belonging to a file
// the user has replaced, the source→destination assignment and the one download
// it is willing to hand over.
//
// The assignment has two modes, each with its own map so that switching back and
// forth never loses the other one:
//
//   slots    "arrange slots": the map is a bijection, a destination that is
//            already taken displaces its colour back to the vacated slot, and
//            the export rearranges the palette so the model keeps its look.
//   repaint  "repaint colours": the map may send several sources to one
//            filament and the printed colours change.
//
// The worker factory and the object-URL helpers are injected so a test can drive
// the races with a deliberately slow fake worker, without a browser.

import { planLayout, targetLayout } from "./layout.js";
import { REPAINT, SLOTS, identityRule, normaliseMode, conversionPalette } from "./assignment.js";
import { planningAllowance } from "./printSettings.js";
import {selectionUsage} from './selectionUsage.js';
import {bambuDefaultInputs,bambuInputLimit} from './bambuProfiles.js';
import {colourLimit,ORCA_FAMILY,engineTarget} from './targets.js';
import {PlateCollection} from './plateCollection.js';
import { writeZip } from '../zip.js';
import { isStl, projectFileFor } from './stlImport.js';
import {configurePrinterTarget} from './printerTargets.js';
export const TYPED_3MF = "application/vnd.ms-package.3dmanufacturing-3dmodel+xml";

export { identityRule };

export function safeName(title) {
  return String(title || "model").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "")
    || "model";
}

export class ConvertSession {
  /**
   * @param {() => {load: Function, convert: Function, dispose: Function}} makeWorker
   * @param {{status?: Function, loaded?: Function, rule?: Function,
   *          output?: Function, error?: Function, busy?: Function,
   *          cleared?: Function, progress?: Function, settled?: Function}} hooks
   * @param {{create?: Function, revoke?: Function}} urls
   */
  constructor(makeWorker, hooks = {}, urls = {}) {
    this.makeWorker = makeWorker;
    this.hooks = hooks;
    this.urls = {
      create: urls.create || ((blob) => URL.createObjectURL(blob)),
      revoke: urls.revoke || ((url) => URL.revokeObjectURL(url)),
    };
    this.worker = null;
    this.epoch = 0;
    this.revision = 0;
    this.target = "snapmaker";
    this.nativeGradientFork = false;
    this.inputCapacities = { bambu: null, orca: null, prusa: null };
    this.bambuInputCapacities = {};
    this.bambuCapacityModel = '';
    this.bambuCapacityLimit = 64;
    this.capacityError = "";
    this.keepAllSignature = null;
    this.sourceFile = null;
    this.state = null;      // {title, colours, types, plates, plateId, summary}
    // One map per mode, so switching modes keeps both.  The page reads the
    // active one through the `rule` getter.
    // Each map is source index (1-based) -> destination filament.
    this.rules = { [SLOTS]: {}, [REPAINT]: {} };
    this.assignmentMode = SLOTS;
    this.mergeHistory = [];
    // U1 projects use the destination bed. Other targets retain an editable
    // planning area, initially measured from the source file.
    this.layout = targetLayout(this.target,
      { copies: 1, spacing: 5, width: 270, depth: 270, tower: true, arrangement:'auto' });
    this.genericArea = { width: 270, depth: 270 };
    this.layoutEdited = false;
    // Carry compatible designer settings by default; destination hardware and
    // machine profiles remain independent of the source.
    this.preserveSourceSettings = true;
    // The U1 target's own controls.  Unlike the Bambu colour model above, a U1
    // project *is* a printer project, so the compatible source settings travel by
    // default -- that is the behaviour the original converter had -- and the
    // support decision follows the source until the user overrides it.
    this.carrySettings = true;
    this.supportMode = "auto";
    // Widest stray speck to repaint on export, in mm; null leaves the paint as it is.
    this.speckWidth = null;
    this.supportInterface = false; this.interfaceSlot = 4; this.interfaceColor = "#FFFFFF";
    this.u1Nozzle = "auto";
    this.bambuSetup = null;
    this.bambuRequired = false;
    this.bambuError = "";
    this.filamentProfiles = [];
    this.output = null;     // {url, name, target, bytes, mapping}
    this.busy = false;
    this.renderThumbnail = null;   // set by the page: never save without one
    this.convertSeq = 0;    // so an obsolete export cannot clear a newer one's lock
    this.closed = false;
    this.plateCollection = new PlateCollection();
  }

  /** The source→destination map of the mode that is in force now. */
  get rule() {
    return this.rules[this.assignmentMode] || {};
  }

  activeColourIds() {
    if (!this.state) return [];
    const usage = this.effectiveUsage();
    return this.state.colours.map((_,i)=>i+1).filter(id=>!usage || usage.kept.includes(id) || this.state.includeUnused.includes(id));
  }

  interfaceOptions() {
    return {supportInterface:this.supportInterface,interfaceSlot:this.interfaceSlot,interfaceColor:this.interfaceColor};
  }

  effectiveUsage() {
    return this.selectionAware&&this.state?selectionUsage(this.state.footprints,this.layout.quantities,this.state.filamentUsage,this.state.colours.length):this.state?.filamentUsage;
  }

  syncSelectionSlots() {
    if(!this.selectionAware||!this.state)return;
    const active=this.activeColourIds(),key=active.join(',');
    if(this.selectionSlotsKey===key)return;
    this.selectionSlotsKey=key;
    const rule=this.rules[SLOTS],all=this.state.colours.map((_,i)=>i+1);
    const reserved=this.effectiveUsage()?.reservedThrough || 0;
    // Keep numbered support/infill references fixed while closing gaps above
    // them. If the user moved a reserved reel, leave that explicit map alone.
    if(all.slice(0,reserved).every(id=>rule[id]===id)) {
      const movable=active.filter(id=>id>reserved).sort((a,b)=>(rule[a]||a)-(rule[b]||b));
      [...movable,...all.filter(id=>id>reserved&&!active.includes(id))].forEach((id,i)=>rule[id]=reserved+i+1);
    }
    this.hooks.loaded?.(this.state);
    this.hooks.rule?.(this.rule);
  }

  conversionPlan() {
    return conversionPalette({colors:this.state.colours,types:this.state.types,filamentUsage:this.effectiveUsage(),nativeBlends:this.state.nativeBlends},
      {target:this.target,nativeGradientFork:this.nativeGradientFork,mapping:this.rule,assignmentMode:this.assignmentMode,filamentProfiles:this.filamentProfiles,
       removeUnused:Boolean(this.state.filamentUsage),includeUnused:this.state.includeUnused,...this.interfaceOptions()});
  }

  setInterface(enabled, slot=this.interfaceSlot, color=this.interfaceColor) {
    this.supportInterface=Boolean(enabled) && this.target==='snapmaker';
    this.interfaceSlot=Number(slot); this.interfaceColor=color;
    if(this.supportInterface) {
      this.assignmentMode=REPAINT;
      if(this.supportMode==='off') this.supportMode='auto';
      this.layout.tower=true;
    }
    this.invalidate(); this.hooks.mode?.(this.assignmentMode); this.hooks.rule?.(this.rule); this.hooks.settings?.();
  }

  mergeColours(from,to) {
    if(!this.supportInterface || this.assignmentMode!==REPAINT || from===to) return false;
    const destinations=new Set(this.activeColourIds().map(id=>this.rule[id]));
    if(!destinations.has(from)||!destinations.has(to)) return false;
    const before = {...this.rule};
    for(const id of Object.keys(this.rule)) if(this.rule[id]===from) this.rule[id]=to;
    this.mergeHistory.push({before, after:JSON.stringify(this.rule)});
    this.invalidate(); this.hooks.rule?.(this.rule); this.hooks.settings?.(); return true;
  }

  removeFilament(from,to) {
    if(!this.state) throw Error('Open a model first.');
    const active=this.activeColourIds();
    const current=this.assignmentMode===SLOTS?identityRule(this.state.colours.length):{...this.rule};
    const used=new Set(active.map(id=>current[id]||id));
    if(!used.has(from)) throw Error('This filament is already unused.');
    if(!used.has(to)||from===to) throw Error('Choose a different replacement filament.');
    if(from<=(this.effectiveUsage()?.reservedThrough||0)) throw Error('This filament is referenced by support or infill settings. Change those references before removing it.');
    for(const id of Object.keys(current)) if(current[id]===from) current[id]=to;
    this.rules[REPAINT]=current; this.assignmentMode=REPAINT;
    this.invalidate();this.hooks.mode?.(REPAINT);this.hooks.rule?.(this.rule);this.hooks.settings?.();
    return true;
  }

  canUndoMerge() {
    return this.assignmentMode===REPAINT && this.mergeHistory.at(-1)?.after===JSON.stringify(this.rule);
  }

  undoMerge() {
    if(!this.supportInterface || !this.canUndoMerge()) return false;
    this.rules[REPAINT] = this.mergeHistory.pop().before;
    this.invalidate(); this.hooks.rule?.(this.rule); this.hooks.settings?.(); return true;
  }

  printerPalette() {
    if (!this.state || this.target !== 'snapmaker' || this.capacityStatus().unresolved) return null;
    try {
      const plan = this.conversionPlan();
      if (!plan.occupiedSlots.length || plan.physical.length > 4) return null;
      return Array.from({length:4},(_,i)=>plan.occupiedSlots.includes(i+1) ? plan.physical[i] : null);
    } catch { return null; }
  }

  physicalSlots() { return this.target === "snapmaker" && this.assignmentMode === SLOTS; }

  inputCapacity() { return this.target === "snapmaker" ? 4 : this.inputCapacities[this.target]; }

  capacitySignature() {
    return JSON.stringify([this.epoch, this.target, this.inputCapacity(), this.assignmentMode,
      this.rule, this.state?.includeUnused, this.state?.plateId]);
  }

  capacityStatus() {
    if(this.state?.nativeBlends?.present) {
      const capacity=this.inputCapacity(),needed=this.state.nativeBlends.physicalIds.length;
      let problem='';try{this.conversionPlan();}catch(error){problem=error.message;}
      const excess=capacity==null?0:Math.max(0,needed-capacity);
      const unresolved=Boolean(problem||excess);
      const acknowledged=!problem&&unresolved&&this.keepAllSignature===this.capacitySignature();
      return {needed,capacity,excess,outsideSlots:false,unresolved,acknowledged,reserved:0,problem,blocked:Boolean(problem)||(unresolved&&!acknowledged)};
    }
    if(this.supportInterface && this.state) {
      const needed=new Set(this.activeColourIds().map(id=>this.rule[id]||id)).size;
      let problem=''; try { this.conversionPlan(); } catch(error) { problem=error.message; }
      return {needed:needed+1,capacity:4,excess:Math.max(0,needed-3),outsideSlots:false,
        unresolved:Boolean(problem),blocked:Boolean(problem),acknowledged:false,reserved:0,problem};
    }
    // Match the writer's conservative whole-project cleanup, including numbered
    // support/infill references. A repaint cannot remove those reserved entries.
    const reserved = this.effectiveUsage()?.reservedThrough || 0;
    const destinations = new Set([...this.activeColourIds().map(id => this.rule[id] || id),
      ...Array.from({length: reserved}, (_, i) => i + 1)]);
    const needed = destinations.size, capacity = this.inputCapacity();
    const excess = capacity == null ? 0 : Math.max(0, needed - capacity);
    const outsideSlots = this.physicalSlots() && Math.max(0, ...destinations) > 4;
    const unresolved = excess > 0 || outsideSlots;
    const problem = needed > colourLimit(this.target)
      ? `${needed} project filaments exceed the ${colourLimit(this.target)}-colour export limit for this format. Merge colours or choose another output.` : '';
    const acknowledged = unresolved && this.keepAllSignature === this.capacitySignature();
    return { needed, capacity, excess, outsideSlots, unresolved, acknowledged, reserved, problem,
      blocked: Boolean(problem || this.capacityError) || (unresolved && !acknowledged) };
  }

  setInputCapacity(value) {
    if (this.target === "snapmaker") return false;
    const next = value === null ? null : Number(value);
    const limit = this.target === 'bambu' ? this.bambuCapacityLimit : 64;
    this.capacityError = next !== null && (!Number.isInteger(next) || next < 1 || next > limit)
      ? `Enter a whole number of printer inputs from 1 to ${limit}.` : "";
    if (!this.capacityError) {
      this.inputCapacities[this.target] = next;
      if (this.target === 'bambu' && this.bambuCapacityModel) this.bambuInputCapacities[this.bambuCapacityModel] = next;
    }
    this.keepAllSignature = null;
    this.invalidate();
    this.hooks.rule?.(this.rule);
    return !this.capacityError;
  }

  setKeepAll(value) {
    this.invalidate();
    this.keepAllSignature = value ? this.capacitySignature() : null;
    this.hooks.rule?.(this.rule);
  }

  destinationIds() {
    return this.physicalSlots()
      ? Array.from({length: Math.max(4, this.selectionAware?this.activeColourIds().length:this.state?.colours.length || 0)}, (_,i)=>i+1)
      : this.activeColourIds();
  }

  setUnused(source, include) {
    if (!this.effectiveUsage()?.unused.includes(source)) return false;
    const selected = new Set(this.state.includeUnused);
    if (include) selected.add(source); else selected.delete(source);
    this.state.includeUnused = [...selected];
    // A changed palette starts fresh so a now-excluded slot cannot remain a
    // destination of an earlier arrangement or repaint.
    const count = this.state.colours.length;
    this.rules = { [SLOTS]: identityRule(count), [REPAINT]: identityRule(count) };
    this.invalidate();
    this.selectionSlotsKey=null;this.syncSelectionSlots();
    if (this.hooks.loaded) this.hooks.loaded(this.state);
    return true;
  }

  setBambuSetup(setup, required = true, error = '') {
    this.bambuSetup = setup ? structuredClone(setup) : null;
    this.bambuRequired = required;
    this.bambuError = error;
    if (setup && this.target === 'bambu') {
      const model = setup.machine.printer_model || setup.machine.name;
      if (model !== this.bambuCapacityModel) {
        this.bambuCapacityModel = model;
        this.bambuCapacityLimit = bambuInputLimit(setup.machine);
        this.inputCapacities.bambu = Object.hasOwn(this.bambuInputCapacities,model)
          ? this.bambuInputCapacities[model] : bambuDefaultInputs(setup.machine);
        this.capacityError = '';
        this.keepAllSignature = null;
      }
      this.layout = {...this.layout, ...setup.bed};
      this.layoutProblem = '';
    } else if (!setup && !required && !error) {
      this.bambuCapacityModel = '';
      this.bambuCapacityLimit = 64;
      this.inputCapacities.bambu = null;
      this.capacityError = '';
    }
    this.invalidate();
    this.hooks.layout?.(this.layout);
  }

  planningLayout() {
    const ids = this.state?.plates.find(p => String(p.id) === String(this.state.plateId))?.objectIds;
    const objects = (this.state?.objectSettings || []).filter(o => !ids || ids.map(String).includes(String(o.id)));
    const sources = (objects.length ? objects : [{}]).map(o =>
      ({ ...(this.state?.sourceSettings || {}), ...(o.settings || {}), ...(this.supportInterface?{enable_support:"1"}:{}) }));
    return { ...targetLayout(this.target, this.layout), ...(this.target === 'bambu' && this.bambuSetup ? {...this.bambuSetup.bed, centre:[this.bambuSetup.bed.width/2,this.bambuSetup.bed.depth/2]} : {}), footprints:this.state?.footprints || [], ...planningAllowance(sources,
      this.target, this.target === "snapmaker" ? this.carrySettings || this.supportInterface : this.preserveSourceSettings,
      this.supportMode, Boolean(this.state?.supportsPainted)) };
  }

  /**
   * Choose how the assignment is read: `slots` keeps every colour and moves it to
   * another filament, `repaint` prints a colour in another filament's colour.
   *
   * The two keep their own maps, so a user can look at the other mode and come
   * back.  The open download belongs to the old mode, so it is dropped with the
   * revision bump -- an export still writing is discarded when it answers.
   */
  setAssignmentMode(mode) {
    const next = this.supportInterface ? REPAINT : normaliseMode(mode);
    if (next === this.assignmentMode) return false;
    this.assignmentMode = next;
    this.invalidate();
    if (this.hooks.mode) this.hooks.mode(this.assignmentMode);
    if (this.hooks.rule) this.hooks.rule(this.rule);
    return true;
  }

  setStatus(text) {
    if (this.hooks.status) this.hooks.status(text || "");
  }

  /**
   * The page's thumbnail renderer: `(snapshot) => Promise<{main, small}|null>`.
   *
   * It is asked for a *fresh* output thumbnail on every save — not the picture
   * the preview happens to be showing — and its reply is only used while the
   * file, the assignment and the target are all still the snapshot's.
   */
  setThumbnailer(render) {
    this.renderThumbnail = render;
  }

  disposeWorker(reason) {
    if (!this.worker) return;
    const worker = this.worker;
    this.worker = null;
    // Terminate *and* reject: a reply already queued on the main thread must not
    // resolve into a page that has moved on.
    if (worker.dispose) worker.dispose(reason);
    else if (worker.terminate) worker.terminate();
  }

  /** Forget the current download: its bytes belong to a state that has changed. */
  dropOutput() {
    if (!this.output) return;
    const { url } = this.output;
    this.output = null;
    try {
      this.urls.revoke(url);
    } catch (error) {
      // A revoked or never-created URL is not worth failing an edit over.
    }
    if (this.hooks.output) this.hooks.output(null);
  }

  invalidate() {
    // Manual assignment edits must not be overwritten by an older merge undo.
    if(!this.canUndoMerge()) this.mergeHistory = [];
    this.keepAllSignature = null;
    this.revision += 1;
    this.dropOutput();
    this.hooks.invalidated?.();
  }

  /** Repaint stray specks narrower than `width` mm on export; null turns it off. */
  setSpecks(width) {
    const next = width === null || width === undefined ? null : Number(width);
    if (next === this.speckWidth) return false;
    this.speckWidth = next;
    this.invalidate();
    return true;
  }

  /** The options every conversion of the current state sends, whatever it is for. */
  conversionOptions(target) {
    return { removeUnused: true, selectionAware: Boolean(this.selectionAware), ...this.interfaceOptions(),
      includeUnused: this.state.includeUnused.slice(), layout: this.planningLayout(),
      preserveSourceSettings: this.preserveSourceSettings, u1Nozzle: this.u1Nozzle, nativeGradientFork:this.nativeGradientFork,
      bambuSetup: target === "bambu" ? structuredClone(this.bambuSetup) : null,
      filamentProfiles: structuredClone(this.filamentProfiles), carrySettings: this.carrySettings,
      supportMode: this.supportMode, assignmentMode: this.assignmentMode };
  }

  /**
   * Look over the paint the export would write, without writing it.  PrusaSlicer
   * projects store paint differently, so that target is checked as an Orca project:
   * the colours and patches are the same.
   */
  async checkPaint(width) {
    if (!this.state || this.busy || this.closed || !this.worker) return null;
    const token = this.epoch, revision = this.revision;
    const target = this.target === "prusa" ? "orca" : this.target;
    this.busy = true;
    if (this.hooks.busy) this.hooks.busy(true);
    try {
      const reply = await this.worker.convert(this.state.plateId, null, target, { ...this.rule },
        this.state.title, { ...this.conversionOptions(target), check: { width: Number(width) } });
      if (token !== this.epoch) return null;
      return { ...reply.report, revision, removable: this.target !== "prusa" };
    } catch (error) {
      return token === this.epoch ? { error: error.message || String(error), revision } : null;
    } finally {
      this.busy = false;
      if (this.hooks.busy) this.hooks.busy(false);
    }
  }

  setTarget(target) {
    if (this.target === target) return false;
    if (!["snapmaker", "bambu", "orca", "prusa"].includes(target)) return false;
    if (this.target !== "snapmaker") {
      this.genericArea = { width: this.layout.width, depth: this.layout.depth };
    }
    this.target = target;
    if(target!=='snapmaker') this.supportInterface=false;
    this.capacityError = "";
    this.keepAllSignature = null;
    if (target !== "snapmaker" && this.state && Object.values(this.rules[SLOTS]).some(id => !this.activeColourIds().includes(id))) {
      this.rules[SLOTS] = identityRule(this.state.colours.length);
    }
    this.layout = targetLayout(target, { ...this.layout, ...this.genericArea });
    if(target === "bambu" && this.bambuSetup) Object.assign(this.layout, this.bambuSetup.bed);
    if (target === "snapmaker" && /^(width|depth) /.test(this.layoutProblem || "")) {
      this.layoutProblem = "";
    }
    this.invalidate();
    if (this.hooks.layout) this.hooks.layout(this.layout);
    if (this.hooks.rule) this.hooks.rule(this.rule);
    return true;
  }

  /** Change one layout setting.  Any change invalidates the previous download.
   *
   * An invalid value is *recorded*, not silently ignored: the page shows the
   * reason and the export stays blocked, so a stale good value can never be
   * exported while the box on screen is wrong. */
  setLayout(patch = {}) {
    const hadProblem = Boolean(this.layoutProblem);
    const next = { ...this.layout };
    if (patch.arrangement !== undefined) next.arrangement = ['objects','group'].includes(patch.arrangement) ? patch.arrangement : 'auto';
    if (patch.quantities !== undefined) {
      if (Object.values(patch.quantities).some(n=>!Number.isInteger(n)||n<0||n>64)) {
        this.layoutProblem = 'object quantities must be whole numbers from 0 to 64';
        this.invalidate(); this.hooks.layout?.(this.layout); return false;
      }
      next.quantities = {...patch.quantities};
    }
    if (patch.copies !== undefined) {
      const copies = Number(patch.copies);
      if (!Number.isInteger(copies) || copies < 1) {
        this.layoutProblem = "copies must be a whole number of one or more";
        this.invalidate();
        if (this.hooks.layout) this.hooks.layout(this.layout);
        return false;
      }
      if (copies > 4096) {
        this.layoutProblem = "that is more copies than this tool will write";
        this.invalidate();
        if (this.hooks.layout) this.hooks.layout(this.layout);
        return false;
      }
      next.copies = copies;
    }
    if (patch.spacing !== undefined) {
      const spacing = Number(patch.spacing);
      if (!Number.isFinite(spacing) || spacing < 0) {
        this.layoutProblem = "spacing must be zero or more millimetres";
        this.invalidate();
        if (this.hooks.layout) this.hooks.layout(this.layout);
        return false;
      }
      next.spacing = spacing;
    }
    for (const key of ["width", "depth"]) {
      if (this.target === "snapmaker") continue;
      if (patch[key] === undefined) continue;
      const value = Number(patch[key]);
      if (!Number.isFinite(value) || value <= 0 || value > 10000) {
        this.layoutProblem = `${key} must be a positive size in millimetres`;
        this.invalidate();
        if (this.hooks.layout) this.hooks.layout(this.layout);
        return false;
      }
      next[key] = value;
    }
    if (patch.tower !== undefined) next.tower = Boolean(patch.tower);
    if (patch.manual !== undefined) {
      // Hand-placed positions: "objectId:ordinal" -> footprint centre in bed millimetres.
      const manual = {};
      for (const [key, spot] of Object.entries(patch.manual || {}).slice(0, 512)) {
        if (/^[^:]+:\d+$/.test(key) && Array.isArray(spot) && spot.length === 2 && spot.every(Number.isFinite)) manual[key] = [spot[0], spot[1]];
      }
      if (Object.keys(manual).length) next.manual = manual; else delete next.manual;
    }
    this.layoutProblem = "";
    const changed = JSON.stringify(next) !== JSON.stringify(this.layout);
    this.layout = targetLayout(this.target, next);
    // The user has opinions now: a later file must not overwrite the box size.
    if (this.target !== "snapmaker" && changed
        && ["width", "depth"].some((key) => patch[key] !== undefined)) {
      this.layoutEdited = true;
      this.genericArea = { width: this.layout.width, depth: this.layout.depth };
    }
    if (!changed) {
      // Restoring the value that is already in force is a recovery: clear the
      // problem and let the page recompute eligibility.
      if (hadProblem) {
        this.layoutProblem = "";
        if (this.hooks.layout) this.hooks.layout(this.layout);
        return true;
      }
      return false;
    }
    this.layoutProblem = "";
    this.invalidate();
    this.syncSelectionSlots();
    if (this.hooks.layout) this.hooks.layout(this.layout);
    return true;
  }

  /**
   * The bounds of what will print.  An edit keeps its original for Undo at
   * quantity zero; where that original sits differently (a turned object), the
   * measured selection would otherwise include a shape nobody is printing.
   */
  printBounds() {
    const bounds = this.state?.bounds;
    if (!bounds) return null;
    const quantities = this.layout.quantities || {};
    const prints = (this.state.footprints || []).filter(f => (quantities[f.objectId] ?? 1) > 0);
    if (!prints.length || prints.length === (this.state.footprints || []).length
        || prints.some(f => !f.bounds)) return bounds;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const f of prints) for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], f.bounds.min[i]); max[i] = Math.max(max[i], f.bounds.max[i]);
    }
    return { min, max, size: max.map((n, i) => n - min[i]) };
  }

  /** Refresh the selection's bounds after a plate change. */
  async refreshBounds() {
    if (!this.state || !this.worker || !this.worker.bounds) return null;
    const seq = (this.boundsSeq = (this.boundsSeq || 0) + 1);
    const token = this.epoch;
    const plate = this.state.plateId;
    this.boundsPending = true;
    if (this.hooks.bounds) this.hooks.bounds(true);
    try {
      const reply = await this.worker.bounds(plate, null);
      const bounds = reply && reply.bounds !== undefined ? reply.bounds : reply;
      const painted = reply && reply.supportsPainted !== undefined
        ? Boolean(reply.supportsPainted) : null;
      // Only the newest request for this file and this plate may install bounds.
      if (token !== this.epoch || seq !== this.boundsSeq
          || plate !== this.state.plateId) return null;
      this.state.bounds = bounds || null;
      this.state.footprints = reply?.footprints || [];
      this.syncSelectionSlots();
      // Supports follow the selection, so the plate that is in force now decides
      // what the support control says; a stale flag would describe the old plate.
      if (painted !== null) this.state.supportsPainted = painted;
      if (bounds && !bounds.size) bounds.size = bounds.max.map((n, i) => n - bounds.min[i]);
      this.boundsPending = false;
      if (this.hooks.bounds) this.hooks.bounds(false);
      if (this.hooks.settings) this.hooks.settings();
      if (this.hooks.rule) this.hooks.rule(this.rule);
      return bounds;
    } catch (error) {
      if (token === this.epoch && seq === this.boundsSeq) {
        this.state.bounds = null;
        this.boundsPending = false;
        if (this.hooks.bounds) this.hooks.bounds(false);
      }
      return null;
    }
  }

  /** Opt in (or out) of carrying the source's layer height and support intent. */
  setPreserveSourceSettings(value) {
    const next = Boolean(value);
    if (next === this.preserveSourceSettings) return false;
    this.preserveSourceSettings = next;
    this.invalidate();
    if (this.hooks.settings) this.hooks.settings(this.preserveSourceSettings);
    return true;
  }

  /** Opt in (or out) of carrying the source's compatible print settings onto a U1
   *  project.  The old download no longer describes the file that would be
   *  written, so it is dropped with the revision bump. */
  setCarrySettings(value) {
    const next = Boolean(value);
    if (next === this.carrySettings) return false;
    this.carrySettings = next;
    this.invalidate();
    if (this.hooks.settings) this.hooks.settings();
    return true;
  }

  /** Choose which support decision a U1 export writes: "auto" (the source's own),
   *  "on" (the U1 profile's defaults) or "off". */
  setFilamentProfile(index, profile) {
    this.filamentProfiles[index]=profile; this.invalidate(); this.hooks.settings?.();
  }
  setU1Nozzle(value) {
    if (!['auto','0.2','0.4','0.6','0.8'].includes(value) || value===this.u1Nozzle) return false;
    this.u1Nozzle=value; this.invalidate(); this.hooks.settings?.(); return true;
  }

  setNativeGradientFork(enabled) {
    const next=enabled===true;
    if(next===this.nativeGradientFork)return false;
    this.nativeGradientFork=next;this.invalidate();this.hooks.settings?.();return true;
  }

  setSupportMode(mode) {
    const next = ["auto", "on", "off"].includes(mode) ? mode : "auto";
    if (next === this.supportMode) return false;
    this.supportMode = next;
    this.invalidate();
    if (this.hooks.settings) this.hooks.settings();
    return true;
  }

  /** Read a new file.  Every older load, export and download is abandoned first. */
  async load(file) {
    // A plain STL becomes a one-colour project first; everything after is unchanged.
    if (isStl(file)) {
      this.setStatus(`Reading ${file.name}…`);
      try { file = await projectFileFor(file); }
      catch (error) { this.setStatus(""); if (this.hooks.error) this.hooks.error(error.message || String(error), null); return null; }
    }
    this.exportingPlates=false;
    this.plateCollection.reset();
    this.selectionSlotsKey=null;
    const token = (this.epoch += 1);
    this.revision += 1;
    // A new file cancels any export still writing: bump the sequence so its
    // `finally` cannot keep the lock, and clear it here instead.
    this.convertSeq += 1;
    this.busy = false;
    this.disposeWorker("a new file was chosen, so the old worker was stopped");
    this.dropOutput();
    this.state = null;
    this.sourceFile = null;
    this.keepAllSignature = null;
    this.boundsPending = false;
    this.boundsSeq = (this.boundsSeq || 0) + 1;
    // A new file starts in the homepage's own mode, with both maps cleared: an
    // assignment made for the file that was just replaced means nothing here.
    this.assignmentMode = SLOTS;
    this.rules = { [SLOTS]: {}, [REPAINT]: {} };
    this.setStatus(`Reading ${file.name}…`);
    if (this.hooks.cleared) this.hooks.cleared();
    let bytes;
    try {
      bytes = new Uint8Array(await file.arrayBuffer());
    } catch (error) {
      if (token === this.epoch) {
        this.setStatus(`That file could not be read: ${error.message}`);
        this.hooks.settled?.();
      }
      return null;
    }
    // Checked *after* the disk read too: a newer file may have been chosen while
    // this one was still coming off disk, in which case the worker is never made.
    if (token !== this.epoch) return null;
    const worker = this.makeWorker();
    this.worker = worker;
    try {
      const reply = await worker.load(bytes.buffer, { light: true }, (progress) => {
        if (token !== this.epoch) return;
        this.setStatus(`${progress.stage === "parse" ? "Reading the model"
          : progress.stage === "zip" ? "Unpacking the file" : "Working"}… `
          + `${(progress.ms / 1000).toFixed(1)}s`);
        if (this.hooks.progress) this.hooks.progress(progress);
      });
      if (token !== this.epoch) return null;      // replaced while parsing
      this.sourceFile = file;
      this.state = {
        kind: reply.meta.kind,
        title: reply.meta.title && !/^(model|untitled|u1 project)$/i.test(reply.meta.title.trim())
          ? reply.meta.title : String(file.name || "model").replace(/\.3mf$/i, ""),
        // Internal slicer titles often differ from the name the user downloaded.
        // Keep that metadata for export, but label the workspace with its source.
        displayName: file.yab3dDisplayName || String(file.name || reply.meta.title || 'model').replace(/\.3mf$/i, ''),
        colours: reply.meta.colors.slice(),
        filamentUsage: reply.meta.filamentUsage || null,
        includeUnused: [],
        types: reply.meta.types.slice(),
        warnings: (reply.meta.warnings || []).slice(),
        negativeVolumes: Boolean(reply.meta.negativeVolumes),
        customLayerActions: Boolean(reply.meta.customLayerActions),
        mixtures: (reply.summary && reply.summary.mixtures) || [],
        nativeBlends: reply.summary?.nativeBlends || reply.meta.nativeBlends || null,
        plates: reply.meta.plates.map((entry) => ({ id: entry.id, name: entry.name, objectIds:entry.objectIds })),
        plateId: reply.meta.plates.length ? reply.meta.plates[0].id : null,
        coloursUsed: reply.summary ? (reply.summary.triangles || 0) : 0,
        bounds: (reply.summary && reply.summary.bounds) || null,
        footprints: reply.summary?.footprints || [],
        plateSize: (reply.summary && reply.summary.plateSize) || null,
        // Whether the geometry carries painted support enforcers: the support
        // control's note needs it, and it is a property of the selection.
        supportsPainted: Boolean(reply.summary && reply.summary.supportsPainted),
        filename: file.name || "",
        sourceSettings: reply.meta.sourceSettings || null,
        sourcePrinter: reply.meta.sourcePrinter || '',
        filamentModifiers: Number(reply.meta.filamentModifiers) || 0,
        filamentProfiles:reply.meta.filamentProfiles || [],
        objectSettings: reply.meta.objectSettings || [],
        summary: reply.summary || null,
      };
      const count = this.state.colours.length;
      if(this.state.nativeBlends?.present)this.assignmentMode=REPAINT;
      this.rules = { [SLOTS]: identityRule(count), [REPAINT]: identityRule(count) };
      // A fresh file starts from a single copy. Keep the user's generic planning
      // area separately so it can never replace the U1 destination bed.
      this.layout = { ...this.layout, copies: 1, tower: true, arrangement:'auto', quantities:{} };
      // Hand-placed positions belong to the previous file's objects.
      delete this.layout.manual;
      // A source plate size is used only when the file really states one and the
      // user has not set their own box; otherwise the editable planning area stays.
      const plate = reply.summary && reply.summary.plateSize;
      if (plate && !this.layoutEdited
          && Number.isFinite(plate[0]) && Number.isFinite(plate[1])) {
        this.genericArea = { width: Math.max(1, Math.ceil(plate[0])),
                             depth: Math.max(1, Math.ceil(plate[1])) };
      }
      this.layout = targetLayout(this.target, { ...this.layout, ...this.genericArea });
      // A new file starts with compatible designer settings selected.
      this.preserveSourceSettings = true;
      // The U1 controls start at the converter's own defaults for the same reason:
      // a new file is converted the way the tool does it out of the box, and the
      // page shows those values rather than an inherited override.
      this.carrySettings = true;
      this.supportMode = "auto";
    this.supportInterface = false; this.interfaceSlot = 4; this.interfaceColor = "#FFFFFF";
    this.mergeHistory = [];
    this.u1Nozzle = "auto";
    this.filamentProfiles = [];
      this.layoutProblem = "";
      if (this.hooks.loaded) this.hooks.loaded(this.state);
      if (this.hooks.layout) this.hooks.layout(this.layout);
      return this.state;
    } catch (error) {
      if (token !== this.epoch) return null;
      this.setStatus(`That file could not be read: ${error.message}`);
      if (this.hooks.error) this.hooks.error(error.message, file);
      return null;
    } finally {
      if (token === this.epoch && this.hooks.settled) this.hooks.settled();
    }
  }

  setPlate(plateId) {
    if (!this.state) return false;
    const found = this.state.plates.find((entry) => Number(entry.id) === Number(plateId));
    if (!found || this.plateCollection.removed.has(String(found.id))) return false;
    if (Number(this.state.plateId) === Number(found.id)) return false;
    this.rememberPlate();
    this.state.plateId = found.id;
    this.state.bounds = null;
    this.state.footprints = [];
    this.boundsPending = true;
    const saved=this.plateCollection.get(found.id);
    this.layout = {...this.layout,...saved?.layout,quantities:{...saved?.layout?.quantities},copies:saved?.layout?.copies ?? 1};
    // Each plate keeps its own hand-placed positions.
    if (saved?.layout?.manual) this.layout.manual = {...saved.layout.manual}; else delete this.layout.manual;
    this.rules = saved?.rules || {[SLOTS]:identityRule(this.state.colours.length),[REPAINT]:identityRule(this.state.colours.length)};
    this.assignmentMode=saved?.assignmentMode || (this.state.nativeBlends?.present ? REPAINT : SLOTS);
    this.state.includeUnused=saved?.includeUnused || [];
    this.selectionSlotsKey='';this.layoutProblem='';
    this.invalidate();
    this.hooks.loaded?.(this.state);this.hooks.layout?.(this.layout);this.hooks.mode?.(this.assignmentMode);
    if (this.hooks.rule) this.hooks.rule(this.rule);
    return true;
  }

  rememberPlate() {
    if(!this.state)return;
    this.plateCollection.save(this.state.plateId,{layout:this.layout,rules:this.rules,
      assignmentMode:this.assignmentMode,includeUnused:this.state.includeUnused});
  }

  visiblePlates() { return this.plateCollection.visible(this.state?.plates || []); }

  deletePlate(id=this.state?.plateId) {
    if(!this.state||this.busy)return false;
    this.rememberPlate();
    const next=this.plateCollection.remove(id,this.state.plates);
    if(next==null)return false;
    if(String(this.state.plateId)===String(id))this.setPlate(next);
    else this.invalidate();
    this.hooks.loaded?.(this.state);return true;
  }

  restorePlate() {
    const id=this.plateCollection.restore();if(id==null)return false;
    this.setPlate(id);this.invalidate();this.hooks.loaded?.(this.state);return true;
  }

  plateJobs() {
    this.rememberPlate();
    return this.visiblePlates().map(plate=>{
      const edit=this.plateCollection.get(plate.id);
      return {plateId:plate.id,name:plate.name,layout:edit?.layout || {...this.layout,copies:1,quantities:{},arrangement:'auto'},
        mapping:edit?.rules[edit.assignmentMode] || identityRule(this.state.colours.length),
        assignmentMode:edit?.assignmentMode || SLOTS,includeUnused:edit?.includeUnused || [],autoSlots:!edit};
    });
  }

  plateExportOptions() {
    return {target:this.target,title:this.state?.title,capacity:this.inputCapacity(),
      bambuSetup:structuredClone(this.bambuSetup),preserveSourceSettings:this.preserveSourceSettings,
      carrySettings:this.carrySettings,supportMode:this.supportMode,u1Nozzle:this.u1Nozzle,
      filamentProfiles:structuredClone(this.filamentProfiles),...this.interfaceOptions()};
  }

  async exportPlates(format='project') {
    if(!this.state||!this.worker||this.busy||this.closed)return null;
    const token=this.epoch,revision=this.revision,worker=this.worker,seq=++this.convertSeq;
    const jobs=this.plateJobs(),options=this.plateExportOptions();
    this.busy=true;this.exportingPlates=true;this.hooks.busy?.(true);
    try{
      const result=await worker.request('export-plates',{format,jobs,options},{onProgress:p=>{
        if(token===this.epoch&&revision===this.revision)this.setStatus(`${p.stage}… ${(p.ms/1000).toFixed(1)}s`);
      }});
      if(token!==this.epoch||revision!==this.revision||seq!==this.convertSeq)return null;
      this.setStatus(`${result.plates} plates saved. Files stay in your browser.`);
      return {...result,name:`${safeName(options.title)}-${format==='zip'?'print-jobs.zip':'all-plates.3mf'}`};
    }catch(error){if(token===this.epoch){this.setStatus(error.message);this.hooks.error?.(error.message);}return null;}
    finally{if(seq===this.convertSeq){this.busy=false;this.exportingPlates=false;this.hooks.busy?.(false);}}
  }

  /**
   * Send one source colour to a destination filament.
   *
   * In slots mode the map stays a bijection: if that filament is already taken,
   * the colour sitting in it moves back to the slot this source is leaving, so
   * every colour is still written exactly once and none is lost.  In repaint mode
   * the destination is simply taken, and the colour already there is overwritten
   * (two sources may share one filament).
   */
  setSource(source, destination) {
    const from = Number(source);
    const to = Number(destination);
    const rule = this.rule;
    if (!this.state || !(from in rule)) return false;
    if (!this.activeColourIds().includes(from) || !this.destinationIds().includes(to)) return false;
    if (rule[from] === to) return false;
    if (this.assignmentMode === SLOTS) {
      const displaced = Object.keys(rule).map(Number)
        .find((other) => other !== from && rule[other] === to);
      if (displaced !== undefined) rule[displaced] = rule[from];
    }
    rule[from] = to;
    this.invalidate();
    if (this.hooks.rule) this.hooks.rule(rule);
    return true;
  }

  /** Exchange two source colours' destinations *simultaneously*. */
  swap(left, right) {
    const a = Number(left);
    const b = Number(right);
    if (!this.state || a === b) return false;
    const rule = this.rule;
    if (!(a in rule) || !(b in rule)) return false;
    const first = rule[a];
    const second = rule[b];
    rule[a] = second;
    rule[b] = first;
    this.invalidate();
    if (this.hooks.rule) this.hooks.rule(rule);
    return true;
  }

  /** Put the *active* mode's assignment back to identity; the other mode's map
   *  is left alone, because it belongs to a mode the user is not looking at. */
  reset() {
    if (!this.state) return false;
    this.rules[this.assignmentMode] = identityRule(this.state.colours.length);
    this.invalidate();
    if (this.hooks.rule) this.hooks.rule(this.rule);
    return true;
  }

  /** The sources whose destination is not their own filament, in order. */
  changes() {
    return Object.keys(this.rule).map(Number).sort((a, b) => a - b)
      .filter((source) => this.activeColourIds().includes(source) && this.rule[source] !== source)
      .map((source) => ({ source, destination: this.rule[source] }));
  }

  /** Write the loaded project to the chosen target, or drop the reply as stale. */
  /**
   * One project per slicer, in a single zip.  Each target is written exactly as
   * choosing it alone would write it; a target whose own checks fail is skipped
   * with its reason instead of stopping the rest.
   */
  async convertMany(targets, plateId) {
    const wanted = [...new Set(targets.map(String))].filter((t) => ["snapmaker", "bambu", "orca", "prusa"].includes(engineTarget(t)));
    if (!this.state || this.busy || this.closed || this.exportingMany || wanted.length < 2) return null;
    const token = this.epoch, home = this.target;
    const saved = { layout: structuredClone(this.layout), genericArea: this.genericArea && { ...this.genericArea },
      rules: structuredClone(this.rules), supportInterface: this.supportInterface };
    const files = [], results = [];
    this.exportingMany = true;
    try {
      const written = new Map();
      for (const target of wanted) {
        // An Orca-family slicer takes the OrcaSlicer project, written once and named for it.
        const engine = engineTarget(target);
        if (!written.has(engine)) {
          const collect = { error: "" };
          const entry = await this.convert(engine, plateId, { collect });
          if (token !== this.epoch || this.closed) return null;
          written.set(engine, entry || { skipped: collect.error || "its own settings need checking: choose it as the format to see what is missing" });
        }
        const entry = written.get(engine);
        if (entry.skipped) { results.push({ target, skipped: entry.skipped }); continue; }
        const name = engine === target ? entry.name : entry.name.replace(`-${engine}`, `-${target}`);
        files.push({ name, data: entry.data });
        results.push({ target, name, bytes: entry.bytes, settings: entry.settings, layers: entry.layers, ...(engine === target ? {} : { sameAs: engine }) });
      }
    } finally {
      this.exportingMany = false;
      if (token === this.epoch && !this.closed) {
        // Back to the slicer the page is showing, with the user's own layout and slots.
        this.setTarget(home);
        Object.assign(this, { layout: saved.layout, genericArea: saved.genericArea, rules: saved.rules, supportInterface: saved.supportInterface });
        this.invalidate();
        if (this.hooks.layout) this.hooks.layout(this.layout);
        if (this.hooks.rule) this.hooks.rule(this.rule);
      }
    }
    if (!files.length) {
      if (this.hooks.error) this.hooks.error(`No project could be written. ${results.map((r) => `${r.target}: ${r.skipped}`).join("; ")}`);
      return null;
    }
    const report = ["YAB3D: one project per slicer", "", ...results.map((r) => r.skipped
      ? `SKIPPED ${r.target}: ${r.skipped}` : `${r.target}: ${r.name}${r.sameAs ? ` (the OrcaSlicer project, for ${ORCA_FAMILY[r.target]})` : ""}`)].join("\n");
    const bytes = await writeZip([...files, { name: "export-report.txt", data: new TextEncoder().encode(report) }], { compress: false });
    if (token !== this.epoch || this.closed) return null;
    const entry = { url: this.urls.create(new Blob([bytes], { type: "application/zip" })),
      name: `${safeName(this.state.title)}-${files.length}-slicers.zip`, target: home, plateId, bytes: bytes.length,
      multi: results };
    this.dropOutput();
    this.output = entry;
    if (this.hooks.output) this.hooks.output(entry);
    return entry;
  }

  /** One isolated conversion per saved printer, including repeated slicer formats. */
  async convertSavedTargets(targets, plateId, groupName='Saved targets') {
    if(!this.state || !this.worker || this.busy || this.closed || this.boundsPending)return null;
    if(!Array.isArray(targets) || !targets.length || targets.length>100)throw Error('Choose 1 to 100 saved targets.');
    const wanted=structuredClone(targets), token=this.epoch, revision=this.revision;
    const worker=this.worker, state=structuredClone(this.state), title=this.state.title;
    const source={};
    for(const key of ['rules','assignmentMode','layout','genericArea','layoutEdited','selectionAware',
      'supportInterface','interfaceSlot','interfaceColor','speckWidth']) source[key]=structuredClone(this[key]);
    const current=()=>token===this.epoch && revision===this.revision && worker===this.worker && !this.closed;
    const files=[], results=[];let total=0;
    this.dropOutput();this.busy=true;this.hooks.busy?.(true);
    try {
      for(const [index,target] of wanted.entries()) {
        if(!current())return null;
        this.setStatus(`Preparing ${index+1} of ${wanted.length}: ${target.name}`);
        const result={id:target.id,label:target.name,target:target.settings?.target};
        try {
          const child=new ConvertSession(()=>worker,{}, {create:()=>'',revoke(){}});
          Object.assign(child,structuredClone(source),{state:structuredClone(state),worker,renderThumbnail:this.renderThumbnail});
          configurePrinterTarget(child,target.settings);
          const collect={};
          const entry=await child.convert(child.target,plateId,{collect});
          if(!current())return null;
          if(!entry)throw Error(collect.error || 'This printer setup could not export the selected plate.');
          if(total+entry.bytes>256*1024*1024)throw Error('Group output exceeds 256 MB; export fewer targets.');
          const name=`${safeName(title)}-${index+1}-${safeName(target.name)}-${entry.target}.3mf`;
          files.push({name,data:entry.data});total+=entry.bytes;
          Object.assign(result,{name,bytes:entry.bytes,settings:entry.settings,layers:entry.layers});
        } catch(error) {result.skipped=error.message || String(error);}
        results.push(result);
      }
      if(!files.length)throw Error(`No saved target could be exported. ${results.map(r=>`${r.label}: ${r.skipped}`).join('; ')}`);
      const report=[`YAB3D: ${groupName}`,`Selected source plate: ${plateId ?? state.plateId}`,'',
        ...results.map(r=>r.skipped?`SKIPPED ${r.label} (${r.target}): ${r.skipped}`:`${r.label} (${r.target}): ${r.name}`)].join('\n');
      const bytes=await writeZip([...files,{name:'export-report.txt',data:new TextEncoder().encode(report)}],{compress:false});
      if(!current())return null;
      const entry={url:this.urls.create(new Blob([bytes],{type:'application/zip'})),
        name:`${safeName(title)}-${safeName(groupName)}-${files.length}-targets.zip`,target:this.target,
        plateId:plateId ?? state.plateId,bytes:bytes.length,multi:results};
      this.output=entry;this.hooks.output?.(entry);
      this.setStatus(`${files.length} target projects prepared${results.some(r=>r.skipped)?'; review skipped targets in the export report':''}.`);
      return entry;
    } catch(error) {if(current())this.hooks.error?.(error.message);return null;}
    finally {if(token===this.epoch && worker===this.worker){this.busy=false;this.hooks.busy?.(false);}}
  }

  async convert(target, plateId, { collect = null } = {}) {
    if (!this.state || this.busy || this.closed || (this.exportingMany && !collect)) return null;
    if (!collect && (this.layoutProblem || this.boundsPending)) return null;
    this.setTarget(String(target));
    if (this.layoutProblem) { if (collect) collect.error = this.layoutProblem; return null; }
    if (this.boundsPending) await this.refreshBounds();
    if (this.boundsPending) { if (collect) collect.error = "the model's size is still being measured"; return null; }
    const status = this.capacityStatus();
    if (status.blocked) { if (collect) collect.error = status.problem || this.capacityError || "it needs more filament inputs than the printer has"; return null; }
    if (this.target === "bambu" && (this.bambuError || (this.bambuRequired && !this.bambuSetup))) { if (collect) collect.error = this.bambuError || "choose a Bambu printer first"; return null; }
    if (this.state.bounds && planLayout(this.printBounds(), this.planningLayout()).blocked) { if (collect) collect.error = "the layout does not fit its plate"; return null; }
    const snapshot = {
      revision: this.revision,
      token: this.epoch,
      worker: this.worker,
      target: String(target),
      plateId: plateId === undefined || plateId === null
        ? this.state.plateId : plateId,
      mapping: { ...this.rule },
      // The mode is part of the snapshot: a mode switch while this export is
      // writing must not let it publish, and the page's thumbnail has to be
      // drawn with the palette *this* mode writes.
      assignmentMode: this.assignmentMode,
      includeUnused: this.state.includeUnused.slice(),
      selectionAware: Boolean(this.selectionAware),
      layout: this.planningLayout(),
      preserveSourceSettings: this.preserveSourceSettings,
      nativeGradientFork: this.nativeGradientFork,
      carrySettings: this.carrySettings,
      supportMode: this.supportMode,
      specks: this.speckWidth && String(target) !== "prusa" ? { width: this.speckWidth } : null,
      ...this.interfaceOptions(),
      u1Nozzle: this.u1Nozzle,
      bambuSetup: structuredClone(this.bambuSetup),
      filamentProfiles: structuredClone(this.filamentProfiles),
      title: this.state.title,
      colours: this.state.colours.slice(),
      capacity: this.capacityStatus(),
    };
    if (!snapshot.worker) return null;
    const seq = (this.convertSeq += 1);
    snapshot.seq = seq;
    this.busy = true;
    if (this.hooks.busy) this.hooks.busy(true);
    try {
      // The thumbnail first, then the archive with it inside: a save must never
      // claim a picture it does not carry.
      let thumbnails = null;
      if (this.renderThumbnail) {
        thumbnails = await this.renderThumbnail({
          worker: snapshot.worker, plateId: snapshot.plateId,
          target: snapshot.target, mapping: snapshot.mapping,
          assignmentMode: snapshot.assignmentMode,
          colours: snapshot.colours, layout: snapshot.layout,
        });
        if (snapshot.token !== this.epoch || snapshot.revision !== this.revision
            || snapshot.seq !== this.convertSeq) return null;   // replaced meanwhile
        if (!thumbnails || !thumbnails.main) {
          throw new Error("the output thumbnail could not be rendered, so this file "
            + "was not saved without one");
        }
      }
      const built = await snapshot.worker.convert(snapshot.plateId, null,
                                                  snapshot.target, snapshot.mapping,
                                                  snapshot.title,
                                                  { thumbnails,
                                                    specks: snapshot.specks,
                                                    removeUnused: true,
                                                    selectionAware: snapshot.selectionAware,
                                                    supportInterface:snapshot.supportInterface,
                                                    interfaceSlot:snapshot.interfaceSlot,
                                                    interfaceColor:snapshot.interfaceColor,
                                                    includeUnused: snapshot.includeUnused,
                                                    layout: snapshot.layout,
                                                    preserveSourceSettings:
                                                      snapshot.preserveSourceSettings,
                                                    nativeGradientFork: snapshot.nativeGradientFork,
                                                    u1Nozzle: snapshot.u1Nozzle,
                                                    bambuSetup: snapshot.target === "bambu" ? snapshot.bambuSetup : null,
                                                    filamentProfiles: snapshot.filamentProfiles,
                                                    carrySettings:
                                                      snapshot.carrySettings,
                                                    supportMode:
                                                      snapshot.supportMode,
                                                    assignmentMode:
                                                      snapshot.assignmentMode });
      if (snapshot.token !== this.epoch || snapshot.revision !== this.revision) return null;
      if (snapshot.target === 'bambu' && snapshot.bambuSetup && built.settings?.format !== 'native-project') {
        throw new Error('The export worker is out of date and did not include your Bambu printer. Refresh this page and convert again.');
      }
      if(snapshot.supportInterface && !built.settings?.supportInterface) throw new Error('Refresh this page: the export worker did not include PETG interface settings.');
      const bytes = built.bytes instanceof Uint8Array ? built.bytes
        : new Uint8Array(built.bytes);
      const blob = collect ? null : new Blob([bytes], { type: TYPED_3MF });
      const entry = {
        ...(collect ? { data: bytes } : { url: this.urls.create(blob) }),
        name: `${safeName(snapshot.title)}-${snapshot.target}${snapshot.supportInterface?'-petg-interface':''}${snapshot.capacity.unresolved ? '-setup-required' : ''}.3mf`,
        target: snapshot.target,
        plateId: snapshot.plateId,
        mapping: snapshot.mapping,
        assignmentMode: snapshot.assignmentMode,
        colours: built.colours || snapshot.colours,
        bytes: bytes.length,
        ms: built.ms || 0,
        // What the export really did with the source's print intent: the page
        // reports it instead of claiming "your settings came across".
        settings: built.settings || null,
        layers: built.layers || null,
        specks: built.specks || null,
        capacity: snapshot.capacity,
      };
      if (collect) return entry;
      this.dropOutput();
      this.output = entry;
      if (this.hooks.output) this.hooks.output(entry);
      return entry;
    } catch (error) {
      if (collect) collect.error = error.message || String(error);
      else if (snapshot.token === this.epoch && snapshot.revision === this.revision
          && this.hooks.error) {
        this.hooks.error(error.message || String(error));
      }
      return null;
    } finally {
      // Only the newest export may clear the lock: an obsolete one finishing
      // later must not re-open the button while its replacement is still writing.
      if (snapshot.seq === this.convertSeq) {
        this.busy = false;
        if (this.hooks.busy) this.hooks.busy(false);
      }
    }
  }

  close() {
    this.closed = true;
    this.epoch += 1;
    this.disposeWorker("the page is going away");
    this.dropOutput();
    this.state = null;
    this.sourceFile = null;
  }
}
