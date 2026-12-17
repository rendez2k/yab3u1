import {quantityRows, bindQuantityButtons, syncQuantityButtons} from './shared/objectQuantities.js';
import {mountSequential} from './shared/sequentialPanel.js';
import {mountObjectActions} from './shared/objectActions.js';
import {mountBambuPrinterPicker} from './shared/bambuPrinterPicker.js';
import {toolChangerModel} from './shared/bambuProfiles.js';
import {mountPrinter} from './shared/printerPanel.js';
import {bambuImportGuide} from './shared/bambuImportGuide.js';
import {receiveModel, sendModel} from './shared/modelHandoff.js';
// The homepage converter: any supported dialect in, any out, every colour kept.
//
// The page is deliberately thin.  It owns the markup and nothing else:
// ConvertSession owns the worker, the epoch guards, the source→destination
// assignment and the one download it will hand over, so a race (a second file, a
// stale export) is resolved there rather than in half-applied DOM state.

import { RecolourWorker } from "./shared/workerClient.js";
import { TARGETS, ORCA_FAMILY } from "./shared/targets.js";
import { ConvertSession } from "./shared/convertSession.js";
import { REPAINT, SLOTS, assignmentPlan, colourName } from "./shared/assignment.js";
import { Preview, mountPlateControls } from "./shared/preview.js";
import { thumbnailSizes } from "./shared/thumbnail.js";
import { planLayout, fillLayout } from "./shared/layout.js";
import { supportOf, transferSettings } from "./shared/printSettings.js";
import { renderFilamentPicker } from './shared/filamentPicker.js';
import { buildU1Profile, profileDescription, constrainLayers } from './shared/u1Profiles.js';
import { initBatch } from "./batch-page.js";
import {createTextureImport} from './shared/textureImport.js';
import {mountPrinterTargets} from './shared/printerTargetsPanel.js';
import {configurePrinterTarget} from './shared/printerTargets.js';

