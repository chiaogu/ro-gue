// Offline support for the game, apart from the viewer's (viewer/sw.js: its own scope, /viewer/, and its own caches):
// the game's files and the viewer modules it is built on are saved when the worker installs, and every sprite,
// sound, texture and map the game loads is kept as it goes, so what was played once plays again with no server.
// - code and data (game/, viewer/ but its vendor/, the map indexes): network first (edits still show on reload),
//   the saved copy when the server does not answer within NET_WAIT
// - assets (/assets/: png/, map/, the client's files; vendor/): out of the asset packs the player imported
//   (viewer/packs.js) first, else the saved copy, checked afterwards
// Cache keys drop the query: index.html imports its modules with ?v=<load time>.
// - as deployed (scripts/deploy.py puts BUILD and FILES in; by request, issue 54: on a slow phone a start took minutes):
//   code and data cache first, never the network once saved. FILES is every file the deploy has ({path from game/:
//   its content's hash}), all saved as this worker installs, into a cache of this build's (SHELL: the build and the
//   scope, as a preview and the live game share the origin), each under its hash (keyOf): one the last build saved
//   unchanged is copied from its cache, not fetched again. Installed with another build on, it waits (the page offers
//   更新: 'skip'); once on, the other builds' caches of this scope go.
importScripts('../viewer/packs.js');
const BUILD = '30eb310c0b'.startsWith('__') ? null : '30eb310c0b', FILES = {"files": {"worldplaces.js": "06a15a9793", "needs.js": "77e6d07bc2", "FORGE.md": "f093a6c8ef", "places.js": "7f82db9918", "worldmap.js": "a667ed6ca4", "version.json": "1459832c6a", "manifest.webmanifest": "b6fe3befd0", "townfolk.js": "2e43901910", "forge.js": "9460cba3b7", "savecode.js": "e8a3d656fe", "game.js": "a25cfc71ea", "mapsim.js": "e48655e22a", "../viewer/sim.js": "9151be8069", "../viewer/builds.js": "ce561aa42f", "../viewer/rng.js": "06b73b6a60", "../viewer/assets.js": "f00a7fed47", "../viewer/levels.js": "545e17329e", "../viewer/icon-180.png": "4fe5b69823", "../viewer/effects.js": "fc3333bf36", "../viewer/icon-192.png": "936c2b9def", "../viewer/npcs.json": "ee8edb018e", "../viewer/fight.js": "dfe6d8ea1c", "../viewer/walker.js": "dd748fd6f6", "../viewer/icon-512.png": "f11998afca", "../viewer/cardsum.js": "5b83f9ad1d", "../viewer/devlog.js": "16bfdb37be", "../viewer/stage.js": "38a46801a9", "../viewer/states.json": "83621235aa", "../viewer/grid.js": "dcdc4b0d3c", "../viewer/battle.js": "48a93f3892", "../viewer/packs.js": "4604c6f4b7", "../viewer/arena.js": "a9d7d95a32", "../viewer/jobs.json": "dac4fcc03d", "../viewer/save.js": "32cc229729", "../viewer/index.json": "ba823b3fee", "../viewer/cards.js": "376660b72a", "../viewer/floors.json": "9b67b1d553", "../viewer/map.js": "e18ebef2fb", "../viewer/look.js": "e214ebe7f2", "../viewer/bgm.json": "0c7c898572", "../viewer/bench/chain.json": "fd424948d8", "../viewer/bench/plan6.json": "19641b229f", "../viewer/bench/plan5.json": "504e66fd03", "../viewer/bench/plan4.json": "d921ee349e", "../viewer/bench/plan2.json": "9cd9313495", "../viewer/bench/chains.json": "aab119ad8e", "../viewer/bench/plan3.json": "2962b7b0f7", "../viewer/bench/plan7.json": "ea2afa0d2f", "../viewer/bench/plan8.json": "1a6ae4474e", "../viewer/vendor/three/three.core.js": "e914777658", "../viewer/vendor/three/three.module.js": "88cddb5c0e", "../viewer/vendor/three/addons/utils/BufferGeometryUtils.js": "c31175bf8a", "../viewer/vendor/three/addons/utils/SkeletonUtils.js": "a4c7861cc8", "../viewer/vendor/three/addons/loaders/GLTFLoader.js": "9693817117", "../viewer/vendor/three/addons/controls/OrbitControls.js": "44821cb2b6", "../manifests/revs.json": "f53bb9b395", "index.html": "c0d96e842a"}, "versioned": ["../viewer/sim.js", "../viewer/grid.js", "../viewer/battle.js", "../viewer/arena.js", "../viewer/walker.js", "../viewer/effects.js", "../viewer/levels.js", "../viewer/fight.js", "../viewer/rng.js", "../viewer/builds.js", "../viewer/look.js", "../viewer/stage.js", "../viewer/assets.js", "../viewer/devlog.js", "./game.js", "./places.js", "./needs.js", "./savecode.js"]};
const SCOPE = new URL('./', self.location).pathname;
const SHELL = BUILD ? `game-shell-${BUILD}@${SCOPE}` : 'game-shell', ASSETS = 'game-assets', NET_WAIT = 3000;
// (FILES by URL, the query left out; the modules index.html imports under ?v=<build>, VERSIONED, fetched so too: the
// copy the page has just loaded, from the browser's own cache)
const HASH = new Map(Object.entries(FILES?.files || {}).map(([p, h]) => [new URL(p, self.location).href, h]));
const VERSIONED = new Set((FILES?.versioned || []).map(p => new URL(p, self.location).href));
const keyOf = url => url + '?h=' + HASH.get(url);
// this worker's version, told the page (its 'diag'): game.js SW_VERSION is the same number, raised with it whenever
// this file changes how it answers; a page finding another (or none: an older worker) has it replaced (swHeal)
const SW_VERSION = 4;
const V = '../viewer/';
const OWN = ['./', 'index.html', 'game.js', 'places.js', 'needs.js', 'savecode.js', 'mapsim.js', 'townfolk.js', 'forge.js', 'worldmap.js', 'worldplaces.js', 'manifest.webmanifest', 'version.json']
  .concat(['sim.js', 'grid.js', 'battle.js', 'arena.js', 'walker.js', 'effects.js', 'map.js', 'levels.js', 'fight.js', 'rng.js',
    'builds.js', 'look.js', 'stage.js', 'mapsim.js', 'cards.js', 'cardsum.js', 'devlog.js', 'assets.js', 'packs.js', 'jobs.json', 'states.json', 'index.json', 'floors.json', 'npcs.json', 'bgm.json', 'bench/chains.json', 'bench/chain.json',
    'icon-180.png', 'icon-192.png', 'icon-512.png',
    'vendor/three/three.module.js', 'vendor/three/three.core.js', 'vendor/three/addons/controls/OrbitControls.js',
    'vendor/three/addons/loaders/GLTFLoader.js', 'vendor/three/addons/utils/BufferGeometryUtils.js',
    'vendor/three/addons/utils/SkeletonUtils.js'].map(f => V + f))
  .concat(['../manifests/revs.json', '../assets/png/ui/logo.png']);
