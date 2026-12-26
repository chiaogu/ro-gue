// A small square cut out of a map's floor (arena.js loadFloor's patches, map/arena/<map>_<i>.glb), as a picture: the
// game's 野外 carousel (game.js stageScene; by request, issue 79: the real map's ground with what stands on it, not
// its minimap). Drawn once with the arena's own renderer into a canvas (no WebGL context of its own: a phone has few),
// the patch let go after. Seen as the fight's camera sees it, 40° down, a corner of the square toward it.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { shaderFor, dispose } from './map.js';
import * as A from './arena.js';

const FIELD = 18, GAT_S = 0.2;               // the patch's field (cells) and its heights' unit, as arena.js
const DOWN = THREE.MathUtils.degToRad(40), SIN = Math.sin(DOWN), COS = Math.cos(DOWN);
// a model small, or tall for its width (a tree), stands whole or not at all (by its middle); others (a wall, a house)
// are cut with the ground. In cells.
const isWhole = m => m.wide <= 3 || (m.wide <= 6 && m.high >= m.wide);
// (by request: walls no higher than about a character, 80 sprite px tall, 35 a cell, seen 40° down; not a tree, whose
// leaves are a texture cut out)
const TALL = 80 / 35 / COS;
const isTree = m => m.leafy && m.high > m.wide * 0.6;
const DEPTH = 0.5, LOW = 0.6;  // cells the slab goes down below its lowest near edge, that taken as LOW below its middle at most
const AHEAD = 0.25, OVER = 0.25;  // what hides one standing on it: this much nearer the camera, and higher than its feet (cells)

const loader = new GLTFLoader();

// floor { map, i } with its cells `open` (floors.json), size { n: cells a side, w, h: the canvas, px: a cell's, cy: the
// middle's place down it }, spots [[right, toward the camera]] in cells
// from the middle, where the figures are to stand → a promise of { canvas, spots: [{ x, y, front }] }, null when it
// cannot be loaded: each spot, moved to open ground if it is not on it, its feet's px, and front(x, y, w, h, most): a canvas of what of the
// picture in that box stands before one there, to be drawn over it (null: nothing, or more than `most` of the box)
export async function slab(floor, open, size, spots) {
  const key = floor.map + '_' + floor.i;
  let gltf;
  try { gltf = await loader.loadAsync('../assets/map/arena/' + encodeURIComponent(key) + '.glb'); }
  catch (e) { console.warn('slab', key, e.message || e); return null; }
  const root = gltf.scene, gl = A.glRenderer();
  try { return draw(gl, root, open, size, spots); }
  finally { dispose(root); }
}

