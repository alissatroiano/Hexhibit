// After-Hours painting treatments: a per-frame haunted look and flashlight-driven lighting.
// Every effect is computed at runtime from the artwork's day image, so any artwork added to an
// exhibition (for example one fetched from the Art Institute of Chicago by museum-curator) is
// haunted automatically. No edited image files and no exhibition fields are needed.
// Import-safe in Node: nothing below touches the DOM at import time.

// Treatment names map to CSS classes `.haunt-<name>` in style.css. Cycling by corridor index keeps
// neighbouring frames different, whatever the artwork ids are.
export const TREATMENTS = Object.freeze(["spectral", "charcoal", "crimson", "umbra"]);
// Treatments that draw a second, offset copy of the image for a chromatic aberration fringe.
const GHOSTED = new Set(["crimson"]);

/** Treatment for the painting at corridor index i (non-integer or negative input is treated as 0). */
export function treatmentFor(i) {
  const n = Number.isInteger(i) && i >= 0 ? i : 0;
  return TREATMENTS[n % TREATMENTS.length];
}

// The beam in style.css is `circle 380px` with its rim fully dark. A painting is fully lit inside
// LIT_INNER of the beam centre and falls to unlit at LIT_OUTER. Distances are in CSS px.
export const LIT_INNER = 120, LIT_OUTER = 380;
// Only write a new --lit when it moved by more than this, so a still beam costs no style work.
const LIT_STEP = 0.02;

/**
 * How lit a rectangle is by a beam centred at (x, y): 1 inside LIT_INNER of its nearest point,
 * 0 beyond LIT_OUTER, linear in between. Using the nearest point means a large painting lights up
 * as soon as the beam touches its edge, not only when the beam reaches its middle.
 * Non-finite input gives 0. Returns a number in [0, 1].
 */
export function beamLight(rect, x, y, inner = LIT_INNER, outer = LIT_OUTER) {
  if (!rect || ![x, y, rect.left, rect.top, rect.width, rect.height].every(Number.isFinite)) return 0;
  const nx = Math.min(Math.max(x, rect.left), rect.left + rect.width);
  const ny = Math.min(Math.max(y, rect.top), rect.top + rect.height);
  const dist = Math.hypot(x - nx, y - ny);
  if (dist <= inner) return 1;
  if (dist >= outer) return 0;
  return 1 - (dist - inner) / (outer - inner);
}

/**
 * Parse a beam coordinate as flashlight.js writes it ("123px" or "50%") into px.
 * Percentages are taken of `size`. Anything else falls back to the centre (size / 2).
 */
export function parseBeamCoord(value, size) {
  const v = typeof value === "string" ? value.trim() : "";
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return size / 2;
  if (v.endsWith("%")) return (n / 100) * size;
  return n;
}

/**
 * Mark a corridor `.art` element with its treatment. When the treatment is ghosted and an image was
 * drawn, add an aria-hidden duplicate for the fringe; it is removed with the image if that fails.
 * Safe to call again on the same element (old treatment classes and ghosts are cleared first).
 */
export function applyHauntTreatment(artEl, i, img) {
  if (!artEl) return;
  const t = treatmentFor(i);
  TREATMENTS.forEach(name => artEl.classList.remove(`haunt-${name}`));
  artEl.classList.add("haunted", `haunt-${t}`);
  artEl.querySelectorAll(":scope > img.art-ghost").forEach(g => g.remove());
  // Stagger the breathing so the frames never pulse in unison.
  artEl.style.setProperty("--breath-delay", `${-((i * 1.7) % 6).toFixed(1)}s`);
  if (!img || !GHOSTED.has(t)) return;
  const ghost = img.cloneNode(false);
  ghost.className = "art-ghost";
  ghost.alt = "";
  ghost.setAttribute("aria-hidden", "true");
  img.addEventListener("error", () => ghost.remove(), { once: true });
  artEl.append(ghost);
}

/**
 * Drive --lit (0..1) on every `.art.haunted` under `root` from the flashlight beam position on `vigEl`.
 * Runs one requestAnimationFrame loop only while active, because both the pointer and the camera walk
 * move the beam relative to the paintings. Returns { setActive, destroy }.
 */
export function initHauntLighting(root, vigEl, options = {}) {
  const g = globalThis;
  const raf = options.requestAnimationFrame || g.requestAnimationFrame?.bind(g);
  const caf = options.cancelAnimationFrame || g.cancelAnimationFrame?.bind(g) || (() => {});
  let active = false, frameId = null;
  const last = new WeakMap();
  const frame = () => {
    frameId = null;
    if (!active) return;
    const w = g.innerWidth || 0, h = g.innerHeight || 0;
    const x = parseBeamCoord(vigEl?.style.getPropertyValue("--mx"), w);
    const y = parseBeamCoord(vigEl?.style.getPropertyValue("--my"), h);
    root.querySelectorAll(".art.haunted").forEach(el => {
      const lit = beamLight(el.getBoundingClientRect(), x, y);
      const prev = last.get(el);
      // Always land exactly on 0 or 1 so a painting ends fully dark or fully lit.
      const reachesEnd = (lit === 0 || lit === 1) && prev !== lit;
      if (prev !== undefined && !reachesEnd && Math.abs(prev - lit) < LIT_STEP) return;
      last.set(el, lit);
      el.style.setProperty("--lit", lit.toFixed(2));
    });
    if (raf) frameId = raf(frame);
  };
  function setActive(on) {
    const next = !!on;
    if (next === active) return;
    active = next;
    if (active) { if (raf && frameId === null) frameId = raf(frame); return }
    if (frameId !== null) { caf(frameId); frameId = null }
  }
  function destroy() { setActive(false) }
  return { setActive, destroy };
}