const GAME = new URL('./', self.location).pathname;                 // /game/
const VIEWER = new URL(V, self.location).pathname;                  // /viewer/
const ASSET_PNG = new URL('../assets/png/', self.location).pathname;
const ASSET = new URL('../assets/', self.location).pathname;          // /assets/

// The files saved as it installs; that failing (Safari, its storage full or out of order: by report, the worker
// gone at every install) does not stop it: it still hands the packs' files out and the rest from the network. Why
// it failed told the pages (BroadcastChannel 'ro-sw': 選項 › 素材 › 明細) and kept for 'diag'.
let installError = null;
const tell = m => { try { new BroadcastChannel('ro-sw').postMessage(m); } catch (e) {} };
self.addEventListener('install', e => {
  if (BUILD) return e.waitUntil(saveBuild().then(() => { if (!self.registration.active) return self.skipWaiting(); }));
  e.waitUntil(caches.open(SHELL)
    .then(c => Promise.all(OWN.map(f => fetch(f, { cache: 'no-store' }).then(r => r.ok && c.put(new URL(f, self.location).href, r)).catch(() => {}))))
    .catch(err => { installError = `預存失敗：${err && (err.name || err.message) || err}`; tell({ installError }); })
    .then(() => self.skipWaiting()));
});
// every file of this build into SHELL: one there already left, one a cache of another build of this scope has (the
// same hash) copied, the rest fetched, a few at a time; one that fails is fetched when asked for instead
async function saveBuild() {
  const c = await caches.open(SHELL), olds = await Promise.all((await caches.keys())
    .filter(n => n.startsWith('game-shell-') && n.endsWith('@' + SCOPE) && n !== SHELL).map(n => caches.open(n)));
  const todo = [...HASH.keys()];
  let failed = 0;
  async function one(url) {
    const k = keyOf(url);
    if (await c.match(k)) return;
    for (const o of olds) { const r = await o.match(k); if (r) return c.put(k, r); }
    // (asked of the server, not the browser's cache, which can hold the last build's for minutes: a file unchanged
    // comes back 304, little to fetch)
    const r = await fetch(VERSIONED.has(url) ? url + '?v=' + BUILD : url, { cache: 'no-cache' }).catch(() => null);
    if (r && r.ok && r.status === 200) await c.put(k, r); else failed++;
  }
  await Promise.all(Array.from({ length: 6 }, async () => { while (todo.length) await one(todo.shift()).catch(() => { failed++; }); }));
  if (failed) { installError = `預存時 ${failed} 個檔沒存到（用到時再下載）`; tell({ installError }); }
}
self.addEventListener('activate', e => e.waitUntil((async () => {
  // (the other builds of this scope gone: the pages on them are this one's now)
  if (BUILD) for (const n of await caches.keys()) if (n.startsWith('game-shell-') && n.endsWith('@' + SCOPE) && n !== SHELL) await caches.delete(n);
  await self.clients.claim();
})()));
// a file of this build: its saved copy, else fetched and saved (the page index.html, for the game/ folder's own URL)
async function fromBuild(req, url) {
  const c = await caches.open(SHELL), k = keyOf(url), hit = await c.match(k);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.status === 200) c.put(k, res.clone());
  return res;
}