function draw(gl, root, open, { n, w, h, cy, px }, spots) {
  const ro = root.userData.ro || {}, L = ro.light || {}, H = ro.heights || [];
  const isOpen = (x, y) => x >= 0 && y >= 0 && x < FIELD && y < FIELD && open[y * FIELD + x] === '1';
  const high = (x, y) => { const k = (y * FIELD + x) * 4; return -((H[k] || 0) + (H[k + 1] || 0) + (H[k + 2] || 0) + (H[k + 3] || 0)) / 4 * GAT_S; };
  root.updateMatrixWorld(true);
  // the models (each a child of the scene): their boxes; the ground and the water apart
  const models = [], land = [];
  for (const o of root.children) {
    let kind = 'model';
    o.traverse(c => { if (c.isMesh) kind = c.material.userData?.ro || kind; });
    if (kind !== 'model') { land.push(o); continue; }
    const b = new THREE.Box3().setFromObject(o);
    if (b.isEmpty()) continue;
    let leafy = false;
    o.traverse(c => { if (c.isMesh && c.material.alphaTest > 0) leafy = true; });
    models.push({ o, leafy, x: (b.min.x + b.max.x) / 2, y: -(b.min.z + b.max.z) / 2, top: b.max.y, high: b.max.y - b.min.y, wide: Math.max(b.max.x - b.min.x, b.max.z - b.min.z) });
  }

  const at = pick(n, isOpen, high, models, spots);
  const { x0, y0, az, base, feet } = at, mx = x0 + n / 2, my = y0 + n / 2;
  const right = new THREE.Vector2(Math.cos(az), Math.sin(az)), near = new THREE.Vector2(Math.sin(az), -Math.cos(az));  // (east, north)
  const toPx = (x, y, z) => ({ x: w / 2 + ((x - mx) * right.x + (y - my) * right.y) * px,
    y: cy + ((x - mx) * near.x + (y - my) * near.y) * px * SIN - (z - base) * px * COS });

  // ---------- the materials ----------
  // (map.js's own shader with SLAB: cut at `bounds`, or whole; `where`: not its colour but where it is, see front)
  const light = {
    lightDir: { value: new THREE.Vector3().fromArray(L.direction || [0, 1, 0]).normalize() },
    diffuse: { value: new THREE.Color().fromArray(L.diffuse || [1, 1, 1]) },
    ambient: { value: new THREE.Color().fromArray(L.ambient || [0.3, 0.3, 0.3]) },
    dimOutside: { value: 0 }, where: { value: false }, eye: { value: new THREE.Vector4(mx, my, near.x, near.y) }, base: { value: base },
  };
  const limit = { value: base + TALL };
  const cut = { ...light, limit, stand: { value: 99 }, bounds: { value: new THREE.Vector4(x0, y0, x0 + n, y0 + n) } };
  // (a model standing whole is before a figure or behind it all of it, by its middle: a tree behind one has its leaves
  // behind it too)
  const wholeOf = m => ({ ...light, limit: isTree(m) ? { value: 1e4 } : limit, stand: { value: (m.x - mx) * near.x + (m.y - my) * near.y }, bounds: { value: new THREE.Vector4(-1e4, -1e4, 1e4, 1e4) } });
  const cutCache = new Map();
  const dress = (o, cache, uniforms) => o.traverse(c => {
    if (!c.isMesh) return;
    const src = c.material, kind = src.userData?.ro || 'model';
    if (kind === 'water') src.userData.frames = [];  // (still: its first frame alone)
    c.material = shaderFor(src, kind, cache, uniforms);
    c.material.defines.SLAB = '';
    c.frustumCulled = false;
    if (kind === 'water') c.renderOrder = 1;
  });
  for (const o of land) dress(o, cutCache, cut);
  for (const m of models) {
    const inside = m.x > x0 && m.x < x0 + n && m.y > y0 && m.y < y0 + n;
    const small = isWhole(m);
    m.o.visible = small ? inside : true;
    if (!small) dress(m.o, cutCache, cut); else if (inside) dress(m.o, new Map(), wholeOf(m));
  }

  // ---------- its sides: its two near edges carried down ----------
  const ray = new THREE.Raycaster(), down = new THREE.Vector3(0, -1, 0);
  const groundAt = (x, y) => {
    const ix = Math.min(x0 + n - 0.02, Math.max(x0 + 0.02, x)), iy = Math.min(y0 + n - 0.02, Math.max(y0 + 0.02, y));
    ray.set(new THREE.Vector3(ix, 500, -iy), down);
    const hit = ray.intersectObjects(land, true)[0];
    return hit ? hit.point.y : null;
  };
  const e = [near.x > 0 ? x0 + n : x0, near.y > 0 ? y0 + n : y0];  // (the corner toward the camera)
  const edges = [[], []];
  for (let i = 0; i <= n * 2; i++) {
    edges[0].push([x0 + i / 2, e[1]]);
    edges[1].push([e[0], y0 + i / 2]);
  }
  for (const line of edges) for (const p of line) p.push(Math.min(groundAt(p[0], p[1]) ?? base, limit.value));
  const foot = Math.max(base - LOW, Math.min(base, ...edges.flat().map(p => p[2]))) - DEPTH;
  const side = new THREE.Group();
  for (const line of edges) {
    const pos = [];
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i], line[i + 1]], A3 = [a[0], a[2], -a[1]], B3 = [b[0], b[2], -b[1]], a3 = [a[0], Math.min(foot, a[2]), -a[1]], b3 = [b[0], Math.min(foot, b[2]), -b[1]];
      pos.push(...A3, ...a3, ...B3, ...B3, ...a3, ...b3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    side.add(Object.assign(new THREE.Mesh(g, new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { color: { value: new THREE.Color() } },
      vertexShader: 'in vec3 position; uniform mat4 modelViewMatrix, projectionMatrix; void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'precision highp float; uniform vec3 color; out vec4 c; void main() { c = vec4(color, 1.0); }' })), { frustumCulled: false, visible: false }));
  }
  const scene = new THREE.Scene();
  scene.add(root, side);
  // the tops of what is cut at its height: all of it over that drawn again, laid flat there (map.js CAP)
  const over = [];
  root.traverseVisible(c => { if (c.isMesh && c.material.uniforms.limit.value < 1e3 && c.material.userData?.ro !== 'water' && !('WATER' in c.material.defines)) over.push(c); });
  for (const c of over) {
    const m = c.material, cap = new THREE.Mesh(c.geometry, new THREE.RawShaderMaterial({ glslVersion: m.glslVersion, vertexShader: m.vertexShader, fragmentShader: m.fragmentShader,
      defines: { ...m.defines, CAP: '' }, uniforms: m.uniforms, side: m.side, transparent: m.transparent, depthWrite: m.depthWrite }));
    cap.frustumCulled = false;
    c.add(cap);
  }

  // ---------- drawn ----------
  const cam = new THREE.OrthographicCamera(-w / 2 / px, w / 2 / px, cy / px, -(h - cy) / px, 0.1, 400);
  cam.position.set(mx + near.x * 150 * COS, base + 150 * SIN, -(my + near.y * 150 * COS));
  cam.lookAt(mx, base, -my);
  const shoot = samples => {
    const rt = new THREE.WebGLRenderTarget(w, h, { samples }), was = gl.getRenderTarget(), color = gl.getClearColor(new THREE.Color()), alpha = gl.getClearAlpha();
    const buf = new Uint8Array(w * h * 4), out = new Uint8ClampedArray(w * h * 4);
    try {
      gl.setRenderTarget(rt);
      gl.setClearColor(0, 0);
      gl.clear();
      gl.render(scene, cam);
      A.keepPrograms();
      gl.readRenderTargetPixels(rt, 0, 0, w, h, buf);
    } finally {
      gl.setRenderTarget(was);
      gl.setClearColor(color, alpha);
      rt.dispose();
    }
    for (let y = 0; y < h; y++) out.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);  // (from its foot up)
    return out;
  };
  // where each px is (front), and the colour of the ground's near half for the sides
  light.where.value = true;
  const where = shoot(0);
  light.where.value = false;
  const plain = shoot(0), mean = [0, 0, 0];
  let k = 0;
  for (let i = 0; i < plain.length; i += 4) if (where[i + 3] && where[i] >= 128) { for (let j = 0; j < 3; j++) mean[j] += plain[i + j]; k++; }
  side.children.forEach((m, i) => {
    m.visible = true;
    m.material.uniforms.color.value.setRGB(...mean.map(v => (k ? v / k / 255 : 0.25) * ((i ? (e[0] - mx) * right.x : (e[1] - my) * right.y) < 0 ? 0.62 : 0.42)), THREE.LinearSRGBColorSpace);
  });
  const px4 = shoot(4);
  for (const m of side.children) { m.geometry.dispose(); m.material.dispose(); }
  // (its smoothed edges come mixed with nothing's black: their colour whole again; a tree's top faded, off the town over it)
  const FADE = [80, 170];
  for (let i = 0; i < px4.length; i += 4) {
    const a = px4[i + 3], y = Math.floor(i / 4 / w);
    if (a && a < 255) for (let j = 0; j < 3; j++) px4[i + j] = px4[i + j] * 255 / a;
    if (y < FADE[1]) px4[i + 3] = a * Math.max(0, y - FADE[0]) / (FADE[1] - FADE[0]);
  }
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  canvas.getContext('2d').putImageData(new ImageData(px4, w, h), 0, 0);

  // what stands before one whose feet are at p: nearer the camera than it, and over the ground it stands on
  const front = p => (bx, by, bw, bh, most = 1) => {
    const X0 = Math.max(0, Math.floor(bx)), Y0 = Math.max(0, Math.floor(by)), X1 = Math.min(w, Math.ceil(bx + bw)), Y1 = Math.min(h, Math.ceil(by + bh));
    if (X1 <= X0 || Y1 <= Y0) return null;
    const im = new ImageData(X1 - X0, Y1 - Y0);
    let k = 0;
    for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
      const i = (y * w + x) * 4;
      if (!where[i + 3]) continue;
      if (where[i] / 255 * 32 - 16 < p.near + AHEAD || where[i + 1] / 255 * 16 - 4 < p.z - base + OVER) continue;
      const o = ((y - Y0) * im.width + x - X0) * 4;
      for (let j = 0; j < 4; j++) im.data[o + j] = px4[i + j];
      k++;
    }
    if (!k || k > most * bw * bh) return null;
    const cv = document.createElement('canvas');
    cv.width = im.width; cv.height = im.height;
    cv.getContext('2d').putImageData(im, 0, 0);
    return { canvas: cv, x: X0, y: Y0 };
  };
  return { canvas, spots: feet.map(([x, y]) => {
    const z = high(Math.floor(x), Math.floor(y)), at = toPx(x, y, z);
    return { ...at, front: front({ near: (x - mx) * near.x + (y - my) * near.y, z }) };
  }) };
}

