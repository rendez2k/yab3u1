// Quick blend: make one model colour from two loaded reels in two presses.
//
// The full editor asks for each ingredient and share. Most of the time the question is
// simpler: "which blend of what I have loaded comes closest to this colour?" This lists
// the closest few, one per pair of reels, and applies the one that is pressed.
import { distance, norm } from './colour.js';
import { mixFdmHex, FDM_MODEL } from './fdmMix.js';
import { colourName } from './assignment.js';

/** Shares of the second reel that are tried, from a light touch to an even mix. */
export const QUICK_SHARES = [10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90];
const material = reel => String(reel?.type || 'PLA').trim().toUpperCase();
const usable = reel => reel && reel.role !== 'support-interface' && norm(reel.color);

/**
 * The closest two-reel blends to `target`, best first, at most one per pair of reels.
 * Each is a recipe ({a, b, percent}: percent is the share of slot b) with its estimated
 * colour and how far that is from the target, plus `ramp`: the same pair at every share. A single reel that is already as close as
 * the best blend comes back as {slot} so the caller can say a blend is not needed.
 */
export function blendSuggestions(target, reels, count = 6) {
  const wanted = norm(target);
  if (!wanted) return { blends: [], single: null };
  let single = null;
  reels.forEach((reel, i) => { if (!usable(reel)) return; const miss = distance(wanted, norm(reel.color)); if (!single || miss < single.miss) single = { slot: i + 1, color: norm(reel.color), miss }; });
  const best = [];
  for (let a = 0; a < reels.length; a += 1) for (let b = a + 1; b < reels.length; b += 1) {
    if (!usable(reels[a]) || !usable(reels[b]) || material(reels[a]) !== material(reels[b]) || norm(reels[a].color) === norm(reels[b].color)) continue;
    // Every share of this pair, so the whole range can be explored, with the closest picked out.
    const ramp = QUICK_SHARES.map(percent => { const color = mixFdmHex(norm(reels[a].color), norm(reels[b].color), percent); return { percent, color, miss: distance(wanted, color) }; });
    const top = ramp.reduce((x, y) => y.miss < x.miss ? y : x);
    best.push({ a: a + 1, b: b + 1, percent: top.percent, color: top.color, miss: top.miss, ramp });
  }
  best.sort((x, y) => x.miss - y.miss);
  return { blends: best.slice(0, count).map(r => ({ ...r, model: FDM_MODEL })), single };
}

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const closeness = miss => miss < 5 ? 'very close' : miss < 12 ? 'close' : miss < 20 ? 'roughly right' : 'a poor match';