const key = req => { const u = new URL(req.url); u.search = ''; return u.href; };
const put = (name, req, res) => { if (res.ok && res.status === 200) caches.open(name).then(c => c.put(key(req), res)); };
// (only the game's caches: the viewer's, on the same origin, are left alone)
const match = async (name, k) => (await caches.open(name)).match(k);

// Once the server has not answered one (late or failed), the rest go to the saved copy at once for UNREACHED ms
// (the page's modules import one another, each else waited NET_WAIT), the server still asked in the background
// for next time; one it answers in time ends that.
// While the page saves for offline play (選項 › 離線) it says so ('saving', every few seconds: savingUntil) and none of
// that applies: its hundreds of requests queue for the server's few connections, so many take longer than NET_WAIT
// though the server is there (by request: the effects, loaded through here, were not all saved).
const UNREACHED = 30000, SAVING = 15000;
let unreachedUntil = 0, savingUntil = 0;
const saving = () => Date.now() < savingUntil;
const late = () => new Promise(ok => { if (!saving()) setTimeout(ok, NET_WAIT, 'late'); });
async function networkFirst(req, e) {
  const net = fetch(req).then(res => { put(SHELL, req, res.clone()); unreachedUntil = 0; return res; });
  if (Date.now() < unreachedUntil && !saving()) {
    const hit = await match(SHELL, key(req));
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  }
  // a server that is asleep or out of Wi-Fi range can leave the request hanging instead of failing
  try {
    const res = await Promise.race([net, late()]);
    if (res !== 'late') return res;
  } catch {}
  unreachedUntil = Date.now() + UNREACHED;
  const hit = await match(SHELL, key(req)) ||
    (req.mode === 'navigate' ? await match(SHELL, new URL('index.html', self.location).href) : undefined);
  return hit || net.catch(() => Response.error());
}

// A sprite saved for offline play (選項 › 離線: viewer/save.js, told to save into ASSETS) is one cache entry,
// <folder>/.bundle (serve.sh's /bundle: a 4-byte length, a JSON index {path in the folder: [offset, length]}, the
// files); its act.json and frames are cut out of it, as viewer/sw.js does. Bundles are not checked with the server:
// after rebuilding sprites, clear the saved files (選項 › 離線 › 清除) and save them again.
const bundles = new Map();  // folder URL → Promise of { blob, index, base } (the last 200 used)
const TYPES = { png: 'image/png', json: 'application/json' };
function bundle(dir) {
  let b = bundles.get(dir);
  if (b) bundles.delete(dir);  // most recent last
  else b = match(ASSETS, dir + '/.bundle').then(async r => {
    if (!r) return null;
    const blob = await r.blob(), n = new DataView(await blob.slice(0, 4).arrayBuffer()).getUint32(0);
    return { blob, index: JSON.parse(await blob.slice(4, 4 + n).text()), base: 4 + n };
  });
  bundles.set(dir, b);
  if (bundles.size > 200) bundles.delete(bundles.keys().next().value);
  b.then(x => { if (!x) bundles.delete(dir); });  // not saved (yet): ask again next time
  return b;
}
async function fromBundle(u) {
  const m = u.pathname.startsWith(ASSET_PNG) && u.pathname.match(/^(.+?\/png\/.+?)\/(act\.json|frames\/.+|dye\/.+)$/);
  const b = m && await bundle(u.origin + m[1]), at = b && b.index[decodeURIComponent(m[2])];
  if (!at) return null;
  return new Response(b.blob.slice(b.base + at[0], b.base + at[0] + at[1]),
    { headers: { 'Content-Type': TYPES[m[2].split('.').pop()] || '' } });
}