// Which n × n cells of the field, and from which side (by quarter turns; the fight's own first): where the figures all
// have a place near where they are to stand, on about level ground, things standing at the back or beside them rather
// than before them. → { x0, y0, az, base (the height of its middle), feet: each spot's [x, y] }
function pick(n, isOpen, high, models, spots) {
  let best = null;
  for (let q = 0; q < 4; q++) {
    const az = Math.PI / 4 + q * Math.PI / 2, r = [Math.cos(az), Math.sin(az)], f = [Math.sin(az), -Math.cos(az)];
    for (let y0 = 0; y0 + n <= FIELD; y0++) for (let x0 = 0; x0 + n <= FIELD; x0++) {
      const mx = x0 + n / 2, my = y0 + n / 2, feet = [], zs = [];
      let score = -q * 0.3;
      for (const [a, b] of spots) {
        const X = mx + a * r[0] + b * f[0], Y = my + a * r[1] + b * f[1];
        // (not by the cells, by request: where it is to stand, or the nearest open ground to it)
        let to = null, far = Infinity;
        for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) {
          if (!isOpen(x, y)) continue;
          const px = Math.min(x + 0.85, Math.max(x + 0.15, X)), py = Math.min(y + 0.85, Math.max(y + 0.15, Y));
          const on = Math.floor(X) === x && Math.floor(Y) === y, d = on ? 0 : Math.hypot(px - X, py - Y);
          if (d < far) { far = d; to = on ? [X, Y] : [px, py]; }
        }
        if (!to) { score -= 50; feet.push([X, Y]); zs.push(0); continue; }
        if (far && feet.some(p => Math.hypot(p[0] - to[0], p[1] - to[1]) < 0.7)) score -= 8;
        feet.push(to);
        zs.push(high(Math.floor(to[0]), Math.floor(to[1])));
        score -= far * 5;
      }
      const base = zs.length ? [...zs].sort((a, b) => a - b)[zs.length >> 1] : 0;
      score -= (Math.max(0, ...zs) - Math.min(...zs, 0)) * 1.5;
      let seen = 0;
      for (const m of models) {
        const dx = m.x - mx, dy = m.y - my, a = dx * r[0] + dy * r[1], b = dx * f[0] + dy * f[1], tall = isTree(m) ? m.top - base : Math.min(TALL, m.top - base);
        if (Math.abs(dx) > n / 2 || Math.abs(dy) > n / 2 || !isWhole(m) || tall < 0.3) continue;
        seen++;
        // (before one: it hides as much of the picture behind it as it is tall)
        for (const [x, y] of feet) {
          const fa = (x - mx) * r[0] + (y - my) * r[1], fb = (x - mx) * f[0] + (y - my) * f[1];
          if (b > fb && Math.abs(a - fa) < 1 + m.wide / 2 && (b - fb) * SIN < tall * COS) score -= 4;
        }
      }
      score += Math.min(seen, 3) * 3;
      // (cells nothing stands on: walls and cliffs, to the back)
      for (let y = y0; y < y0 + n; y++) for (let x = x0; x < x0 + n; x++) if (!isOpen(x, y)) score -= ((x + 0.5 - mx) * f[0] + (y + 0.5 - my) * f[1]) * 0.08;
      if (!best || score > best.score + 1e-9) best = { score, x0, y0, az, base, feet };
    }
  }
  return best;
}