const VERSION = "2.7.35";
const LABELS = {snapmaker:"Snapmaker Orca (U1)", bambu:"Bambu Studio", orca:"OrcaSlicer", prusa:"PrusaSlicer", ...ORCA_FAMILY};
const ALSO = [...TARGETS, ...Object.keys(ORCA_FAMILY)];
const $ = (id) => document.getElementById(id);
const esc = (value) => String(value).replace(/[&<>"]/g,
  (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const hex = (value) => String(value || "#FFFFFF").toUpperCase();
/** "Green (#3F8E43)": the name is an offline approximation, the hex is the fact. */
const swatchLabel = (value) => `${colourName(value)} (${hex(value)})`;
const cap = (text) => String(text || "").replace(/^[a-z]/, (c) => c.toUpperCase());

/* ---------- version and what's new ---------- */

const CHANGES = [
  "Print-time comparison on both pages: compare fixed orders or complete sets per hour, split colour groups, test sequential singles, and compare two printers using locally sliced timing reports.",
  "Both 3D previews now show a gridded planning bed and reserved prime-tower space. Switch between Model and Plate, reset the camera or jump straight to Arrange plate from matching compact controls.",
  "Plate layout controls now match Full Spectrum: remove, restore and add object copies, Fill plate and Undo. Both pages have persistent Preview, Palette, Plate layout and Export settings shortcuts.",
  "Optional PETG support: deliberately merge model colours to free a U1 input, or carry the original into Full Spectrum for three PLA colours and PETG interfaces. Experimental; review a small sliced test.",
  "Choose a Bambu printer and nozzle for a native project with its official profiles, exact filament list, painting and compatible designer settings. Colour-model import remains available as an explicit alternative.",
  "Bambu import now shows how to reuse existing filaments without duplicates, plus the layer height and supports actually exported for each object.",
  "Bambu colour import: removed a conflicting native-project marker that made Bambu skip painted colours and its colour-mapping dialogue.",
  "Fill plate now compares whole sets and separate objects automatically, reports the result and offers Undo. U1 sending now stays in YAB3D: enter the printer address, review the slots and send. Spool Studio is an optional alternative.",
  "Main converter: review and send the exported U1 filament assignments, including partial slot setups through the direct connection. Pack separate objects with individual quantities while preserving their parts and orientation.",
  "Full Spectrum ranks palettes using original surface area and protects Keep exact choices. Optional local calibration records measured U1 blend colours, generates five-tile test projects and supports JSON backup/import; unrecorded blends remain estimates.",
  "Sharper model previews: the drawing resolution now follows the panel size and display density, including textured imports. Reset view fits the whole model with less empty space on desktop and mobile.",
  "Full Spectrum links carry the loaded model even when the host rewrites page URLs. A stopped model reader retries once, retains the original file and offers another retry without transferring it again.",
  "Printer capacity: U1 stays at four inputs; other printers can use 4, 8, 16, a custom count or an unspecified setup. Resolve extra project filaments with blends, deliberate repainting, U1 reel-change planning or an explicit keep-all export for further setup.",
  "MakerWorld extension: open the original 3MF directly in Analyse & convert or Full Spectrum, with transfer and analysis status. Model data stays in your browser.",
  "Send applied physical filament colours to your existing Spool Studio Bridge for slot review and explicit confirmation.",
  "Fixed a Snapmaker Orca slicing crash caused by object-level support-speed overrides; the speed is retained at project level.",
  "Full Spectrum keeps Apply and Download within reach, with compact palette comparisons and collapsible settings.",
  "Full Spectrum: direct U1 filament setup, copy layout, clearer apply action and equal mode buttons.",
  "Full Spectrum: larger original-to-result swatches and physical slot ordering for suggested palettes, with blend recipes preserved.",
  "Bulk U1 layer heights: preserve each designer’s settings, use a standard nozzle preset or choose a custom height. Review source-to-output heights before conversion; incompatible custom heights are blocked.",
  "Import textured GLB, OBJ/MTL texture ZIPs and dense vertex-colour 3MFs. Compare a reduced 2–24 colour palette, edit swatches, confirm size and orientation, then convert or use Full Spectrum.",
  "ZIP bundles: find the 3MF projects inside, list skipped STL and other files, and analyse source formats, materials, nozzle sizes and plate fit before converting.",
  "U1 profiles now match 0.2, 0.4, 0.6 and 0.8 mm nozzles and material-specific presets. Lower source speeds are retained; higher values are capped to the selected U1 process.",
  "Optional filament presets: choose from the source project or import resolved brand JSON presets. U1 exports also offer bundled Snapmaker profiles. Reviewed material properties transfer across all four output formats.",
  "Arrange slots offers all four U1 positions, even for fewer colours. A colour assigned to slot 4 stays in slot 4; any empty gap is unused by the model.",
  "U1 layouts keep 4 mm clear at every bed edge for spiral lifting. Compacted exports no longer retain extra filament diameter entries that could create an unnamed preset.",
  "Negative cutout volumes now open in the main converter and keep their roles and transforms in Snapmaker, Bambu and Orca projects. Prusa multi-volume output remains unsupported; preview cutouts must be checked in the slicer.",
  "Unused filaments start unticked on the main converter. Restore any individually before export; model colours, part defaults and reserved process slots are kept.",
  "Fixed Snapmaker Orca reverting transferred quality, strength and support settings to preset defaults on opening an export. Download a fresh conversion to apply this fix to older files.",
  "Bulk conversion: add several projects, choose one destination and download a ZIP with one 3MF per plate plus a conversion report. Files run one at a time; stopping keeps completed outputs.",
  "Compatible designer quality, strength and support settings now travel to every target by default, with a transfer-details list.",
  "U1 Fill plate reserves a tower corner instead of full side strips. Clone spacing includes explicit brims/rafts and an estimated support allowance; check automatic contours after slicing.",
  "The main converter opens a simplified preview automatically, beside settings on wide screens. Loaded projects replace the large drop zone with a compact file control.",
  "Fill plate now uses the U1's destination bed and keeps the assigned colours on every copy.",
  "The homepage converts a painted 3MF between Snapmaker Orca, Bambu Studio, OrcaSlicer and PrusaSlicer, in any direction.",
  "Every source filament definition, the paint and the geometry travel unchanged; there is no four-slot limit and no colour substitution.",
  "Filament assignment has two modes. Arrange slots (the default) keeps every colour and moves it to the filament you pick, displacing the colour that was there; Repaint colours prints a source colour in another filament's colour.",
  "Choose a slot beside each colour; the other colour moves automatically. The separate Exchange controls have been removed.",
  "Every row and option names its colour in plain words beside the hex.",
  "A project carrying native Full Spectrum blends is refused with a sentence rather than quietly written as a solid colour.",
  "Compare Original/Output views in the preview, or hide it while adjusting settings.",
  "Every download carries a thumbnail rendered from the output colours, so Windows Explorer and the slicers show the model you actually saved.",
  "A Snapmaker Orca (U1) export carries the source's own compatible print settings and support decision again, with a checkbox for the settings and a From source / On / Off control for supports.",
  "Full Spectrum recolouring (own reels, predicted blends, review) is its own page, one button away.",
];

function paintChrome() {
  if ($("ver")) $("ver").textContent = "v" + VERSION;
  if ($("whatsnew")) {
    $("whatsnew").innerHTML = "<summary>What's new in " + VERSION + "</summary><ul>"
      + CHANGES.map((line) => "<li>" + esc(line) + "</li>").join("") + "</ul>";
  }
}

/* ---------- theme ----------
   The pre-paint script in <head> has already resolved the theme to an explicit
   value, so here we only label the button and handle switching. */

const THEME_KEY = "yab3u1-theme";
const themeBtn = $("theme");
const systemLight = window.matchMedia("(prefers-color-scheme: light)");

function setTheme(theme, remember) {
  document.documentElement.setAttribute("data-theme", theme);
  if (remember) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (error) {
      /* a blocked localStorage is not worth failing over */
    }
  }
  const toLight = theme === "dark";
  themeBtn.textContent = toLight ? "Light" : "Dark";
  themeBtn.setAttribute("aria-label",
                        toLight ? "Switch to light theme" : "Switch to dark theme");
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", toLight ? "#0e141f" : "#fbfcf8");
}

setTheme(document.documentElement.getAttribute("data-theme") || "dark", false);
themeBtn.addEventListener("click", () => {
  setTheme(document.documentElement.getAttribute("data-theme") === "dark"
    ? "light" : "dark", true);
});
systemLight.addEventListener("change", (event) => {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
  } catch (error) {
    saved = null;
  }
  if (!saved) setTheme(event.matches ? "light" : "dark", false);
});

/* ---------- output ---------- */

function clearError() {
  const node = $("loaderror");
  if (!node) return;
  node.innerHTML = "";
  node.classList.add("hidden");
}

function showError(title, message) {
  const node = $("loaderror");
  if (!node) return;
  node.innerHTML = '<strong class="err">' + esc(title) + "</strong><p>"
    + esc(message) + "</p>";
  node.classList.remove("hidden");
}

function setStatus(text) {
  const node = $("convertstatus");
  if (node) node.textContent = text || "";
}

// The other slicers a project is also written for, kept across file changes.
const alsoTargets = new Set();
function renderAlsoTargets() {
  const list = $("convertalsolist");
  if (!list) return;
  alsoTargets.delete(session.target);
  list.innerHTML = ALSO.filter((id) => id !== session.target).map((id) =>
    `<label class="check"><input type="checkbox" data-also-target="${esc(id)}"${alsoTargets.has(id) ? " checked" : ""}>${esc(LABELS[id])}</label>`).join("");
}
const exportTargets = () => [session.target, ...ALSO.filter((id) => alsoTargets.has(id) && id !== session.target)];

// What happened to the source's layer changes and height ranges, in plain words.
function layerSummary(layers) {
  if (!layers) return [];
  const n = (count, one, many) => `${count} ${count === 1 ? one : many}`, lines = [];
  if (layers.swapsAsTools) lines.push(`${n(layers.swapsAsTools, "filament swap is", "filament swaps are")} now ${layers.swapsAsTools === 1 ? "a tool change" : "tool changes"}, so the print will not pause. Load ${layers.swapSlots.map((s) => `${s.color} in slot ${s.slot}`).join(", ")}.`);
  if (layers.colourChanges) lines.push(`${n(layers.colourChanges, "colour change", "colour changes")} carried over: the printer will pause for you to swap filament.`);
  const tools = layers.toolChanges - (layers.swapsAsTools || 0);
  if (tools > 0) lines.push(`${n(tools, "tool change", "tool changes")} at set layers carried over.`);
  if (layers.pauses) lines.push(`${n(layers.pauses, "pause", "pauses")} carried over.`);
  if (layers.ranges) lines.push(`${n(layers.ranges, "height range", "height ranges")} carried over.`);
  return [...lines, ...layers.notes];
}

function renderOutput(entry) {
  const out = $("convertout");
  if (!out) return;
  out.innerHTML = "";
  if (!entry) return;
  if (entry.multi) {
    const link = document.createElement("a");
    link.href = entry.url; link.download = entry.name; link.className = "save";
    link.textContent = `Save ${entry.name} (${(entry.bytes / 1048576).toFixed(2)} MB)`;
    out.appendChild(link);
    const list = document.createElement("ul");
    list.className = "hint";
    for (const result of entry.multi) {
      const item = document.createElement("li");
      const label=result.label || LABELS[result.target];
      item.textContent = result.skipped ? `${label}: not written. ${cap(result.skipped)}.`
        : [`${label}: ${result.name}${result.sameAs ? ' (the OrcaSlicer project)' : ''}`, ...(result.sameAs ? [] : layerSummary(result.layers))].join(' ');
      list.appendChild(item);
    }
    out.appendChild(list);
    const auto = link.cloneNode(true);
    document.body.appendChild(auto); auto.click(); auto.remove();
    return;
  }
  const link = document.createElement("a");
  link.href = entry.url;
  link.download = entry.name;
  link.className = "save";
  link.textContent = `Save ${entry.name} (${(entry.bytes / 1048576).toFixed(2)} MB)`;
  out.appendChild(link);
  const capacityNote = document.createElement('p');
  capacityNote.className = 'hint';
  capacityNote.textContent = entry.capacity?.unresolved
    ? 'Further slicer setup required: this project exceeds the selected printer inputs or uses unassigned U1 filaments. It is not a prepared reel-change print.'
    : entry.capacity?.capacity == null
      ? 'Printer capacity was not specified. Assign these project filaments to your printer in the slicer.'
      : 'Filament count fits the selected capacity. Check the printer, material assignments and sliced result before printing.';
  out.appendChild(capacityNote);
  if (entry.specks) {
    const note = document.createElement('p'); note.className = 'hint'; note.id = 'specksdone';
    note.textContent = entry.specks.specks
      ? `${entry.specks.specks} stray speck${entry.specks.specks === 1 ? ' was' : 's were'} repainted to match the colour around ${entry.specks.specks === 1 ? 'it' : 'them'} (${entry.specks.facesRepainted} faces).`
      : 'No stray specks were found, so the paint is unchanged.';
    out.appendChild(note);
  }
  const carried = layerSummary(entry.layers);
  if (carried.length) {
    const box = document.createElement('div'); box.className = 'hint'; box.id = 'layercarried';
    box.innerHTML = '<strong>Layer changes</strong><ul>' + carried.map((line) => `<li>${esc(line)}</li>`).join('') + '</ul><p>Check them on the slicer\u2019s layer slider before printing.</p>';
    out.appendChild(box);
  }
  const guide = bambuImportGuide(entry);
  if (guide) out.insertAdjacentHTML('beforeend', guide);
  // Start the download as well: the link stays for a second attempt, but the
  // user asked for a file, not for one more click.
  const auto = link.cloneNode(true);
  document.body.appendChild(auto);
  auto.click();
  auto.remove();
  const changed = Object.keys(entry.mapping)
    .map(Number).sort((a, b) => a - b)
    .filter((source) => entry.mapping[source] !== source);
  const rearranged = entry.assignmentMode === SLOTS;
  // What the export really did with the source's print intent, from the converter
  // itself rather than from what the page hoped: a U1 project carries compatible
  // print settings and a support decision, and the sentence names them.
  const applied = entry.target === 'snapmaker' && entry.settings
    ? (entry.settings.carry
      ? ` Carried ${entry.settings.carried.length} compatible print setting${entry.settings.carried.length===1?'':'s'} from `
        + "the source."
      : " The source's print settings were left at the U1 profile's own values.")
      + ` ${cap(entry.settings.support)}.`
    : "";
  const filamentSummary = rearranged && entry.target === "snapmaker"
    && entry.colours.length > session.activeColourIds().length
    ? `${entry.colours.length} slot entries (${session.activeColourIds().length} selected colours; gaps are unused)`
    : `${entry.colours.length} filament${entry.colours.length===1?'':'s'}`;
  setStatus(`Wrote ${entry.name} with ${filamentSummary}`
    + (changed.length
      ? (rearranged
        ? `, with ${changed.length} colour(s) printed from another filament and `
          + "their appearance unchanged"
        : ` and ${changed.length} reassigned, which changes those colours`)
      : " and no colour change")
    + (entry.settings?.format === "native-project"
      ? `. Open as a complete project in Bambu Studio. It carries ${entry.settings.printer}, its official material profiles and compatible designer settings.`
      : entry.target === "snapmaker"
      ? ". The project carries the U1 printer profile and its own speeds, "
        + "temperatures and machine g-code."
      : ". Open it as a project in the destination slicer and choose your own "
        + "printer and filament profile there; no machine settings are copied across.")
    + applied
    + (entry.settings?.format === "standard-colour" && guide
      ? " Follow the Bambu import steps beside the download to reuse existing filaments and check object settings."
      : "")
    + (entry.settings?.format === "standard-colour" ? " Where a painted facet was split, the export writes its exact leaf triangles, so the mesh may hold more triangles than the source." : ""));
}

/* ---------- session ---------- */

let printerPanel = null;
let printOptimiser = null;
let cancelModelTransfer = () => {};
const session = new ConvertSession(() => new RecolourWorker(), {
  invalidated:()=>{printOptimiser?.invalidate();stalePaintCheck();},
  status: (text) => setStatus(text),
  cleared: () => {
    printOptimiser?.invalidate();
    resetPaintCheck();
    $('convertstatus').dataset.busy='true';
    cancelModelTransfer();
    $('transferstatus').textContent = '';
    clearError();
    $("convertpick")?.classList.add("hidden");
    $("convertout").innerHTML = "";
    window.__convertLoaded = null;
    resetPreview();
    document.body.classList.remove('has-model');
    $("sourcepreview").classList.add('hidden');
    $("convertreplace").classList.add('hidden');
    $("dropheading").textContent='Drop a .3mf, STL, GLB or ZIP bundle here';
  },
  loaded: (state) => {
    const firstLoad=!document.body.classList.contains('has-model');
    if (firstLoad) resetPaintCheck();
    renderChoices(state);
    document.body.classList.add('has-model');
    $("sourcepreview").classList.remove('hidden');
    $("convertreplace").classList.remove('hidden');
    $("dropheading").textContent='Choose another model';
    if(firstLoad) {
      previewShown=true;
      syncPreviewVisibility();
      requestAnimationFrame(()=>refreshPreview());
    }
  },
  mode: () => syncMode(),
  rule: () => {
    syncRule();
    // A new assignment changes the Output view only; the geometry is reused.
    refreshPreview();
  },
  layout: () => { syncLayout(); refreshPreview(); },
  settings: () => syncSettings(),
  bounds: () => {
    // Bounds are unresolved: the layout/export must not run against the previous
    // plate's numbers.  The support note follows the same selection, so it is
    // re-synced here as well as the layout.
    syncLayout();
    syncSettings();
  },
  output: (entry) => renderOutput(entry),
  error: (message,file) => {
    showError("This file could not be used", message);
    if(file && /colour group|colours.*at most|per-corner colours/.test(message))textureImporter.open(file);
  },
  busy: (busy) => {
    $('convertstatus').dataset.busy=String(busy);
    $('paintcheckgo').disabled = busy;
    syncLayout();
  },
  settled: () => { $('convertstatus').dataset.busy='false'; },
  progress: (progress) => {
    window.__convertProgress = { stage: progress.stage, ms: progress.ms };
  },
});

/* ---------- the paint check ----------
 * Reads the project the export would write and reports on its paint. It changes
 * nothing; the tick box below the result asks the export to repaint the specks.
 */
let paintReport = null;
function stalePaintCheck() {
  if (!paintReport || paintReport.stale) return;
  paintReport.stale = true;
  renderPaintCheck();
}
function resetPaintCheck() {
  paintReport = null; session.speckWidth = null;
  $('paintcheckremove').checked = false; $('paintcheck').open = false;
  queueMicrotask(renderPaintCheck);
}
function renderPaintCheck() {
  const out = $('paintcheckout'), fix = $('paintcheckfix'), report = paintReport;
  $('paintcheck').hidden = !session.state;
  if (!report) { out.innerHTML = ''; fix.hidden = true; return; }
  if (report.error) { out.innerHTML = `<p class="hint">The paint could not be checked: ${esc(report.error)}.</p>`; fix.hidden = true; return; }
  const mm = (n) => n === null ? '' : `${n.toFixed(1)} mm`;
  const span = (c) => c.lowest === null ? '' : ` \u00b7 ${c.lowest.toFixed(0)}\u2013${c.highest.toFixed(0)} mm up`;
  const rows = report.colours.map((c) => `<li><span class="dot" style="background:${esc(String(c.colour || '#888').slice(0, 7))}"></span><strong>Slot ${c.filament}${c.colour ? ` \u00b7 ${esc(colourName(c.colour))}` : ''}</strong> `
    + `${c.share >= 0.0995 ? (c.share * 100).toFixed(0) : (c.share * 100).toFixed(1)}% of the surface \u00b7 ${c.patches} patch${c.patches === 1 ? '' : 'es'}${span(c)}`
    + `${c.specks ? ` \u00b7 <strong>${c.specks} speck${c.specks === 1 ? '' : 's'}</strong>` : ''}</li>`).join('');
  const verdict = report.specks
    ? `${report.specks} stray speck${report.specks === 1 ? '' : 's'} narrower than ${report.maxWidthMm} mm, each wholly inside another colour.`
    : `No stray specks: no patch is narrower than ${report.maxWidthMm} mm and wholly inside another colour.`;
  const where = report.examples.length ? `<p>Found at ${[...new Set(report.examples.map((e) => `${e.heightMm.toFixed(1)} mm`))].slice(0, 6).join(', ')} above the plate.</p>` : '';
  const fine = report.fineFaces ? ` ${report.fineFaces.toLocaleString()} faces carry fine brush detail and are not judged.` : '';
  out.innerHTML = (report.stale ? '<p><strong>Settings have changed since this check.</strong> Check again to be sure.</p>' : '')
    + `<p class="verdict">${esc(verdict)}</p>${where}<ul class="paint-colours">${rows}</ul>`
    + `<p class="hint">A filament is needed on every layer between its two heights, so a colour used only in a short band costs few tool changes.${esc(fine)} This is measured on the model's surface and has not been compared with a slice.</p>`;
  fix.hidden = !(report.specks && report.removable) && !$('paintcheckremove').checked;
  $('paintcheckfixlabel').textContent = report.specks ? `Repaint ${report.specks === 1 ? 'this speck' : `these ${report.specks} specks`} to match the colour around ${report.specks === 1 ? 'it' : 'them'} when I download` : 'Repaint stray specks when I download';
}
$('paintcheckgo').addEventListener('click', async () => {
  const width = Number($('paintcheckwidth').value);
  if (!(width >= 0.2 && width <= 2)) { paintReport = { error: 'choose a width from 0.2 to 2 mm' }; renderPaintCheck(); return; }
  $('paintcheckout').innerHTML = '<p class="hint">Checking the paint…</p>';
  const report = await session.checkPaint(width);
  if (!report) return;
  paintReport = { ...report, stale: report.revision !== session.revision };
  window.__paintCheck = paintReport;
  if ($('paintcheckremove').checked) session.setSpecks(report.specks && report.removable ? width : null), paintReport.stale = false;
  renderPaintCheck();
});
$('paintcheckremove').addEventListener('change', () => {
  const on = $('paintcheckremove').checked && paintReport && !paintReport.error;
  const stale = paintReport?.stale;
  session.setSpecks(on ? paintReport.maxWidthMm : null);
  // Ticking the box does not change what the check found.
  if (paintReport) paintReport.stale = stale;
  renderPaintCheck();
});

printerPanel = mountPrinter($('printersetup'),()=>session.printerPalette(),{converter:true});

/* ---------- the saved thumbnail ----------
 *
 * Every save carries a *rendered* output thumbnail, asked for with this export's
 * own palette and assignment.  The worker rasterises the cached simplified
 * surface and encodes the PNG itself, so this needs no canvas and no WebGL and
 * works even when the 3D view was never opened.  A render failure fails the
 * save: better a sentence than a project that silently has no thumbnail.
 */
session.setThumbnailer(async (snapshot) => {
  const sizes = thumbnailSizes(snapshot.target);
  const started = Date.now();
  // The saved picture is the *output* view, so it is drawn from the very palette
  // and map the archive is written with -- a slot arrangement has a rearranged
  // palette, and painting it with the source's would show a different file.
  const plan = assignmentPlan(snapshot.assignmentMode, snapshot.colours,
                              snapshot.mapping);
  const rendered = await snapshot.worker.thumbnail(snapshot.plateId, null,
                                                   paletteTable(plan.palette),
                                                   plan.mapping,
                                                   { size: sizes.main,
                                                     small: sizes.small,
                                                     layout: snapshot.layout });
  window.__convertThumbnail = { target: snapshot.target, ms: Date.now() - started,
                                bytes: rendered.main ? rendered.main.length : 0,
                                triangles: rendered.triangles };
  return rendered;
});

/** The worker addresses colours by filament id (1-based), so an array of the
 *  palette in order has to become that table before it is sent. */
function paletteTable(colours) {
  const table = {};
  colours.forEach((colour, index) => { table[index + 1] = colour; });
  return table;
}

/** One label shape everywhere a filament is chosen: the slot number, the plain
 *  name, then the hex that tells two similar shades apart. */
function optionsFor(palette) {
  const active = session.activeColourIds();
  const occupied = new Set(active.map(id=>session.rule[id]));
  return session.destinationIds().map(id => {
    const label = session.physicalSlots() ? (id <= 4 ? `Slot ${id}` : `Project filament ${id} · needs setup`) : `Filament ${active.indexOf(id)+1}`;
    if (session.physicalSlots() && !occupied.has(id)) return `<option value="${id}">${label} · Unused</option>`;
    const colour = palette[id-1];
    return `<option value="${id}">${label} · ${esc(colourName(colour))} · ${esc(hex(colour))}</option>`;
  }).join("");
}

const paletteSignature = (palette) => JSON.stringify([palette, session.activeColourIds(), session.destinationIds(), session.rule, session.physicalSlots()]);

/** Point a select at one palette, keeping the choice that is already made.
 *
 * An arranged slot moves the colours, so a slot's own name and hex change with
 * them: the labels have to be rebuilt from the palette this export writes, not
 * from the one the file was read with, or the selected option would contradict
 * the swatch beside it.  The user's choice is preserved across the rewrite.
 */
function syncOptions(select, palette, signature, value) {
  if (!select) return;
  if (select.dataset.palette !== signature) {
    const keep = select.value;
    select.innerHTML = optionsFor(palette);
    select.dataset.palette = signature;
    if (keep !== "") select.value = keep;
  }
  if (value !== undefined && select.value !== String(value)) {
    select.value = String(value);
  }
}

function renderChoices(state) {
  clearError();
  const plate = $("convertplate");
  plate.innerHTML = session.visiblePlates().map((entry,index) =>
    `<option value="${esc(entry.id)}">${esc(entry.name || `Plate ${index+1}`)}</option>`).join("");
  plate.value = String(state.plateId);
  plate.disabled = session.visiblePlates().length < 2;

  const target = $("converttarget");
  target.innerHTML = TARGETS.map((id) =>
    `<option value="${esc(id)}">${esc(LABELS[id])}</option>`).join("");
  target.value = session.target;
  renderAlsoTargets();

  // One label shape everywhere a filament is chosen or shown: the slot number,
  // the plain name, then the hex that tells two similar shades apart.
  const options = optionsFor(state.colours);
  const signature = paletteSignature(state.colours);

  const rows = state.colours.map((colour, index) => {
    const source = index + 1;
    if (!session.activeColourIds().includes(source)) return '';
    return `<div class="maprow" data-source="${source}">`
      + `<span class="swatch" style="background:${esc(hex(colour))}" aria-hidden="true"></span>`
      + `<span class="mapid">${source} · ${esc(colourName(colour))} · `
      + `${esc(hex(colour))}</span>`
      + `<span class="arrow" aria-hidden="true">&rarr;</span>`
      + `<span class="swatch" id="mapswatch-${source}" aria-hidden="true"></span>`
      + `<label class="sr-only" for="mapdest-${source}">Destination filament for `
        + `source colour ${source}</label>`
      + `<select id="mapdest-${source}" data-source="${source}" `
      + `data-palette="${esc(signature)}">${options}</select></div>`;
  }).join("");
  $("convertmap").innerHTML = rows;
  $("negativevolumes").hidden = !state.negativeVolumes;
  $("layeractions").hidden = !state.customLayerActions;
  const unused = session.effectiveUsage()?.unused || [];
  $("unusedfilaments").innerHTML = unused.length ? `<strong>${unused.length} unused filament${unused.length===1?'':'s'} found</strong><p>Unticked filaments are left out of the export. Tick any you want to keep. Changing this selection resets slot assignments.</p>`
    + unused.map(id=>`<label style="display:flex;align-items:center;gap:8px;margin:8px 0"><input type="checkbox" data-unused="${id}" ${state.includeUnused.includes(id)?'checked':''}><span class="swatch" style="background:${esc(hex(state.colours[id-1]))}"></span>Keep unused filament ${id} · ${esc(swatchLabel(state.colours[id-1]))}</label>`).join('') : '';
  $("unusedfilaments").querySelectorAll('[data-unused]').forEach(input=>input.addEventListener('change',()=>{session.setUnused(Number(input.dataset.unused),input.checked);refreshPreview();}));

  $("convertpick").classList.remove("hidden");
  syncMode();
  syncRule();
  syncLayout();
  syncSettings();
  const summary = state.summary || {};
  window.__convertLoaded = { kind: state.kind, colours: state.colours.length,
                             triangles: summary.triangles || 0,
                             plates: state.plates.length };
  $("convertstatus").title=state.title && state.title!==state.displayName ? `Embedded project name: ${state.title}` : '';
  setStatus(`${state.displayName || state.title || "model"}: ${session.activeColourIds().length} of ${state.colours.length} source filaments selected${unused.length ? ` · ${unused.length-state.includeUnused.length} unused left out` : ''}, `
    + `${(summary.triangles || 0).toLocaleString()} triangles on `
    + `${state.plates.length} plate(s). Nothing has been uploaded.`);
}

/** The settings whose value is a length, so the note can say "mm" where that is
 *  what the number means and leave a count, a percentage or an enum alone. */
const LENGTH_KEYS = new Set([
  "layer_height", "initial_layer_print_height", "top_shell_thickness",
  "bottom_shell_thickness", "brim_width", "brim_object_gap",
  "elefant_foot_compensation", "resolution", "ironing_spacing",
  "fuzzy_skin_thickness", "fuzzy_skin_point_distance", "infill_anchor",
  "infill_anchor_max", "mmu_segmented_region_max_width",
  "mmu_segmented_region_interlocking_depth",
]);

const valueWithUnit = (key, value) => (LENGTH_KEYS.has(key) && !String(value).endsWith("%") ? `${value} mm` : value);

/** Short, human names for the settings a U1 export can carry.  A key with no
 *  entry is shown as it is spelled in the file, which is what a user comparing
 *  against their slicer profile needs anyway. */
const SETTING_LABELS = {
  layer_height: "layer height",
  initial_layer_print_height: "first layer height",
  wall_loops: "wall loops",
  top_shell_layers: "top shell layers",
  top_shell_thickness: "top shell thickness",
  bottom_shell_layers: "bottom shell layers",
  bottom_shell_thickness: "bottom shell thickness",
  sparse_infill_density: "infill density",
  sparse_infill_pattern: "infill pattern",
  top_surface_pattern: "top surface pattern",
  bottom_surface_pattern: "bottom surface pattern",
  brim_width: "brim width",
  brim_object_gap: "brim gap",
  brim_type: "brim type",
  elefant_foot_compensation: "elephant foot",
  resolution: "resolution",
  ironing_type: "ironing",
};

const labelFor = (key) => SETTING_LABELS[key] || key.replace(/_/g, " ");

/** The sentence for the support control, describing what the export will really do. */
function supportSentence(source, state) {
  if (session.supportInterface) return `Supports on, with PETG interfaces in slot ${session.interfaceSlot}: three contact layers and zero Z gap. Review these experimental settings after slicing.`;
  const painted = Boolean(state && state.supportsPainted);
  const support = supportOf(source);
  if (session.supportMode === "off") {
    return painted
      ? "Supports off. The model still carries painted support enforcers, which "
        + "do nothing with support off; Orca warns about them."
      : "Supports off.";
  }
  if (session.supportMode === "on") return "Supports on, using the U1 profile's own type.";
  if (!support) {
    return "Supports: the file states no support setting, so the U1 profile's own "
      + "value stays.";
  }
  if (!support.enabled) {
    return painted
      ? "Supports on: the source has them off but carries painted support enforcers, "
        + "which are meaningless without support."
      : "Supports off, as the source had them.";
  }
  return `Supports on: ${support.type || "the source's own type"}`
    + (support.angle ? ` at ${support.angle}°` : "") + ".";
}

/** Report the destination's reviewed settings and known omissions. The U1 uses
 *  a bundled profile; portable projects carry designer intent on each object. */
let bambuPicker = null, savedTargetsPanel = null;
function syncSettings() {
  bambuPicker?.refresh();
  const isU1 = session.target === "snapmaker";
  const state = session.state;
  const ids = state?.plates.find(p => String(p.id) === String(state.plateId))?.objectIds;
  const objects = (state?.objectSettings || []).filter(o => !ids || ids.map(String).includes(String(o.id)));
  const source = { ...(state?.sourceSettings || {}), ...(objects[0]?.settings || {}) };
  const enabled = isU1 ? session.carrySettings : session.preserveSourceSettings;
  if(state)renderFilamentPicker($('filamentprofiles'),{types:state.types,source:state.filamentProfiles,selected:session.filamentProfiles,
    target:session.target,nozzle:session.u1Nozzle,sourceSettings:state.sourceSettings,
    onChange:(index,preset)=>{if(index===null)syncSettings();else session.setFilamentProfile(index,preset);}});
  let profile = null;
  session.profileError='';
  $('u1nozzle').value=session.u1Nozzle;
  try {
    if (isU1 && state) profile=buildU1Profile(state.sourceSettings, session.supportInterface ? ['PLA','PLA','PLA','PETG'] : session.activeColourIds().map(id=>state.types[id-1] || 'PLA'), session.u1Nozzle, {carry:enabled});
    $('u1profilenote').textContent=profile ? profileDescription(profile) : '';
  } catch(error) { session.profileError=error.message; $('u1profilenote').textContent=error.message; }
  const report = transferSettings(source, session.target, { object: !isU1, baseline:profile?.cfg });
  if(profile) report.skipped.push(...constrainLayers(report.values,profile.match));
  if(session.supportInterface) Object.assign(report.values,{enable_support:'1',support_interface_filament:String(session.interfaceSlot),support_interface_top_layers:'3',support_interface_bottom_layers:'3',support_top_z_distance:'0',support_bottom_z_distance:'0'});
  const applied = enabled ? Object.entries(report.values).map(([key, value]) => ({ key, value })) : [];
  $("layouttower").disabled=session.supportInterface;
  $("carrysettings").checked = session.carrySettings;
  $("nativegradientfork").checked = session.nativeGradientFork;
  $("preservesettings").checked = session.preserveSourceSettings;
  $("preservesettings").disabled = false;
  $("supportmode").value = session.supportMode;
  $("supportmode").disabled = session.supportInterface;
  $("u1settings").classList.toggle("hidden", !isU1);
  $("bambukeep").classList.toggle("hidden", isU1);
  $("sourcesettings").textContent = enabled
    ? `Carrying ${applied.length} compatible print settings, including quality, strength and support settings.`
      + (objects.length > 1 ? " Details below describe the first object; each object's overrides are exported separately." : "")
      + (isU1 ? ` ${supportSentence(source, state)}` : " Object overrides are retained. In the slicer, choose Objects, select a model, then Support or Quality.")
    : "The destination's print settings will be used." + (session.supportInterface ? ` ${supportSentence(source, state)}` : "");
  $("settinglist").innerHTML = (applied.length ? "<ul>" + applied.map(({key,value}) =>
    `<li>${esc(labelFor(key))}: ${esc(valueWithUnit(key,value))}</li>`).join("") + "</ul>" : "")
    + (enabled && report.skipped.length ? `<p>Not transferred to this target: ${report.skipped.map(k => esc(labelFor(k))).join(", ")}.</p>` : "")
    + "<p>Printer, nozzle, filament temperatures, motion limits and machine G-code use the destination profiles. Generated supports and rafts need re-slicing.</p>";
  window.__convertSettings = { target: session.target, carry: enabled,
    supportMode: session.supportMode, applied, skipped: report.skipped,
    supportsPainted: Boolean(state?.supportsPainted) };
  syncLayout();
  refreshPreview();
}

/** The layout controls mirror the session, and the note says what will happen.
 *  The capacity comes from the *shared* plan the export uses, so the page can
 *  never promise a copy the file will not write. */
function layoutPlanNow() {
  const bounds = session.printBounds();
  if (!bounds || !bounds.size) return null;
  const box = { min: bounds.min, max: bounds.max };
  return planLayout(box, session.planningLayout());
}

let quantityKey = '', fillFeedback = null;
function syncLayout() {
  savedTargetsPanel?.sync();
  $('printersetup').hidden = session.target !== 'snapmaker';
  printerPanel?.refresh();
  const objectMode = session.layout.arrangement === 'objects';
  $('layoutarrangement').value = session.layout.arrangement || 'auto';
  $('objectquantities').hidden = false;
  const footprints = session.state?.footprints || [];
  const key = JSON.stringify([session.epoch,footprints.map(f=>[f.objectId,f.name,f.instances])]);
  if (key !== quantityKey) {
    quantityKey = key;
    $('quantityfields').innerHTML = quantityRows(footprints,session.layout.quantities);
  }
  $('quantityfields').querySelectorAll('input').forEach(input=>{if(document.activeElement!==input)input.value=session.layout.quantities?.[input.dataset.object]??1;});

  syncQuantityButtons($('quantityfields'));
  const layout = session.layout;
  $("layouthint").textContent = session.target === "snapmaker"
    ? "Fill plate tries whole sets and separate objects in Automatic mode. Parts and orientation stay together. Copies repeats the entire set; the U1 bed stays at 270 × 270 mm."
    : session.target === "bambu" && session.bambuSetup ? "Copies are fitted to your selected Bambu printer. Hardware exclusion areas are reserved; review the sliced placement." : "Choose how many copies to arrange, their spacing and the available area. Select your printer in the slicer after importing.";
  const set = (id, value) => {
    const node = $(id);
    if (node && !session.layoutProblem && document.activeElement !== node
        && String(node.value) !== String(value)) node.value = String(value);
  };
  set("layoutcopies", layout.copies);
  set("layoutspacing", layout.spacing);
  set("layoutwidth", layout.width);
  set("layoutdepth", layout.depth);
  for (const id of ["layoutwidth", "layoutdepth"]) {
    $(id).disabled = session.target === "snapmaker" || (session.target === "bambu" && Boolean(session.bambuSetup));
  }
  if ($("layouttower")) $("layouttower").checked = Boolean(layout.tower);
  const bounds = session.printBounds();
  const plan = layoutPlanNow();
  const note = [];
  if (bounds && bounds.size) {
    note.push(`model ${bounds.size[0].toFixed(1)} × ${bounds.size[1].toFixed(1)} `
      + `× ${bounds.size[2].toFixed(1)} mm`);
  }
  if (!plan) {
    note.push("the selection's size is still being measured");
  } else if (plan.blocked) {
    note.push(plan.problem || `this model does not fit the ${layout.width} × ${layout.depth} mm box`);
  } else {
    note.push(`${plan.copies} of ${plan.capacity} ${objectMode?'set(s) found to fit (conservative object boxes)':'whole set(s) fitting as rectangles'} in a `
      + `${layout.width} × ${layout.depth} mm box at ${layout.spacing} mm spacing`);
    if (plan.tower) {
      note.push(plan.towerBox
        ? "60 × 70 mm corner reserved for the prime tower; check its final size after slicing"
        : `prime-tower space of ${plan.reserve / 2} mm reserved on each X side`);
    }
    if (plan.capped) note.push(`This plan writes ${plan.capacity} complete sets. Precise nesting in your slicer may fit more.`);
    if (plan.padding) note.push(`${plan.padding.toFixed(1)} mm extra clearance per side for print additions`);
    if (plan.edgeMargin) note.push(`${plan.edgeMargin} mm kept clear at every bed edge for ${session.target === "snapmaker" ? "spiral lifting" : "printer hardware exclusions"}`);
    note.push(...plan.footprintNotes);
  }
  note.push(session.target === "snapmaker"
    ? "Snapmaker U1: copies are fitted to its 270 × 270 mm bed"
    : session.target === "bambu" && session.bambuSetup ? session.bambuSetup.machine.name : "your printer and process stay yours: pick them in the slicer");
  const problem = session.layoutProblem
    || (session.boundsPending ? "the selection's size is still being measured" : "")
    || (plan && plan.blocked ? "no copy fits this layout box" : "")
    || (!plan && session.state ? "the selection's size is unknown" : "");
  $("layoutnote").textContent = (problem ? `cannot write: ${problem} · ` : "")
    + note.join(" · ");
  if (problem) $('layoutdetails').open = true;
  // An invalid or impossible layout blocks the export outright.
  const go = $("convertgo");
  if (go) {
    go.disabled = Boolean(problem) || Boolean(session.profileError) || (session.target === "bambu" && (session.bambuError || (session.bambuRequired && !session.bambuSetup))) || session.busy || !session.state || session.capacityStatus().blocked;
    const several = exportTargets().length;
    go.textContent = several > 1 ? `Download ${several} projects (zip)` : session.capacityStatus().acknowledged ? 'Download project for further setup' : 'Download the project';
  }
  if ($("layoutfill")) $("layoutfill").disabled = Boolean(session.layoutProblem) || session.boundsPending || session.busy || !session.state?.bounds;
  const currentFill = fillFeedback?.epoch === session.epoch && fillFeedback?.revision === session.revision;
  $('fillfeedback').hidden = !currentFill;
  $('fillundo').hidden = !currentFill || !fillFeedback.previous;
  if (currentFill) {
    $('fillresult').textContent = fillFeedback.message;
    $('fillalternative').hidden = !fillFeedback.alternative;
    $('fillalternative').textContent = `Pack separate objects · ${fillFeedback.alternative} sets`;
    $('fillundo').hidden = !fillFeedback.previous;
  }
}

/* ---------- the two assignment modes ----------
 *
 * The same table drives both, so switching the mode keeps the rows, the selects
 * where they are and only changes what they mean. Each
 * mode owns its own map in the session, so a look at one never loses the other.
 */

const MODE_HINT = {
  slots: "Arrange the project's filament order. Moving onto an occupied filament swaps its colour. Your model keeps the same colours. Assign these project filaments to your printer in the slicer.",
  repaint: "Choose a replacement colour for each original colour. This changes "
    + "the model's colours; several original colours can use the same replacement.",
};

/** The mode radios, the hint under them and the "what it means" line above the
 *  preview follow the session; the rows themselves are re-synced by syncRule. */
function syncMode() {
  const mode = session.assignmentMode === REPAINT ? REPAINT : SLOTS;
  document.querySelectorAll('input[name="assignmentmode"]').forEach((node) => {
    node.checked = node.value === mode;
    node.disabled=session.supportInterface && node.value==='slots';
  });
  const hint = $("convertmaphint");
  if (hint) hint.textContent = session.physicalSlots()
    ? "Slots 1–4 are the U1's physical inputs. Higher numbers are project filaments awaiting a solution, not extra printer slots. Moving onto an occupied entry swaps its colour."
    : MODE_HINT[mode];
  $('arrangelabel').textContent = session.target === 'snapmaker' ? 'Arrange slots / filaments' : 'Arrange filaments';
  const note = $("previewmodehint");
  if (note) {
    note.textContent = mode === SLOTS
      ? "Output colours: the same appearance, printed from the filaments you "
        + "chose. Original colours: the file as it was read."
      : "Output colours: what the file will look like after the repaint. "
        + "Original colours: the file as it was read.";
  }
}

/** Update the mode radios, the destination swatches, the selects and the plan
 *  line from the session. */
function syncRule() {
  if (!session.state) return;
  syncMode();
  const { colours } = session.state;
  // What this mode really writes: an arranged slot has a rearranged palette, so
  // the swatch shows the colour that will be in that slot, not the one that was
  // there when the file was read.
  const plan = assignmentPlan(session.assignmentMode, colours, session.rule);
  // ...and the options have to say the same thing the swatch does.  A repaint
  // writes the palette it read, so its labels stay on the original colours.
  const labels = plan.mode === SLOTS ? plan.palette : colours;
  const signature = paletteSignature(labels);
  for (let source = 1; source <= colours.length; source += 1) {
    const destination = session.rule[source] ?? source;
    syncOptions($(`mapdest-${source}`), labels, signature, destination);
    const swatch = $(`mapswatch-${source}`);
    if (swatch) {
      swatch.style.background = hex(plan.palette[destination - 1]
        || colours[destination - 1]);
    }
  }
  const changes = session.changes();
  const slots = plan.mode === SLOTS;
  $("convertplan").innerHTML = changes.length
    ? "Chosen for export: " + changes.slice(0, 6).map(({ source, destination }) =>
      slots
        ? `<b>${esc(colourName(colours[source - 1]))}</b> `
          + `(${esc(hex(colours[source - 1]))}) prints from filament `
          + `<b>${session.physicalSlots() ? destination : session.activeColourIds().indexOf(destination)+1}</b>`
        : `<b>${source}</b> ${esc(swatchLabel(colours[source - 1]))} &rarr; `
          + `<b>${destination}</b> ${esc(swatchLabel(colours[destination - 1]))}`
    ).join(", ")
      + (changes.length > 6 ? `, and ${changes.length - 6} more` : "")
      + (slots
        ? `; ${session.activeColourIds().length - changes.length} other filament${session.activeColourIds().length - changes.length===1?' keeps its':'s keep their'} own `
          + "colour, and every colour keeps its appearance."
        : `; ${session.activeColourIds().length - changes.length} other filament${session.activeColourIds().length - changes.length===1?' keeps its':'s keep their'} own `
          + "colour.")
    : (slots
      ? "Chosen for export: every colour keeps its own filament and its own "
        + "appearance, so the file is converted without changing any colour."
      : "Chosen for export: no colour is repainted, so the file is converted "
        + "without changing any colour.");
  syncCapacity();
  syncLayout();
}

function syncCapacity() {
  syncInterface();
  const check = session.capacityStatus(), select = $('printerinputs');
  const u1 = session.target === 'snapmaker';
  const changedTarget = select.dataset.target !== session.target;
  const changedPrinter = select.dataset.printer !== session.bambuCapacityModel;
  select.dataset.target = session.target;
  select.dataset.printer = session.bambuCapacityModel;
  select.disabled = u1;
  if (changedTarget || changedPrinter || select.value !== 'custom') {
    select.value = check.capacity == null ? 'unknown' : [4,5,7,8,9,16,22,24].includes(check.capacity) ? String(check.capacity) : 'custom';
    if (select.value === 'custom') $('custominputs').value = check.capacity;
  }
  $('custominputfield').hidden = select.value !== 'custom';
  // Counts that belong to one tool changer are offered only for that printer.
  const changer = session.target === 'bambu' ? toolChangerModel(session.bambuCapacityModel) : null;
  for (const option of select.querySelectorAll('option[data-printer]')) option.hidden = option.dataset.printer !== changer?.short && select.value !== option.value;
  $('custominputs').max = session.target === 'bambu' ? session.bambuCapacityLimit : 64;
  $('custominputs').setAttribute('aria-invalid', String(Boolean(session.capacityError)));
  $('capacitystatus').textContent = check.problem || session.capacityError || `${check.needed} project filaments · `
    + (check.capacity == null ? 'printer capacity not specified' : `${check.capacity} available filament inputs`)
    + (check.excess ? ` · ${check.excess} extra need a solution` : check.outsideSlots ? ' · move colours into slots 1–4' : '');
  $('capacitystatus').classList.toggle('err', Boolean(session.capacityError));
  $('capacitynote').textContent = 'Checked across the whole project, including retained support and infill references. '
    + (check.capacity == null ? 'All selected colours are preserved; configure your printer and its input count in the slicer.'
      : check.unresolved ? 'Choose a colour solution below, or explicitly keep the project for further setup.'
      : 'The filament count fits. This checks input capacity; it does not validate a sliced print.')
    + (check.reserved ? ` ${check.reserved} numbered entries are retained for source settings.` : '')
    + (changer?.short === 'H3C' ? ' H3C has nine PrintTools; external AMS can extend the filament count to 24. Bambu exports support up to 24 colour IDs. Assign AMS filaments to PrintTool 1 in Bambu Studio.'
      : changer?.short === 'P3C' ? ' P3C ships with five PrintTools and has seven slots; external AMS on PrintTool 1 can extend the filament count to 22. Assign AMS filaments to PrintTool 1 in Bambu Studio.' : '');
  $('capacityoptions').hidden = !check.unresolved || session.supportInterface;
  if (check.unresolved && !session._capacityWasUnresolved) $('capacityoptions').open = true;
  session._capacityWasUnresolved = check.unresolved;
  $('capacitykeep').checked = check.acknowledged;
  const blendsSupported = session.target !== 'orca' && !(session.target === 'prusa' && session.state?.negativeVolumes);
  $('capacityblend').disabled = !blendsSupported;
  $('capacityswaps').disabled = !u1;
  $('capacityroutes').textContent = (blendsSupported
    ? 'Full Spectrum explores four reels and approximate blends; it opens your original model in a new tab. '
    : 'Full Spectrum blends are not supported for this output and model combination. ')
    + (u1 ? 'Reel changes also open the original model and require a U1 slice; more than four colours on one layer may be impossible.'
      : 'Automatic reel-change planning is currently available for U1 only.');
}

/* ---------- controls ---------- */

$('printerinputs').addEventListener('change', () => {
  const value = $('printerinputs').value;
  session.setInputCapacity(value === 'unknown' ? null : value === 'custom' ? $('custominputs').value : value);
});
$('custominputs').addEventListener('input', () => session.setInputCapacity($('custominputs').value || NaN));
$('capacitykeep').addEventListener('change', () => session.setKeepAll($('capacitykeep').checked));
$('capacityrepaint').addEventListener('click', () => {
  session.setAssignmentMode(REPAINT);
  $('convertmap').scrollIntoView({block:'center'});
  document.querySelector('#convertmap select')?.focus();
});
function syncMergePreview() {
  const from=Number($('mergefrom').value),to=Number($('mergeto').value),colours=session.state?.colours||[];
  $('mergeapply').disabled=!from||!to||from===to;
  const chip=id=>`<i class="swatch" style="background:${esc(colours[id-1])}"></i>${esc(swatchLabel(colours[id-1]))}`;
  $('mergepreview').innerHTML=from&&to ? `${chip(from)} → ${chip(to)}. Both regions will print in the replacement colour.` : '';
}
function syncInterface() {
  $('petgsupport').hidden=session.target!=='snapmaker';
  $('convertpetg').checked=session.supportInterface;
  $('petgchoices').hidden=!session.supportInterface;
  if(!session.supportInterface||!session.state)return;
  $('petgslot').value=String(session.interfaceSlot); $('petgcolor').value=session.interfaceColor;
  const ids=[...new Set(session.activeColourIds().map(id=>session.rule[id]||id))].sort((a,b)=>a-b);
  for(const id of ['mergefrom','mergeto']) {
    const select=$(id),old=select.value;
    select.innerHTML=ids.map(n=>`<option value="${n}">${n} · ${esc(swatchLabel(session.state.colours[n-1]))}</option>`).join('');
    if(ids.includes(Number(old)))select.value=old;
  }
  if($('mergefrom').value===$('mergeto').value && ids.length>1)$('mergeto').value=String(ids[1]);
  $('petgmerge').hidden=ids.length<=3; syncMergePreview();
  $('petgmergeundo').hidden=!session.canUndoMerge();
  try {
    const plan=session.conversionPlan();
    $('petgstatus').textContent=`${ids.length} PLA model colours + PETG in slot ${session.interfaceSlot}. ${ids.length<3?'No merge needed. ':''}The preview shows the colours chosen for export.`;
    $('petgslots').innerHTML=plan.physical.map((r,i)=>`<span><i class="swatch" style="background:${esc(r.color)}"></i>Slot ${i+1} · ${r.role==='support-interface'?'PETG interface':plan.occupiedSlots.includes(i+1)?esc(colourName(r.color))+' · PLA':'Unused PLA entry'}</span>`).join('');
  } catch(error) {$('petgstatus').textContent=error.message;$('petgslots').replaceChildren();}
}
$('convertpetg').addEventListener('change',()=>session.setInterface($('convertpetg').checked));
$('petgslot').addEventListener('change',()=>session.setInterface(true,Number($('petgslot').value)));
$('petgcolor').addEventListener('input',()=>session.setInterface(true,session.interfaceSlot,$('petgcolor').value));
['mergefrom','mergeto'].forEach(id=>$(id).addEventListener('change',syncMergePreview));
$('mergeapply').addEventListener('click',()=>session.mergeColours(Number($('mergefrom').value),Number($('mergeto').value)));
$('mergeundo').addEventListener('click',()=>{
  session.undoMerge();
  if(!$('petgmerge').hidden) $('mergefrom').focus();
});
$('petgfullspectrum').addEventListener('click',()=>openColourWorkflow('blends'));

function openColourWorkflow(purpose) {
  cancelModelTransfer();
  cancelModelTransfer = sendModel({file:session.sourceFile, displayName:session.state?.displayName,
    target:session.target, plateId:session.state?.plateId, purpose,
    supportInterface:session.supportInterface, interfaceSlot:session.interfaceSlot, interfaceColor:session.interfaceColor,
    status:message=>$('transferstatus').textContent=message});
}
$('capacityblend').addEventListener('click', () => openColourWorkflow('blends'));
$('capacityswaps').addEventListener('click', () => openColourWorkflow('reel-changes'));
// Netlify rewrites .html links to pretty URLs. Bind to intent, not the URL text.
document.querySelectorAll('a[data-model-workflow]').forEach(link=>link.addEventListener('click', event => {
  if (!session.sourceFile) return;
  event.preventDefault();
  openColourWorkflow('blends');
}));

/* ---------- automatic, simplified preview ----------
 *
 * Metadata loads first, then the worker prepares a bounded preview automatically.
 * Hide preview stops pending visual updates; exports keep the original geometry.  In a conversion the source palette *is* the
 * destination palette -- only the assignment differs -- so one colour table
 * serves both Original and Output.
 */

let preview = null;              // the shared WebGL renderer, made on first use
let previewToken = 0;
let previewMode = "result";
let previewShown = false;
let previewKey = null;           // "plate" whose geometry the renderer holds
let previewGeometryId = null;
let previewPositions = null;

/** A cheap fingerprint of the colours the view is showing, for the QA run. */
function hashColours(colours) {
  let hash = 0x811C9DC5;
  for (let index = 0; index < colours.length; index += 1) {
    hash ^= Math.round(colours[index] * 255) & 0xFF;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function note(text) {
  const node = $("previewnote");
  if (node) node.textContent = text || "";
}

function previewWarning(message = '') {
  $('previewwarning').textContent = message;
  $('previewwarning').hidden = !message;
}

async function refreshPreview() {
  if (!previewShown || !session.state) return;
  const token = (previewToken += 1);
  note("Preparing 3D preview…");
  if (!preview) {
    preview = new Preview($("convertpreview"));
    mountObjectActions(preview,$('platecontrols'),()=>({key:`${session.epoch}:${session.state?.plateId}`,
      objects:session.state?.footprints||[],quantities:session.layout.quantities||{},copies:session.layout.copies,
      arrangement:session.layout.arrangement,busy:session.busy||session.boundsPending}),patch=>session.setLayout(patch));
    $("previewreset").addEventListener("click", () => preview.reset());
    mountPlateControls(preview, $('platecontrols'), () => {
      const panel=$('platelayout'); if (panel.tagName==='DETAILS') panel.open=true;
      panel.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
    }, {fill:()=>fillPlate(),fillSource:$('layoutfill'),fillStatus:$('fillfeedback'),fillMessage:()=>$('fillfeedback').hidden?'':$('fillresult').textContent,objects:()=>{
      $('objectquantities').open=true;
      $('objectquantities').scrollIntoView({block:'center'});
      $('objectquantities').querySelector('summary').focus({preventScroll:true});
    }});
    window.addEventListener("resize", () => preview.resize());
  }
  if (!preview.ok) {
    note(preview.error);
    previewWarning(preview.error);
    window.__convertPreview = { mode: previewMode, triangles: 0,
                                render: token, error: preview.error };
    return;
  }
  const state = session.state;
  // The Output view is drawn from the palette and map this export writes, which
  // for an arranged slot list is the rearranged palette; the Original view is the
  // file as it was read, by its own palette and with no map at all.
  const plan = assignmentPlan(session.assignmentMode, state.colours, session.rule);
  const colours = paletteTable(previewMode === "result" ? plan.palette
                                                        : state.colours);
  const mapping = previewMode === "result" ? plan.mapping : null;
  let soup;
  try {
    soup = await session.worker.preview(state.plateId, null, previewMode, colours,
                                        mapping, previewGeometryId,
                                        state.coloursUsed || 0,
                                        session.planningLayout());
  } catch (error) {
    if (token !== previewToken) return;
    preview.setSoup(new Float32Array(0), new Float32Array(0));
    note(`the preview could not be drawn: ${error.message}`);
    previewWarning(`Preview unavailable: ${error.message}`);
    window.__convertPreview = { mode: previewMode, triangles: 0,
                                render: token, error: error.message };
    return;
  }
  if (token !== previewToken) return;              // a newer request wins
  const key = `${state.plateId}|${JSON.stringify(session.planningLayout())}`;
  if (soup.positions) {
    previewPositions = soup.positions;
    previewGeometryId = soup.geometryId;
  }
  const positions = (soup.geometryId === previewGeometryId && previewPositions)
    ? previewPositions : new Float32Array(0);
  if (!positions.length && soup.triangles) {
    note("the preview geometry had to be fetched again; press Reset view to retry");
    return;
  }
  const fit = key !== previewKey;
  previewKey = key;
  try { preview.setPlate(session.planningLayout()); } catch { preview.setPlate(null); }
  preview.setSoup(positions, soup.colors, { fit });
  preview.setPickRanges(soup.pickRanges);
  preview.resize();
  previewWarning(soup.layoutWarning);
  note(`${soup.triangles.toLocaleString()} facets drawn`
    + (soup.subdivided ? ` · ${soup.subdivided.toLocaleString()} sub-divided facets `
       + "are shown in their dominant colour; the exported paint still keeps every leaf"
       : "")
    + " · approximate surface, not sliced toolpaths");
  window.__convertPreview = { mode: previewMode, triangles: soup.triangles,
                              floats: positions.length, reused: soup.reused,
                              colours: hashColours(soup.colors),
                              total: soup.total, simplified: soup.simplified,
                              // The render this reply belongs to, so a check can
                              // wait for the picture to catch up with an edit.
                              render: token };
}

function resetPreview() {
  previewWarning();
  previewToken += 1;
  previewShown = false;
  previewKey = null;
  previewGeometryId = null;
  previewPositions = null;
  previewMode = "result";
  if ($("previewmode")) $("previewmode").value = "result";
  syncPreviewVisibility();
  if (preview && preview.ok) preview.setSoup(new Float32Array(0), new Float32Array(0));
  note("");
  window.__convertPreview = null;
}

const input = $("convertfile");
const drop = $("convertdrop");
$("convertreplace").addEventListener('click', () => {
  $("mode-single").click();
  input.value=''; input.click();
});
const textureImporter=createTextureImport({buttonHost:document.getElementById('importtools'),onAccept:file=>session.load(file)});
const batch = initBatch({onTextureBundle:file=>textureImporter.open(file)});
function openFiles(files) {
  if(files.length===1 && /\.glb$/i.test(files[0].name))textureImporter.open(files[0]);
  else if (files.length > 1 || /\.zip$/i.test(files[0]?.name || "")) batch.addFiles(files);
  else if (files[0]) session.load(files[0]);
}

// Opening the picker from the drop zone must not re-enter through the input's own
// click bubbling back up to the drop zone.
drop.addEventListener("click", (event) => {
  if (event.target === input) return;
  input.click();
});
input.addEventListener("click", (event) => event.stopPropagation());
input.addEventListener("change", () => {
  const files = Array.from(input.files);
  input.value = "";
  openFiles(files);
});
drop.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    input.click();
  }
});
["dragenter", "dragover"].forEach((name) => drop.addEventListener(name, (event) => {
  event.preventDefault();
  drop.classList.add("over");
}));
["dragleave"].forEach((name) => drop.addEventListener(name, (event) => {
  event.preventDefault();
  drop.classList.remove("over");
}));
drop.addEventListener("drop", (event) => {
  event.preventDefault();
  // The drop zone owns this event: nothing above it may also read the file.
  event.stopPropagation();
  drop.classList.remove("over");
  openFiles(Array.from(event.dataTransfer.files));
});

