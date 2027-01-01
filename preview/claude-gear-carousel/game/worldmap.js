// 地圖's world map (by request, issue 79: the maps ahead picked on it, for the feeling of travelling the world of RO):
// the client's (png/ui/worldmap.jpg), dimmed, over the arena behind the windows, its top edge fading away so the party
// resting in town shows over it. By request it is never zoomed, only panned, from one place to the next; the one picked
// has its minimap pinned where it is (a dungeon's at its entrance: scripts/worldmap.py), all of one size, fading into the
// next's as it pans (by request), with no pointer at it (tried, taken out by request), no name nor difficulty on it.
// A swipe picks (swipe here, or the MVPs' carousel: game.js), the map following the finger.
import { WORLD, TOWN_AT, AT } from './worldplaces.js';

const SCALE = 0.72;          // CSS px a px of the picture (more on a screen the picture would not fill)
const THUMB = 136, SPOT = 60;  // CSS px: a minimap's square, the mark of a map with none
const GAP = 24, TOP = 8;     // CSS px kept clear under a minimap, to the windows (by request), and over it
const FADE = [0.263, 0.361]; // shares of the screen's height: see-through down to the first, whole from the second
const NO_MINIMAP = new Set(['harboro2']);  // (the client has none: a mark there instead)
const lerp = (a, b, t) => a + (b - a) * t, clip = (x, a, b) => Math.max(a, Math.min(b, x));
const mod = (v, m) => ((v % m) + m) % m;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// The world map in el (#worldmap; made anew). places: the maps to pick from ([map], 普通 and 困難's or the MVPs');
// wrap: from the last on to the first (as the carousel); at: the one picked first; from: the map (a town) it pans from
// the first time it is seen; foot(): the windows' top, px down the screen; moved(at): drawn with at in the middle (a
// fraction between two). → { at, pan(to, ms), layout(), top (the px down the screen the map is there from), stop() }
export function worldMap(el, { places, wrap = false, at = 0, from = null, foot, moved = () => {} }) {
  const n = places.length, spot = places.map(m => AT[m] || AT[from] || AT.prontera), home = from && AT[from];
  // (普通 and 困難 of the same map: one minimap, not faded out and in again)
  const shown = places.map((m, i) => !!AT[m] && places.indexOf(m) === i);
  el.innerHTML = `<div class="wmap"><div class="wsea"><img class="wpic" src="../assets/png/ui/worldmap.jpg" alt="" draggable="false" onerror="this.hidden=true"></div><div class="wdim"></div>` +
    TOWN_AT.map(([zh]) => `<span class="wtown">${zh}</span>`).join('') +
    places.map((m, i) => shown[i] ? `<span class="wpin${NO_MINIMAP.has(m) ? ' none' : ''}" data-pin="${i}">${NO_MINIMAP.has(m) ? '' : '<img alt="" draggable="false">'}</span>` : '').join('') +
    `</div><div class="whit"></div>`;
  const map = el.querySelector('.wmap'), pic = el.querySelector('.wpic');
  const towns = [...el.querySelectorAll('.wtown')], pins = places.map((_, i) => el.querySelector(`[data-pin="${i}"]`));
  const share = places.map(() => 1);  // (a minimap's height, a share of its square)
  let V = null, raf = 0, lead = home ? 0 : 1;  // (lead: 0 still over the town it pans from, 1 there)
  const self = { at, top: 0, pan, layout, stop: () => { cancelAnimationFrame(raf); } };
  pins.forEach((b, i) => {
    if (!b) return;
    const im = b.querySelector('img');
    if (im) im.onload = () => { share[i] = Math.min(1, im.naturalHeight / im.naturalWidth); draw(); };
  });
  // a minimap loaded as it is about to be seen (the MVPs': not all 28 at once); a pack without its middle size: the small
  const load = i => {
    const im = pins[i]?.querySelector('img');
    if (!im || im.dataset.src) return;
    im.dataset.src = places[i];
    const src = d => `../assets/png/minimap/${d}/${encodeURIComponent(places[i])}.png`;
    im.onerror = () => { im.onerror = () => { im.hidden = true; }; im.src = src('small'); };
    im.src = src('mid');
  };
  // where all of it is, in the picture's px: B the minimaps (over their places, whole inside the picture), C what is in the middle of the screen's clear part with each picked
  function layout() {
    const r = el.getBoundingClientRect(), W = innerWidth, H = innerHeight, b = foot();
    if (!r.width || !b) return;
    const size = clip(b - GAP - TOP - 0.28 * H, 80, THUMB);  // (smaller only where there is no room: a short screen, the party over it too)
    const whole = clip(FADE[1] * H, 40, Math.max(40, b - GAP - size - TOP)), clear = whole * FADE[0] / FADE[1];
    const z = Math.max(SCALE, W / WORLD.w, (b - clear) / WORLD.h);
    const vx = W / 2, vy = b - GAP - size / 2 - Math.max(0, b - GAP - whole - size) / 2;
    const w = places.map(m => (NO_MINIMAP.has(m) ? SPOT : size) / z);
    const fit = (p, i) => [clip(p[0], w[i] / 2 + 8 / z, WORLD.w - w[i] / 2 - 8 / z), clip(p[1], w[i] / 2 + 20 / z, WORLD.h - w[i] / 2 - GAP / z)];
    const B = spot.map(fit);
    const cam = p => [clip(p[0], vx / z, WORLD.w - vx / z), clip(p[1], (vy - clear) / z, WORLD.h - (b - vy) / z)];
    // (r: iOS Safari's bars, the map in the page and on past the screen's edges as the arena is: game.js underBars)
    V = { z, vx: vx - r.left, vy: vy - r.top, w, B, C: B.map(cam), home: home && cam(home) };
    self.top = lerp(clear, whole, 0.35);
    map.style.setProperty('--clear', `${clear - r.top}px`);
    map.style.setProperty('--whole', `${whole - r.top}px`);
    el.querySelector('.whit').style.top = `${self.top - r.top}px`;
    pic.style.width = `${WORLD.w}px`; pic.style.height = `${WORLD.h}px`;
    draw();
    if (lead === 0) pan(self.at, 900);
  }
  // between two of A at `at`
  const mix = A => {
    if (n < 2) return A[0];
    const p = wrap ? mod(self.at, n) : clip(self.at, 0, n - 1), i = wrap ? Math.floor(p) : Math.min(n - 2, Math.floor(p)), a = A[i], b = A[(i + 1) % n];
    return a.map((x, k) => lerp(x, b[k], p - i));
  };
  const off = i => Math.abs(wrap ? mod(i - self.at + n / 2, n) - n / 2 : i - self.at);
  function draw() {
    if (!V) return;
    let c = mix(V.C);
    if (lead < 1 && V.home) c = c.map((x, k) => lerp(V.home[k], x, lead));
    const { z } = V, on = p => [(p[0] - c[0]) * z + V.vx, (p[1] - c[1]) * z + V.vy], move = (e, x, y) => { e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; };
    pic.style.transform = `translate(${(V.vx - c[0] * z).toFixed(1)}px,${(V.vy - c[1] * z).toFixed(1)}px) scale(${z})`;
    TOWN_AT.forEach(([, x, y], i) => move(towns[i], ...on([x, y])));
    places.forEach((m, i) => {
      const [x, y] = on(V.B[i]), s = V.w[i] * z, b = pins[i], k = clip(places.reduce((a, q, j) => q === m ? a + clip(1 - off(j), 0, 1) : a, 0), 0, 1);
      if (b) {
        if (off(i) <= 1.5) load(i);
        b.style.width = b.style.height = `${s}px`;
        move(b, x - s / 2, y - s / 2);
        b.style.opacity = k.toFixed(3); b.style.visibility = k ? '' : 'hidden';
      }
    });
    moved(self.at);
  }
  // to place `to` (a fraction while dragged) in ms, slowing down as it gets there; 0: at once
  function pan(to, ms = 0) {
    cancelAnimationFrame(raf);
    const a = self.at, l = lead, t0 = performance.now();
    if (!ms || reduced()) { self.at = to; lead = 1; draw(); return; }
    const step = t => {
      if (!map.isConnected) return;
      const u = clip((t - t0) / ms, 0, 1), e = 1 - (1 - u) ** 3;
      self.at = lerp(a, to, e); lead = lerp(l, 1, e);
      draw();
      if (u < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  }
  return self;
}

// how many places a drag let go at v px/ms goes on (0: slow, to the nearest)
export const flick = v => Math.abs(v) <= 0.35 ? 0 : Math.max(1, Math.round((Math.abs(v) - 1.2) * 1.5));
// the speed of a drag at its end, px/ms (add: each move)
export function speed() {
  let at = [];
  return { add: x => { at.push([performance.now(), x]); at = at.slice(-5); },
    get: () => at.length < 2 || performance.now() - at.at(-1)[0] > 80 ? 0 : (at.at(-1)[1] - at[0][1]) / Math.max(1, at.at(-1)[0] - at[0][0]) };
}

// Swiped anywhere on `on` (elements), a map's 普通 and 困難 (by request: a swipe picks, not buttons): map (worldMap)
// follows the finger, past the last pulled at a quarter; let go, pick(i) of the nearest, or the next one flicked to.
// What is tapped gets its click as ever: the drag is taken only once it has moved.
export function swipe(on, map, n, pick) {
  let d = null;
  const down = e => { if (!e.button) d = { x: e.clientX, at: map.at, from: Math.round(map.at), id: e.pointerId, moved: false, v: speed() }; };
  const move = e => {
    if (!d || e.pointerId !== d.id) return;
    if (!d.moved) {
      if (Math.abs(e.clientX - d.x) < 7) return;
      d.moved = true; d.at = map.at; d.x = e.clientX;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    d.v.add(e.clientX);
    const to = d.at - (e.clientX - d.x) / Math.min(560, innerWidth * 0.7), last = n - 1;
    map.pan(to < 0 ? to / 4 : to > last ? last + (to - last) / 4 : to);
  };
  const up = e => {
    if (!d || e.pointerId !== d.id) return;
    const was = d, v = was.v.get();
    d = null;
    if (was.moved) pick(clip(flick(v) ? was.from - Math.sign(v) : Math.round(map.at), 0, n - 1));
  };
  for (const el of on) {
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
}