/** `api.read()` gives {sources, reels, current, manual, blocked}; `api.apply(source, recipe|null)` sets or clears a blend. */
export function mountQuickBlend(host, api) {
  host.innerHTML = `<h2 class="colour-section">Quick blend</h2>
    <p class="hint" data-quick-intro>Pick a model colour to explore what your loaded reels can make in its place. Each row is one pair of reels, from mostly the first to mostly the second. Press a swatch to use it.</p>
    <div class="quick-blend-sources" data-quick-sources role="group" aria-label="Model colour"></div>
    <div class="quick-blend-options" data-quick-options></div>
    <p class="hint" data-quick-status role="status" aria-live="polite"></p>`;
  const $ = q => host.querySelector(q);
  let chosen = '', signature = '';
  const name = (reels, slot) => reels[slot - 1]?.name || colourName(norm(reels[slot - 1]?.color));
  const label = (reels, r) => `${100 - r.percent}% ${name(reels, r.a)} + ${r.percent}% ${name(reels, r.b)}`;
  function render() {
    let c; try { c = api.read(); } catch { c = null; }
    const sources = Object.entries(c?.sources || {}).map(([id, color]) => [String(id), norm(color)]).filter(([, color]) => color);
    host.hidden = !c || !sources.length;
    if (host.hidden) return;
    if (!sources.some(([id]) => id === chosen)) chosen = '';
    const key = JSON.stringify([sources, (c.reels || []).map(r => [r.color, r.type, r.role, r.name]), c.current, c.manual, c.blocked, chosen]);
    if (key === signature) return; signature = key;
    $('[data-quick-sources]').innerHTML = sources.map(([id, color]) => `<button type="button" data-quick-source="${esc(id)}" aria-pressed="${id === chosen}" title="${esc(colourName(color))} ${esc(color)}"><i class="swatch" style="background:${esc(color)}" aria-hidden="true"></i><span>${esc(colourName(color))}</span><small>${esc(color)}${c.manual?.[id] ? ' · blended' : ''}</small></button>`).join('');
    const options = $('[data-quick-options]');
    if (c.blocked) { options.replaceChildren(); $('[data-quick-status]').textContent = c.blocked; return; }
    if (!chosen) { options.replaceChildren(); $('[data-quick-status]').textContent = ''; return; }
    const target = sources.find(([id]) => id === chosen)[1], found = blendSuggestions(target, c.reels || []);
    const now = c.manual?.[chosen], same = r => now && now.a === r.a && now.b === r.b && now.percent === r.percent && !now.c;
    const row = (r, i) => `<div class="quick-blend-row" data-quick-row="${i}"><p><strong>${esc(name(c.reels, r.a))} + ${esc(name(c.reels, r.b))}</strong><small>Closest: ${esc(label(c.reels, r))} · ${closeness(r.miss)}</small></p>
      <div class="quick-blend-ramp" role="group" aria-label="${esc(name(c.reels, r.a))} with ${esc(name(c.reels, r.b))}">${r.ramp.map(step => `<button type="button" data-quick-apply="${i}" data-share="${step.percent}" style="background:${esc(step.color)}" aria-pressed="${Boolean(same({ ...r, percent: step.percent }))}"${step.percent === r.percent ? ' data-closest' : ''} title="${esc(label(c.reels, { ...r, percent: step.percent }))} · estimated ${esc(step.color)}" aria-label="${esc(label(c.reels, { ...r, percent: step.percent }))}${step.percent === r.percent ? ', closest' : ''}"></button>`).join('')}</div></div>`;
    options.innerHTML = `<p class="quick-blend-target"><i class="swatch" style="background:${esc(target)}" aria-hidden="true"></i>The model's colour, ${esc(target)}, for comparison.</p>`
      + (found.blends.length ? found.blends.map(row).join('') : '<p class="hint">Load at least two reels of the same material to blend.</p>')
      + (now ? '<button type="button" class="quick-blend-clear" data-quick-clear>Remove my blend for this colour</button>' : '');
    $('[data-quick-status]').textContent = found.single && found.blends.length && found.single.miss <= found.blends[0].miss
      ? `${name(c.reels, found.single.slot)} on its own is already as close as any blend.` : 'Estimates from the colour model, not measurements of your reels.';
    options.querySelectorAll('[data-quick-apply]').forEach(button => button.onclick = () => {
      try { const r = found.blends[Number(button.dataset.quickApply)]; api.apply(chosen, { a: r.a, b: r.b, percent: Number(button.dataset.share), model: r.model }); signature = ''; draw(); $('[data-quick-status]').textContent = 'Blend applied. The preview shows it; press another swatch to compare.'; }
      catch (error) { $('[data-quick-status]').textContent = error.message || 'That blend could not be applied.'; }
    });
    const clear = options.querySelector('[data-quick-clear]');
    if (clear) clear.onclick = () => { try { api.apply(chosen, null); signature = ''; draw(); $('[data-quick-status]').textContent = 'Back to the suggested colour.'; } catch (error) { $('[data-quick-status]').textContent = error.message; } };
  }
  // The colour buttons are redrawn with the panel, so they are wired after every draw.
  function draw() {
    render();
    $('[data-quick-sources]').querySelectorAll('[data-quick-source]').forEach(button => {
      if (button.onclick) return;
      button.onclick = () => { chosen = chosen === button.dataset.quickSource ? '' : button.dataset.quickSource; signature = ''; draw(); if (chosen) $(`[data-quick-source="${CSS.escape(chosen)}"]`)?.focus(); };
    });
  }
  /** Open the explorer on one model colour and bring it into view. */
  function choose(id) {
    chosen = String(id); signature = ''; draw();
    host.scrollIntoView?.({ block: 'start', behavior: 'smooth' });
    $(`[data-quick-source="${CSS.escape(chosen)}"]`)?.focus({ preventScroll: true });
  }
  return { render: draw, choose };
}