$("convertmap").addEventListener("change", (event) => {
  const select = event.target.closest("select[data-source]");
  if (select) session.setSource(select.dataset.source, select.value);
});
// The two mode radios are native inputs in one group: arrow keys move between
// them, and the label is the whole target.
document.querySelectorAll('input[name="assignmentmode"]').forEach((node) => {
  node.addEventListener("change", () => {
    if (node.checked) session.setAssignmentMode(node.value);
  });
});
$("convertreset").addEventListener("click", () => {
  if (session.state) session.reset();
});
$("convertplate").addEventListener("change", async () => {
  if (!session.setPlate($("convertplate").value)) return;
  // The new plate has its own bounds: the layout box measures the selection the
  // export will actually use.
  await session.refreshBounds();
  syncLayout();
  refreshPreview();
});
$('layoutarrangement').addEventListener('change',()=>session.setLayout({arrangement:$('layoutarrangement').value,copies:1,...($('layoutarrangement').value==='objects'?{}:{quantities:{}})}));
bindQuantityButtons($('quantityfields'), {
  key:()=>`${session.epoch}:${session.state?.plateId}`,
  objects:()=>session.state?.footprints || [],
  read:()=>session.layout.quantities || {},
  write:quantities=>session.setLayout({quantities,arrangement:'objects'}),
});
$('quantityfields').addEventListener('input',event=>{
  if (!event.target.dataset.object) return;
  const quantities = {...session.layout.quantities};
  $('quantityfields').querySelectorAll('input').forEach(input=>{
    quantities[input.dataset.object] = input.value.trim() === '' ? NaN : Number(input.value);
  });
  session.setLayout({quantities,arrangement:'objects'});
});
["layoutcopies", "layoutspacing", "layoutwidth", "layoutdepth"].forEach((id) => {
  $(id).addEventListener("input", () => {
    const patch = {};
    for (const key of ["copies", "spacing", "width", "depth"]) {
      const value = $("layout" + key).value;
      patch[key] = value.trim() === "" ? NaN : Number(value);
    }
    session.setLayout(patch);
    // One plan drives the file and the picture: an open preview follows the box,
    // and an invalid box leaves the note (and the export) blocked.
    refreshPreview();
  });
});
$("layouttower").addEventListener("change", () => {
  session.setLayout({ tower: $("layouttower").checked });
  refreshPreview();
});
$("preservesettings").addEventListener("change", () => {
  session.setPreserveSourceSettings($("preservesettings").checked);
});
// The U1 controls: the same two decisions the original converter took from the
// command line, now on the page.  Every change invalidates the open download, so a
// file written before the tick cannot be saved after it.
$('u1nozzle').addEventListener('change',()=>session.setU1Nozzle($('u1nozzle').value));
$('nativegradientfork').addEventListener('change',()=>session.setNativeGradientFork($('nativegradientfork').checked));
$("carrysettings").addEventListener("change", () => {
  session.setCarrySettings($("carrysettings").checked);
});
$("supportmode").addEventListener("change", () => {
  session.setSupportMode($("supportmode").value);
});
function fillPlate(arrangement) {
  if (!session.state?.bounds || session.boundsPending || session.layoutProblem || session.busy) return;
  const previous = structuredClone(session.layout);
  const result = fillLayout(session.printBounds(),{...session.planningLayout(),...(arrangement?{arrangement}:{})});
  let message, undo = null;
  if (!result.copies) message = result.plan?.problem || 'No complete set fits with these clearances. Reduce quantities or spacing, or arrange the parts in your slicer.';
  else {
    const changed = session.setLayout({arrangement:result.arrangement,copies:result.copies});
    undo = changed ? previous : null;
    const perSet = (session.state.footprints||[]).reduce((n,f)=>n+(f.instances||1)*(result.arrangement==='objects'?(session.layout.quantities?.[f.objectId]??1):1),0);
    message = `${changed?'Filled':'Already filled'}: ${result.copies} complete set${result.copies===1?'':'s'}${perSet?' · '+perSet*result.copies+' objects':''}. `
      + (result.arrangement==='objects'?'Separate objects packed; parts and orientation preserved.':'The original arrangement is kept together.')
      + (result.alternative?` Packing separate objects fits ${result.alternative} sets.`:!changed?' No additional complete set fits this plan.':'');
  }
  fillFeedback = {epoch:session.epoch,revision:session.revision,message,previous:undo,alternative:result.alternative};
  syncLayout();
}
$("layoutfill").addEventListener('click',()=>fillPlate());
$('fillalternative').addEventListener('click',()=>fillPlate('objects'));
$('fillundo').addEventListener('click',()=>{
  if (!fillFeedback?.previous || fillFeedback.epoch!==session.epoch || fillFeedback.revision!==session.revision) return;
  session.setLayout(fillFeedback.previous);
  fillFeedback={epoch:session.epoch,revision:session.revision,message:'Restored the arrangement from before Fill plate.'};syncLayout();
});
bambuPicker = mountBambuPrinterPicker($('bambuprinter'), session, () => {
  syncCapacity();
  syncSettings();
});
savedTargetsPanel=mountPrinterTargets($('savedprintertargets'),session,{apply:settings=>{
  configurePrinterTarget(session,settings);
  $('converttarget').value=session.target;
  bambuPicker.restore(session.target==='bambu'?session.bambuSetup:null);
  renderAlsoTargets();syncCapacity();syncSettings();syncLayout();refreshPreview();
}});