// the saved copy at once; with the server in reach, it is asked (If-Modified-Since, so mostly a 304) whether
// the file changed since, and a newer one is saved for next time: sprites rebuilt on the Mac reach the phone
const TYPE = { png: 'image/png', jpg: 'image/jpeg', json: 'application/json', glb: 'model/gltf-binary', mp3: 'audio/mpeg',
  wav: 'audio/wav', bmp: 'image/bmp', tga: 'image/x-tga' };
async function fromPack(u) {
  if (!u.pathname.startsWith(ASSET)) return null;
  const p = decodeURIComponent(u.pathname.slice(ASSET.length)), b = await Packs.file(p);
  return b && new Response(b, { headers: { 'Content-Type': TYPE[p.split('.').pop().toLowerCase()] || 'application/octet-stream', 'X-From-Pack': '1' } });
}
async function cacheFirst(req, e) {
  const packed = await fromPack(new URL(req.url));
  if (packed) return packed;
  const part = await fromBundle(new URL(req.url));
  if (part) return part;
  const hit = await match(ASSETS, key(req)) || await match(SHELL, key(req));
  if (hit) {
    e.waitUntil(fetch(req, { cache: 'no-cache' }).then(res => {
      if (res.headers.get('last-modified') !== hit.headers.get('last-modified')) put(ASSETS, req, res);
    }).catch(() => {}));
    return hit;
  }
  // one not saved: from the server, unless it is out of reach (unreachedUntil), or does not answer within
  // NET_WAIT, so it fails rather than leave the game waiting on it
  if (Date.now() < unreachedUntil && !saving()) return Response.error();
  const net = fetch(req).then(res => { put(ASSETS, req, res.clone()); unreachedUntil = 0; return res; });
  const res = await Promise.race([net, late()]).catch(() => null);
  if (res && res !== 'late') return res;
  unreachedUntil = Date.now() + UNREACHED;
  e.waitUntil(net.catch(() => {}));
  return Response.error();
}

self.addEventListener('fetch', e => {
  const req = e.request, u = new URL(req.url), p = u.pathname;
  // Range requests go to the network as they are, and so does the page's own saving for offline play (x-save;
  // viewer/save.js stores those itself)
  if (req.method !== 'GET' || u.origin !== self.location.origin || req.headers.has('range') || req.headers.has('x-save')) return;
  if (BUILD) {
    const url = u.origin + (p === GAME ? GAME + 'index.html' : p);
    if (HASH.has(url)) return e.respondWith(fromBuild(req, url));
  }
  const own = p.startsWith(GAME) || p.startsWith(VIEWER) && !p.startsWith(VIEWER + 'vendor/') && !/\.png$/.test(p);
  e.respondWith(own ? networkFirst(req, e) : cacheFirst(req, e));
});

// the page says it is saving (see savingUntil), or asks to forget the saved assets (選項 › 離線 › 清除), and hears
// back once they are gone
self.addEventListener('message', async e => {
  if (e.data === 'saving') { savingUntil = Date.now() + SAVING; unreachedUntil = 0; return; }
  if (e.data === 'packs') { Packs.forget(); return; }
  if (e.data === 'skip') { self.skipWaiting(); return; }  // (the page's 更新: this build takes over)
  // (選項 › 素材 › 明細: can this worker read the packs, and why not)
  if (e.data === 'diag' && e.ports[0]) {
    const b = await Packs.file('png/ui/logo.png').catch(x => x);
    e.ports[0].postMessage({ version: SW_VERSION, build: BUILD, installError, packs: !!self.Packs, logo: b instanceof Blob ? b.size : String(b), error: Packs.lastError ? Packs.lastError() : 'old packs.js', storage: typeof navigator.storage?.getDirectory });
    return;
  }  // (packs imported or cleared: the files open on them dropped)
  if (e.data !== 'clear') return;
  await caches.delete(ASSETS);
  bundles.clear();
  e.source.postMessage('cleared');
});