$("converttarget").addEventListener("change", () => {
  // A different target writes different bytes (and a different layout origin);
  // the old download does not apply, and the preview/note must follow.
  session.setTarget($("converttarget").value);
  renderAlsoTargets();
  syncSettings();
  refreshPreview();
});
$("convertgo").addEventListener("click", () => {
  if (!session.state || $("convertgo").disabled) return;
  const targets = exportTargets();
  if (targets.length > 1) session.convertMany(targets, session.state.plateId);
  else session.convert($("converttarget").value, session.state.plateId);
});
$("convertalsolist").addEventListener("change", (event) => {
  const id = event.target?.dataset?.alsoTarget;
  if (!id) return;
  if (event.target.checked) alsoTargets.add(id); else alsoTargets.delete(id);
  session.dropOutput();
  syncSettings();
});
$("convertagain").addEventListener("click", () => {
  // Clearing the value lets the *same* file be chosen again.
  input.value = "";
  input.click();
});

function syncPreviewVisibility() {
  $("previewpanel").classList.toggle("hidden", !previewShown);
  $("previewshow").textContent = previewShown ? "Hide preview" : "Show 3D preview";
  $("previewshow").setAttribute("aria-expanded", String(previewShown));
}

$("previewshow").addEventListener("click", () => {
  previewShown = !previewShown;
  syncPreviewVisibility();
  if (previewShown) refreshPreview();
  else previewToken += 1; // A pending reply cannot update the collapsed viewer.
});
$("previewmode").addEventListener("change", () => {
  previewMode = $("previewmode").value;
  refreshPreview();
});

paintChrome();

receiveModel({mount: document.getElementById("singlepanel"), canReceive:()=>!session.state&&!session.busy, load:async file=>{await session.load(file);return Boolean(session.state);}});

// The same persistent destinations as Full Spectrum; the primary action remains on the right.
document.querySelectorAll('[data-convert-jump]').forEach(button=>button.addEventListener('click',()=>{
  const target=$(button.dataset.convertJump);
  if(target.id==='sourcepreview'&&!previewShown){previewShown=true;syncPreviewVisibility();refreshPreview();}
  target.tabIndex=-1;target.scrollIntoView({block:'start'});target.focus({preventScroll:true});
}));
$('converterprimary').addEventListener('click',()=>{
  if($('convertgo').disabled){const target=$('convertplan');target.tabIndex=-1;target.scrollIntoView({block:'center'});target.focus({preventScroll:true});}
  else $('convertgo').click();
});
const syncPrimary=()=>{ $('converterprimary').textContent=session.busy?'Preparing project…':$('convertgo').disabled?'Check export settings':exportTargets().length>1?`Download ${exportTargets().length} projects`:'Download project';$('converterprimary').disabled=session.busy; };
new MutationObserver(syncPrimary).observe($('convertgo'),{attributes:true,childList:true});
new ResizeObserver(()=>document.documentElement.style.setProperty('--workspace-action-height',`${$('converteractions').getBoundingClientRect().height}px`)).observe($('converteractions'));
syncPrimary();
printOptimiser=mountSequential($('printoptimiser'),()=>{
  if(!session.state||session.boundsPending||session.busy)throw Error('Load a model and wait for its analysis to finish.');
  const plan=session.conversionPlan();
  const options={target:session.target,physical:plan.physical,mapping:plan.mapping,recipes:[],convert:true,
    assignmentMode:session.assignmentMode,bambuSetup:session.bambuSetup,title:session.state.title,
    preserveSourceSettings:session.preserveSourceSettings,carrySettings:session.carrySettings,
    supportMode:session.supportMode,u1Nozzle:session.u1Nozzle,...session.interfaceOptions()};
  const hasSupports=[session.state.sourceSettings,...session.state.objectSettings.map(o=>o.settings)].some(s=>['1','true'].includes(String(s?.enable_support)));
  return {signature:`${session.epoch}:${session.revision}`,worker:session.worker,plateId:session.state.plateId,
    objects:session.state.footprints,quantities:session.layout.quantities||{},layout:session.planningLayout(),
    mapping:plan.mapping,recipes:[],options,additionalMaterials:session.supportInterface||(session.supportMode!=='off'&&(hasSupports||session.state.supportsPainted))};
});

// Narrow adapter for the isolated workbench experiment. The established page
// still owns all validation, worker lifetime and export behaviour.
export {session, openFiles, textureImporter, refreshPreview};
const workbenchSettingKeys=['target','inputCapacities','bambuSetup','bambuRequired','u1Nozzle','supportMode','supportInterface','interfaceSlot','interfaceColor','carrySettings','preserveSourceSettings','filamentProfiles','assignmentMode','rules'];
export function workbenchCaptureSettings(){return structuredClone(Object.fromEntries(workbenchSettingKeys.filter(k=>session[k]!==undefined).map(k=>[k,session[k]])));}
export function workbenchRestoreSettings(saved){if(!saved||!session.state)return;Object.assign(session,saved);for(const rule of Object.values(session.rules))session.state.colours.forEach((_,i)=>{if(rule[i+1]===undefined)rule[i+1]=i+1;});session.selectionSlotsKey=null;session.syncSelectionSlots();session.invalidate();session.hooks.loaded?.(session.state);session.hooks.mode?.(session.assignmentMode);session.hooks.rule?.(session.rule);session.hooks.settings?.();return refreshPreview();}
export async function workbenchSourceColours(){const s=session.state;if(!s)return null;return (await session.worker.preview(s.plateId,null,'original',paletteTable(s.colours),null,previewGeometryId,s.coloursUsed||0,session.planningLayout())).colors;}
export function workbenchObjects() {
  return {key:`${session.epoch}:${session.state?.plateId}`,objects:session.state?.footprints||[],
    quantities:session.layout.quantities||{},copies:session.layout.copies,arrangement:session.layout.arrangement,
    bounds:session.printBounds(),layout:session.planningLayout(),preview,
    busy:session.busy||session.boundsPending,apply:patch=>session.setLayout(patch)};
}
export function workbenchPreview() {
  if(!session.state || !preview || preview.ok || session.busy || session.boundsPending)return null;
  const plan=assignmentPlan(session.assignmentMode,session.state.colours,session.rule);
  const colours=paletteTable(previewMode==='result'?plan.palette:session.state.colours);
  const mapping=previewMode==='result'?plan.mapping:null, layout=session.planningLayout();
  return {key:JSON.stringify([session.epoch,session.revision,previewMode,layout]),
    render:()=>session.worker.thumbnail(session.state.plateId,null,colours,mapping,{size:768,layout})};
}
