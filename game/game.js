// RO 遠征: the battle sandbox's fight as a game (by request: a page of its own, to try the whole loop). A Novice made
// at level 1 trains up to level 10 (TRAIN), takes a first job and finds two recruits in its town; the party of three —
// a leader whose stat and skill points the player spends, two others on presets that grow by themselves — then
// fights a level chain (viewer/bench/chains.json's, picked at 新遊戲 and kept with the game, by request: one map a
// level, each with a hard version the player may take instead once a map is won) one map after another; past its last
// map, each map is planned for the party as it is (levels.planMap, as the sandbox's 動態計算). A map won takes
// everyone up a level and pays its loot (結算); then, in town, the leader's points, the next map and the shop — the
// supply for the map and the cards this map put on sale (by request, issue 5) — (by request, issue 57: no grade of how
// hard the map ahead is, nor the fights in workers it was worked out from). A map lost with a Leaf of Yggdrasil left
// is fought again from town (useLeaf); with none, it ends the game: it goes into the records (過往紀錄) and the save
// is gone.
// The fight is drawn by the viewer's stage.js (sprites and sounds: look.js); the rules are sim.js's.
import * as B from '../viewer/battle.js';
import * as sim from '../viewer/sim.js';
import * as A from '../viewer/arena.js';
import * as L from '../viewer/levels.js';
import * as F from '../viewer/fight.js';
import * as R from '../viewer/rng.js';
import * as LOOK from '../viewer/look.js';
import * as AS from '../viewer/assets.js';
import { TITLE_BGM, BUTTON_SOUND, PVP_BGM, FIRST_JOBS, NOVICE, TRAIN, HOME_TOWN, TOWN_ZH, TOWNS, JOB_ROOM, MVPS, MVP_FIG } from './places.js';
import { gameNeeds } from './needs.js';
import * as stage from '../viewer/stage.js';
import * as folk from './townfolk.js';
import * as E from '../viewer/effects.js';
import { buildsFor, skillBuildsFor, buildLabel, tacticOfBuild, handsOfBuild, secondJobsOf, firstJobOf, recruitPairs } from '../viewer/builds.js';
import { supported, cardTypes, cardKeys, activeCalls, descHtml } from '../viewer/cards.js';
import { cardSum } from '../viewer/cardsum.js';
import { devContext, devlog, devlogNow, devOn, watchWorker } from '../viewer/devlog.js';
import { gridDebug } from '../viewer/grid.js';
import { encodeSave, decodeSave, SAVE_EXT } from './savecode.js';
import * as FG from './forge.js';
import { worldMap, swipe, flick, speed } from './worldmap.js';
const { W } = sim;

const $ = id => document.getElementById(id);
const esc = x => String(x).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const pct = x => Math.round(x * 100) + '%';
const store = {
  get: k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  // (true when it went in; else false, why in store.err: a full or blocked localStorage, by report)
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); store.err = null; return true; } catch (e) { store.err = e; return false; } },
  del: k => { try { localStorage.removeItem(k); } catch (e) {} },
};
// What the whole origin's localStorage holds, in characters (keys and values), by whose: the live game's and each
// preview's (deploy.py's PREVIEW_STORAGE keeps a preview's under 'ro-gue-preview-NAME/' and hides the rest from
// localStorage's methods, not from its own properties: Object.keys, localStorage[k], delete — what this reads with).
// By report: a preview's test save would not go in with its own keys nearly empty, the others' filling the quota.
const PREVIEW_PREFIX = 'ro-gue-preview-', OWN_PREVIEW = (location.pathname.match(/\/preview\/([^/]+)\//) || [])[1];
function storeUse() {
  try {
    const by = {};
    let all = 0;
    for (const k of Object.keys(localStorage)) {
      const n = k.length + String(localStorage[k] ?? '').length, who = k.startsWith(PREVIEW_PREFIX) ? k.slice(PREVIEW_PREFIX.length).split('/')[0] : '';
      by[who] = (by[who] || 0) + n;
      all += n;
    }
    return { all, by };
  } catch (e) { return null; }
}
// every other preview's keys taken off, as a preview's 測試存檔 opens (by request: previews are for trying things, their
// games throwaway; the live game's never touched, this preview's kept); the characters freed. Only on a preview's page.
function clearOtherPreviews() {
  let n = 0;
  if (!OWN_PREVIEW) return n;
  try { for (const k of Object.keys(localStorage)) {
    if (!k.startsWith(PREVIEW_PREFIX) || k.startsWith(PREVIEW_PREFIX + OWN_PREVIEW + '/')) continue;
    n += k.length + String(localStorage[k] ?? '').length;
    delete localStorage[k];
  } } catch (e) {}
  return n;
}
const useText = u => !u ? '用量讀不到' : `這個網域的 localStorage 一共用了 ${u.all.toLocaleString()} 字：` +
  Object.entries(u.by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k ? `preview ${k}` : '正式版'}${k && k === OWN_PREVIEW ? '（這個）' : ''} ${n.toLocaleString()}`).join('、');
// Errors kept, not lost (by report: a tap that did nothing), seen from 選項's Debug, 錯誤紀錄 (by request: no bar over
// the game): those no one catches, a test save not made or not saved, a save not read; the latest ERRORS_MAX
const ERRORS = [], ERRORS_MAX = 50;
function logError(text) {
  ERRORS.unshift({ at: new Date(), text });
  ERRORS.length = Math.min(ERRORS.length, ERRORS_MAX);
}
// (an error's name, message and where from; Chrome's stack starting with the name and message again: that line left out)
const errText = e => {
  if (!e) return '不明的錯誤';
  const head = `${e.name || 'Error'}: ${e.message || e}`, stack = e.stack ? String(e.stack).split('\n').filter(l => l.trim() && l !== head).slice(0, 3) : [];
  return [head, ...stack].join('\n');
};
window.addEventListener('error', e => logError('錯誤：' + errText(e.error || { message: e.message, stack: `${e.filename}:${e.lineno}` })));
window.addEventListener('unhandledrejection', e => logError('錯誤：' + errText(e.reason)));
const SAVE_KEY = 'ro-game-save', HIST_KEY = 'ro-game-history', SET_KEY = 'ro-game-settings';

// No double-tap zoom (by request): iOS Safari still zooms on a quick second tap on a button the first one re-drew
// (狀態's ◀ ▶), touch-action notwithstanding, so a tap soon after the last one is taken over: its default (the zoom)
// cancelled, its click sent by hand where the finger was. A slider or a text box is left alone; a pinch still zooms.
{
  let last = 0;
  document.addEventListener('touchend', e => {
    const now = e.timeStamp, quick = now - last < 400;
    last = now;
    if (!quick || e.touches.length || e.changedTouches.length !== 1) return;
    const t = e.target.closest ? e.target : e.target.parentElement;
    if (!t || t.closest('input, textarea, select')) return;
    const p = e.changedTouches[0];
    e.preventDefault();
    t.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, view: window, clientX: p.clientX, clientY: p.clientY }));
  }, { passive: false });
}
// The games going, more than one (by request): each in a key of its own, SAVE_KEY + ':' + its id (one played a
// map rewrites only its own). The one save there was before, SAVE_KEY itself, is moved to one of them.
const saveKey = id => SAVE_KEY + ':' + id;
function saves() {
  const old = store.get(SAVE_KEY);
  if (old) { old.id ??= String(old.started || Date.now()); store.set(saveKey(old.id), old); store.del(SAVE_KEY); }
  const list = [];
  try { for (let i = 0; i < localStorage.length; i++) if (localStorage.key(i).startsWith(SAVE_KEY + ':')) list.push(store.get(localStorage.key(i))); } catch (e) {}
  return list.filter(Boolean).sort((a, b) => (b.at || b.started || 0) - (a.at || a.started || 0));  // (the last played first)
}
// G kept, when it was played with it (at)
// (not a record's party looked at, G.view: viewRecord, by request read-only)
const put = () => { if (G.view) return; G.at = Date.now(); store.set(saveKey(G.id), G); };
// where game s is, in words: the training ground, or its map's number
const whereOf = s => s.train ? TRAIN.label : `第 ${noOf(s)} 關${s.hard ? '（困難）' : ''}`;
const MAX_STEPS = 400;  // steps a frame at most (a long stall is made up over a few frames)

let db = null, INDEX = null, chain = null, STATES = { states: {}, files: {}, text: {} };
// the level chains to pick from (viewer/bench/chains.json: [{ file, label }]), and those loaded (file → chain, its
// maps at the base levels of the parties that fight them: a chain's shift added)
let chains = [];
const loaded = new Map();
// G: the game going (saved as it is: put): { id, chars (sandbox-style saved characters), zeny, bag, chain (its
// file), off (its first map's level − 1: the map at level l is its 第 l − off 關), level (the map next: its level, the
// party's base level), hard (the map next its hard version), plan (that map's, once planned: { level, hard, plan }), fight ({ seed, bag, zeny } as the map on started: a page
// loaded meanwhile fights it again the same), started (ms), maps (won so far), at (ms: last kept), base ({ stats, levels }: the leader's as the map ahead came, the least its
// points can be taken back to: allocate), supply (the 補給 bought in town: { key 'full', paid }; none: not bought),
// shop (the cards on sale in town: shopOf), depart (as the
// party set off: { zeny (its supply given back), shop }, for a Leaf of Yggdrasil: useLeaf), leaves (Leaves of
// Yggdrasil left; none kept: LEAVES), leavesUsed }
let G = null;
// (for debugging, by request, only with the dev server: devlog.js) the fight's last moments, kept in memory and sent
// with an error: its last TRAIL_N events (sim's emits, units by name), everyone's state every SNAP_MS (the last
// SNAP_N) and as the last step began; and at each fight's start (beginFight) what it was started from, sent then
const TRAIL = { on: false, events: [], snaps: [], pre: null, snapAt: -Infinity }, TRAIL_N = 400, SNAP_MS = 250, SNAP_N = 40;
const nameOf = u => u == null || typeof u !== 'object' ? u
  : u.look ? `${u.name || u.look.job}${W.rivals.includes(u) ? '·敵' : ''}` : u.def ? `${u.def.name}#${W.mobs.indexOf(u)}`
  : u.sk ? u.sk.name : u.name && typeof u.name === 'string' ? u.name : Array.isArray(u) ? (u.length <= 4 && u.every(x => typeof x !== 'object') ? u : `[${u.length}]`)
  : u.cell ? { cell: u.cell } : '{…}';
function trailEvent(type, a) {
  const e = TRAIL.events;
  TRAIL.total = (TRAIL.total || 0) + 1;
  e.push([W.t, type, ...a.map(nameOf)]);
  if (e.length > TRAIL_N) e.splice(0, e.length - TRAIL_N);
}
const unitState = u => ({ n: nameOf(u), hp: u.hp, sp: u.sp, cell: u.w?.cell, moving: u.w?.moving, path: u.w?.path?.length, dead: u.dead,
  target: nameOf(u.target), cast: u.cast && { sk: u.cast.sk.name, end: u.cast.end, at: u.cast.target?.w?.cell }, pending: u.pending?.sk?.name,
  rule: u.rule, aiWalk: u.aiWalk, canAct: u.canAct, running: u.running, body: u.look ? !!u.look.ch?.body : undefined });
const unitsNow = () => [...W.chars, ...W.rivals, ...W.mobs.filter(m => m.dead == null)].map(unitState);
function trailStep(t) {
  TRAIL.pre = { t, units: unitsNow() };
  if (t - TRAIL.snapAt < SNAP_MS) return;
  TRAIL.snapAt = t;
  TRAIL.snaps.push(TRAIL.pre);
  if (TRAIL.snaps.length > SNAP_N) TRAIL.snaps.shift();
}
// (debugging, by request: a fight that hangs the page) from build/log/config.json's traceFrom (ms of the fight's
// clock; read at each fight's start, from the dev server) to its traceTo (else 3 s on): each step's start with
// everyone's state, and each part of it (sim.debug.mark: stepChar, think, approach, chaseStep, mobs, the walk), and
// the frame's drawing, each sent before going on (devlogNow) — the last one in is where it hung
const TRACE = { from: null, to: null, n: 0, dumpAt: null };
function traceConfig() {
  TRACE.from = null;
  try {
    const x = new XMLHttpRequest();
    x.open('GET', '/build/log/config.json?' + Date.now(), false);
    x.send();
    const c = x.status === 200 ? JSON.parse(x.responseText) : {};
    if (c.traceFrom != null) Object.assign(TRACE, { from: c.traceFrom, to: c.traceTo ?? c.traceFrom + 3000, n: 0, dumpAt: c.dumpAt ?? null });
  } catch (e) {}
}
const traceOn = t => TRACE.from != null && t >= TRACE.from && t <= TRACE.to;
const traceMark = (label, u, x) => devlogNow('mark', { t: W.t, n: ++TRACE.n, label, u: nameOf(u), x });
// a unit as it is, for config.json's dumpAt (its step's start): its own fields (not its look, timing or sprite), other
// units by name, its walker's cell, path and pos, 4 deep
const isUnit = v => v && typeof v === 'object' && v.w && (v.pc || v.st) && v.look !== undefined || v?.def && v?.w;
function dumpOf(x, depth = 0, root = x) {
  if (x == null || typeof x !== 'object') return typeof x === 'function' ? '[fn]' : x;
  if (x !== root && isUnit(x)) return '@' + nameOf(x);
  if (ArrayBuffer.isView(x)) return `[${x.constructor.name} ${x.length}]`;
  if (x.isObject3D || (typeof Node === 'function' && x instanceof Node)) return '[scene]';
  if (depth > 4) return '[…]';
  if (Array.isArray(x)) return x.slice(0, 50).map(v => dumpOf(v, depth + 1, root));
  const out = {};
  for (const [k, v] of Object.entries(x)) {
    if (k === 'look' || k === 'timing' || k === 'spr' || k === 'tally') continue;
    out[k] = k === 'w' && v ? { cell: v.cell, pos: v.pos, path: v.path, moving: v.moving, rooted: v.rooted, confused: v.confused, steer: v.steer, cellMs: v.cellMs, pace: v.pace, onArrive: v.onArrive ? (v.onArrive === x.chaseOn ? 'chaseOn' : 'other') : null }
      : dumpOf(v, depth + 1, root);
  }
  return out;
}
// a beat to the dev server each BEAT_MS of the wall clock while a fight is on: the events since the last one and
// everyone now — where the page hangs the beats stop, the last one showing where; where the fight stalls they go on,
// its clock (t) standing still
const BEAT_MS = 1000;
function beats() {
  clearInterval(TRAIL.beat);
  TRAIL.sent = TRAIL.total = 0;
  TRAIL.beat = setInterval(() => {
    const r = run, n = Math.min(TRAIL.total - TRAIL.sent, TRAIL.events.length);
    TRAIL.sent = TRAIL.total;
    devlog('beat', { t: W.t, simT: r?.simT, over: r?.over, state: r?.map?.state, wave: r?.map?.wave, units: unitsNow(), events: n > 0 ? TRAIL.events.slice(-n) : [] });
    if (!r || r.over || !TRAIL.on) clearInterval(TRAIL.beat);
  }, BEAT_MS);
}
// (on an error, to the dev server: devlog.js) the game as saved and where its fight is: enough to fight it again
devContext('game', () => ({ G, t: W.t, lastStep: TRAIL.pre, snaps: TRAIL.snaps, events: TRAIL.events }));

// ---------- start ----------
// (issue 54, by request) what the start is at, under index.html's loading bar (its BOOT)
const bootStep = s => window.BOOT?.step(s);
async function boot() {
  LOOK.init({ volume: () => vol(settings.sfx), fx: () => 'glow', headgear: id => db.headgear?.[id] });
  settingsInit();
  footInit();
  offlineInit();
  await firstControl();
  bootStep('讀取職業、技能和道具資料');
  const floors = fetch('../viewer/floors.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  const text = AS.loadText();
  [db, INDEX, chains, STATES] = await Promise.all([
    AS.loadTable('../viewer/jobs.json', 'jobs', text),  // (the client's names put in: viewer/assets.js)
    fetch('../viewer/index.json', { cache: 'no-cache' }).then(r => AS.jsonOf(r)),
    fetch('../viewer/bench/chains.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : []).catch(() => []),
    AS.loadTable('../viewer/states.json', 'states', text).catch(() => ({ states: {}, files: {}, text: {} })),  // (the status icons: stateIcons)
  ]);
  if (!chains.length) chains = [{ file: 'chain.json', label: '' }];
  bootStep('讀取關卡');
  await useChain(chains[0].file);
  LOOK.setIndex(INDEX);
  // (the fight's log hears the same events, issue 45: footEvent; only listening, the fight the same)
  sim.setElemRnd(Math.random);  // (a sage's Elemental Change drawn at random: by request, issue 75)
  sim.init({ db, motion: stage.motion, emit: (type, ...a) => { if (TRAIL.on) trailEvent(type, a); if (run) footEvent(type, a); return stage.emit(type, ...a); } });
  bootStep('讀取地圖');
  FLOORS = await floors;
  L.init({ db, floors: FLOORS });
  FG.init({ db });
  stage.init({
    // (a replay's seek fast-forwards silently: quiet)
    api: { ...LOOK, playSound: loud(LOOK.playSound), playHit: loud(w => LOOK.playHit('human', w)), playMobHit: loud(() => LOOK.playHit('monster')), dataDir: INDEX.wav.replace(/\/wav$/, '') },
    db, canvas: $('stage'), overlay: $('fx'), onClick: clickField,
  });
  folk.init({ db, index: INDEX, dataDir: INDEX.wav.replace(/\/wav$/, '') });
  A.setFollow(true);
  underBars();
  // (the login screen's button sound, by request: on the title's buttons and those of the windows over it, a game
  // picked in 繼續遊戲 too, as the client's picking a character. Capturing: a button's own click may draw it away)
  LOOK.preloadSound(BUTTON_SOUND);
  const loginBtn = ['s-title', ...OVER_TITLE].map(s => `#${s} .rb`).concat('#saves .save').join(', ');
  document.addEventListener('click', e => { if (e.target.closest?.(loginBtn)) LOOK.playTapSound(BUTTON_SOUND); }, true);
  $('t-new').onclick = () => newGame();
  $('t-cont').onclick = () => carryOn();
  $('t-hist').onclick = () => showHistory();
  if (PREVIEW.length) {
    const b = document.createElement('button');
    b.className = 'rb'; b.id = 't-test'; b.textContent = '測試存檔'; b.onclick = testSaves;
    $('t-cont').after(b);
  }
  requestAnimationFrame(loop);
  window.BOOT?.done();
  loadingScreen(false);
  title();
  swUpdates();
  // (offline copies only from a server that has the assets: not with packs, not on a host without them, GitHub Pages)
  // (with packs, the worker that hands their files out checked, and put right: swHeal)
  assetCheck().then(() => ASSETS.packs.length ? swHeal() : ASSETS.server && saveOffline()).catch(err => console.warn('offline', err));
}

// ---------- the level chain ----------
// chain file (its maps at the levels of the parties that fight them: its shift, a chain made for lower levels, added;
// raw: not, for a game from before chains were picked, begun at level 1 on chain.json as it was then)
async function useChain(file, raw = false) { return chain = await loadChain(file, raw); }
// (chain file, loaded once, without taking it: saveOffline goes over all of them)
async function loadChain(file, raw = false) {
  const key = file + (raw ? '#raw' : '');
  if (!loaded.has(key)) {
    const ch = await fetch('../viewer/bench/' + file, { cache: 'no-cache' }).then(r => r.ok ? r.json() : { maps: [] }).catch(() => ({ maps: [] }));
    const sh = raw ? 0 : ch.shift || 0;
    for (const m of ch.maps) { m.level += sh; if (m.hard) m.hard.level += sh; }
    loaded.set(key, ch);
  }
  return loaded.get(key);
}
// a chain's short name (chains.json's name, else its file's) and where a party begins it: its first map's level as
// the base level, its start's job level (a chain from level 1 without one: 1)
const chainName = file => { const x = chains.find(c => c.file === file); return x?.name || String(file || 'chain.json').replace(/\.json$/, ''); };
const chainStart = ch => ({ blv: ch.maps.length ? Math.min(...ch.maps.map(m => m.level)) : 1, jlv: ch.start?.jlv || 1 });
// game s's number of the map at level l (s.off: its chain's first map is 第 1 關)
const noOf = (s, l = s.level) => l - (s.off || 0);
// the chain's map at level l, its hard version if hard (and there is one)
const chainMap = (l, hard) => { const m = chain.maps.find(x => x.level === l); return m && hard && m.hard ? m.hard : m; };

// screen id on (null: none, the fight's HUD instead); 新遊戲, 繼續遊戲's list and 過往紀錄 over the title's
// background, its menu put away (by request, not the field of the game left)
const OVER_TITLE = ['s-create', 's-saves', 's-hist'];
// (hud: the fight's bar at the top left kept, the map fought's, as a fight's result is up: by request, issue 5 — not
// the town's at once)
function show(id, hud = false) {
  if (id !== 's-result') res = null;  // (the result layer gone: resultLayer)
  $('s-result').classList.remove('field');
  for (const s of document.querySelectorAll('.screen:not(.layer)')) s.hidden = s.id !== id && !(s.id === 's-title' && OVER_TITLE.includes(id));
  $('s-title').classList.toggle('back', id !== 's-title');
  $('hud').hidden = id !== null && !hud;
  if ($('townhud')) $('townhud').hidden = id !== 's-prep' || hud;  // (filled by townHud as the town is drawn; the fight's kept: none yet)
  if (id !== 's-prep') { A.setView(0, 0); A.setFocus(null); }
}

// ---------- the party ----------
// what is kept of a character (as the sandbox's savedOf)
const savedOf = c => ({ name: c.name, sex: c.look.sex, job: c.look.job, weapon: c.look.weapon, hair: c.look.hair, hdye: c.look.hdye, blv: c.blv, jlv: c.jlv, bexp: c.bexp, jexp: c.jexp,
  ...c.firstJlv ? { firstJlv: c.firstJlv } : {}, ...c.second ? { second: c.second, changeAt: c.changeAt } : {},
  stats: { ...c.stats }, build: c.build, skillBuild: c.skillBuild, levels: { ...c.levels }, auto: true, tactic: c.tactic, ...c.arm ? { arm: c.arm } : {}, ...c.armL ? { armL: c.armL } : {},
  ...c.armEle ? { armEle: c.armEle } : {}, ...c.armLEle ? { armLEle: c.armLEle } : {},
  ...c.look.shield ? { shield: c.look.shield } : {}, ...c.body ? { body: c.body } : {}, ...c.hands ? { hands: { ...c.hands } } : {},
  ...c.look.hats && Object.values(c.look.hats).some(Boolean) ? { hats: { ...c.look.hats } } : {}, ...c.ownHats?.length ? { ownHats: [...c.ownHats] } : {},
  ...c.cards?.length ? { cards: [...c.cards] } : {}, ...c.cardNew != null ? { cardNew: c.cardNew } : {},
  // (its homunculus, the one it called the first time, and how it was left: out, at rest or down; as the sandbox's)
  ...c.homun ? { homun: c.homun.id, homunState: c.homun.state, ...c.homun.intimacy != null && { homunInt: c.homun.intimacy }, ...c.homun.lv != null && { homunLv: c.homun.lv, homunExp: c.homun.exp || 0 },
    ...c.homun.evolved && { homunEvo: true, homunEvoLv: c.homun.evoLv } } : {} });
// a character as a fight takes it (the sandbox's buildOf: no EXP, its look's weapon held)
const buildOf = c => { const { bexp, jexp, hair, hdye, ...v } = savedOf(c); return { ...v, held: c.look.held || '' }; };
const jobLabel = job => (db.jobs[job] || {}).label || job;
// a job's name for a character of sex `sex` (a bard's or a dancer's, of the node of two)
const jobName = (job, sex) => { const j = db.jobs[job]; return j?.female ? j.label.split('／')[sex === '여' ? 1 : 0] || j.label : jobLabel(job); };
const partyText = chars => chars.map(c => {
  const job = jobLabel(c.job || c.look.job);
  return `${c.name && c.name !== job ? `${c.name}（${job}）` : job} Lv ${c.blv}`;
}).join('、');
const partyLv = () => Math.round(W.chars.reduce((n, c) => n + c.blv, 0) / (W.chars.length || 1));
// the characters of G, on the field with their sprites loading (the fight puts them anew: freshFight)
function bringParty() {
  for (const c of [...W.chars]) { sim.removeChar(c); stage.drop(c); }
  W.chars = G.chars.map(saved => { const c = sim.newChar(saved); c.name = saved.name || jobLabel(c.look.job); sim.calc(c); return c; });
  for (const c of W.chars) {
    LOOK.loadLook(c.look, () => {});
    sim.enter(c);
    stage.show(c);
  }
}
const ready = () => W.chars.every(c => stage.motion.ready(c));
const waitReady = async () => { for (let i = 0; i < 200 && !ready(); i++) await new Promise(r => setTimeout(r, 50)); };
function keep() {
  if (!G) return;
  G.chars = W.chars.map((c, i) => ({ ...savedOf(c), hair: c.look.hair ?? G.chars[i]?.hair, hdye: c.look.hdye ?? G.chars[i]?.hdye }));
  put();
}

// ---------- the skin ----------
// RO's windows (index.html .win): a title bar, a body, a bottom bar with the buttons (foot: its html, null for none)
const win = (title, body, foot = null, cls = '', x = false, attrs = '') => `<div class="win ${cls}" ${attrs}><div class="tb">${title}${x ? '<button class="x" aria-label="關閉"></button>' : ''}</div>` +
  `<div class="wb">${body}</div>${foot != null ? `<div class="bb">${foot}</div>` : ''}</div>`;
const rb = (label, attrs = '', on = false) => `<button class="rb${on ? ' on' : ''}" ${attrs}>${label}</button>`;
// ---------- title ----------
// The login screen's background (bgi_temp) and music, a small window with the menu
function title() {
  stopFight();
  unload();
  const list = saves(), s = list[0];
  $('t-party').textContent = list.length > 1 ? `${list.length} 個進行中的遊戲` : s ? `${chainName(s.chain)}・${whereOf(s)}・${partyText(s.chars)}・${s.zeny.toLocaleString()} z・天地樹之葉 ${leavesOf(s)} 片` : '沒有進行中的遊戲';
  show('s-title');
  playBgm(bgmName === TITLE_BGM ? undefined : TITLE_BGM);  // (back from 過往紀錄: it goes on)
  swPending?.();  // (a new build found while in a game: taken now, back at the title)
}
// the game left (by request: nothing of it kept once at the title): the map ahead's work stopped, the party, the
// monsters, the townsfolk and the field gone
function unload() {
  endRecruit();
  prepId++; prepChanged = null; setTab = null; pool.stop();
  folk.stop();
  for (const c of [...W.chars]) { sim.removeChar(c); stage.drop(c); }
  sim.resetWorld([]);
  stage.restart([]);
  sim.setFloor(null);
  A.showFloor(null);
  G = null;
}
// 繼續遊戲: a list of the games going to pick from (the last played first), each one to be thrown away or taken out
// to a file too, and one to be taken in from a file under it; the list even of one game or none (for 匯出 and 匯入,
// issue 36: by request not on the title's menu)
function carryOn() { pickSave(saves()); }

// ---------- a preview's test saves ----------
// (by request: a branch's preview, scripts/deploy.py --preview NAME, has the games preview/NAME.json describes, to try
// its change at once: window.PREVIEW_SAVES, in no other build.) The title's 測試存檔 lists them; one picked is made
// anew (any played before thrown away: its own id, test-<i>) and played from the town of its map.
// A save: { name, note, map (第 N 關, 1 by default), hard, chain (a file, plan8's by default), zeny, bag { item: n },
// cards [the party's not on anyone], party [{ job (劍士 or 검사), jlv, firstJlv (a second job's first job's, 50),
// sex, build, skillBuild (its job's first recruit pair by default), stats {}, levels {}, cards [on it], homun (its
// homunculus: 'out', 'rest' or 'dead') }],
// recruits (true: recruits waiting in town, as after a BOSS map, by request), leaves (Leaves of Yggdrasil left, LEAVES
// by default), shop ([card ids] on sale in town as after a map won; true: drawn at random; 'boss': as a BOSS map's,
// an MVP card among them), forged [{ item, ele, n (how many, 1) }] the party's forged weapons (game/forge.js), ores { item: n } }
const PREVIEW = (() => { try { return Array.isArray(window.PREVIEW_SAVES?.saves) ? window.PREVIEW_SAVES.saves : []; } catch (e) { return []; } })();
// a job by its name in the game (劍士) or its key (검사)
const jobKey = j => db.jobs[j] ? j : Object.keys(db.jobs).find(k => jobLabel(k) === j) || j;
// character p of a test save at base level blv, as a recruit would be (recruitChar), what p says put over it
function previewChar(p, blv) {
  const job = jobKey(p.job), first = FIRST_JOBS.includes(job) || job === NOVICE ? null : firstJobOf(job);
  if (!db.jobs[job]) throw new Error(`測試存檔：沒有這個職業「${p.job}」`);
  const sex = p.sex === '女' || p.sex === '여' ? '여' : p.sex === '男' || p.sex === '남' ? '남' : anyOf(['남', '여']);
  const of = id => !first || [...buildsFor(job), ...skillBuildsFor(job)].some(b => b.id === id);
  const [b0 = null, k0 = null] = recruitPairs(first || job).find(([b, k]) => of(b) && of(k)) || [];
  const build = p.build ?? b0, skillBuild = p.skillBuild ?? k0, h = anyOf(LOOK.heads(sex));
  const jlv = p.jlv || (first ? 1 : Math.min(blv, 50));
  const c = sim.newChar({ job, sex, hair: h.id, hdye: null, blv, jlv, bexp: 0, jexp: 0,
    ...first ? { firstJlv: p.firstJlv || 50 } : { changeAt: 50 },
    weapon: LOOK.defaultWeapon(job, sex) || '', tactic: tacticOfBuild(skillBuild, build), build, skillBuild });
  c.hands = handsOfBuild(build, sex);
  sim.refitStats(c); sim.refitSkills(c);
  if (p.stats) Object.assign(c.stats, p.stats);
  // (one Elemental Change named: that one, not the one drawn; sim.elemChangeOf)
  if (p.levels && sim.ELEM_CHANGES.some(n => p.levels[n] > 0)) for (const n of sim.ELEM_CHANGES) c.levels[n] = 0;
  if (p.levels) Object.assign(c.levels, p.levels);
  autoGear(c);
  if (p.cards) c.cards = p.cards.map(Number);
  sim.calc(c);
  // (a homunculus, 'out', 'rest' or 'dead': one of the eight at random, its level as homunRegrow has it)
  if (p.homun && db.homuns?.length) { c.homun = { id: anyOf(db.homuns).id, state: p.homun, intimacy: HOMUN_BOND.start }; homunRegrow(c); }
  c.name = p.name || jobLabel(job);
  return { ...savedOf(c), hair: c.look.hair, hdye: c.look.hdye };
}
// a game (or a kept party: snapOf) from before issue 77, cards in the party's stack (G.cards): on its leader (by
// request: there is no stack any more) → whether it had any
function cardsToLeader(s) {
  const had = !!s?.cards?.length && !!s.chars?.length;
  if (had) { const c = s.chars[0]; c.cards = [...c.cards || [], ...s.cards.map(Number)]; c.cardNew = c.cards[c.cards.length - 1]; }
  if (s) delete s.cards;
  return had;
}
// test save i, as a game (G's shape: newGame's), at the town of its map
async function previewGame(i) {
  const s = PREVIEW[i], file = s.chain || (chains.find(x => x.file === 'plan8.json') || chains[0]).file;
  await useChain(file);
  const at = chainStart(chain), map = s.map || 1, level = at.blv - 1 + map;
  const forged = (s.forged || []).flatMap(f => Array(f.n || 1).fill(f)).map((f, k) => ({ uid: 'f' + (k + 1), item: f.item, ele: f.ele, smith: '測試', refine: 0 }));
  return { id: 'test-' + i, test: s.name, chars: s.party.map(p => previewChar(p, level)), zeny: s.zeny ?? 10000, bag: { ...s.bag },
    cards: (s.cards || []).map(Number), chain: file, off: at.blv - 1, level, hard: !!s.hard, plan: null, fight: null,
    forged, forgeN: forged.length, ores: { ...s.ores },
    started: Date.now(), maps: map - 1, train: null, recruits: s.recruits ? true : null, leaves: s.leaves ?? LEAVES,
    ...s.shop && (() => { const src = { boss: s.shop === 'boss', hard: false, mobs: [] };
      return { shop: { ids: Array.isArray(s.shop) ? s.shop.map(Number) : rollCards(src), src, rerolls: 0, seen: false } }; })() };
}
if (PREVIEW.length) window.PREVIEW_MAKE = previewGame;  // (scripts/check.mjs makes each, PREVIEW=NAME)
function testSaves() {
  clearOtherPreviews();
  $('saves').innerHTML = win('測試存檔', PREVIEW.map((s, i) => `<div class="save" data-i="${i}">` +
    `<div class="where">${esc(s.name || `測試 ${i + 1}`)}・第 ${s.map || 1} 關${s.hard ? '（困難）' : ''}</div>` +
    (s.note ? `<div class="muted">${esc(s.note)}</div>` : '') +
    `<div class="who">${s.party.map(p => `<span><small>${esc(jobLabel(jobKey(p.job)))}${p.jlv ? ` Job ${p.jlv}` : ''}</small></span>`).join('')}</div></div>`).join(''),
    `<span class="muted">每次點都重新建立</span><span class="grow"></span>` + rb('回標題', 'id="v-back"'), 'dlg savedlg', true);
  for (const el of $('saves').querySelectorAll('.save')) el.onclick = async () => {
    // (by report: a test save that went back to the title, saying nothing: why, kept — logError)
    let g;
    try { g = await previewGame(+el.dataset.i); } catch (e) { return logError('測試存檔建立失敗：' + errText(e)); }
    if (!store.set(saveKey(g.id), g)) {
      return logError(`測試存檔存不進去（localStorage）：${errText(store.err)}\n${useText(storeUse())}（正式版和每個 preview 共用一份空間）`);
    }
    if (!store.get(saveKey(g.id))) return logError('測試存檔存了但讀不回來（localStorage）');
    play(g);
  };
  $('v-back').onclick = title;
  $('saves').querySelector('.x').onclick = title;
  show('s-saves');
}
function pickSave(list) {
  const day = ms => new Date(ms).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' });
  // (by request, for a phone: a card a game, in three lines: when it was last played, the level and zeny, the
  // party's heads with each one's job and level small under it)
  // (the level and zeny over the heads, by request; a head's canvas 80 px for 40 CSS px: drawPortrait takes half its
  // width in sprite px across, so the whole face, not the top of the hair)
  $('saves').innerHTML = win('繼續遊戲', list.map((s, i) => `<div class="save" data-i="${i}">` +
    `<div class="when"><span>${day(s.at || s.started)}</span><span>${rb('匯出', `data-exp="${i}"`)}${rb('刪除', `data-del="${i}"`)}</span></div>` +
    `<div class="where">${esc(chainName(s.chain))}・${whereOf(s)}・${s.zeny.toLocaleString()} z・葉 ${leavesOf(s)} 片</div>` +
    `<div class="who">${s.chars.map(c => `<span><canvas width="80" height="80"></canvas><small>${esc(jobLabel(c.job))} Lv ${c.blv}</small></span>`).join('')}</div></div>`).join('') +
    (list.length ? '' : '<div class="muted">沒有進行中的遊戲</div>'),
    rb('匯入', 'id="v-import"') + rb('回標題', 'id="v-back"'), 'dlg savedlg', true);
  // the heads, as their sprites come in (a look a slot of its own: LOOK.loadSprite keeps the last asked of a slot)
  list.forEach((s, i) => s.chars.forEach((c, j) => {
    const look = { sex: c.sex, job: c.job, weapon: '', hair: c.hair ?? null, hdye: c.hdye ?? null, hats: c.hats || null, id: `save${i}-${j}` };
    const cv = $('saves').querySelectorAll('.save')[i].querySelectorAll('canvas')[j];
    LOOK.loadLook(look, () => LOOK.drawPortrait(cv, look.ch || {}), { portrait: true });
  }));
  for (const el of $('saves').querySelectorAll('.save')) el.onclick = () => play(list[+el.dataset.i]);
  for (const b of $('saves').querySelectorAll('[data-del]')) b.onclick = e => {
    e.stopPropagation();
    const s = list[+b.dataset.del];
    if (!confirm(`刪除這個存檔（${whereOf(s)}・${partyText(s.chars)}）？不會留下紀錄。`)) return;
    store.del(saveKey(s.id));
    pickSave(saves());
  };
  for (const b of $('saves').querySelectorAll('[data-exp]')) b.onclick = e => { e.stopPropagation(); exportSave(list[+b.dataset.exp]); };
  $('v-import').onclick = importSaves;
  $('v-back').onclick = title;
  $('saves').querySelector('.x').onclick = title;
  show('s-saves');
}
// 匯入匯出存檔 (issue 36): a game going, out to a file of its own (繼續遊戲's 匯出) to take to another browser or
// device, and in again from one (its 匯入). The file is savecode.js's: not to be read or changed by hand (by request);
// a game already here under the same id is overwritten only when asked.
async function exportSave(s) {
  const g = store.get(saveKey(s.id));
  if (!g) return;
  const d = new Date(g.at || g.started || Date.now()), two = n => String(n).padStart(2, '0');
  const name = `ro-save-${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${SAVE_EXT}`;
  const url = URL.createObjectURL(new Blob([await encodeSave(g)], { type: 'application/octet-stream' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
// The browser's file picker; take(files) once some are picked. Its input is kept in the page till the next one: held by
// nothing, Safari can collect it, its onchange with it, while the picker is open, and what was picked goes nowhere
// (by report: a pack had to be picked twice, nothing happening the first time).
// The page's own reloads (a new build, the worker put right) wait till they are taken in, or none was picked
// (notPicking): one in the middle cut the picking or the import off, nothing said.
let picking = null;  // { over: Promise, end } while picking
const notPicking = async () => { while (picking) await picking.over; };
function pickFiles(take, accept = '') {
  document.getElementById('file-pick')?.remove();
  const input = Object.assign(document.createElement('input'), { type: 'file', id: 'file-pick', multiple: true, accept, hidden: true });
  const last = picking, me = picking = {};
  me.over = new Promise(ok => { me.end = () => { if (picking === me) picking = null; ok(); }; });
  last?.end();  // (one whose cancel an older browser did not tell)
  input.onchange = async () => { try { if (input.files.length) await take([...input.files]); } finally { me.end(); } };
  input.oncancel = me.end;
  document.body.append(input);
  input.click();
}
// (no `accept`: iOS greys out a file of a type it does not know)
function importSaves() {
  pickFiles(async files => {
    let n = 0, bad = 0;
    for (const f of files) {
      const g = await decodeSave(await f.text().catch(() => ''));
      if (!g || !Array.isArray(g.chars) || !g.chars.length || !g.chain) { bad++; continue; }
      g.id = String(g.id ?? g.started ?? Date.now());
      if (store.get(saveKey(g.id)) && !confirm(`已經有這個存檔（${whereOf(g)}・${partyText(g.chars)}），用匯入的覆蓋？`)) continue;
      store.set(saveKey(g.id), g);
      if (!store.get(saveKey(g.id))) { alert('存不下：瀏覽器的空間滿了'); break; }
      n++;
    }
    if (bad) alert(`${bad} 個檔不是存檔，或是被改過、壞了`);
    if (n) pickSave(saves());
  });
}
async function play(s) {
  G = s && store.get(saveKey(s.id));
  if (!G && s) logError(`存檔讀不到（localStorage，${s.id}），回到標題${store.err ? '：' + errText(store.err) : ''}`);  // (by report)
  if (!G) return title();
  loadingScreen(true);  // (black with its bar until the town, or the fight, is there: by request)
  await useChain(G.chain || 'chain.json', !G.chain);  // (a game from before chains were picked: chain.json's, unshifted)
  if (cardsToLeader(G)) put();
  bringParty();
  // (the start, left halfway: the job menu again, or the recruits coming again in the job's town)
  if (G.train?.step === 'job') { await waitReady(); await trainField(); loadingScreen(false); return jobMenu(); }
  if (G.train?.step === 'join') return arriveHome();
  if (G.fight || G.train) return startFight();  // (a map left halfway: fought again from its start, the same)
  G.base ??= leaderBase();
  if (G.recruits === true) { G.recruits = makeRecruits(); recCame = false; recGone = []; put(); }  // (a test save's `recruits`: made here, with the party in)
  // (a save from before issue 5, the cards offered after the last map and none taken yet: on sale in town instead)
  if (G.draw) { G.shop = { ids: G.draw.ids || [], src: { hard: !!G.draw.hard, mobs: [] }, rerolls: 0, seen: false }; delete G.draw; put(); }
  prep('load');
}

// ---------- 新遊戲: making the Novice ----------
// One window in the client's style (by request, not its select and make windows): the one character (by request,
// a Novice at level 1: the rest of the party is recruited once it has a job, TRAIN), its figure at the top, under it
// its sex, hairstyle and hair colour, and its stats on the hexagon with a triangle at each corner (as the client's),
// each value by it: spent here by hand (from every stat at 5, by request: the 48 points level 1 has; a triangle
// raises its stat and lowers the opposite one, as the client's), as the levels come later, its skills too.
// The level chain is picked at its foot (by request; the game goes through that one, from its first map's level:
// chainStart, plan8's at base 10, job 1, the level the training ground takes it to).
const HEX_ORDER = ['str', 'vit', 'luk', 'int', 'dex', 'agi'];  // (clockwise from the top, as the client's)
const HEX_C = [105, 105], HEX_R = 62;
const hexAt = (i, r) => [HEX_C[0] + Math.sin(i * Math.PI / 3) * r, HEX_C[1] - Math.cos(i * Math.PI / 3) * r];
async function newGame() {
  stopFight();
  let file = (chains.find(x => x.file === 'plan8.json') || chains[0]).file;  // (plan8 first: by request)
  await useChain(file);
  // (its sex and hairstyle at random, by request, the hair its own colour)
  const c = sim.newChar({ job: NOVICE, sex: Math.random() < 0.5 ? '남' : '여', blv: 1, jlv: 1, weapon: '단검', tactic: 'job', build: null, skillBuild: null });
  autoGear(c);
  for (const s of B.STATS) c.stats[s] = 5;
  unlearn(c);
  sim.calc(c);
  c.name = jobLabel(NOVICE);
  // (a hairstyle of its sex at random, by request: at first and as its sex is picked)
  const anyHair = () => { const heads = LOOK.heads(c.look.sex); c.look.hair = heads[Math.floor(Math.random() * heads.length)].id; c.look.hdye = null; };
  anyHair();
  const pts = () => B.pointsTotal(db, sim.jobFor(c), c.blv) - B.pointsSpent(c.stats);
  // (the figure again as its sprites come in, without drawing the rest anew)
  function figures() {
    if ($('s-create').hidden) return;
    drawFigure($('create').querySelector('.slot canvas'), c, 18);  // (shoes hang well below the feet's point)
  }
  LOOK.loadLook(c.look, figures);
  function draw() {
    const left = pts();
    const scale = Math.max(9, ...B.STATS.map(s => c.stats[s]));
    const poly = f => HEX_ORDER.map((s, i) => hexAt(i, f(s)).map(v => v.toFixed(1)).join(',')).join(' ');
    const hex = `<svg width="210" height="212" viewBox="0 0 210 212"><polygon class="grid" points="${poly(() => HEX_R)}"/>` +
      [0, 1, 2].map(i => { const [a, b] = [hexAt(i, HEX_R), hexAt(i + 3, HEX_R)]; return `<line class="grid" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`; }).join('') +
      // (a stat at 1 still reaches 15% of the way out, by request; the highest of them, or 9, all of it)
      `<polygon class="shape" points="${poly(s => HEX_R * (0.15 + 0.85 * (c.stats[s] - 1) / (scale - 1)))}"/>` +
      HEX_ORDER.map((s, i) => { const [x, y] = hexAt(i, HEX_R - 13); return `<text class="val" x="${x.toFixed(1)}" y="${(y + 5).toFixed(1)}" text-anchor="middle">${c.stats[s]}</text>`; }).join('') + `</svg>` +
      HEX_ORDER.map((s, i) => { const [x, y] = hexAt(i, HEX_R + 25);
        return `<button class="tri" data-tri="${s}" style="left:${(x - 19).toFixed(0)}px;top:${(y - 17).toFixed(0)}px;--a:${i * 60}deg"` +
          ` title="${s.toUpperCase()} ${c.stats[s]}（點一下：加一點，對面那項減一點）"><span>${s.toUpperCase()}</span></button>`; }).join('');
    const head = LOOK.heads(c.look.sex).findIndex(h => h.id === c.look.hair) + 1;
    const looks = `<div class="looks">` +
      `<div class="row"><span class="k">性別</span>${rb('男', 'data-sex="남"', c.look.sex === '남')}${rb('女', 'data-sex="여"', c.look.sex === '여')}</div>` +
      `<div class="row"><span class="k">髮型</span><button class="arw l" data-hair="-1" aria-label="上一個髮型"></button><span class="val">${head}</span><button class="arw r" data-hair="1" aria-label="下一個髮型"></button>` +
      `<span class="k" style="margin-left:14px">髮色</span><button class="arw l" data-hdye="-1" aria-label="上一個髮色"></button><span class="val">${c.look.hdye == null ? '原色' : c.look.hdye}</span><button class="arw r" data-hdye="1" aria-label="下一個髮色"></button></div>` +
      `</div>`;
    $('create').innerHTML = win('建立角色',
      `<div class="slots one"><div class="slot on"><canvas width="110" height="118"></canvas><div class="nm">${esc(c.name)}　Lv 1</div></div></div>` +
      `<div class="editor">${looks}<div><div class="hexbox">${hex}</div>` +
      `<div class="hexnote">剩餘點數 <b>${left}</b></div></div></div>`,
      `<label class="chainpick">關卡鏈<select class="rs" id="c-chain">${chains.map(x => `<option value="${esc(x.file)}"${x.file === file ? ' selected' : ''} title="${esc(x.label || '')}">${esc(chainName(x.file))}</option>`).join('')}</select></label>` +
      `<span class="grow"></span>${rb('回標題', 'id="c-back"')}${rb('出發', 'id="c-go"')}`, 'create');
    figures();
    // its stats, on the hexagon alone (by request), as the client's make window has it: a triangle raises its stat
    // and lowers the opposite one (STR–INT, VIT–DEX, LUK–AGI) when that is above 1, else spends a point left
    const raise = s => {
      const jj = sim.jobFor(c), o = HEX_ORDER[(HEX_ORDER.indexOf(s) + 3) % 6];
      if (c.stats[s] >= jj.maxStat) return;
      const was = c.stats[o];
      if (was > 1) c.stats[o]--;
      if (B.statCost(c.stats[s]) > pts()) { c.stats[o] = was; return; }
      c.stats[s]++;
      sim.calc(c);
      draw();
    };
    for (const b of $('create').querySelectorAll('[data-tri]')) b.onclick = () => raise(b.dataset.tri);
    for (const b of $('create').querySelectorAll('[data-sex]')) b.onclick = () => {
      c.look.sex = b.dataset.sex; c.look.ch = null; anyHair(); LOOK.loadLook(c.look, figures); draw();
    };
    // hairstyle and hair colour, through the sex's (a colour the new hairstyle has stays)
    const step = (list, i, d) => list[((i + d) % list.length + list.length) % list.length];
    for (const b of $('create').querySelectorAll('[data-hair], [data-hdye]')) b.onclick = () => {
      const look = c.look, list = LOOK.heads(look.sex), h = list.find(x => x.id === look.hair) || list[0];
      if (b.dataset.hair) {
        const nh = step(list, list.indexOf(h), +b.dataset.hair);
        look.hair = nh.id;
        if (!nh.dyes.includes(look.hdye)) look.hdye = null;
      } else {
        const colours = [null, ...h.dyes];
        look.hdye = step(colours, colours.indexOf(look.hdye), +b.dataset.hdye);
      }
      LOOK.loadLook(look, figures);
      draw();
    };
    $('c-chain').onchange = async e => { file = e.target.value; await useChain(file); };
    $('c-back').onclick = title;
    // (出發: straight to the training ground, TRAIN)
    $('c-go').onclick = () => {
      const at = chainStart(chain);
      G = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), chars: [{ ...savedOf(c), hair: c.look.hair, hdye: c.look.hdye }], zeny: 0, bag: {},
            chain: file, off: at.blv - 1, level: at.blv, hard: false, plan: null, fight: null, started: Date.now(), maps: 0, train: { step: 'fight' }, leaves: LEAVES };
      bringParty();
      G.base = leaderBase();
      put();
      startFight();
    };
  }
  show('s-create');
  draw();
}
// character c's hair as its job's figure in the job art has it (LOOK.jobHair), else the first hairstyle
function ownHair(c) {
  const [id, dye] = LOOK.jobHair(c.look.job, c.look.sex) || [], list = LOOK.heads(c.look.sex);
  const h = list.find(x => x.id === id) || list[0];
  c.look.hair = h.id;
  c.look.hdye = dye != null && h.dyes.includes(dye) ? dye : null;
}
// every skill of character c's job at level 0 (a skill missing from c.levels is taken as learned to the top:
// sim.fitSkills), but quest skills, learned for nothing
function unlearn(c) {
  for (const sk of sim.jobSkills(c)) if (!sim.questSkill(sk.name)) c.levels[sk.name] = 0;
}
// a character standing, on canvas cv, its feet `foot` px above the bottom (its sprites as they come in)
function drawFigure(cv, c, foot = 8) {
  if (!cv) return;
  const g = cv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, cv.width, cv.height);
  if (!c.look.ch || !c.look.ch.body) return;
  g.setTransform(1, 0, 0, 1, cv.width / 2, cv.height - foot);
  g.imageSmoothingEnabled = false;
  LOOK.drawHuman(g, 0, 0, c.look.ch);
}

// ---------- the map ahead ----------
const chainLast = () => Math.max(0, ...chain.maps.map(m => m.level));
// G.plan, when it is the map next's (its level, and its version: G.hard) and, for one of the chain's, still the
// chain's (by request: a map planned again since — plan8's 75 hard, its Iceicle a trap now — taken up by a game
// that had kept the old one, even halfway through it)
const wavesKey = p => JSON.stringify(p.waves.map(w => w.map(d => d.id)));
const planned = () => {
  if (!G.plan || G.plan.level !== G.level || !!G.plan.hard !== !!G.hard) return false;
  const m = chainMap(G.level, G.hard);
  return !m || wavesKey(G.plan.plan) === wavesKey(L.chainPlan(m));
};
// the plan of the map at G.level: the chain's (its hard version with G.hard), or past it one planned for the party
// (kept in G: a page loaded again finds the same map)
// (by request, issue 5: a chain's map pays L.incomeOf — the same every map, its hard version more — its drops fitted
// to it here, L.dropFor, till the bench works the chain out again with it; the chain's own income and drop are the
// old curve's)
const paid = p => { if (!p?.chain) return p; const income = L.incomeOf(p.chain, 0, p.hard); return { ...p, income, drop: L.dropFor(p.waves, income) }; };
async function planNext() {
  if (planned()) return paid(G.plan.plan);
  const m = chainMap(G.level, G.hard);
  let plan;
  if (m) plan = paid(L.chainPlan(m));
  else {
    W.chars.forEach(c => sim.calc(c));
    // (what it is trying, on the screen meanwhile: it takes tens of seconds)
    const note = text => { const el = $('prep').querySelector('.loading'); if (el) el.textContent = text; };
    let theme = null;
    plan = await L.planMap(W.chars, G.level - 1, { rnd: Math.random, parallel: pool.size(),
      trying: t => { theme = t; note(`依隊伍現在的樣子規劃地圖中…（試 ${t.label} Lv ${t.level}）`); },
      tried: (N, k) => note(`依隊伍現在的樣子規劃地圖中…（${theme ? theme.label + '，' : ''}${N} 隻）`) },
      (p, seed) => pool.fight(p, seed, partyMsg()));
    if (!plan) throw new Error('找不到適合的地圖');
  }
  G.plan = { level: G.level, hard: !!G.hard, plan };
  put();
  return plan;
}
// what the workers fight with: the party as built, with what its sprites say of its swing (stage.timingOf)
const partyMsg = () => ({ presets: [], aggro: false, bag: structuredClone(G.bag), zeny: G.zeny,
  chars: W.chars.map(c => ({ ...buildOf(c), timing: stage.timingOf(c) })) });

let prepId = 0, prepTab = null, prepChanged = null, setTab = null;
// 地圖's world map (worldmap.js) as it is drawn now
let world = null;
// The town's bar at the top left (by request, issue 5: as the fight's, hud — the town the party is in, its minimap and
// name (by request: not the map ahead's), and under them the supply bought, as the bag it will be for the party now,
// and the money); townPlan: the map ahead's plan, once planned (the supply's measure: till then, or for an MVP picked
// on the carousel, measured as the shop's supply is, by request: shown as soon as it is bought)
let townPlan = null;
function townHud() {
  const el = $('townhud');
  if (!el) return;
  el.hidden = $('s-prep').hidden || !G;
  if (el.hidden) return;
  const p = townPlan, img = $('t-mini'), town = G.town?.map;
  $('t-lv').textContent = town ? TOWN_ZH[town] || town : '';
  const src = town ? `../assets/png/minimap/small/${encodeURIComponent(town)}.png` : '';
  if (img.dataset.src !== src) {
    img.dataset.src = src; img.hidden = true;
    img.onload = () => { img.hidden = false; }; img.onerror = () => { img.hidden = true; };
    if (src) img.src = src;
  }
  const bag = G.supply ? Object.entries(supplyFor(p)).filter(([, k]) => k > 0) : [];
  putBag('t', bag, G.zeny, leavesOf(G));
}
// the 商店 tab marked while this map's cards are on sale and not yet seen (by request); seen once 商店 is open
function shopMark() {
  if (G?.shop && !G.shop.seen && prepTab === 'shop') { G.shop.seen = true; put(); }
  document.querySelector('#prep .tabs [data-tab="shop"]')?.classList.toggle('new', !!(G?.shop?.ids.length && !G.shop.seen));
}
// a character tapped in 商店 (by request, issue 5): its window opened at 卡片, and 商店 open again as it closes
// (shopReturn: { tab, the character window's tab before it, given back then })
let shopReturn = null;
// The supply's measure for a map (by request, issue 5, L.supplyBag): a chain's map its own reference bag, any other
// (planned for the party past the chain, an MVP's, 對戰) the chain's about the party's level (L.refNear); its load
// (levels.chainPlan's; an MVP's sim.BREW.mvpLoad, any other 1, as the drawn items have it)
const refOf = plan => plan?.ref ?? L.refNear(chain.maps, partyLv());
const loadOf = plan => plan?.load ?? (plan?.phase?.name === 'MVP' ? sim.BREW.mvpLoad : 1);
// the bag the supply picked (G.supply; key in its place) gives party (calc'd characters) for plan
const supplyFor = (plan, key = G.supply?.key, party = W.chars) => L.supplyBag(party, refOf(plan), key || 'none', loadOf(plan)).bag;
// The supply in the shop's hand (by request, issue 5): its potions together, no card behind them and no price tag (by
// request: its price in the window) — every kind first (by request: as many kinds as can be shown, an attack speed
// potion's too), then a second of those it has most of while there is room, BUNDLE_MAX in all, the heaviest at the
// back (bag: L.supplyBag's); each swinging as the hand moves (handLoop) by its weight (data-w: item_db's; an attack
// speed potion's SWAY_LIGHT, by request lighter than the rest, item_db's 10 to 20 notwithstanding)
const BUNDLE_MAX = 6, SWAY_LIGHT = 55;
const swayWeight = id => db.items[id]?.aspd != null ? SWAY_LIGHT : db.items[id]?.weight || 100;
function bundleHtml(bag) {
  const kinds = Object.entries(bag).map(([id, k]) => [+id, k, swayWeight(id)]).sort((a, b) => b[2] - a[2]);
  const one = kinds.slice(0, BUNDLE_MAX), two = kinds.filter(([, k]) => k > 1).sort((a, b) => b[1] - a[1]).slice(0, BUNDLE_MAX - one.length);
  const bots = [...one, ...two].sort((a, b) => b[2] - a[2]).map(([id, , w]) => [id, w]);
  const back = Math.ceil(bots.length / 2), rows = [bots.slice(0, back), bots.slice(back)];
  return `<div class="bundle">${rows.map((row, r) => row.map(([id, w], j) =>
    `<div class="bt${r ? ' front' : ''}" data-w="${w}" style="left:${46 + (j - (row.length - 1) / 2) * 20 + (r ? 9 : -9) - 17}px;bottom:${r ? 0 : 13}px">${itemIcon(id)}</div>`).join('')).join('')}</div>`;
}
// The bottles' swing (by request: with the hand's inertia, each by its weight; standing on its foot, its top
// swinging, by request — held at the top was tried): a damped spring each, pushed by how fast the bundle's sideways
// speed changes — a heavier one (m: its weight over w0, by request all heavier than item_db's — twice: 45 not 100,
// an Orange Potion's) pushed less (by
// m^1.5) and swinging back slower (by √m), drawn through a soft limit (max·tanh: a hard swipe swinging the light ones
// most, not all as far). Runs while the hand is on the page.
const SWAY = { k: 0.06, damp: 0.09, push: 0.5, w0: 45, max: 28 };
// from: the swing the hand before had (its handLoop's →), carried on as the hand is drawn again — a 重抽, a buy — the
// bottles' the same, one for one (by report: the swing stopped as the new cards came)
function handLoop(fan, from = null) {
  let px = from?.px ?? null, pv = from?.pv ?? 0, t0 = performance.now();
  const st = new Map(), out = { px, pv, bt: from?.bt || [] };
  const tick = now => {
    if (!fan.isConnected) return;
    const dt = Math.min(3, (now - t0) / 16.7) || 1; t0 = now;
    const b = fan.querySelector('.hc.supply .bundle'), r = b?.getBoundingClientRect();
    if (r?.width) {
      const x = r.left + r.width / 2, v = px == null ? 0 : (x - px) / dt, a = (v - pv) / dt;
      px = x; pv = v;
      const bts = [...b.querySelectorAll('.bt')];
      bts.forEach((t, j) => {
        const s = st.get(t) || { ...(out.bt[j] || { th: 0, w: 0 }) }, m = (+t.dataset.w || SWAY.w0) / SWAY.w0;
        s.w += (-SWAY.k / Math.sqrt(m) * s.th - SWAY.damp * s.w - SWAY.push / m ** 1.5 * a) * dt;
        s.th = Math.max(-90, Math.min(90, s.th + s.w * dt));
        st.set(t, s);
        t.style.transform = `rotate(${(SWAY.max * Math.tanh(s.th / SWAY.max)).toFixed(2)}deg)`;
      });
      Object.assign(out, { px, pv, bt: bts.map(t => st.get(t)) });
    } else px = null;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return out;
}
// What the shop sells thrown into the party member (by request, issue 5): up past it on an arc and down onto it, bowed
// to the left or the right at random as 聖靈召喚's balls are, fading out only as it is nearly there (easeInCirc),
// shrinking into its body; the supply's bottles each thrown on their own a moment apart at random. Done on a copy over
// the page (the hand is drawn again under it as it goes), the one in the hand hidden. x, y: where it goes, client px;
// s1: its size there over its own; r1: its turn there
const ARC = { ms: 520, up: [180, 230], side: [60, 130], bottleMs: 460, bottleLag: 160, bottleTo: 0.5, into: 0.2 };  // (into: a card's size as it reaches the body)
function flyArc(el, x, y, s1, r1) {
  const a = el.getBoundingClientRect();
  const m = new DOMMatrix(getComputedStyle(el).transform), zoom = parseFloat(getComputedStyle(el.closest('.cardfloat') || el).zoom) || 1;
  const s0 = Math.hypot(m.a, m.b) * zoom, r0 = Math.atan2(m.b, m.a) * 180 / Math.PI;
  const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2;
  const box = document.createElement('div'), c = el.cloneNode(true);
  box.className = 'fan flyer';
  box.style.cssText = `position:fixed;left:${x0}px;top:${y0 - 70}px;width:0;height:0;z-index:20;pointer-events:none`;  // (.fan .hc's middle 70 px down: top 6 + 128 / 2)
  c.classList.remove('fly', 'ready'); c.removeAttribute('data-i');
  c.style.transition = 'none'; c.style.opacity = '1'; c.style.visibility = '';
  c.style.transform = `rotate(${r0.toFixed(2)}deg) scale(${s0.toFixed(3)})`;
  box.append(c);
  document.body.append(box);
  el.style.visibility = 'hidden';
  const rnd = ([lo, hi]) => lo + Math.random() * (hi - lo);
  const arc = (f, dx, dy, k, sa, sb, ra, rb, ms, delay, tail = '') => {  // (k: client px to f's own, by its turn and size)
    const side = (Math.random() < 0.5 ? -1 : 1) * rnd(ARC.side), px = dx / 2 + side, py = Math.min(0, dy) - rnd(ARC.up);
    const fr = [];
    for (let j = 0; j <= 24; j++) {
      const u = j / 24, v = 1 - u, p = k(2 * v * u * px + u * u * dx, 2 * v * u * py + u * u * dy);
      fr.push({ transform: `translate(${p[0].toFixed(1)}px, ${p[1].toFixed(1)}px) rotate(${(ra + (rb - ra) * u).toFixed(2)}deg) scale(${(sa + (sb - sa) * u).toFixed(3)})${tail}`, opacity: Math.sqrt(1 - u * u).toFixed(3) });
    }
    f.animate(fr, { duration: ms, delay, easing: 'linear', fill: 'both' });
    return ms + delay;
  };
  let end = ARC.ms;
  const bts = c.classList.contains('supply') ? [...c.querySelectorAll('.bt')] : [];
  if (bts.length) {
    // (the bottles in the copy: their own, turned and sized as it is)
    const q = -r0 * Math.PI / 180, local = (dx, dy) => [(dx * Math.cos(q) - dy * Math.sin(q)) / s0, (dx * Math.sin(q) + dy * Math.cos(q)) / s0];
    end = Math.max(...bts.map(b => {
      const br = b.getBoundingClientRect(), sw = new DOMMatrix(getComputedStyle(b).transform), rs = Math.atan2(sw.b, sw.a) * 180 / Math.PI;
      // (by its foot, as it swings: transform-origin 50% 100% — where it goes, its middle)
      return arc(b, x - (br.left + br.width / 2), y - (br.top + br.height / 2), local, 1, ARC.bottleTo, rs, 0, ARC.bottleMs, Math.random() * ARC.bottleLag);
    }));
  } else arc(c, x - x0, y - y0, (dx, dy) => [dx, dy], s0, s1, r0, r1, ARC.ms, 0);
  setTimeout(() => box.remove(), end + 40);
}
// A card sold (by request, issue 77): flicked over to one side (at random) and falling off the bottom of the screen,
// faster as it goes, as a copy over the page (the hand drawn again under it), the one in the hand hidden
const DROP = { ms: 720, flick: 0.18, turn: [12, 20], on: 1.3, side: [16, 32] };  // (flick: of ms, the turn's; on: the turn by the end, of turn)
function dropAway(el) {
  if (!el) return;
  const a = el.getBoundingClientRect(), m = new DOMMatrix(getComputedStyle(el).transform);
  const zoom = parseFloat(getComputedStyle(el.closest('.cardfloat') || el).zoom) || 1;
  const s0 = Math.hypot(m.a, m.b) * zoom, r0 = Math.atan2(m.b, m.a) * 180 / Math.PI;
  const box = document.createElement('div'), c = el.cloneNode(true);
  box.className = 'fan flyer';
  box.style.cssText = `position:fixed;left:${a.left + a.width / 2}px;top:${a.top + a.height / 2 - 70}px;width:0;height:0;z-index:20;pointer-events:none`;  // (as flyArc's)
  c.classList.remove('fly', 'ready'); c.removeAttribute('data-i');
  c.style.transition = 'none'; c.style.opacity = '1'; c.style.visibility = '';
  box.append(c);
  document.body.append(box);
  el.style.visibility = 'hidden';
  // (by request: tipped as by a flick of a finger — turned at once, DROP.flick of the time, a little knocked aside,
  // then falling, faster and faster, turning on slowly)
  const k = Math.random() < 0.5 ? -1 : 1, rnd = ([lo, hi]) => lo + Math.random() * (hi - lo);
  const turn = k * rnd(DROP.turn), dx = k * rnd(DROP.side), dy = innerHeight - a.top + 40, sc = `scale(${s0.toFixed(3)})`;
  c.animate([
    { transform: `rotate(${r0.toFixed(2)}deg) ${sc}`, easing: 'cubic-bezier(.2,.75,.35,1)' },
    { transform: `rotate(${(r0 + turn).toFixed(2)}deg) ${sc}`, offset: DROP.flick },
    { transform: `rotate(${(r0 + turn * DROP.on).toFixed(2)}deg) ${sc}` },
  ], { duration: DROP.ms, fill: 'both' });
  box.animate([
    { transform: 'translate(0, 0)', easing: 'cubic-bezier(.2,.75,.35,1)' },
    { transform: `translate(${(dx * 0.5).toFixed(1)}px, -6px)`, offset: DROP.flick, easing: 'cubic-bezier(.55,0,1,1)' },
    { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)` },
  ], { duration: DROP.ms, fill: 'both' });
  setTimeout(() => box.remove(), DROP.ms + 40);
}
// Whom a card goes to (by request, issue 77: no stacks, no backpack — a card dragged up goes to the party member
// under the finger across): the party on screen, each { c, x, y: the middle of its body, fy: its feet (client px), s:
// client px a sprite pixel }
function heroesOnScreen() {
  const fx = $('fx'), r = fx?.getBoundingClientRect();
  if (!r?.width) return [];
  const k = r.width / fx.width;
  return W.chars.filter(c => c.w && !c.offstage).map(c => { const a = A.anchor(c.w); return a.z < 1 ? { c, x: r.left + a.x * k, y: r.top + (a.y - 50 * a.s) * k, fy: r.top + a.y * k, s: a.s * k } : null; }).filter(Boolean);
}
// the one nearest client x across, of list (heroesOnScreen's; none: no one on screen)
const heroNear = (x, list = heroesOnScreen()) => [...list].sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0] || null;
// The camera on the one a card held up goes to (by request, issue 77: the card over the party hid whom it was going
// to — as a character's window has it, FOCUS_CELL), and back on what it was on (camBack) once it goes to no one.
// Whom it goes to is picked from where the party was before the camera moved (heroSnap: else the one framed big in
// the middle would be under the finger wherever it went), the ring and the throw going where each is now.
let camBack = null, camHome = 0, aimSnap = null;
function aimCam(c) {
  if (c?.w) { camBack ??= A.getFocus(); A.setFocus([c.w], { cellPx: FOCUS_CELL }); }
  else if (camBack) { A.setFocus(camBack.ws, { cellPx: camBack.cellPx }); camBack = null; camHome = performance.now(); }
}
// (where the party is on screen as a card is taken up: kept while the camera is on one or gliding back, CAM_HOME ms)
const CAM_HOME = 900;
const heroSnap = () => (camBack || performance.now() - camHome < CAM_HOME) && aimSnap ? aimSnap : (aimSnap = heroesOnScreen());
// the ▼ over the head of the one a card held up would go to (by request, issue 77: only once it is up far enough
// to go — let go then, it goes there; the fight's, pickMark), while fan (the hand's) is on the page: drawn with the
// town (aimMark), the camera put back once the hand is gone; none: no one
let aimOn = null;
function heroMark(c, fan = null) { aimOn = c && fan ? { c, fan } : null; }
function aimMark() {
  if (!aimOn) return;
  if (!aimOn.fan.isConnected) { aimOn = null; aimCam(null); return; }
  pickMark(aimOn.c, false);
}
// Leaves of Yggdrasil (by request, issue 5): LEAVES a game at its start, none sold; one used on a wipe fights the map
// again from town (useLeaf). A game from before them has LEAVES.
const LEAVES = 3;
const leavesOf = s => s?.leaves ?? LEAVES;
// 地圖, 商店 or 對戰 open: the camera on the party as close as on the character whose status is open (by request:
// FOCUS_CELL), let go of once none is. Only its own focus let go of (tabCam: 招募 and the job change have theirs); a
// status open has its own; a card held up, the one it goes to, this kept to go back to (aimCam)
let tabCam = null;
function tabFocus() {
  if (!$('s-alloc').hidden) return;
  const on = document.querySelector('.panes:is([data-tab="map"], [data-tab="shop"], [data-tab="pvp"])');
  if (!on && (camBack || A.getFocus()).ws !== tabCam) return;
  tabCam = on ? W.chars.filter(c => c.w && !c.offstage).map(c => c.w) : null;
  const to = { ws: tabCam, cellPx: on ? FOCUS_CELL : null };
  if (camBack) camBack = to; else A.setFocus(to.ws, to);
}
// the camera frames the party (or the character whose status is open) in what the windows of the map ahead leave
// free (by request): over the windows at the foot (a character's status and skills, else the tab's window and the
// tabs), under 選項
function frame() {
  if ($('s-prep').hidden && $('s-alloc').hidden) return;
  tabFocus();
  const H = innerHeight, top = $('setbtn').getBoundingClientRect().bottom;
  // (地圖's world map open: the party in the room over it)
  const map = $('s-alloc').hidden && world && document.querySelector('.panes[data-tab="map"] .wmcards');
  if (map) {
    world.layout();
    if (world.top) return A.setView(Math.min(top, world.top - 80) / H, (H - world.top) / H);
  }
  const foot = !$('s-alloc').hidden ? $('alloc').firstElementChild
    : document.querySelector('.panes[data-tab="map"] [data-pane="map"], .panes[data-tab="shop"] .shopcards:not(:empty), .panes[data-tab="shop"] [data-pane="shop"], .panes[data-tab="recruit"] [data-pane="recruit"]:not(.waiting), .panes[data-tab="job"] [data-pane="job"], .panes[data-tab="pvp"] [data-pane="pvp"], .panes[data-tab="view"] [data-pane="view"]') || document.querySelector('#prep .tabs');  // (招募's, hidden till they come: not there)
  A.setView(top / H, foot ? (H - foot.getBoundingClientRect().top) / H : 0);
}
addEventListener('resize', frame);
// iOS Safari's bars are see-through, the page under them (by request: the game there, not the page's white): the
// arena drawn on past the page's edges, under the tab bar at the foot and the status bar at the top, while the windows
// and the HUD stay fixed where they were, in the part of the screen the bars leave clear. Measured on an iPhone
// (Safari 27, bars.html): the page shows under the tab bar, but 100lvh stops short of the screen's foot; at the top
// it shows only once scrolled. So the arena is the screen's height and RUNWAY more, and the page scrolled down by
// RUNWAY (more than any status bar: what is over it is off the screen). Not in iOS Chrome (its page ends at its
// bars), nor added to the home screen (no bars); everywhere else nothing changes. The camera is told what of the
// arena is out of the HUD's part of the screen (A.setUnseen), to frame the party in it as before.
const UNDER_BARS = (() => {
  const ua = navigator.userAgent;
  const ios = /iP(hone|od|ad)/.test(ua) || /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  return ios && /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua) && !navigator.standalone
    && !matchMedia('(display-mode: standalone)').matches;
})();
const RUNWAY = 120;
function underBars() {
  if (UNDER_BARS) {
    const root = document.documentElement, upright = innerHeight >= innerWidth;
    root.classList.add('underbars');
    const tall = upright ? Math.max(screen.width, screen.height) : Math.min(screen.width, screen.height);
    root.style.setProperty('--arena-h', Math.max(tall, innerHeight) + RUNWAY + 'px');
    root.style.setProperty('--runway', RUNWAY + 'px');
    if (Math.abs(scrollY - RUNWAY) > 0.5 && !document.activeElement?.matches('input, textarea')) scrollTo(0, RUNWAY);
  }
  if (!UNDER_BARS) return;
  // (the screen the HUD has: from the top of the strip fixed at its top to the foot of the one at its foot)
  const a = $('stage').getBoundingClientRect(), top = document.querySelector('.barsink.t').getBoundingClientRect().top, foot = document.querySelector('.barsink.b').getBoundingClientRect().bottom;
  A.setUnseen(a.height ? Math.max(0, top - a.top) / a.height : 0, a.height ? Math.max(0, a.bottom - foot) / a.height : 0);
}
addEventListener('resize', underBars);
visualViewport?.addEventListener('resize', underBars);
// (put back after the keyboard, or anything else, scrolled the page)
addEventListener('scroll', () => { if (UNDER_BARS && Math.abs(scrollY - RUNWAY) > 0.5) requestAnimationFrame(underBars); });
addEventListener('focusout', () => UNDER_BARS && setTimeout(underBars, 300));
// The party side by side across the screen with the camera turned to 45° to the grid, a cell between each along
// the diagonal, facing it (by request): the leader on its cell, the second to its left, the third to its right, put
// there (in town: enterTown, about at, the cell its Kafra stands on); the row moved over to the nearest place all
// three cells of it are open, KAFRA_GAP cells or more from `at` and the Kafras and NPC_GAP from the town's other NPCs,
// moved in front of it or behind (not along the row)
// (npcs: [{ x, y }]; by request: off to the Kafra's side, room about it), or, a cell short, the nearest free one to
// each.
// `az` a list of azimuths (enterTown): of those, the one the row, where it would stand seen from it, is hidden least
// from by the town's models (by report, issue 12: turned for the cells about the Kafra, the row moved off from it
// was hidden whole by Prontera's gates); on a tie the first.
const NPC_GAP = 2, KAFRA_GAP = 4;
function lineUp(at = null, az = A.alignedAzimuth(), npcs = []) {
  // (by report: at one of Alberta's places the party was hidden by a house — there seen from its back, as 招募 turns
  // to the recruits' front: of the places the row may stand (rowAt), the first from which the town's models hide
  // none of the row of three (the recruits joining the first one stand where the others will), seen from the front
  // and from the back, nor the recruits a few steps before the leader (recruitSpots) seen from their front, the
  // leader's side; none such, the one hidden least, its front counted ten times: the look the party is in most). The ground's walls counted too: Alberta's
  // that hid them were the ground's, not its models
  const hidden = (a, { cx, cy, face, right }) => {
    const row = [0, -2, 2].map(k => [cx + right[0] * k, cy + right[1] * k]);
    const recruits = recruitAt(cx, cy, face, right);
    return A.hiddenFrom(row, a, true) * 10 + A.hiddenFrom(row, a + Math.PI, true) + A.hiddenFrom(recruits, a + Math.PI, true);
  };
  let spot = null;
  if (Array.isArray(az)) {
    let best = null;
    for (const a of az) {
      const r = rowAt(at, a, npcs, s => hidden(a, s));
      if (!best || r.hits < best.hits) best = { ...r, a };
    }
    az = best.a; spot = best;
  }
  A.turnTo(az);
  const { cx, cy, face, right, ks } = spot || rowAt(at, az, npcs), used = new Set(npcs.map(n => n.x + ',' + n.y));
  // the free cell nearest (x, y), not one already given out
  const near = (x, y) => {
    for (let r = 0; r < 6; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const p = [x + dx, y + dy];
      if (W.field.open(...p) && !used.has(p.join())) return used.add(p.join()), p;
    }
    return [x, y];
  };
  ks.forEach((k, i) => {
    const c = W.chars[i];
    if (!c) return;
    const p = near(cx + right[0] * k, cy + right[1] * k);
    if (c.dead != null) return;
    W.field.placeNear(c.w, p);
    c.w.heading = face;
  });
}
// where lineUp's row stands with the camera at azimuth az: its middle (cx, cy), the way it faces, its right and the
// steps along it (ks) of each
// (hits: of those that fit, the one that scores least by it, the first on a tie: the first scoring 0)
function rowAt(at, az, npcs, hits = null) {
  // (at 45°: toward the camera and to its right, each a diagonal step)
  const face = [Math.round(Math.sin(az)), Math.round(-Math.cos(az))], right = [Math.round(Math.cos(az)), Math.round(Math.sin(az))];
  const ks = [0, -2, 2].slice(0, W.chars.length);
  // (where they all fit on their own cells, the nearest such to `at`: by request, not squeezed together where
  // the town has no room for the row)
  let room = false;
  const fits = (x, y) => ks.every(k => { const px = x + right[0] * k, py = y + right[1] * k;
    return W.field.open(px, py) && npcs.every(n => Math.max(Math.abs(n.x - px), Math.abs(n.y - py)) >= (/kafra/.test(n.sprite) ? KAFRA_GAP : NPC_GAP)) &&
      (!at || Math.max(Math.abs(at[0] - px), Math.abs(at[1] - py)) >= KAFRA_GAP); }) &&
    // (with recruits on offer, room before the leader for them too, recruitSpots' cells, by report: at the patch's
    // edge they were pushed off it one by one, out of line; nowhere so, the row alone)
    (!room || recruitAt(x, y, face, right).every(c => W.field.open(...c)));
  // (moved toward the camera or away from it, not along the row, by request: a row moved sideways put one of them
  // in front of the Kafra; the nearest that fits, toward the camera first, then a little to the side)
  let [cx, cy] = at || W.chars[0].w.cell, best = null;
  for (room of G.recruits?.length ? [true, false] : [false]) {
    search: for (const l of [0, 1, -1, 2, -2, 3, -3, 4, -4]) for (let d = 0; d <= 10; d++) for (const sd of d ? [d, -d] : [0]) {
      const x = cx + face[0] * sd + right[0] * l, y = cy + face[1] * sd + right[1] * l;
      if (!fits(x, y)) continue;
      const h = hits ? hits({ cx: x, cy: y, face, right }) : 0;
      if (!best || h < best.hits) best = { cx: x, cy: y, hits: h };
      if (!h) break search;
    }
    // (none there hidden from nowhere: by request, at Prontera's, the nearest on the whole patch that is, further off)
    if (hits && best && best.hits > 0) {
      const all = [];
      for (let y = 0; y < W.field.h; y++) for (let x = 0; x < W.field.w; x++) all.push([x, y, Math.max(Math.abs(x - cx), Math.abs(y - cy))]);
      for (const [x, y] of all.sort((a, b) => a[2] - b[2])) {
        if (!fits(x, y) || hits({ cx: x, cy: y, face, right })) continue;
        best = { cx: x, cy: y, hits: 0 };
        break;
      }
    }
    if (best) break;
  }
  if (best) ({ cx, cy } = best);
  return { cx, cy, face, right, ks, hits: best ? best.hits : 0 };
}
// The town between the maps (by request): an 18 × 18 patch of one of TOWNS (scripts/map2gltf.py --arena, as the
// maps' floors: one about each of its Kafras, by request), picked by chance as the party gets there (G.town, kept:
// a page loaded again finds the same). The party is put on it afresh (as a fight starts: beginFight), nothing of
// the fight left, and lined up where the Kafra stands.
let FLOORS = {};  // viewer/floors.json (boot)
const pickTown = () => L.floorOf(TOWNS[Math.floor(Math.random() * TOWNS.length)]);
let townT = 0;  // the clock the town is drawn at (no fight stepping it: loop)
async function enterTown() {
  const cut = t => t && (FLOORS[t.map] || [])[t.i];  // (its patch as floors.json has it: cut again, it may be gone)
  // (by request, 12-16) an alchemist's homunculus down comes back in town by itself, out at full HP and SP, so the next
  // map needn't open with Homunculus Resurrection (still of use in a fight); one at rest stays at rest
  for (const c of W.chars) if (c.homun?.state === 'dead') Object.assign(c.homun, { state: 'out', unit: null, hp: undefined, sp: undefined });
  for (const s of G.chars || []) if (s.homunState === 'dead') s.homunState = 'out';
  if (!cut(G.town) || cut(G.town).open !== G.town.open) G.town = pickTown();
  put();
  folk.stop();
  const town = G.town, floor = await A.loadFloor(town), shown = town && floor && floor.key === town.map + '_' + town.i ? floor : null;
  sim.setFloor(shown ? town : null, shown && shown.heights);
  A.showFloor(shown);
  const list = [...W.chars];
  for (const c of list) { A.remove(c.w); sim.removeChar(c); }
  list.forEach(c => {
    const { id, look, ...fresh } = sim.newChar(buildOf(c));
    Object.assign(c, fresh);
    sim.calc(c);
  });
  W.allAggressive = false;
  sim.resetWorld(list, G.bag, G.zeny);
  stage.restart(list);
  townT = W.t;
  // (the camera turned where the town's buildings hide them least, by request: where they will stand, lineUp)
  const at = shown && cut(town) ? cut(town).at : null;
  const npcs = shown && cut(town) ? await folk.npcsNear({ map: town.map, ...cut(town) }) : [];
  lineUp(at, A.turnsAbout(), npcs);
  list.forEach(c => sim.homunIn(c, townT));  // (an alchemist's homunculus out goes along, by request: by it in town)
  await folk.start(townT, shown && cut(town) ? { map: town.map, ...cut(town) } : null);
}
// the screen fading to black (on) or back from it, over FADE_MS (by request: going to town)
const FADE_MS = 450;
const fadeOut = on => new Promise(r => { $('fade').classList.toggle('on', on); setTimeout(r, FADE_MS); });
const sleep = ms => new Promise(r => setTimeout(r, ms));
// The map ahead (by request, laid out for a phone without scrolling; RO's windows over the arena, the party standing
// on it): 關卡 (the level's number its title: the map, its waves and 出發 at its foot) and 商店 (an NPC's
// shop, the Zeny), one at a time behind tabs at the top, a tab tapped again closing its window (by request). A
// character on the field tapped opens its status and skills (allocate: the leader's points spent there; by request,
// not after the map won). The windows are drawn on their own: the shop as things are bought. In town (enterTown), where the party gets to ('load': a page loaded, a new game, they teleport in as the
// loading screen goes; 'arrive': teleported in, landed: a promise, once they sit); none: the same map ahead drawn again.
async function prep(how = null, landed = null) {
  const id = ++prepId;
  stopFight();
  show('s-prep');
  const box = $('prep');
  const mvpOn = mvpTime();  // (past base 99: an MVP picked, no map planned for the party)
  box.innerHTML = win(mvpOn ? 'MVP' : `第 ${noOf(G)} 關`, `<span class="loading">${!mvpOn && G.level > chainLast() && !planned() ? '依隊伍現在的樣子規劃地圖中…' : '準備中…'}</span>`, null, 'note');
  // ('load': the loading screen over it all until the town is there with the map ahead's windows, by request; a map
  // planned for the party past the chain takes tens of seconds: its note shown in town meanwhile)
  const cover = how === 'load';
  if (how) prepTab = null;  // (in town with no window open, nor the leader's status: by request)
  if (cover) loadingScreen(true);
  await waitReady();
  if (cover) loadingScreen(0.4);
  if (how === 'load') { await enterTown(); W.chars.forEach(c => stage.arrive(c, Infinity)); }  // (unseen till the loading screen goes)
  const uncover = () => { if (!$('loading').hidden) { loadingScreen(false); landed = teleportIn(200, -1); } };
  if (cover) { loadingScreen(0.8); if (!mvpOn && !planned() && !chainMap(G.level, G.hard)) uncover(); }
  if (!how) seat();  // (getting there: standing as they land, sitting after: teleportIn)
  // (a map planned for the party takes tens of seconds: by request, only 地圖 waits for it, the town's other tabs
  // there meanwhile; the chain's own maps are there at once)
  let plan = null;
  // (by request: 地圖 open, the music of the map picked; 對戰 open, PvP's; else the town's; fading from one to another)
  const tabBgm = () => {
    if (id !== prepId) return;
    playBgm(prepTab === 'map' && plan ? [plan.theme.map, G.town?.map] : prepTab === 'pvp' ? [PVP_BGM, G.town?.map] : G.town ? G.town.map : null, 'fade');
  };
  if (how) playBgm(G.town ? G.town.map : null);
  else if (prepTab !== 'map') tabBgm();  // (地圖's once its plan is there, below: drawn again, its music goes on)
  const planning = mvpOn ? null : planNext(), slow = !mvpOn && !planned() && !chainMap(G.level, G.hard);
  if (mvpOn) plan = mvpPlan(mvpEntry());
  else if (!slow) {
    try { plan = await planning; }
    catch (e) { if (cover) uncover(); box.querySelector('.loading').innerHTML = `<span class="bad">${esc(e.message || e)}</span> ${rb('重試', 'onclick="location.reload()"')}`; return; }
  }
  if (id !== prepId) return;
  townPlan = plan;  // (自動屬性's)
  gearAll();  // (the levels the map won brought: the best at them)
  endRecruit();
  // (招募 on the left, by request: not a window of its own but the party's look for recruits, recruitScene)
  // (轉職, by request: the leader a first job at CHANGE.from on, to pick its second job)
  const lead = W.chars[0], seconds = sim.jobFor(lead).tier === 1 && lead.jlv >= CHANGE.from ? secondJobsOf(lead.look.job).filter(j => db.jobs[j]) : [];
  const TABS = [...G.recruits?.length ? [['recruit', '招募', '招募']] : [], ...seconds.length ? [['job', '轉職', '轉職']] : [], ['map', mvpOn ? 'MVP' : `第 ${noOf(G)} 關`, '地圖'], ['shop', '商店', '商店'], ['pvp', '對戰', '對戰']];
  if (prepTab && !TABS.some(([k]) => k === prepTab)) prepTab = null;
  // (商店, by request, issue 5: one page, the cards on sale and the supply as a hand over the scene, as a character's
  // 卡片 tab's, the window of the one in the middle the shop's own: #p-cards, wireHand; the shop's window only with
  // nothing left to buy; the money at the left of its bottom bar; closed by the window's × as a character's window
  // is, or 商店 tapped again: shopClose)
  shopReturn = null;
  box.innerHTML =
    `<main class="panes" data-tab="${prepTab || ''}">${win('怪物資訊', '<div id="p-mobinfo"></div>', null, 'mobcard', true, 'id="p-mob" hidden')}${TABS.map(([k, title]) => (k === 'shop' ? '<div class="shopcards" id="p-cards"></div>' : '') + win(title,
      k === 'shop' ? '<div id="p-supply"></div>' : `<div id="p-${k}"></div>`,
      k === 'map' ? `<span class="grow"></span>${rb('出發', 'id="p-go"')}` : k === 'recruit' ? '<span class="grow"></span><span class="rbtns" id="p-rfoot"></span>' :
        k === 'job' ? `<span class="grow"></span>${rb('轉職', 'id="p-jgo" disabled')}` :
        k === 'pvp' ? `<span class="grow"></span>${rb('開戰', 'id="p-vgo"')}` :
        k === 'shop' ? '<span class="zbig" id="p-zeny"></span><span class="grow"></span>' : null, 'pane', k === 'shop', `data-pane="${k}"`)).join('')}</main>` +
    `<nav class="tabs" id="p-tabs"></nav>`;
  // the row of tabs at the foot: 招募, 轉職, 地圖, 商店, 對戰 (the tab lit tapped again closing its window)
  const drawNav = () => {
    const nav = $('p-tabs');
    nav.innerHTML = TABS.map(([k, , label]) => rb(label, `data-tab="${k}"`, k === prepTab)).join('');
    for (const b of nav.querySelectorAll('[data-tab]')) b.onclick = () => {
      if (rec?.phase === 'go') return;  // (the swap under way: recruitSwap)
      const k = prepTab === b.dataset.tab ? null : b.dataset.tab;
      if (rec && k !== 'recruit') { endRecruit(); A.turnTo(frontOf(W.chars[0].w.heading || [1, 1])); }  // (as 取消招募)
      if (k === 'recruit' && !rec) recruitScene();
      setTab(k);
    };
    shopMark();
  };
  setTab = k => {
    // (by request, issue 5: the shop's hand going as 商店 is left, and dealt as it opens, its first card in the middle,
    // as a character's 卡片 tab's — under the other windows; the cards alone, the window
    // at the foot gone at once, by request)
    if (prepTab === 'shop' && k !== 'shop') cardsLeave($('p-cards'), true, { before: box.querySelector('.panes').firstElementChild }, true);
    const opening = k === 'shop' && prepTab !== 'shop';
    prepTab = k;
    box.querySelector('.panes').dataset.tab = prepTab || '';
    if (opening) { shopAt = null; drawShop(true); }
    drawNav();
    frame();
    tabBgm();
  };
  // (出發: the party teleports away, black, the loading screen, and on the map they teleport in: by request)
  // (by request, issue 5: with the supply bought as its bag, made for the party as it is now; the money and the cards
  // on sale as they are kept for a Leaf of Yggdrasil, the supply given back, useLeaf; the cards not bought gone)
  const depart = async () => {
    if (rec?.phase === 'go' || !plan) return;
    G.bag = supplyFor(plan);
    G.depart = { zeny: G.zeny + (G.supply?.paid || 0), shop: G.shop || null };
    G.supply = null; G.shop = null;
    put();
    endRecruit();
    prepId++; prepChanged = null; setTab = null; pool.stop();
    allocClose?.();
    if (G.recruits && !mvpOn) { G.recruits = null; put(); }  // (those who would have joined gone as the party sets off; an MVP's: there still, as 對戰's)
    if (mvpOn) mvpFight(plan);
    setOffBgm(plan.bgm || plan.theme.map);
    show('s-prep'); $('prep').innerHTML = '';
    A.setView(0, 0); A.setFocus(null);  // (the windows gone: the camera on the party as in the fight, by request)
    await sleep(600);
    await teleportOut(townT, true);
    await fadeOut(true);
    startFight();
  };
  $('p-go').onclick = depart;
  // (對戰's 開戰, as 出發: the recruits stay on offer, the party coming back to this town)
  // (the supply picked as the bag, by request, issue 5, not used up: 對戰 gives back what it took, pvpOver)
  $('p-vgo').onclick = async () => {
    if (rec?.phase === 'go' || $('p-vgo').disabled) return;
    G.bag = supplyFor(null);
    endRecruit();
    prepId++; prepChanged = null; setTab = null; pool.stop();
    allocClose?.();
    pvpFight();
    setOffBgm(G.fight.pvp.plan.bgm);
    show('s-prep'); $('prep').innerHTML = '';
    A.setView(0, 0); A.setFocus(null);
    await sleep(600);
    await teleportOut(townT, true);
    await fadeOut(true);
    startFight();
  };
  // 轉職: the leader's two second jobs side by side (by request: no carousel for two), each in what it would wear
  // (jobPreview), as the first jobs' carousel has them (by request): no frames, under them the place it changes at
  // and the job's name, the one picked (the first at first;
  // one tapped, or ←→) in its battle stance, the other standing and faded, 轉職 taking the leader to its job change room
  // to change there (secondJobScene; its skill points all spent first, as in RO)
  let jobPick = seconds[0] || null, duoAt = null;
  if (seconds.length) {
    $('p-job').innerHTML = `<div class="jobduo">${seconds.map((j, i) => `<button class="jd" data-i="${i}" title="${esc(jobName(j, lead.look.sex))}"><canvas width="120" height="136"></canvas></button>`).join('')}</div>` +
      `<div class="jcname"><span class="town"><img id="p-jmap" alt=""><small id="p-jtown"></small></span><b id="p-jname"></b></div>` +
      `<p class="bad" id="p-jleft" hidden></p>`;
    const looks = seconds.map(j => { const look = jobPreview(lead, j); LOOK.loadLook(look, () => {}); return look; });
    const btns = [...$('p-job').querySelectorAll('.jd')];
    duoAt = btns;
    for (const b of btns) b.onclick = () => { jobPick = seconds[+b.dataset.i]; drawJob(); };
    const keys = e => {
      if (!btns[0].isConnected) return removeEventListener('keydown', keys);
      if (!btns[0].offsetParent || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
      jobPick = seconds[Math.max(0, Math.min(seconds.length - 1, seconds.indexOf(jobPick) + (e.key === 'ArrowLeft' ? -1 : 1)))];
      drawJob();
    };
    addEventListener('keydown', keys);
    const frame = t => {
      if (!btns[0].isConnected) return;
      requestAnimationFrame(frame);
      if (!btns[0].offsetParent) return;
      btns.forEach((b, i) => figureAt(b.querySelector('canvas'), looks[i].ch, seconds[i] === jobPick, t));
    };
    requestAnimationFrame(frame);
  }
  const drawJob = () => {
    if (!duoAt || !$('p-job')) return;
    const left = sim.fitSkills(lead).left;
    for (const b of duoAt) b.classList.toggle('on', seconds[+b.dataset.i] === jobPick);
    // (under them, as the first jobs' carousel: where it changes, its minimap at the left, and the job's name)
    const room = jobPick && roomOf(jobPick, lead.look.sex), src = room ? `../assets/png/minimap/small/${encodeURIComponent(room.at)}.png` : '';
    $('p-jname').textContent = jobPick ? jobName(jobPick, lead.look.sex) : '';
    $('p-jtown').textContent = room ? room.zh : '';
    if ($('p-jmap').getAttribute('src') !== src) $('p-jmap').src = src;
    $('p-jleft').hidden = !left;
    $('p-jleft').textContent = `還有 ${left} 點技能點數沒用，用完才能轉職`;
    $('p-jgo').disabled = !jobPick || left > 0;
  };
  if (duoAt) $('p-jgo').onclick = () => {
    if (!jobPick || sim.fitSkills(lead).left > 0 || rec?.phase === 'go') return;
    endRecruit();
    prepId++; prepChanged = null; setTab = null; pool.stop();
    allocClose?.();
    prepTab = null;
    secondJobScene(jobPick);
  };
  drawJob();
  // (a character's window closed: 轉職's drawn again; one opened from 商店, 商店 open again, by request: shopReturn)
  prepChanged = () => {
    drawJob();
    if (!shopReturn || !$('s-alloc').hidden) return;
    allocTab = shopReturn.tab; shopReturn = null;
    setTab('shop');
  };
  // 地圖 (by request, issue 79): the maps to pick from on the world map (worldmap.js), 普通's and, once a map is won and
  // the level has one, 困難's (by request, the hard one harder and paying more), a window each; swiped, or the other's
  // window tapped, to pick (普通 first, by request). Opened on the one picked, no pan there (by request).
  const kinds = [false, true];
  const mapsAhead = () => G.maps && chainMap(G.level)?.hard ? kinds.map(hard => paid(L.chainPlan(chainMap(G.level, hard)))) : [plan];
  const drawMap = () => {
    planAhead(plan); townHud();
    const pane = box.querySelector('[data-pane="map"]');
    world?.stop(); world = null;
    if (!plan) { $('p-go').disabled = true; $('p-map').innerHTML = '<span class="loading">依隊伍現在的樣子規劃地圖中…</span>'; return; }
    const plans = mapsAhead(), n = plans.length;
    let at = n > 1 && G.hard ? 1 : 0;
    pane.outerHTML = `<div class="pane wmcards" data-pane="map" id="p-map"><div class="wmtrack">${plans.map((p, i) => mapCard(p, i, n > 1)).join('')}</div></div>`;
    const cards = $('p-map'), track = cards.firstElementChild, wins = [...track.children];
    drawWaveThumbs();
    // (a monster tapped: its details over the window, the same one again or × closing them)
    let open = null;
    const card = $('p-mob'), shut = () => { open = null; card.hidden = true; for (const x of cards.querySelectorAll('.mob.on')) x.classList.remove('on'); };
    card.querySelector('.tb .x').onclick = shut;
    card.hidden = true;
    const go = () => wins.forEach((w, i) => { const b = w.querySelector('.go'); if (i === at) b.id = 'p-go'; else b.removeAttribute('id'); });
    // (the map picked: 出發's, the supply's measure, kept for a page loaded again)
    const pick = i => {
      world.pan(i, 420);
      if (i === at) return;
      shut();
      at = i; plan = plans[i];
      G.hard = i === 1; G.plan = { level: G.level, hard: G.hard, plan };
      put();
      planAhead(plan); townHud(); go(); drawShop(false); tabBgm();
    };
    wins.forEach((w, i) => w.onclick = e => {
      if (i !== at) return pick(i);
      if (e.target.closest('.go')) return depart();
      const el = e.target.closest('.mob[data-id]');
      if (!el) return;
      if (open === el) return shut();
      shut();
      open = el;
      el.classList.add('on');
      $('p-mobinfo').innerHTML = mobCard(plan.waves[+el.dataset.w].map(baseMob).find(d => String(d.id) === el.dataset.id));
      card.hidden = false;
      card.querySelector('.wb').scrollTop = 0;
    });
    world = worldMap($('worldmap'), { places: plans.map(p => p.theme.map), at, town: G.town?.map,
      foot: () => cards.getBoundingClientRect().top,
      moved: x => {
        const w = wins[0].getBoundingClientRect().width + 8;
        track.style.transform = `translateX(${((innerWidth - w + 8) / 2 - x * w).toFixed(1)}px)`;
        wins.forEach((el, i) => { el.style.filter = Math.abs(x - i) < 0.01 ? '' : `brightness(${(0.62 + 0.38 * Math.max(0, 1 - Math.abs(x - i))).toFixed(3)})`; });
      } });
    go();
    if (n > 1) {
      swipe([$('worldmap').querySelector('.whit'), track], world, n, pick);
      const keys = e => {
        if (!cards.isConnected) return removeEventListener('keydown', keys);
        if (cards.offsetParent && $('s-alloc').hidden && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) pick(e.key === 'ArrowLeft' ? 0 : 1);
      };
      addEventListener('keydown', keys);
    }
  };
  // 商店 (by request, issue 5): one page — the cards this map put on sale (G.shop) and the supply, as a hand over the
  // scene (#p-cards): the supply first (by request: on the left — let go between it and the cards, cardHand's TO_LEAD — a bundle of its
  // potions with no card behind it: goods, not a card; gone once bought, as a card bought is), the first card in the
  // middle each time the shop opens or is drawn again (by request). One dragged up is bought (by request, issue 77: no
  // 買 button — its price and 往上拖曳購買 in its window's bar), a card for the party member under the finger across,
  // ringed at its feet once let go there would buy it, and thrown into it (cardHand's aim; the supply, the party's,
  // into the one in the middle of the screen, no ring). The one in the middle's window is the shop's (by request: one window, no money in
  // it — the town's bar at the top left has it, townHud), 重抽 at its bottom left (by request: not a place in the
  // hand). The shop's own window only with nothing to buy.
  const SUPPLY_ID = 'supply';
  const handIds = () => [...G.supply ? [] : [SUPPLY_ID], ...G.shop?.ids || []];
  const cardAt = i => i - (G.supply ? 0 : 1);  // (the hand's i in G.shop.ids: the supply first while it is on sale)
  const supplyNow = () => L.supplyBag(W.chars, refOf(plan), 'full', loadOf(plan));
  let shopAt = null, hand = null, shopSway = null;  // (shopSway: the bottles' swing, handLoop's)
  const rerollBtn = () => { const z = rerollPrice(); return rb(`重抽 ${z.toLocaleString()} z`, `data-reroll${!G.shop || z > G.zeny ? ' disabled' : ''}`); };
  const drawShop = (enter = true) => {
    const el = $('p-supply');
    if (!el) return;
    $('p-zeny').innerHTML = G.shop ? rerollBtn() : '';
    $('p-zeny').querySelector('[data-reroll]')?.addEventListener('click', rerollShop);
    el.innerHTML = `<div class="muted shopnote">${G.supply ? '補給買好了，出發時帶上。' : ''}${G.shop ? '這關的卡片都買了。' : '過關後，這關的卡片會在這裡賣。'}</div>`;
    wireHand(enter);
    townHud();
  };
  // the supply's window: what it gives the party as it is now (made again as it sets off), about how many times the
  // party's HP it heals
  const supplyInfo = sup => `<div class="tb">補給</div><div class="cdesc supdesc"><div class="supits">${Object.entries(sup.bag).map(([i, k]) => `<span class="bagit">${itemIcon(i)}×${k}</span>`).join('') || '這關不用帶水'}</div>` +
    `<div class="muted small">${sup.bars >= 0.05 ? `約 ${sup.bars.toFixed(1)} 條隊伍血量・` : ''}出發時照隊伍做好，這關用完就沒了</div></div>`;
  const wireHand = (enter = true) => {
    const host = $('p-cards'), ids = handIds();
    if (!host) return;
    if (!ids.length) { host.innerHTML = ''; hand = null; return; }
    host.innerHTML = `<div class="cardfloat"><div class="fan" id="p-fan"></div><div class="win cinfo shopcard" id="p-cinfo"></div></div>`;
    const sup = supplyNow(), priceOf = i => ids[i] === SUPPLY_ID ? supplyPrice('full') : cardPrice();
    const shown = i => {
      shopAt = i;
      const w = $('p-cinfo'), id = ids[i], z = priceOf(i);
      if (id === SUPPLY_ID) showInfo(w, supplyInfo(sup)); else showCardInfo(w, id, W.chars);
      w.insertAdjacentHTML('beforeend', `<div class="bb">${G.shop ? rerollBtn() : ''}<span class="grow"></span>` +
        `<span class="buyhint${z > G.zeny ? ' bad' : ''}"><b>${z.toLocaleString()} z</b>${z > G.zeny ? '錢不夠' : '往上拖曳購買'}</span></div>`);
      w.querySelector('.bb [data-reroll]')?.addEventListener('click', rerollShop);
      w.querySelector('.tb').insertAdjacentHTML('beforeend', '<button class="x" aria-label="關閉"></button>');
      w.querySelector('.tb .x').onclick = shopClose;
    };
    const lead = G.supply ? 0 : 1;
    hand = cardHand($('p-fan'), ids, Math.min(shopAt ?? lead, ids.length - 1), shown, (i, mid, who) => {
      const z = priceOf(i);
      if (G.zeny < z) return;
      G.zeny -= z;
      if (ids[i] === SUPPLY_ID) G.supply = { key: 'full', paid: z };  // (for good, by request: given back only by a leaf)
      else { const id = G.shop.ids.splice(cardAt(i), 1)[0]; cardIn(who.cards ??= [], id); who.cardNew = id; sim.calc(who); }
      shopAt = Math.max(0, mid > i ? mid - 1 : mid);
      keep();
      drawShop(false);
      frame();
    }, { pick: (x, i, snap) => { const h = heroNear(ids[i] === SUPPLY_ID ? innerWidth / 2 : x, snap || undefined); return h && { c: ids[i] === SUPPLY_ID ? null : h.c, x: h.x, y: h.y }; } },
    enter, false, i => G.zeny >= priceOf(i), id => id === SUPPLY_ID ? { cls: 'supply', html: bundleHtml(sup.bag) } : null);
    shopSway = handLoop($('p-fan'), enter === false || enter?.redeal != null ? shopSway : null);  // (redrawn: the swing carried on)
  };
  // 重抽 (by request): a new offer drawn, as many as the map's was — those bought too — at random (by request: no card
  // of this map's monster nor one like the party's, the first offer's alone; and no MVP card), at rerollPrice, dearer
  // each time; the cards folded and at once taken down behind the window first (by request: as the shop is left, not
  // faded; the supply left be), the new ones dealt and spread, the first card in the middle
  let rerolling = false;
  const rerollShop = async () => {
    const re = rerollPrice();
    if (rerolling || re > G.zeny || !G.shop) return;
    rerolling = true;
    G.zeny -= re;
    G.shop.rerolls++;
    G.shop.ids = rollCards({ hard: false, mobs: [], boss: false }, CARD_PICK + (G.shop.src.hard ? 1 : 0));
    put();
    townHud();
    const from = hand ? hand.sink() : null;
    rerolling = false;
    shopAt = null;
    drawShop(from == null ? true : { redeal: from });  // (the new cards dealt, the supply left be: cardHand's redeal)
    frame();
  };
  // MVP (past base 99, by request): the MVPs on a carousel as the first jobs are (mvpCarousel), the one in the middle
  // the map ahead
  const drawMvp = () => {
    const card = $('p-mob'), pane = box.querySelector('[data-pane="map"]');
    pane.classList.add('wmcards');  // (its window over the world map, as the maps ahead's)
    mvpCarousel($('p-map'), pane, e => { plan = mvpPlan(e); planAhead(plan); townHud(); card.hidden = true; tabBgm(); }, d => {
      if (!card.hidden) { card.hidden = true; return; }  // (資訊 again: closed, as a monster tapped again is)
      $('p-mobinfo').innerHTML = mobCard(d);
      card.hidden = false;
      card.querySelector('.wb').scrollTop = 0;
      card.querySelector('.tb .x').onclick = () => { card.hidden = true; };
    });
  };
  if (mvpOn) { townPlan = plan; drawMvp(); } else drawMap();
  townHud();  // (the town's bar up as the town is: goTown kept the fight's till now)
  // (the shop's ×, its window's or the card's: closed, the first row of tabs back, as 商店 tapped again did)
  const shopClose = () => { if (rec?.phase !== 'go') setTab(null); };
  box.querySelector('[data-pane="shop"] .tb .x').onclick = shopClose;
  drawShop(); drawNav(); drawPvp();
  frame();
  tabBgm();
  if (cover) uncover();
  if (slow) planning.then(p => { if (id !== prepId) return; plan = p; drawMap(); drawShop(false); frame(); tabBgm(); },
    e => { if (id !== prepId) return; $('p-map').innerHTML = `<span class="bad">${esc(e.message || e)}</span> ${rb('重試', 'onclick="location.reload()"')}`; });
  // (the recruits due their second job change once the party has landed: recruitJobs; by request, no windows nor
  // buttons till they all have: the map ahead drawn again after)
  if ((how === 'arrive' || how === 'load') && W.chars.some((c, i) => i > 0 && jobDue(c))) {
    prepId++; prepChanged = null; setTab = null; pool.stop();
    box.innerHTML = '';
    A.setView(0, 0); A.setFocus(null);
    landed = Promise.resolve(landed).then(recruitJobs);
  }
  return landed;
}
// Out of a map, the leader with a stat point it can spend or a skill point has a light bulb over its head (by
// request), staying there while it has (EF_EMOTE_LOOP: played over and over); not while it is off the field (walked by
// the game: offstage), while recruits are due their job change (by request: recruitJobs), while recruiting (by
// request: rec) nor from the Novice's start until its party is made in its job's town (by request: G.train). Points
// it cannot spend do not count (by request): stat points too few to raise every stat (any one short of them, none),
// skill points no skill can take
// (fitSkills' top: a level over the one it has). Its points looked at every BULB_MS.
const BULB_MS = 500;
let bulb = null, bulbAt = 0, bulbWant = false;
const bulbOff = () => !!(run || rec || G?.train || G?.view);
function leaderBulb() {
  const c = W.chars[0], now = performance.now();
  if (now >= bulbAt) {
    bulbAt = now + BULB_MS;
    bulbWant = false;
    if (!bulbOff() && c && c.w?.pos && !c.offstage && c.dead == null && !W.chars.some((x, i) => i > 0 && jobDue(x))) {
      const jj = sim.jobFor(c), left = B.pointsTotal(db, jj, c.blv) - B.pointsSpent(c.stats);
      const f = sim.fitSkills(c);
      const open = B.STATS.filter(s => c.stats[s] < jj.maxStat);
      bulbWant = open.length > 0 && open.every(s => B.statCost(c.stats[s]) <= left) ||
        f.left > 0 && Object.entries(f.top).some(([k, lv]) => lv > (c.levels[k] || 0));
    }
  }
  const want = bulbWant && !bulbOff() && c && !c.offstage;
  if (want && (!E.showing(bulb, townT) || bulb.w !== c.w)) {
    E.stop(bulb, townT);
    bulb = E.play('EF_EMOTE_LOOP', c.w, townT, undefined, { head: 95, action: E.EMOTE_ACTION[ET_AHA] });  // (95: stage.js PC_TOP)
  } else if (!want && bulb) { E.stop(bulb, townT); bulb = null; }
}
// a recruit at the job level it was to change jobs at, to the second job it was on its way to (by request)
const jobDue = c => !!(c.second && c.changeAt && sim.jobFor(c).tier === 1 && c.jlv >= c.changeAt);
// clif_emotion's ET_AHA: a light bulb
const ET_AHA = 5;
// The recruits due their second job change it in town (by request, not where the map was won), once the party has
// teleported in there: one after another, it stands up, a light bulb over its head, 2 s, and it walks off to its job
// change room and back as the leader does (secondJobScene); then the next, the map ahead drawn again after the last
// (none of its windows meanwhile: prep).
async function recruitJobs() {
  let k;
  // (by index: the party is made anew as each comes back, bringParty)
  while (!run && (k = W.chars.findIndex((c, i) => i > 0 && jobDue(c))) > 0) {
    const c = W.chars[k];
    if (c.sitting) sim.sit(c, false);
    E.play('EF_EMOTE', c.w, townT, undefined, { head: 95, action: E.EMOTE_ACTION[ET_AHA] });  // (95: stage.js PC_TOP)
    await sleep(2000);
    if (run || W.chars[k] !== c) break;
    endRecruit();
    prepId++; prepChanged = null; setTab = null; pool.stop();
    allocClose?.();
    prepTab = null;
    await secondJobScene(c.second, k, true);
  }
  if (!run) await prep();
}
const PHASE_CLASS = { 普通: 'p0', 特殊: 'p1', BOSS: 'p2' };
// ---------- 裝備 ----------
// The party's equipment (by request): free, the best a character can have at its base level put on it — the weapons
// on sale in any of the game's towns (jobs.json weaponShops, from levels.js weaponFrom), the body armours and shields
// the armour dealers sell (jobs.json armors, from levels.js armorFrom). What it holds is the player's to pick
// (c.hands, kept: { right: a weapon type, left: 'shield', 'none' or a weapon type, body / shield: an armour's item id
// picked, issue 28 }, the 裝備 tab): the best weapon of
// that type in its right hand (a staff's by MATK, any other's by ATK), and in its left the best shield, nothing, or
// with Lefthand Mastery (sim.dualWields) and a dagger, a one-handed sword or an axe in the right, the best of one of
// those (as RO's assassins: DUAL). A type it cannot have yet (none at its level) waits for the level, the best of
// what it can have meanwhile: the one it held, or its job's usual one (look.js defaultWeapon), or any.
const { DUAL, dualSprite, bestArm, armTypes, armorChoices } = L;
// what c holds and wears put on it (as c.hands picks: levels.js putOnGear) → whether its sprites changed (to load
// again: LOOK.loadLook)
function autoGear(c) {
  const was = [c.look.weapon, c.look.shield], dflt = LOOK.defaultWeapon(c.look.job, c.look.sex);
  const usual = Object.keys(WEAPON_SPRITE).find(t => WEAPON_SPRITE[t] === dflt);
  const w = L.putOnGear(c, usual, G?.forged || []);
  c.look.weapon = w === '' ? '' : w || dflt || c.look.weapon;  // ('': its hands bare, picked)
  return was[0] !== c.look.weapon || was[1] !== c.look.shield;
}
// 自動屬性 (by request, 12-27, back 12-31 by another rule: game/FORGE.md 7): a weapon's element picked for the map ahead,
// for a hand on it (c.hands.auto, the left's autoL: the weapon's item id), as the map or a hand changes, not in the fight
// (a sage's endows do that): of the party's forged ones of that weapon that nobody has picked by hand, and the plain one
// on sale of its type. Only an element that hits none of the map's monsters for less than the plain one does, and some
// for more (by request: with water and fire there the plain one, water on fire being no use on the water; with earth and
// wind, fire): goodOn. More than one such, or more than one hand on 自動: the best of all of them together, each worth
// the ATK it hits with × the map's rate for its element (mapRate), the party's few going where they do the most (a
// dual-wielder's hands as its masteries have them). As good as the plain one: the plain one. What comes of it is held
// as one picked is (c.hands.forged / forgedL)
const mobsOn = plan => (plan?.waves || []).flat().filter(d => d?.hp > 0 && db.attr[d.elementLv]?.Neutral?.[d.element] != null);
// (against the plain one's %, not 100: a ghost takes less of that)
function goodOn(plan, e) {
  const gain = mobsOn(plan).map(d => db.attr[d.elementLv][e][d.element] - db.attr[d.elementLv].Neutral[d.element]);
  return gain.every(x => x >= 0) && gain.some(x => x > 0);
}
// the % element e does on plan's monsters, over the time it takes to bring them down: each by its HP (those it does
// little to take the longest, so count the most)
function mapRate(plan, e) {
  const ms = mobsOn(plan), hp = ms.reduce((n, d) => n + d.hp, 0);
  return hp ? hp / ms.reduce((n, d) => n + d.hp / Math.max(1, db.attr[d.elementLv][e][d.element]), 0) : 100;
}
const anyAuto = () => W.chars.some(c => c.hands?.auto || c.hands?.autoL);
function autoEles() {
  if (!townPlan || !anyAuto()) return;  // (no map planned yet: as they are till it is, planAhead)
  const pool = new Set(G?.forged || []), hands = [];
  for (const c of W.chars) {
    const h = c.hands || {};
    for (const f of pool) if ((!h.auto && f.uid === h.forged) || (!h.autoL && f.uid === h.forgedL)) pool.delete(f);
  }
  const good = FG.ELES.filter(e => goodOn(townPlan, e)), rates = Object.fromEntries(['Neutral', ...good].map(e => [e, mapRate(townPlan, e)]));
  for (const c of W.chars) for (const left of [false, true]) {
    const h = c.hands || {}, item = left ? h.autoL : h.auto, g = item && db.gear[item];
    if (!g || (left && !(sim.dualWields(c) && DUAL.includes(h.right)))) continue;
    const dual = DUAL.includes(h.right) && DUAL.includes(h.left) && sim.dualWields(c);
    const share = !dual ? 1 : left ? 0.3 + 0.1 * sim.skillLv(c, 'AS_LEFT') : 0.5 + 0.1 * sim.skillLv(c, 'AS_RIGHT');
    const plain = bestArm(c, g.type), worth = (atk, e) => share * ((c.pc?.batk || 0) + atk) * rates[e];
    const mine = forgedFor(c).filter(f => f.item === item && pool.has(f));
    hands.push({ c, key: left ? 'forgedL' : 'forged', mine, worth: { '': plain ? worth(plain[1].atk, 'Neutral') : 0,
      ...Object.fromEntries(good.filter(e => mine.some(f => f.ele === e)).map(e => [e, worth(g.atk, e)])) } });
  }
  // (every way to hand them out: a party of three has six hands at most, five to pick of each)
  const left = {}, now = [];
  for (const f of pool) left[f.item + f.ele] = (left[f.item + f.ele] || 0) + 1;
  let best = [], top = -1;
  const go = (k, sum) => {
    if (k === hands.length) { if (sum > top + 1e-6) { top = sum; best = [...now]; } return; }
    const x = hands[k];
    for (const e of Object.keys(x.worth)) {
      const id = e && x.mine[0].item + e;
      if (e && !left[id]) continue;
      if (e) left[id]--;
      now[k] = e; go(k + 1, sum + x.worth[e]);
      if (e) left[id]++;
    }
  };
  go(0, 0);
  // (the one it has already kept, of those alike)
  const uid = hands.map((x, k) => { const f = best[k] && x.mine.find(y => y.uid === x.c.hands[x.key] && y.ele === best[k] && pool.has(y)); if (f) pool.delete(f); return f?.uid; });
  hands.forEach((x, k) => {
    if (best[k] && !uid[k]) { const f = x.mine.find(y => y.ele === best[k] && pool.has(y)); pool.delete(f); uid[k] = f.uid; }
    const { [x.key]: was, ...h } = x.c.hands;
    x.c.hands = uid[k] ? { ...h, [x.key]: uid[k] } : h;
  });
}
// the map ahead is `plan` (null: not planned yet): what is on 自動 for it
function planAhead(plan) {
  townPlan = plan;
  if (plan && anyAuto()) gearAll();
}
// the whole party's (at the map ahead); gearAll: and kept
function wearAll() {
  autoEles();
  for (const c of W.chars) { if (autoGear(c)) LOOK.loadLook(c.look, () => {}); sim.calc(c); }
}
function gearAll() { wearAll(); keep(); }
// The headgear (by request: looks only, no numbers; jobs.json headgear, drawn by look.js): worn as c.look.hats { top,
// mid, low } (one over more than a slot under each), the party's not worn in G.hats (item ids, one a piece). A recruit
// from Lv 20 comes with some (rollHats, its own: c.ownHats); one taken off goes to the party's (an own one too, the
// party's from then on). The party's on a member that leaves come back to it (returnHats); a BOSS map won brings one
// (mapOver).
const HAT_SLOTS = ['top', 'mid', 'low'];
const hatIcon = id => `<img src="../assets/png/item/${id}.png" alt="" onerror="this.style.visibility='hidden'">`;
// the odds a recruit of base level lv has one in slot k (by request: from Lv 20, small at first, each slot its own):
// 10 % at Lv 20 up to 60 % on the head (top) and 35 % for the others at Lv 99, on a line
const hatChance = (lv, k) => lv < 20 ? 0 : 0.1 + ((k === 'top' ? 0.6 : 0.35) - 0.1) * Math.min(1, (lv - 20) / 79);
// a recruit's headgear: each slot by its odds, one its job can wear (L.canWear) whose slots are all still free
function rollHats(job, lv) {
  const hats = {}, jj = db.jobs[job], all = Object.entries(db.headgear || {});
  for (const k of HAT_SLOTS) {
    if (hats[k] || Math.random() >= hatChance(lv, k)) continue;
    const pick = anyOf(all.filter(([, g]) => g.slots.includes(k) && g.slots.every(x => !hats[x]) && L.canWear(jj, g)));
    if (pick) for (const x of pick[1].slots) hats[x] = +pick[0];
  }
  return Object.keys(hats).length ? hats : null;
}
// character c takes off what it wears in slot k (all the slots that one takes): to the party's
function takeOffHat(c, k) {
  const id = c.look.hats?.[k];
  if (!id) return;
  for (const x of HAT_SLOTS) if (c.look.hats[x] === id) delete c.look.hats[x];
  c.ownHats = (c.ownHats || []).filter(x => x !== id);
  (G.hats ??= []).push(id);
}
// c puts on one of the party's (id): off the party's, what it wore in its slots taken off
function putOnHat(c, id) {
  const i = (G.hats || []).indexOf(id), g = db.headgear[id];
  if (i < 0 || !g) return;
  G.hats.splice(i, 1);
  c.look.hats ??= {};
  for (const k of g.slots) takeOffHat(c, k);
  for (const k of g.slots) c.look.hats[k] = id;
}
// the party's on a member leaving (not its own) back to the party (its cards go to the one joining in its place:
// recruitSwap)
function returnHats(c) {
  for (const id of new Set(Object.values(c.look.hats || {}).filter(Boolean))) if (!(c.ownHats || []).includes(id)) (G.hats ??= []).push(id);
}

// 裝備 (under 狀態 in the character's window, issue 44: by request one tab, 裝備 under the status): its slots, 頭 耳
// 嘴 (headgear) 身 (its armour, by level) 右手 左手; a slot tapped at the map ahead (edit) puts what may go there on a
// carousel under them (gearCarousel, as the MVPs' and the first jobs': by request), the one in the middle what it
// wears, the first place an empty one taking it off (by request): the headgear the party has (G.hats) that its job
// can wear, 身 the best armour and those with MDEF (issue 28: L.armorChoices, the shields in 左手 too), a hand the
// best of each kind at its level; `open`, the slot whose carousel is shown
const HAT_OF = { head: 'top', ear: 'mid', mouth: 'low' };
const HAT_ZH = { top: '頭', mid: '耳', low: '嘴' };
// a headgear's line: the slots it takes, and (on c, worn: id) whether it came with c
const hatLine = (g, c, id) => g.slots.map(k => HAT_ZH[k]).join('＋') + (c && (c.ownHats || []).includes(id) ? '・自己帶來的' : '');
const GEAR_SLOTS = [['head', '頭'], ['ear', '耳'], ['mouth', '嘴'], ['body', '身'], ['left', '左手'], ['right', '右手']];  // (two by two: 左手 on the left, by request)
const armLine = g => `${WEAPON_ZH[g.type] || g.type}・ATK ${g.atk}${g.matk ? `・MATK ${g.matk}` : ''}`;
const defLine = g => `${g.slot === 'shield' ? '盾・' : ''}DEF ${g.def}${g.mdef ? `・MDEF ${g.mdef}` : ''}`;
const gearIcon = id => `<img src="../assets/png/item/${id}.png" alt="" onerror="this.style.visibility='hidden'">`;
// a forged weapon's icon (game/forge.js): its weapon's, its element's stone on the lower right corner (by request)
const forgedIcon = f => { const st = db.items[FG.STONE[f.ele]]; return `<span class="fgi">${gearIcon(f.item)}${st?.icon ? `<img class="fst" src="../assets/${st.icon}" alt="">` : ''}</span>`; };
// what is in each of c's slots: { slot: its insides (gearHtml's button's) }
function gearSlots(c) {
  const icon = gearIcon;
  const arm = c.arm && db.gear[c.arm], armL = c.armL && db.gear[c.armL], body = c.body && db.armors[c.body];
  const shieldId = c.look.shield && sim.SHIELDS[c.look.shield]?.id, shield = shieldId && db.armors[shieldId];
  const hat = k => { const id = c.look.hats?.[k], g = id && db.headgear?.[id]; return g && [id, g.name]; };
  const fR = heldForged(c), fL = heldForged(c, true), armName = fR ? FG.forgedName(fR) : arm?.name;
  const has = { head: hat('top'), ear: hat('mid'), mouth: hat('low'), body: body && [c.body, body.name], right: arm && [c.arm, armName, fR],
    left: armL ? [c.armL, fL ? FG.forgedName(fL) : armL.name, fL] : shield ? [shieldId, shield.name] : arm && sim.BOTH_HANDS.has(arm.type) ? [c.arm, armName, fR] : null };  // (a two-handed one in both hands: by request)
  return Object.fromEntries(GEAR_SLOTS.map(([k, label]) => { const x = has[k]; return [k, `<span class="gk">${label}</span>${x ? x[2] ? forgedIcon(x[2]) : icon(x[0]) : ''}<span class="gn">${x ? esc(x[1]) : '—'}</span>`]; }));
}
function gearHtml(c, open, edit) {
  const inside = gearSlots(c), slot = ([k]) => rb(inside[k], `data-gear="${k}"`, k === open);
  let under = '';
  if (open && edit) {
    // (by request: the carousel on the left, the one in the middle's name on the right, what it gives under it)
    // (a weapon had in several elements: a wheel of them on its icon's right edge, .gv, gone round up and down: .v; only
    // the elements, by request, not the weapon over again; 自動 a bold A, the plain one an empty place)
    const list = gearChoices(c, open), tall = list.some(x => x.vars?.length > 1);
    const icon = x => !x.id ? '' : x.hat ? hatIcon(x.id) : x.forged ? forgedIcon(x.forged) : gearIcon(x.id);
    const ele = x => x.auto ? '<i>A</i>' : !x.forged ? '' : `<img src="../assets/${db.items[FG.STONE[x.forged.ele]]?.icon}" alt="">`;
    under = `<div class="gcrow${tall ? ' v' : ''}"><div class="jcs gcs">${list.map((x, i) => `<div class="gc${x.id ? '' : ' none'}" data-i="${i}">${x.vars?.length > 1 ? gearIcon(x.id) + `<div class="gw">${Array.from({ length: ringOf(x.vars.length) }, (_, k) => `<div class="gv" data-v="${k}">${ele(x.vars[k % x.vars.length])}</div>`).join('')}</div>` : icon(x)}</div>`).join('')}</div>` +
      '<div class="gcname"><b id="g-name"></b><small id="g-line"></small></div></div>';
  }
  return `<div class="gearslots${edit ? '' : ' still'}">${GEAR_SLOTS.map(slot).join('')}</div>${under}`;
}
// what may go in slot `open` of c's, in the order the carousel has them, the empty one first: [{ id (an item's, for its
// icon; none: the empty one), hat, forged (a forged one: its icon game.js forgedIcon), name, line, pick (gearPut's), on: what it wears now }]; a weapon's place (armPlaces) has `vars` too, what it is had as,
// each such an entry
function gearChoices(c, open) {
  const arm = c.arm && db.gear[c.arm], armL = c.armL && db.gear[c.armL], h = c.hands || {};
  const shieldId = c.look.shield && sim.SHIELDS[c.look.shield]?.id;
  const empty = (pick, on, name = '不裝備') => ({ name, line: '', pick, on });
  if (HAT_OF[open]) {
    // (each the party has once, by id, what it wears among them: the same order whichever is worn)
    const k = HAT_OF[open], worn = c.look.hats?.[k], jj = sim.jobFor(c);
    const ids = [...new Set([...(G.hats || []), ...worn ? [worn] : []])].filter(id => db.headgear[id]?.slots.includes(k) && (id === worn || L.canWear(jj, db.headgear[id]))).sort((a, b) => a - b);
    return [empty('HO:' + k, !worn), ...ids.map(id => { const g = db.headgear[id], n = (G.hats || []).filter(x => x === id).length + (id === worn);
      return { id, hat: true, name: g.name + (n > 1 ? ` ×${n}` : ''), line: hatLine(g, c, id), pick: 'H:' + id, on: id === worn }; })];
  }
  if (open === 'body') {
    // (the best's pick 'auto': the best at each level from then on)
    const off = h.body === 'none', bodies = armorChoices(c, 'body'), picked = bodies.findIndex(([x], y) => y && +x === +h.body);
    return [empty('B:none', off), ...bodies.map(([i, g], k) => ({ id: +i, name: g.name, line: defLine(g),
      pick: 'B:' + (k ? i : 'auto'), on: !off && (picked > 0 ? k === picked : k === 0) }))];
  }
  if (open === 'right') return [empty('R:none', !arm), ...armPlaces(c, Object.keys(L.WEAPON_SPRITE))];
  // (the left hand, by request: its shields, a dual-wielding assassin's second weapon whatever its right holds, and the
  // two-handed weapons, held in both; what does not go with the right hand's changes that one too: rightFor)
  const two = arm && sim.BOTH_HANDS.has(arm.type), now = two ? 'two' : armL ? armL.type : shieldId ? 'shield' : 'none';
  const shields = armorChoices(c, 'shield'), picked = shields.findIndex(([x], y) => y && +x === +h.shield);
  return [empty('L:none', now === 'none', '不拿東西'),
    ...shields.map(([i, g], k) => ({ id: +i, name: g.name, line: defLine(g), pick: 'S:' + (k ? i : 'auto'), on: now === 'shield' && (picked > 0 ? k === picked : k === 0) })),
    ...sim.dualWields(c) ? armPlaces(c, DUAL.filter(t => dualSprite(DUAL.includes(arm?.type) ? arm.type : DUAL[0], t)), true) : [],
    ...armPlaces(c, Object.keys(L.WEAPON_SPRITE).filter(t => sim.BOTH_HANDS.has(t)))];
}
// the weapons of `types` c can have now, for its right hand (or both), or its left (`left`: a dual-wielder's), a place
// on the carousel each: the best on sale of a type and the party's forged ones, the same weapon one place whatever its
// element (by request), its `vars` 自動 (autoEles, by request), the plain one, then by element (FG.ELES), those alike one (by request). Of those alike: the one it holds there, else one nobody holds, else another's. The place's own entry is
// the one it holds, else the first that is in nobody else's hands
function armPlaces(c, types, left = false) {
  const places = [], held = heldForged(c, left), other = heldForged(c, !left), auto = c.hands?.[left ? 'autoL' : 'auto'], id = left ? c.armL : c.arm, note = left ? '（左手）' : '';
  const free = f => { const by = forgedBy(f); return !by || by === c; };
  for (const t of types) {
    const best = bestArm(c, t), of = new Map();
    if (best) of.set(+best[0], [{ id: +best[0], name: best[1].name, line: armLine(best[1]) + note, pick: (left ? 'L:' : 'R:') + t, on: !auto && !held && +id === +best[0] }]);
    // (not the one in its other hand: by request, 12-28, either way about)
    const mine = forgedFor(c).filter(f => db.gear[f.item].type === t && f !== other);
    for (const e of FG.ELES) for (const item of new Set(mine.map(f => f.item))) {
      const same = mine.filter(f => f.item === item && f.ele === e);
      if (!same.length) continue;
      const f = same.find(x => x === held) || same.find(x => !forgedBy(x)) || same.find(free) || same[0];
      if (!of.has(item)) of.set(item, []);
      of.get(item).push({ id: item, forged: f, name: FG.forgedName(f), line: forgedLine(c, f) + note,
        pick: (left ? 'FL:' : 'F:') + f.uid, on: !auto && held === f, taken: !free(f) });
    }
    for (const [item, vars] of of) if (vars.some(x => x.forged)) vars.unshift({ id: item, auto: true, left, pick: (left ? 'AL:' : 'A:') + item, on: auto === item });
    for (const vars of of.values()) places.push({ ...vars.find(x => x.on) || vars.find(x => !x.taken) || vars[0], vars });
  }
  return places;
}
// what a hand on 自動 is called, by what it has picked (so once it is put on: gearCarousel)
function autoWords(c, left) {
  const f = heldForged(c, left), g = db.gear[left ? c.armL : c.arm];
  return { name: f ? FG.forgedName(f) : g?.name || '', line: `自動選屬性：${ELEMENT_ZH[f?.ele || 'Neutral']}${g ? `・ATK ${g.atk}` : ''}${left ? '（左手）' : ''}` };
}
// what c's right hand has to change to for its left to hold something (`dual`: a second weapon, else a shield or
// nothing): a weapon type, its job's usual one if it goes, else the strongest that does ('none': it has none); null:
// it can stay as it is
function rightFor(c, dual) {
  const goes = t => dual ? DUAL.includes(t) : !sim.BOTH_HANDS.has(t), now = c.arm && db.gear[c.arm]?.type;
  if (now ? goes(now) : !dual) return null;
  const dflt = LOOK.defaultWeapon(c.look.job, c.look.sex), might = t => { const g = bestArm(c, t)[1]; return Math.max(g.atk, g.matk || 0); };
  const types = armTypes(c).filter(goes).sort((a, b) => might(b) - might(a));
  return types.find(t => L.WEAPON_SPRITE[t] === dflt) || types[0] || 'none';
}
// the party's forged weapons (G.forged, game/forge.js) c can hold now (its job, its level: levels.js weaponFrom), the
// one c holds (heldForged: picked, c.hands.forged / forgedL, and held, its element on it) and who holds the others
const forgedFor = c => { const jj = sim.jobFor(c); return (G?.forged || []).filter(f => { const g = db.gear[f.item]; return g && L.canWield(jj, g) && c.blv >= L.weaponFrom(g); }); };
const heldForged = (c, left = false) => (left ? c.armLEle : c.armEle) ? (G?.forged || []).find(f => f.uid === c.hands?.[left ? 'forgedL' : 'forged']) || null : null;
const forgedBy = f => W.chars.find(x => heldForged(x) === f || heldForged(x, true) === f) || null;
const forgedLine = (c, f) => { const by = forgedBy(f); return armLine(db.gear[f.item]) + (by && by !== c ? `・在${by.name || jobLabel(by.look.job)}手上` : ''); };
// c's slot `open`'s carousel in el (gearHtml's), what is worn in the middle, round and round (by request);
// what passes the middle put on at once, to be seen on it (by request: the headgear first, all of it since 12-28), the
// slots shown anew as it does, `done()` once it stops. All but the headgear put on what the party had as the drag
// began, not on what passed before it: only the one stopped at takes a weapon out of another's hands, or changes the
// other hand
const GC = { x: [0, 50, 84, 106], scale: [1, 0.62, 0.44, 0.34], alpha: [1, 0.7, 0.35, 0], drag: 48, wrap: true, whole: true };  // (two each side whole in .gcs's 200 px)
// (a weapon's elements, a wheel on its icon's right edge, by request in the room one icon takes, the next and the one
// before it faded over and under the one picked: y, how far those are off the middle, scale and alpha by places off it;
// two are put on it twice over, one to be seen over and one under)
const GV = { y: 21, scale: [1, 0.72, 0.5], alpha: [1, 0.5, 0], drag: 28 }, ringOf = n => n === 2 ? 4 : n;
function gearCarousel(el, c, open, done) {
  const strip = el.querySelector('.gcs');
  if (!strip) return;
  const list = gearChoices(c, open), at = Math.max(0, list.findIndex(x => x.on)), hat = !!HAT_OF[open];
  const start = list.map(x => x.vars ? Math.max(0, x.vars.findIndex(y => y.pick === x.pick)) : 0), of = (i, v) => list[i].vars?.[v] || list[i];
  let worn = at + ':' + start[at], tried = false;  // (tried: something put on on the way; a headgear it came with becomes the party's then)
  // (what each of the party had: its weapon too, what putOnGear goes by where none is picked)
  const had = W.chars.map(x => ({ x, hands: x.hands, arm: x.arm }));
  const back = () => { for (const { x, hands, arm } of had) {
    x.hands = hands; x.arm = arm;
    if (autoGear(x)) LOOK.loadLook(x.look, () => {});
    sim.calc(x);
  } };
  const col = (el, v) => { const cards = el.querySelectorAll('.gv'), m = cards.length; cards.forEach((x, k) => {
    const o = around(k - v, m), a = Math.abs(o);
    x.style.transform = `translateY(${(GV.y * Math.sin(2 * Math.PI * o / m) / Math.sin(2 * Math.PI / m)).toFixed(1)}px) scale(${lerpIn(a, GV.scale).toFixed(3)})`;
    x.style.opacity = lerpIn(a, GV.alpha).toFixed(3);
    x.style.zIndex = String(100 - Math.round(a * 20));
  }); };
  const car = carousel(strip, list, (i, v) => {
    const x = of(i, v), is = i + ':' + v;
    const tell = () => { const { name, line } = x.auto ? autoWords(c, x.left) : x; $('g-name').textContent = name; $('g-line').textContent = line.replaceAll('・', '\n'); };  // (each on a line of its own)
    if (is === worn) return tell();
    worn = is; tried = true;
    if (!hat) back();
    if (hat || i !== at || v !== start[at]) gearPut(c, x.pick);
    sim.calc(c);
    tell();
    const inside = gearSlots(c);
    for (const b of el.querySelectorAll('[data-gear]')) b.innerHTML = inside[b.dataset.gear];
  }, null, at, { ...GC, surface: strip.parentElement, up: { n: i => list[i].vars?.length || 1, ring: i => ringOf(list[i].vars?.length || 1), start, drag: GV.drag, place: col },
    settled: () => { if (tried) done(); } });
  requestAnimationFrame(() => car.fit());
}
// c puts on what `pick` (gearChoices') is: H: a headgear (its id), HO: its slot's taken off; B: the body armour, S: a
// shield in the left hand (an item id, 'auto' the best: levels.js armorOn, or 'none'); R, L: a weapon type in that hand,
// or 'none'
// F, FL: a forged weapon (its uid, G.forged) in the right or the left hand, A, AL: a weapon on 自動 (its item id:
// autoEles); out of anyone else's (by request: one at
// a time, the other back on its kind's best)
// (what goes in the left hand with what the right holds in its way, a two-handed weapon or one that is no dual-wielder's:
// the right changed for one that goes with it, rightFor)
function gearPut(c, pick) {
  const [hand, v] = pick.split(':'), id = v === 'auto' ? undefined : v === 'none' ? 'none' : +v;
  // (what each hand has picked: a forged weapon, or 自動 (the weapon's item id) and the one that gave it)
  const { forged, forgedL, auto, autoL, ...h } = c.hands || {};
  const ofR = { ...forged && { forged }, ...auto && { auto } }, ofL = { ...forgedL && { forgedL }, ...autoL && { autoL } };
  const swap = 'S L FL AL'.split(' ').includes(hand) ? rightFor(c, hand === 'FL' || hand === 'AL' || DUAL.includes(v)) : null;
  const keepR = swap ? { right: swap } : forged === v ? auto && { auto } : ofR, keepL = forgedL === v ? autoL && { autoL } : ofL;
  if (hand === 'H') putOnHat(c, id);
  else if (hand === 'HO') takeOffHat(c, v);
  else if (hand === 'F' || hand === 'FL') {
    const f = (G.forged || []).find(x => x.uid === v);
    if (!f) return;
    for (const x of W.chars) {
      if (x === c || !x.hands || (x.hands.forged !== v && x.hands.forgedL !== v)) continue;
      const { forged: a, forgedL: b, ...rest } = x.hands;
      x.hands = { ...rest, ...a && a !== v && { forged: a }, ...b && b !== v && { forgedL: b } };
      if (autoGear(x)) LOOK.loadLook(x.look, () => {});
      sim.calc(x);
    }
    const type = db.gear[f.item].type;
    c.hands = hand === 'F' ? { ...h, ...keepL, right: type, forged: v } : { ...h, ...keepR, left: type, forgedL: v };
  }
  else if (hand === 'A') c.hands = { ...h, ...ofL, right: db.gear[v].type, auto: +v };
  else if (hand === 'AL') c.hands = { ...h, ...keepR, left: db.gear[v].type, autoL: +v };
  else c.hands = hand === 'B' ? { ...h, ...ofR, ...ofL, body: id } : hand === 'S' ? { ...h, ...keepR, left: 'shield', shield: id }
    : hand === 'R' ? { ...h, ...ofL, right: v } : { ...h, ...keepR, left: v };
  autoGear(c);
  LOOK.loadLook(c.look, () => {});
  // (all on 自動, this one or another's: what it took, or gave back; not kept, gearCarousel's done does)
  if (anyAuto()) wearAll();
}

// ---------- 鍛造 (game/FORGE.md: forge.js) ----------
// A blacksmith's 鍛造 tab (at the map ahead only, by a member of the party: gearEdit): the party's ores, what it can
// forge (each smithing skill's weapon, its odds), the element (a stone of it there), 打造 at the foot; what comes of it
// kept at once (no reloading for another go: by request). The party's forged weapons under it, and who holds each.
// A priest of the party with Gloria (FG.gloriaBy) sings it first, its LUK in the odds (by request).
let forgePick = { item: null, ele: null };
// (by request: 打造 plays the smith's skill action with the client's refine effect and sound, success or failure:
// EF_REFINEOK / EF_REFINEFAIL, roBrowser 154 / 155 — no cast, as a forge in RO (skill_produce_mix), and no window
// after it: the effect tells. 打造 off while it plays, FORGE_SHOW_MS)
// (by request: a priest of the party with Gloria sings it first — its skill action, EF_GLORIA on each of the party,
// as sim.js's partyBuff; no cast, as Gloria's — the smith forging GLORIA_MS after)
const FORGE_SHOW_MS = 1800, FORGE_POSE = 12, GLORIA_MS = 1500;  // (12: the skill action, sim.js castGroup's)
let forging = false;
const ORE_IDS = () => [FG.ORIDECON, ...FG.ELES.map(e => FG.STONE[e])];
const pctOf = n => `${Math.round(n)}%`;
// what c can forge now, picked: { item, ele, ok (the ores there) }
function forgeNow(c) {
  const ores = G.ores || {}, list = FG.forgeable(c).filter(x => x.lv && x.item);
  if (!list.some(x => x.item === forgePick.item)) forgePick.item = list[0]?.item ?? null;
  if (!(ores[FG.STONE[forgePick.ele]] > 0)) forgePick.ele = FG.ELES.find(e => ores[FG.STONE[e]] > 0) || forgePick.ele || FG.ELES[0];
  return { ...forgePick, ok: !!forgePick.item && ores[FG.ORIDECON] > 0 && ores[FG.STONE[forgePick.ele]] > 0 };
}
function forgeHtml(c) {
  ['EF_REFINEOK', 'EF_REFINEFAIL', 'EF_GLORIA'].forEach(E.preload);  // (打造's: loaded before it plays)
  const ores = G.ores || {}, now = forgeNow(c), gloria = !!FG.gloriaBy(W.chars, c);
  // (by request: the smithing skills learned only, no skill's name and level on them)
  const arms = FG.forgeable(c).filter(x => x.lv > 0).map(x => {
    const id = x.item ?? x.next[0], g = db.gear[id], can = x.item != null;
    const why = can ? `成功率 ${pctOf(FG.rateOf(c, x.skill, gloria).avg)}` : `Base Lv ${x.next[1]} 起`;
    return `<div class="item fw${can ? '' : ' off'}${can && x.item === now.item ? ' on' : ''}"${can ? ` data-fw="${x.item}"` : ''}>${gearIcon(id)}` +
      `<span class="what"><b>${esc(g.name)}</b><small>${esc(armLine(g))}</small></span><span class="price">${why}</span></div>`;
  }).join('');
  // (those alike one line with how many, by request, and who holds them)
  const alike = new Map();
  for (const f of G.forged || []) { const k = f.item + f.ele; alike.set(k, [...alike.get(k) || [], f]); }
  const list = [...alike.values()].map(fs => { const f = fs[0], by = fs.map(forgedBy).filter(Boolean);
    return `<div class="item">${forgedIcon(f)}<span class="what"><b>${esc(FG.forgedName(f))}${fs.length > 1 ? ` ×${fs.length}` : ''}</b><small>${esc(armLine(db.gear[f.item]))}</small></span>` +
      `<span class="price"><small>${by.length ? esc([...new Set(by)].map(x => x.name || jobLabel(x.look.job)).join('、')) + '拿著' : '沒人拿'}</small></span></div>`; }).join('');
  // (by request: the ores and the elements one row, kept at the window's foot however far it is scrolled: .fbar
  // sticky; each count on its icon's corner, as the client's bag, for the row to fit a phone: the four buttons alike; the element's word left of it, by request)
  const oriId = FG.ORIDECON, ico = id => `<span class="fico">${itemIcon(id)}<i>${ores[id] || 0}</i></span>`;
  const eles = FG.ELES.map(e => { const n = ores[FG.STONE[e]] || 0;
    return rb(`${B.ELEMENT_ZH[e]}${ico(FG.STONE[e])}`, `data-fe="${e}" title="${esc(db.items[FG.STONE[e]]?.name || '')}"${n ? '' : ' disabled'}`, e === now.ele && n > 0); }).join('');
  return (arms || '<div class="muted">還沒學會武器製作技能</div>') + (list ? `<h4>鍛造武器</h4>${list}` : '') +
    `<div class="fbar"><span title="${esc(db.items[oriId]?.name || oriId)}">${ico(oriId)}</span>${eles}</div>`;
}
// ---------- cards (by request) ----------
// The party's cards: each character's on it (c.cards, as many as it likes, wherever RO would slot them; by request,
// issue 77, no stack of the party's: G.cards, a save's from before, its leader's — cardsToLeader), bought for one and
// given from one to another in a character's 卡片 tab at the map ahead, sold back there (in the town). A map won (not the
// training ground, nor 對戰 or an MVP) puts cards on sale in town (by request, issue 5: no longer one taken free after
// the map), G.shop: rollCards' CARD_PICK, the hard version of a map one more, bought in the shop's 卡片 (shopCards) at
// L.CARD_PRICE each, as many as the money buys or none, those left gone as the party sets off. The pool: jobs.json
// cards the simulation works out (cards.js supported); an MVP's only on a BOSS map, one of them there among the offer.
// Not those adding to the exp a race gives (issue 46, by request: no map gives exp, so all they do is the damage taken
// from that race +20%) — those already had are kept, and the 道具 tab and the sandbox still have them.
const CARD_PICK = 3;
const noExp = x => !/\bbExpAddRace\b/.test(x.script || '');
const cardPool = () => Object.keys(db.cards || {}).map(sim.cardOf).filter(x => x && supported(x) && noExp(x));
// the kinds of monster in a plan's waves (issue 38: not those they summon), by id (a scaled one's, levels.js scaled:
// 1002@1.20, as its own)
const waveMobs = plan => [...new Set((plan.waves || []).flat().map(d => parseInt(String(d?.id))).filter(Boolean))];
// what a map's offer is drawn from (kept in G.shop, so 重抽 draws by the same rules): its BOSS, its monsters, hard
const offerOf = plan => ({ boss: plan.phase?.name === 'BOSS', mobs: waveMobs(plan), hard: !!plan.hard });
// the cards offered (src: offerOf), n of them (by default all of them; 重抽, by request: as many as are left, by the
// same rules, the MVP's, this map's monster's and the hard map's like the party's coming first while there is room)
function rollCards(src, n = CARD_PICK + (src.hard ? 1 : 0)) {
  const all = cardPool(), pool = all.filter(x => !x.mvp), out = [];
  const take = list => { const left = list.filter(x => !out.includes(x)); if (left.length && out.length < n) out.push(anyOf(left)); };
  // (still any MVP's, not the BOSS's own: issue 38, by request)
  if (src.boss) take(all.filter(x => x.mvp));
  // (issue 38, by request: one card of a monster of this map's waves — one of them by chance, of those with a card in
  // the pool not yet offered, then one of its cards, jobs.json cards' mobs; none: all by chance, nothing said)
  const mine = (src.mobs || []).map(m => pool.filter(x => (x.mobs || []).includes(m))).filter(l => l.some(x => !out.includes(x)));
  if (mine.length) take(anyOf(mine));
  // (a hard map's, by request: one like a card the party has on, cards.js cardKeys — one, issue 38, by request: it
  // was one or two)
  if (src.hard) {
    const have = new Set(W.chars.flatMap(c => (c.cards || []).flatMap(id => sim.cardOf(id) ? cardKeys(sim.cardOf(id)) : [])));
    take(pool.filter(x => cardKeys(x).some(k => have.has(k))));
  }
  while (out.length < n && out.length < all.length) take(pool.length > out.length ? pool : all);
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out.map(x => x.id);
}
// the town's card offer after a map won (G.shop): { ids (on sale), src (offerOf), rerolls (重抽 so far), seen (the
// 卡片 tab opened: the shop's tab marked till then) }
const shopOf = plan => { const src = offerOf(plan); return { ids: rollCards(src), src, rerolls: 0, seen: false }; };
// what a card, the supply and 重抽 cost the party now (by request: a merchant's Discount or a rogue's Haggle off all of
// it, L.buyOff)
const partyOff = () => L.buyOff(W.chars);
const cardPrice = () => L.offPrice(L.CARD_PRICE, partyOff());
const rerollPrice = () => L.offPrice(L.rerollPrice(G.shop?.rerolls || 0), partyOff());
const supplyPrice = key => L.offPrice(L.supplyOf(key).price, partyOff());
// A hand of cards (by request: held as playing cards and swiped through, floating over the scene, no window): the
// cards' illustrations side by side, overlapping, those to each side a little turned, lower and smaller (a slight
// fan), the middle one whole and lit; dragged sideways (following the finger, let go to the nearest), a neighbour
// tapped or ←→ bringing one to the middle; shown(i) whenever the middle one changes. With put and aim (by request,
// issue 77: no stacks — aim.pick(x, i, snap) → { c, x, y } whom card i goes to with the finger at client x across,
// and where, or none; snap: where the party was as it was taken up, heroSnap): any of them (by request, not only the middle one; the window describing it meanwhile) dragged up past
// HAND.up of its height (smaller as it goes up), the one it would go to marked ▼ (heroMark) and the camera on it (aimCam), and let go (or ↑: the one in the
// middle of the screen's) is thrown into that one (flyArc), then put(i, mid, c); short of it, or to no one, it goes
// back. A tap hops the card it brings to the middle up a little (by request: it goes up to be had). Coming in (enter, issue 1): a stack, unturned, fading in as it
// rises a little, then spread into the fan; laid out again whenever its size changes (drawn while its pane was still
// hidden, its size 0, every card sat in the middle turned by its place: a ring). can(i) (the shop's, by request,
// issue 5: whether the money buys it): one it says no to is dimmed and, dragged up, goes back as one short of it
// would. face(id) (the shop's supply, issue 5): { cls, html } for one that is no card, none for a card. → { cur,
// sink (folded and taken down: the shop's 重抽), drop (one taken away, the rest closing up: sold) }
const CATCH_TAU = 90;  // (ms: a card brought back into the hand caught by it sliding over, cardHand)
const EASE = { in: 'cubic-bezier(.55,0,1,.45)', out: 'cubic-bezier(0,.55,.45,1)' };  // (easeInCirc, easeOutCirc: the shop's 重抽, by request — tried the Quarts; index.html .fan.redeal)
const HAND = { hop: 16, hopMs: 320, shrink: 0.55, step: 0.56, rot: 3.5, drop: 2.5, scale: 0.9, up: 0.7, rise: 14, fade: 400, spread: 90, open: 500, fold: 320, close: 300, apart: 0.56, sink: 150, sinkMs: 340, redealAt: 110, flyMs: 200 };  // (redealAt: as the old cards start down, easeInCirc, a 重抽's new ones coming)
// the glide after a swipe: tau its slowing (ms; a 1/e of its speed left each), window the ms of the swipe its speed is
// taken over, still: none if the finger stopped that long before it let go; min, max: cards a ms (by eye)
const GLIDE = { tau: 325, window: 100, still: 60, min: 0.005, max: 0.06 };  // (max 0.03 till 11-30: raised, by request; min 0.0015 till 11-30: a slow swipe let go glided on to another card, by report)
// the hand going, by request (the card window left, a card drawn): each card but `keep` folded into the one in the
// middle's place as the hand's stack has them (cardHand's stack), and at once going down and fading out, the
// card's details under them too; inline, so that a copy (cardsLeave) is where they are
const LEAVE = { ms: 320, down: 24 };
function foldAway(float, keep = -1) {
  const fan = float.querySelector('.fan'), els = fan ? [...fan.children] : [], m = Math.max(0, els.findIndex(el => el.classList.contains('mid')));
  fan?.classList.remove('drag');
  els.forEach((el, i) => {
    if (i === keep) return;
    const d = Math.abs(i - m);
    el.style.transition = `transform ${HAND.open}ms cubic-bezier(.22,1,.36,1), opacity ${LEAVE.ms}ms ease-in`;
    el.style.transform = `translate(0px, ${(Math.min(d, 3) * 1.5 + LEAVE.down).toFixed(1)}px) rotate(0deg) scale(1)`;
    el.style.opacity = '0';
    el.style.zIndex = String(100 - d * 2);
  });
  for (const el of float.querySelectorAll(':scope > .cinfo, :scope > .cnone')) {
    el.style.transition = `transform ${LEAVE.ms}ms ease-in, opacity ${LEAVE.ms}ms ease-in`;
    el.style.transform = `translateY(${LEAVE.down}px)`;
    el.style.opacity = '0';
  }
}
// what root shows of a hand (its .cardfloat) copied over the scene as it is closed or
// left (by request), there going (`fold`: foldAway's; else the copy faded where it is), then gone
// under: the screen the copy goes into, behind its windows (the result layer's, by request, issue 50; else over
// everything but a character's window), or { before: an element } it goes in just before, under it (by request,
// issue 5: a character's hand going as 商店 comes back, under the shop's window; the shop's own as it is left); bare: the hand alone goes, its card's description gone at once (by request,
// issue 50: the result layer's and a character's 卡片 tab's; the shop's too)
function cardsLeave(root, fold = true, under = null, bare = false) {
  const float = root?.querySelector('.cardfloat');
  if (!float?.offsetParent) return;
  const r = float.getBoundingClientRect(), box = document.createElement('div'), f = float.cloneNode(true);
  box.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;z-index:${under ? 0 : 9};pointer-events:none`;  // (under the windows, #s-alloc's 10: a tab's window drawn over it)
  const into = el => under?.before ? under.before.before(el) : (under || document.body).append(el);
  f.style.width = float.offsetWidth + 'px'; f.style.height = float.offsetHeight + 'px'; f.style.pointerEvents = 'none';
  for (const e of [f, ...f.querySelectorAll('[id]')]) e.removeAttribute('id');
  if (bare) f.querySelector('.cinfo')?.remove();
  box.append(f);
  into(box);
  const d0 = float.querySelector('.cdesc'), d1 = f.querySelector('.cdesc');
  if (d0 && d1) d1.scrollTop = d0.scrollTop;
  const out = el => el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: LEAVE.ms, easing: 'ease-in', fill: 'forwards' });
  if (fold) { f.getBoundingClientRect(); foldAway(f); }  // (the copy laid out as it was before it goes)
  else out(f);
  setTimeout(() => box.remove(), LEAVE.ms + 40);
}
function cardHand(fan, ids, at, shown, put = null, aim = null, enter = true, leave = false, can = null, face = null) {
  const n = ids.length;
  let pos = Math.max(0, Math.min(n - 1, at)), last = -1, drag = null, gone = false, touch = null;  // (touch: the one held up)
  let aimed = null;  // (whom the one held up goes to, let go now: ringed)
  const mark = (to, cam = true) => {  // (cam: the camera after it, aimCam; not as it is thrown — back once it lands)
    const was = aimed?.c || null, now = to?.c || null;
    aimed = to; heroMark(now, fan);
    if (cam && was !== now) aimCam(now);
  };
  fan.innerHTML = ids.map((id, i) => {
    const f = face?.(id), x = f ? null : sim.cardOf(id);
    return `<div class="hc${f ? ' ' + f.cls : ''}" data-i="${i}">${f ? f.html : x?.art ? `<img src="../assets/${x.art}" alt="" draggable="false">` : ''}</div>`;
  }).join('');
  const els = [...fan.children], cur = () => Math.max(0, Math.min(n - 1, Math.round(pos)));
  const may = i => !can || can(i);
  els.forEach((el, i) => el.classList.toggle('off', !may(i)));
  const zoom = () => fan.getBoundingClientRect().width / (fan.offsetWidth || 1) || 1;  // (the page's --z: client px to the fan's)
  // (the ones face() draws at its start, the shop's supply: HAND.apart of a card's width between them and the cards,
  // by request, issue 5, so they do not overlap — the cards put over as it comes to the middle, it as they do, the
  // way across that as the hand moves: past, its share of the way between the two)
  const firstCard = face ? ids.findIndex(id => !face(id)) : 0, lead = firstCard < 0 ? 0 : firstCard;
  const past = x => lead > 0 ? Math.max(0, Math.min(1, x - (lead - 1))) : 0;
  // (between the ones face() draws at the start, the shop's supply, and the first card, by request, issue 5: no give
  // there; let go between them, the supply's if within TO_LEAD of the way from it (40 %), else the first card's —
  // whatever the speed; sel: the one it would come to let go at p, lit and described as such, by request — the supply
  // lit only as it would be had)
  const TO_LEAD = 0.4;
  const sel = p => lead > 0 && p > lead - 1 && p < lead ? (p - (lead - 1) <= TO_LEAD ? lead - 1 : lead) : Math.max(0, Math.min(n - 1, Math.round(p)));
  const at0 = (o, i = null) => {  // a card o from the middle (i: which, for the gap after the supply): where it sits, its turn and size
    const d = Math.abs(o), w = els[0].offsetWidth, k = Math.min(d, 1), gap = i == null ? 0 : (past(i) - past(i - o)) * w * HAND.apart;
    return { x: o * w * HAND.step + gap, y: Math.min(d, 4) ** 2 * HAND.drop, r: o * HAND.rot, s: 1 - k * (1 - HAND.scale), hide: Math.abs(o * w * HAND.step + gap) > fan.offsetWidth / 2 + w };
  };
  // (while one is held up, by request: it lit and as big as the middle's, wherever it is, and the rest, the middle too,
  // as small as the sides; pressed, swiped or brought back into the hand, the middle's as ever)
  // (st: its size then; the hand going over to it and back as --hk does, 0 to 1, index.html: not at once, by request)
  const sized = (i, t) => touch == null ? t : { ...t, st: i === touch ? 1 : HAND.scale };
  // (one held up turned as the hand is where it is across, by request: as a card of the fan there would be)
  const tilt = (t, x) => ({ ...t, r: x / (els[0].offsetWidth * HAND.step) * HAND.rot });
  // (its size s, or st while one is held up (sized), --hk of the way between: index.html's .fan .hc)
  // (plain: s alone, for a move that must run on its own transition — the rest closing up over a card
  // thrown: --hk going back as it is let go changed the middle's neighbour's transform every frame, that transition
  // started over each time, so it lagged)
  const set = (el, t, lift = [0, 0], extra = '', plain = false) => {
    el.style.setProperty('--s0', t.s.toFixed(3));
    if (t.st != null) el.style.setProperty('--st', t.st.toFixed(3));
    const size = plain ? t.s.toFixed(3) : 'calc(var(--s0) + (var(--st, var(--s0)) - var(--s0)) * var(--hk))';
    el.style.transform = `translate(${(t.x + lift[0]).toFixed(1)}px, ${(t.y + lift[1]).toFixed(1)}px) rotate(${t.r.toFixed(2)}deg) scale(${size})${extra}`;
    fan.style.setProperty('--hk', touch == null ? '0' : '1');
  };
  const place = (anim = true) => {
    fan.classList.toggle('drag', !anim);
    els.forEach((el, i) => {
      const o = i - pos, t = sized(i, at0(o, i));
      set(el, t);
      // (a finger down on one: on top and described, the rest stacked from it, by request)
      el.style.zIndex = String(touch == null ? 100 - Math.round(Math.abs(o) * 2) : i === touch ? 200 : 100 - Math.abs(i - touch) * 2);
      el.style.visibility = t.hide ? 'hidden' : '';
      el.classList.toggle('mid', touch == null ? i === sel(pos) : i === touch);
      el.classList.remove('ready');
    });
    if (aimed) mark(null);
    const sh = touch ?? sel(pos);
    if (sh !== last) shown(last = sh);
  };
  const close = (i, p) => {
    // (redeal off, by report: after a 重抽 its easeInOutCirc, slow to start, had the rest hardly moving before the hand
    // was drawn again at HAND.close: they jumped)
    fan.classList.remove('drag', 'redeal'); fan.classList.add('open');
    els.forEach((el, k) => {
      if (k === i) return;
      const o = (k < i ? k : k - 1) - p, t = at0(o, k < i ? k : k - 1);
      set(el, t, [0, 0], '', true);
      el.style.zIndex = String(100 - Math.round(Math.abs(o) * 2));
      el.style.visibility = t.hide ? 'hidden' : '';
      el.classList.toggle('mid', Math.round(o) === 0);
    });
  };
  const go = d => { glide(); pos = Math.max(0, Math.min(n - 1, Math.round(pos) + d)); place(); };
  // (let go while swiping, by request, as macOS scrolls: going on at the finger's speed, slowing down
  // exponentially (GLIDE.tau) onto the card it comes to — where the speed would take it, that card's place — at the
  // ends the first or last; v: cards a ms, glide(): stopped where it is)
  let coast = 0;
  const glide = (v = 0) => {
    cancelAnimationFrame(coast); coast = 0;
    if (!v) return;
    const from = pos, to = sel(Math.max(0, Math.min(n - 1, pos + v * GLIDE.tau))), t0 = performance.now();  // (a glide may come to the supply, by request)
    const step = now => {
      const k = Math.exp(-(now - t0) / GLIDE.tau);
      pos = to - (to - from) * k;
      if (Math.abs(to - pos) < 0.002) { coast = 0; pos = to; return place(false); }
      place(false);
      coast = requestAnimationFrame(step);
    };
    coast = requestAnimationFrame(step);
  };
  // (thrown into the one it goes to, by request, issue 77: to; ↑, the one in the middle of the screen's)
  const fly = (lift = [0, 0], i = cur(), t = at0(i - pos, i), to = aim?.pick(innerWidth / 2, i)) => {
    if (gone || !put || !to || !may(i)) return;
    gone = true; glide(); mark(null, false);
    const h = to.c && heroesOnScreen().find(x => x.c === to.c);  // (where it is now, the camera on it)
    flyArc(els[i], h ? h.x : to.x, h ? h.y : to.y, ARC.into, 0);
    setTimeout(() => aimCam(null), ARC.ms);
    const mid = cur();
    // (the rest closing up over its place as it goes, by request — not all at once as the tab is drawn again: each
    // where it will be then, the middle as cardTabOn's put has it; `leave`: 抽卡's, folded up and gone, by request)
    if (n > 1) leave ? foldAway(fan.parentElement, i) : close(i, Math.max(0, Math.min(mid > i ? mid - 1 : mid, n - 2)));
    setTimeout(() => put(i, mid, to.c), n > 1 ? HAND.close : 200);  // (mid: the one in the middle then)
  };
  fan.onpointerdown = e => {
    if (gone) return;
    const gliding = !!coast;
    glide();
    const hc = e.target.closest('.hc');
    drag = { x: e.clientX, y: e.clientY, pos, axis: null, id: e.pointerId, on: gliding ? null : hc, lift: [0, 0], seen: [] };  // (a tap stopping a glide only stops it)
    fan.setPointerCapture(e.pointerId);
  };
  fan.onpointermove = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const z = zoom(), dx = (e.clientX - drag.x) / z, dy = (e.clientY - drag.y) / z;
    const lift = on => {  // (the one held: on top, lit, described; the rest of the hand where it is, by request — centred
      // on its place once it is put back)
      drag.axis = 'y'; drag.on = on; drag.ease = null; drag.ybase = null; drag.snap = aim ? heroSnap() : null;
      const j = drag.i = +on.dataset.i;
      drag.keep = j;  // (by request: the one taken up again from a swipe till the finger is lifted)
      if (touch !== j) { touch = j; place(false); }  // (lit while it is up, the rest from it)
      drag.t = sized(j, at0(j - pos, j));  // (where it was, turned and sized so while held: after the finger, not the hand)
      on.style.transition = 'none';
      // (the hand's order on top of each other from it while it is held, by request, not from the middle)
      els.forEach((x, k) => { x.style.zIndex = String(100 - Math.abs(k - j) * 2); x.classList.toggle('mid', x === on); });
      on.style.zIndex = '200';
      if (j !== last) shown(last = j);
    };
    if (!drag.axis) {
      if (Math.hypot(dx, dy) < 6) return;
      if (put && drag.on && -dy > Math.abs(dx)) lift(drag.on);
      else { drag.axis = 'x'; drag.base = [e.clientX, e.clientY]; }
    }
    if (drag.axis === 'x') {
      // (swiping and then up, by request: the card under the finger taken up out of it, as it would be from the start —
      // up more than sideways since the swipe last went sideways (drag.base), the finger's way from there its lift)
      const bx = (e.clientX - drag.base[0]) / z, by = (e.clientY - drag.base[1]) / z;
      if (Math.hypot(bx, by) >= 10 && -by > Math.abs(bx) && put) {
        const on = drag.keep != null ? els[drag.keep] : document.elementFromPoint(e.clientX, e.clientY)?.closest('.hc');
        if (on && fan.contains(on)) { [drag.x, drag.y] = drag.base; glide(); return lift(on), fan.onpointermove(e); }
      }
      if (Math.hypot(bx, by) >= 6 && -by <= Math.abs(bx)) drag.base = [e.clientX, e.clientY];
      drag.dx = dx;
      return swipe(true);
    }
    // (up: the one held after the finger, lit once far enough to go — to one: the one under the finger across, marked)
    const el = els[drag.i], to = -dy > el.offsetHeight * HAND.up && may(drag.i) ? aim?.pick(e.clientX, drag.i, drag.snap) : null, ready = !!to;
    // (brought back down into the hand without letting go, by request: swiping again — once taken up past a third of
    // its height, back under a sixth of it; drag.base there, so it is taken up again as from a swipe)
    // (or, by report, not taken up that far: held low, under a quarter of its height, and gone sideways more than up
    // since it last went up (drag.ybase, 10 px))
    const yb = drag.ybase ||= [e.clientX, e.clientY], bx = (e.clientX - yb[0]) / z, by = (e.clientY - yb[1]) / z;
    const aside = Math.hypot(bx, by) >= 10 && Math.abs(bx) > Math.abs(by);
    if (Math.hypot(bx, by) >= 6 && Math.abs(bx) <= Math.abs(by)) drag.ybase = [e.clientX, e.clientY];
    if (-dy > el.offsetHeight / 3) drag.high = true;
    if ((drag.high && -dy < el.offsetHeight / 6) || (aside && -dy < el.offsetHeight / 4)) {
      // (the hand sliding over to catch it, by request: its place where it is held across now, under the finger —
      // past the ends as the swipe's give there (÷3) would have it, drag.pos what the swipe would have come from)
      const at = drag.i - (drag.t.x + dx) / (el.offsetWidth * HAND.step), n1 = n - 1;
      // (slid there, by request, not at once: what it is off by and the card's lift going away exponentially (CATCH_TAU)
      // as the swipe goes on — the card under the finger across all the while, its lift alone coming down)
      el.style.transition = ''; el.classList.remove('ready'); mark(null);
      Object.assign(drag, { axis: 'x', high: false, x: e.clientX, y: e.clientY, dx: 0, pos: at < 0 ? at * 3 : at > n1 ? n1 + (at - n1) * 3 : at,
                            base: [e.clientX, e.clientY], seen: [], ease: { off: pos - at, lift: drag.lift, t0: performance.now() }, lift: [0, 0] });
      touch = null;  // (back in the hand: the middle lit again, by request)
      return swipe(false);
    }
    drag.lift = [dx, Math.min(0, dy)];
    // (smaller the higher it goes, by request, issue 77: held up big it hid the party — HAND.shrink of it off by the
    // height it goes at)
    const small = aim ? 1 - HAND.shrink * Math.min(1, Math.max(0, -dy / (el.offsetHeight * HAND.up))) : 1;
    set(el, tilt(drag.t, drag.t.x + dx), drag.lift, small < 1 ? ` scale(${small.toFixed(3)})` : '');
    el.classList.toggle('ready', ready);
    if (to?.c !== aimed?.c || !to !== !aimed) mark(to); else aimed = to;
  };
  // (the swipe's pos: where the finger has it (drag.dx), the ends giving (÷3), and what is left of a catch's slide
  // (drag.ease) — seen: kept for the speed let go at, without the slide; a frame drawn each while it slides)
  const swipe = seen => {
    const raw = drag.pos - drag.dx / (els[0].offsetWidth * HAND.step), now = performance.now();
    pos = raw < 0 ? raw / 3 : raw > n - 1 ? n - 1 + (raw - n + 1) / 3 : raw;
    if (seen) {
      drag.seen.push([now, pos]);
      while (drag.seen.length > 2 && now - drag.seen[0][0] > GLIDE.window) drag.seen.shift();
    }
    const c = drag.ease, k = c ? Math.exp(-(now - c.t0) / CATCH_TAU) : 0;
    if (c && k < 0.01) drag.ease = null;
    if (!drag.ease) return place(false);
    pos += c.off * k;
    place(false);
    const el = els[drag.i];
    const t = sized(drag.i, at0(drag.i - pos, drag.i));
    set(el, tilt(t, t.x + c.lift[0] * k), [c.lift[0] * k, c.lift[1] * k]);
    el.style.zIndex = '200';
    if (!c.raf) {
      const d = drag;
      c.raf = requestAnimationFrame(function tick() { c.raf = 0; if (drag === d && d.ease === c) swipe(false); });
    }
  };
  const up = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const was = drag; drag = null; touch = null;
    if (was.ease?.raf) cancelAnimationFrame(was.ease.raf);
    if (was.axis === 'y') {  // (short, by request: it stays lit and described, the hand coming round to centre it)
      els[was.i].style.transition = '';
      const to = aimed;
      mark(null, !to);  // (thrown: the camera kept on it till the card lands, by report — put back at once it went back as the card flew, the card landing where it had been)
      return to ? fly(was.lift, was.i, was.t, to) : go(was.i - cur());
    }
    if (was.axis === 'x') {  // (its speed over the last GLIDE.window ms; none when it was held still)
      const now = performance.now(), sn = was.seen, a = sn[0], b = sn[sn.length - 1];
      const v = sn.length > 1 && now - b[0] < GLIDE.still && b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) : 0;
      if (Math.abs(v) > GLIDE.min) return glide(Math.max(-GLIDE.max, Math.min(GLIDE.max, v)));
      glide(); pos = sel(pos); return place();  // (held still: onto the one sel has, the supply's TO_LEAD of the way)
    }
    if (was.on) { go(+was.on.dataset.i - cur()); if (put && aim) hop(was.on); }
    else go(0);  // (a glide stopped by a tap: onto the nearest)
  };
  fan.onpointerup = fan.onpointercancel = up;
  // (a tap's hop, by request, issue 77: up and back down, as CSS translate on top of where the hand has it)
  const hop = el => el.animate([{ translate: '0 0' }, { translate: `0 ${-HAND.hop}px`, offset: 0.4, easing: 'ease-in' }, { translate: '0 0' }],
    { duration: HAND.hopMs, easing: 'ease-out' });
  const keys = e => {
    if (!fan.isConnected) return removeEventListener('keydown', keys);
    if (!fan.offsetParent || gone) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') go(e.key === 'ArrowLeft' ? -1 : 1);
    else if (e.key === 'ArrowUp' && put) { e.preventDefault(); fly(); }
  };
  addEventListener('keydown', keys);
  // (the stack: each one in the middle, unturned, those under it a little lower; then fanned out)
  const stack = (anim = false, from = null) => {
    fan.classList.toggle('drag', !anim);
    fan.classList.toggle('open', anim);  // (folded up: easeOutQuint, as it spreads)
    els.forEach((el, i) => {
      // (a redeal, the shop's 重抽: the supply where it was in the hand before — from: that hand's pos — not stacked)
      if (from != null && i < lead) { const t = at0(i - from, i); set(el, t); el.style.zIndex = String(100 - Math.round(Math.abs(i - from) * 2)); el.style.visibility = ''; return; }  // (shown though it was far off: by report, it was gone turning back from the last card)
      const o = i - pos, d = Math.abs(o);
      set(el, { x: 0, y: Math.min(d, 3) * 1.5, r: 0, s: 1 });
      el.style.zIndex = String(100 - Math.round(d * 2));
      el.style.visibility = d > 3 ? 'hidden' : '';
      el.classList.toggle('mid', Math.round(o) === 0);
    });
  };
  // (the hand under the window below it, as a 重抽's cards go down and the new ones rise: sink, a redeal)
  const behind = () => {
    fan.style.position = 'relative'; fan.style.zIndex = '0';
    const w = fan.parentElement?.querySelector('.cinfo');
    if (w) { w.style.position = 'relative'; w.style.zIndex = '1'; }
    return w;
  };
  let laid = false, wide = 0, coming = false;
  const lay = () => {
    if (!fan.offsetWidth || !els[0].offsetWidth || fan.offsetWidth === wide) return;
    wide = fan.offsetWidth;
    if (laid) { if (!drag && !gone && !coming) place(false); return; }
    laid = true;
    fan.style.opacity = '';
    if (!enter) return place(false);
    deal(enter?.redeal);
  };
  // the hand dealt: stacked, then spread, the one in the middle kept
  const deal = redeal => {  // (redeal: the shop's 重抽, by request: the new cards dealt and spread, the supply left be)
    stack(false, redeal);
    fan.classList.toggle('redeal', redeal != null);
    fan.getBoundingClientRect();  // (the stack set before the spread's transition)
    // (a redeal's cards rising from where the old ones went down, by request: CSS translate, on top of the transform
    // the stack and the spread set)
    // rising easeOutCirc, by request; spreading easeInOutCirc: .fan.redeal; behind the window under them as they rise (by
    // request), as sink has the old ones go)
    // (and at once, the old ones going down in sink's copy, the supply turned from where it was, with the hand, to where
    // it is in this one: easeOutCirc, as sink's; the new cards rising as soon as the old ones start down, by request —
    // HAND.redealAt — not once they are gone)
    if (redeal != null) {
      els.forEach((el, i) => {
        if (i >= lead) return el.animate([{ translate: `0 ${HAND.sink}px`, opacity: 0 }, { translate: '0 0', opacity: 1 }], { duration: HAND.open, delay: HAND.redealAt, fill: 'backwards', easing: EASE.out });
        el.style.transition = `transform ${HAND.sinkMs}ms ${EASE.out}`;
        set(el, at0(i - pos, i));
        setTimeout(() => { el.style.transition = ''; }, HAND.sinkMs);
      });
      const w = behind();
      setTimeout(() => { fan.style.position = fan.style.zIndex = ''; if (w) w.style.position = w.style.zIndex = ''; }, HAND.redealAt + HAND.open);
    }
    else fan.animate([{ opacity: 0, transform: `translateY(${HAND.rise}px)` }, { opacity: 1, transform: 'none' }], { duration: HAND.fade, easing: 'ease-out' });
    coming = true;
    setTimeout(() => {
      coming = false;
      if (drag || gone) return;
      fan.classList.add('open'); place();  // (spread with easeOutQuint, index.html .fan.open)
      setTimeout(() => fan.classList.remove('open'), HAND.open);
    }, redeal != null ? HAND.redealAt + HAND.spread : HAND.spread);
  };
  if (enter && enter.redeal == null) fan.style.opacity = '0';
  shown(last = cur());  // (the middle one described at once: the window filled only as the hand spread, it pushed the hand up)
  const seen = new ResizeObserver(() => fan.isConnected ? lay() : seen.disconnect());
  seen.observe(fan);
  lay();
  // (the shop's 重抽, by request, issue 5: the cards — not the supply — folded into the first card as the whole hand
  // turns to have it in the middle, easeOutCirc, and at once going down out of sight behind the window under them,
  // easeInCirc — the drop as CSS translate, on its own — fading out as they go, as foldAway has a hand left; done on a
  // copy under the windows, cardsLeave's, so the new hand comes at once, its cards rising as these start down (by
  // request) and the supply turning on in it (lay's redeal); → the pos it was at, the new one dealt from there)
  const sink = () => {
    if (gone || !laid) return pos;
    gone = true; drag = null; glide();
    const float = fan.closest('.cardfloat'), host = float?.parentElement;
    if (!float || !host) return pos;
    const m = lead, X = at0(m - pos, m).x, r = float.getBoundingClientRect();
    const box = document.createElement('div'), f = float.cloneNode(true);
    box.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;z-index:0;pointer-events:none`;
    f.style.width = float.offsetWidth + 'px'; f.style.pointerEvents = 'none';
    f.querySelector('.cinfo')?.remove();
    for (const e of [f, ...f.querySelectorAll('[id]')]) e.removeAttribute('id');
    const fc = f.querySelector('.fan'), cs = [...fc.children];
    fc.classList.remove('drag', 'open');
    fc.style.height = fan.offsetHeight + 'px';
    cs.forEach((el, i) => { if (i < lead) el.style.visibility = 'hidden'; });  // (the supply: the new hand's, turning on in it)
    box.append(f);
    host.before(box);
    f.getBoundingClientRect();  // (laid out as it was before it goes)
    fc.style.transition = `translate ${HAND.sinkMs}ms ${EASE.out}`;
    fc.style.translate = `${(-X).toFixed(1)}px 0`;
    cs.forEach((el, i) => {
      if (i < lead) return;
      const d = Math.abs(i - m);
      el.style.transition = `transform ${HAND.sinkMs}ms ${EASE.out}, translate ${HAND.sinkMs}ms ${EASE.in}, opacity ${HAND.sinkMs}ms ease-in`;
      el.style.transform = `translate(${X.toFixed(1)}px, ${(Math.min(d, 3) * 1.5).toFixed(1)}px) rotate(0deg) scale(1)`;
      el.style.translate = `0 ${HAND.sink}px`;
      el.style.opacity = '0';
      el.style.zIndex = String(100 - d * 2);
    });
    setTimeout(() => box.remove(), HAND.sinkMs + 40);
    return pos;
  };
  // (card i taken away otherwise — sold, by request, issue 77: dropAway — the rest closing up over its place as a
  // card thrown has them, then done(i, mid))
  const drop = (i, done) => {
    if (gone) return;
    gone = true; glide(); mark(null);
    dropAway(els[i]);
    const mid = cur();
    if (n > 1) close(i, Math.max(0, Math.min(mid > i ? mid - 1 : mid, n - 2)));
    setTimeout(() => done(i, mid), n > 1 ? HAND.close : 200);
  };
  return { cur, sink, drop, deal };
}
// a card's details under the hand (by request: its name and what it does, no tags, not where RO slots it): its
// description (assets text/zh-TW/itemdesc: the cards' as scripts/carddesc.json writes them) without its 系列,
// 裝備/裝置 (where it is slotted) and 重量 lines; `who`: the characters it does nothing for named (its conditions: a
// Thief's card on another job, a sword's without a sword)
const CARD_DESC_SKIP = /^(系列|裝置|裝備|位置|重量)\s*[:：]/;
function cardInfo(id, who = []) {
  const x = sim.cardOf(id);
  if (!x) return '';
  const desc = (x.desc || '').split('\n').filter(l => !CARD_DESC_SKIP.test(l.replace(/\^[0-9a-fA-F]{6}/g, '').trim())).join('\n').trim();
  const off = who.filter(c => !activeCalls(x, sim.cardWho(c)).length);
  return `<div class="tb">${esc(x.name)}${off.length ? `<span class="cwarn">${off.map(c => esc(c.name || jobLabel(c.look.job))).join('、')}用不到</span>` : ''}</div>` +
    `<div class="cdesc">${descHtml(desc, esc)}</div>`;
}
// (the card's details put in `box`: its description, four lines high, faded at the foot with ▼ while there is more
// below to scroll to, by request)
function showCardInfo(box, id, who) {
  showInfo(box, cardInfo(id, who));
}
function showInfo(box, html) {
  box.innerHTML = html;
  const d = box.querySelector('.cdesc');
  if (!d) return;
  const more = () => box.classList.toggle('more', d.scrollTop + d.clientHeight < d.scrollHeight - 2);
  d.onscroll = more;
  more();
}
// 合計 (by request, issue 1: what all of a character's cards do together, viewer/cardsum.js): a button in the card
// window's bottom bar, the cards on the character only; on, the window shows that, whichever card is in the middle,
// till tapped again. The chance ones as each card's rolls on its own come to, that alone (two at 5 %: 9.8 %)
let cardSumOn = false;
const CARD_NAMES = {
  skill: k => skillZh(typeof k === 'number' ? Object.values(db.skills).find(sk => sk.id === k)?.name || String(k) : k),
  item: id => db.items[id]?.name || String(id),
  mob: id => { const d = db.mobs.find(m => m.id === +id); return d && mobName(d); },
};
// (in the window's bottom bar, as the other windows' buttons, by request)
// (edit: 往上拖曳給隊友 by it, issue 77; sell: 賣掉 at its right, in the town)
const sumBar = (on, edit = false, sell = false) => `<div class="bb"><button class="rb csum">${on ? '關閉' : '全部效果'}</button>` +
  (on ? '' : `${edit ? '<span class="buyhint">往上拖曳給隊友</span>' : ''}<span class="grow"></span>${sell ? `<button class="rb csell">賣掉 ${cardSell().toLocaleString()} z</button>` : ''}`) + '</div>';  // (by request: 全部效果, and 關閉 on it)
function cardSumHtml(c) {
  const r = cardSum(c.cards || [], sim.cardWho(c), sim.cardOf, CARD_NAMES), name = x => esc(x?.name || '');
  const rows = r.sections.map(([sec, lines]) => `<b>${sec}</b><span>${sec === '觸發' || sec === '掉寶' ? lines.map(esc).join('<br>') : lines.map(l => `<i>${esc(l)}</i>`).join(' ')}</span>`);
  if (r.sets.length) rows.push(`<b>套裝</b><span>${r.sets.map(ids => ids.map(id => name(sim.cardOf(id))).join('＋')).join('<br>')}</span>`);
  if (r.off.length) rows.push(`<b class="cwarn">用不到</b><span>${r.off.map(([x, k]) => name(x) + (k > 1 ? ` ×${k}` : '')).join('、')}</span>`);
  return `<div class="tb">全部效果（${r.cards} 張）</div><div class="cdesc csums">${rows.join('') || '<span>沒有效果</span>'}</div>${sumBar(true)}`;
}
// 卡片 (a character's tab, by request: no window, the hand floating over the scene): the cards on it; at the map ahead
// (edit) one dragged up goes to the party member under the finger across (by request, issue 77: no stacks, no cards
// off — given from one to another, the camera on the three meanwhile: allocFocus), and (sell: there too, by request,
// not only from 商店) the one in the middle is sold back for half its price with 賣掉 (by request: a button for now)
const cardAt = new WeakMap();  // (each character's card in the middle, kept as cards are given and the tab drawn again)
let tabHand = null;  // (the 卡片 tab's hand as drawn now: cardHand's)
let cardSettled = false;  // (redrawn after a card given or sold: no coming in again)
const cardSell = () => Math.floor(L.CARD_PRICE / 2);
function cardTabHtml(c, edit) {
  groupCards(c.cards);
  return `<div class="cardfloat">` +
    (c.cards?.length ? `<div class="fan" id="a-fan"></div><div class="win cinfo" id="a-cinfo"></div>`
      : `<div class="win cinfo cnone"><div class="tb">身上</div><div class="cdesc">身上沒有卡片</div><div class="bb"></div></div>`) + '</div>';  // (none: in the card's window, by request, as high)
}
// (by request: the same cards side by side) id put into a list of cards next to the others like it, else at the end;
// groupCards: a list made so in place (the order each first comes in kept), for one saved before
function cardIn(list, id) {
  const k = list.findLastIndex(x => +x === +id);
  list.splice(k < 0 ? list.length : k + 1, 0, id);
}
function groupCards(list) {
  if (!list?.length) return list;
  const by = new Map();
  for (const id of list) { const k = +id; if (!by.has(k)) by.set(k, []); by.get(k).push(id); }
  list.splice(0, list.length, ...[...by.values()].flat());
  return list;
}
const cardFirst = c => { const list = c.cards || [], k = list.lastIndexOf(c.cardNew); return k >= 0 ? k : Math.max(0, list.length - 1); };
function cardShown(box, c, i, edit, sell) {
  if (cardSumOn) return showInfo(box, cardSumHtml(c));
  showCardInfo(box, c.cards[i], [c]);
  box.insertAdjacentHTML('beforeend', sumBar(false, edit, sell));
}
// c's 卡片 tab in a picture of its window (el: allocRow's, beside the one dragged): the card its hand
// will open on described, no hand (by request: dealt once let go)
function cardPeek(el, c) {
  const box = el.querySelector('.cinfo'), edit = !run && !res && !G?.view && W.chars.includes(c);
  if (!el.querySelector('.fan') || !c?.cards?.length) return;
  box.classList.toggle('sum', cardSumOn);
  cardShown(box, c, cardFirst(c), edit, edit);
}
// (the tab drawn: its hand made; changed(put): after a card is given or sold)
function cardTabOn(c, edit, changed, sell = false) {
  groupCards(c.cards);
  const list = c.cards || [], enter = !cardSettled;
  // (opened, by request: the card last put on it, else its last)
  if (enter || !cardAt.has(c)) cardAt.set(c, cardFirst(c));
  cardSettled = false; tabHand = null;
  if (!list.length || !$('a-fan')) return;
  const box = $('a-cinfo');
  let hand = null;
  const shown = i => {
    box.classList.toggle('sum', cardSumOn);
    cardShown(box, c, i, edit, sell);
  };
  // (one taken off it, the one in the middle staying there)
  const taken = (i, mid) => { cardAt.set(c, Math.max(0, Math.min(mid > i ? mid - 1 : mid, list.length - 2))); return c.cards.splice(i, 1)[0]; };
  box.onclick = e => {
    if (e.target.closest('.csum')) { cardSumOn = !cardSumOn; shown(cardAt.get(c)); }
    if (e.target.closest('.csell') && sell && !cardSumOn) {
      // (by request: flicked over and falling, the rest closing up over its place, not at once)
      hand?.drop(hand.cur(), (i, mid) => {
        taken(i, mid);
        G.zeny += cardSell();
        sim.calc(c);
        cardSettled = true;
        changed(true);
      });
    }
  };
  hand = tabHand = cardHand($('a-fan'), list, cardAt.get(c), i => { cardAt.set(c, i); shown(i); }, edit ? (i, mid, to) => {
    const id = taken(i, mid);
    cardIn(to.cards ??= [], to.cardNew = id);
    sim.calc(c); sim.calc(to);
    cardSettled = true;
    changed(true);
  } : null, edit ? { pick: (x, i, snap) => { const h = heroNear(x, snap || undefined); return h && h.c !== c ? { c: h.c, x: h.x, y: h.y } : null; } } : null, enter);
}
// The result layer (by request, issue 50): the window after a map (結算 and 統計; by request, issue 5: no 獎勵 tab any
// more, the cards on sale in town), its tabs at the screen's foot; the tab lit tapped again closes the window (as the map
// ahead's and a character's), the map and the party left in sight, and a character tapped there (clickField) opens
// its status and skills, only shown (allocate: as in the fight), its window over the tabs; closed, the tabs are back.
// o: { title, sum, stat (each a tab's HTML; none: no such tab), foot () → the window's buttons, wire () → their
// handlers, all (whom 統計's heads are of), tab (the one open first) }
let res = null;
function resultLayer(o) {
  res = { all: W.chars, tab: resTab, ...o };
  if (!res[res.tab]) res.tab = res.sum ? 'sum' : 'stat';
  setTab = k => { if (res) { res.tab = k; drawResult(); } };  // (a character tapped: the window closed, clickField)
  show('s-result', !!run);
  $('s-result').classList.add('field');
  drawResult();
}
function drawResult() {
  const r = res;
  if (!r) return;
  const tabs = RESULT_TABS.filter(([k]) => r[k]);
  const nav = `<nav class="tabs">${tabs.map(([k, label]) => rb(label, `data-rtab="${k}"`, k === r.tab)).join('')}</nav>`;
  if (r.tab) {
    $('result').innerHTML = `<div class="resinfo">${win(r.title, r[r.tab], r.foot(), 'dlg wide')}${nav}</div>`;
    $('result').querySelectorAll('.tally th canvas').forEach((cv, i) => r.all[i] && LOOK.drawPortrait(cv, r.all[i].look.ch || {}));
    r.wire();
  } else $('result').innerHTML = `<div class="resinfo">${nav}</div>`;
  for (const b of $('result').querySelectorAll('[data-rtab]')) b.onclick = () => {
    allocClose?.();
    const k = b.dataset.rtab;
    r.tab = k === r.tab ? null : k;
    if (r.tab === 'sum' || r.tab === 'stat') resTab = r.tab;
    drawResult();
  };
  A.setView(0, r.tab ? 0.5 : 0);  // (the camera on the party above the window, or on the whole field with it closed)
}

// a weapon type (item_db SubType) in Chinese, and the sprite a character holds it as (index.json weapon types)
const WEAPON_ZH = { Dagger: '短劍', '1hSword': '單手劍', '2hSword': '雙手劍', '1hSpear': '單手矛', '2hSpear': '雙手矛', '1hAxe': '單手斧',
  '2hAxe': '雙手斧', Mace: '鈍器', Staff: '單手杖', '2hStaff': '雙手杖', Bow: '弓', Knuckle: '拳套', Musical: '樂器', Whip: '鞭子',
  Book: '書', Katar: '拳刃' };
const WEAPON_SPRITE = L.WEAPON_SPRITE;
// the top left (town and fight), under the map's name: the zeny, then, by request, the Leaves of Yggdrasil left and the
// potions bought, each count over the foot of its icon, no gap between them (wrapping when long: no scrolling)
const LEAF_ITEM = 610;
function putBag(p, bag, zeny, leaves) {
  $(p + '-bag').innerHTML = `<span class="zeny">${zeny.toLocaleString()} z</span>`;
  const el = $(p + '-items');
  el.innerHTML = (leaves != null ? `<span class="ic${leaves ? '' : ' none'}" title="天地樹之葉">${itemIcon(LEAF_ITEM)}<b>${leaves}</b></span>` : '') +
    bag.map(([id, k]) => `<span class="ic">${itemIcon(id)}<b>${k}</b></span>`).join('');
  el.hidden = !el.firstChild;
}
const itemIcon = id => { const it = db.items[id]; return it && it.icon ? `<img src="../assets/${it.icon}" alt="">` : ''; };
const itemUse = it => [it.heal && `補 HP ${it.heal.join('–')}`, it.sp && `補 SP ${it.sp.join('–')}`,
  it.aspd != null && `這張地圖攻擊快 ${B.BUFF_SKILLS['ASPDPOTION' + it.aspd].cut() / 10}%`,
  // (a potion's: an arrow's or a Venom Knife's job and level limits are not about drinking)
  (it.heal || it.sp || it.aspd != null) && it.minLevel && `Lv ${it.minLevel} 起`, (it.heal || it.sp || it.aspd != null) && it.noJobs && '服事、詩人系不能用',
  ...Object.entries(sim.ITEM_COST).filter(([, id]) => db.items[id] === it).map(([sk]) => `${db.skills[sk].zh || sk}用`)].filter(Boolean).join('，');
const mobName = d => (d.label || d.name).replace(/（.*）$/, '');
// the monster a wave's def is (a filler, levels.scaled's `id@k`: the one it is made of, as mob_db has it)
const baseMob = d => String(d.id).includes('@') ? db.mobs.find(m => m.id === +String(d.id).split('@')[0]) || d : d;
// (by request, issue 79: compact, a column a wave, its monsters' pictures with how many, no names — a tap has them —
// the pictures as big as the row has room for them all: --m, CSS px of the window's own, zoomed with it)
function wavesHtml(plan) {
  const waves = plan.waves.map(w => {
    // (a filler, `id@k`, with the monster it is made of: one entry, the monster as it is: by request)
    const kinds = new Map();
    for (const x of w) { const d = baseMob(x), k = kinds.get(d.id) || { d, n: 0 }; k.n++; kinds.set(d.id, k); }
    return [...kinds.values()];
  });
  const z = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--z')) || 1;
  const room = Math.min(420, (innerWidth - 64) / z) - 20 - waves.length * 12, m = Math.max(14, Math.min(36, Math.floor(room / waves.flat().length) - 3));
  return `<div class="wmap-waves" style="--m:${m}px">${waves.map((w, i) => {
    const boss = plan.shape === 'boss' && i === waves.length - 1;
    return `<div class="wv${boss ? ' boss' : ''}"><b>${boss ? 'BOSS' : `第${i + 1}波`}</b><div class="mobs">${w.map(({ d, n }) =>
      `<span class="mob" role="button" data-w="${i}" data-id="${esc(String(d.id))}" title="${esc(mobName(d))} Lv ${d.level}"><canvas width="64" height="64" data-mob="${esc(d.sprite)}"></canvas>${n > 1 ? `<i>×${n}</i>` : ''}</span>`).join('')}</div></div>`;
  }).join('')}</div>`;
}
// a map ahead's window (地圖's: prep's drawMap): its name, by it 普通 or 困難 (pick: there are both) and 特殊 or BOSS, its
// waves, and at its foot what it pays, what 困難 adds to that in red (by request)
function mapCard(plan, i, pick) {
  const pay = p => p.toLocaleString(), base = plan.hard ? L.incomeOf(G.level, 0) : plan.income, more = plan.income - base, phase = plan.phase.name;
  return win(`第 ${noOf(G)} 關`, `<div class="wmcap"><b>${esc(plan.theme.label)}</b>${pick || plan.hard ? `<span class="tag ${plan.hard ? 'hard' : ''}">${plan.hard ? '困難' : '普通'}</span>` : ''}` +
    `${phase !== '普通' ? `<span class="tag ${PHASE_CLASS[phase] || ''}">${esc(phase)}</span>` : ''}</div>${wavesHtml(plan)}`,
    `<span class="gain"><span>${pay(Math.round(base))}${more > 0 ? ` <em>+${pay(Math.round(more))}</em>` : ''} z</span><span>卡片 ${CARD_PICK}${plan.hard ? ' <em>+1</em>' : ''} 張</span></span><span class="grow"></span><button class="rb go">出發</button>`,
    '', false, `data-i="${i}"`);
}
// ---------- a monster's details (by request: tapped in the wave list, over the 關卡 window) ----------
const ELEMENT_ZH = { Neutral: '無', Water: '水', Earth: '地', Fire: '火', Wind: '風', Poison: '毒', Holy: '聖', Dark: '暗', Ghost: '念', Undead: '不死' };
const RACE_ZH = { Formless: '無形', Undead: '不死', Brute: '動物', Plant: '植物', Insect: '昆蟲', Fish: '魚貝', Demon: '惡魔',
  Demihuman: '人形', Angel: '天使', Dragon: '龍族' };
const SIZE_ZH = { Small: '小型', Medium: '中型', Large: '大型' };
// what its mode says of how it fights, of what the fight has (every wave's monsters come for the party: no 主動攻擊)
const MOB_HABITS = [[B.MD.CHANGETARGETMELEE, '被近戰打就換目標'], [B.MD.CHANGETARGETCHASE, '追擊時被打就換目標'], [B.MD.CHANGECHASE, '追擊時改追更近的'],
  [B.MD.RANDOMTARGET, '每次隨機選目標'], [B.MD.CASTSENSORIDLE | B.MD.CASTSENSORCHASE, '察覺詠唱'], [B.MD.DETECTOR, '看得到隱身'], [B.MD.NOCAST, '不用技能']];
const MOB_EXTRA = { KnockBackImmune: '不會被擊退', IgnoreMelee: '近戰無效', IgnoreRanged: '遠距離無效', IgnoreMagic: '魔法無效', IgnoreMisc: '其他傷害無效' };
const MOB_STATE = { any: '任何時候', idle: '閒置時', walk: '走動時', attack: '攻擊時', angry: '憤怒時', chase: '追擊時', follow: '跟隨時', anytarget: '有目標時', dead: '死亡時' };
const MOB_TARGET = { target: '目標', self: '自己', friend: '同伴', master: '主人', randomtarget: '隨機目標',
  around1: '周圍 3×3', around2: '周圍 5×5', around3: '周圍 7×7', around4: '周圍 9×9' };
const skillZh = name => { const sk = db.skills[name]; return sk ? sk.zh || sk.en || name : name; };
const MOB_COND = {
  always: () => '', onspawn: () => '出現時', myhpltmaxrate: v => `HP < ${v}%`, myhpinrate: v => `HP ${v}%`,
  friendhpltmaxrate: v => `同伴 HP < ${v}%`, rudeattacked: () => '被打卻打不回去', longrangeattacked: () => '被遠距離攻擊',
  skillused: v => `被${skillZh(Object.values(db.skills).find(sk => sk.id === +v)?.name || v)}打`, attackpcge: v => `被 ${v} 人以上圍攻`,
  attackpcgt: v => `被超過 ${v} 人圍攻`, casttargeted: () => '被當作詠唱目標', closedattacked: () => '被近身攻擊',
  mobnearbygt: v => `周圍怪物 > ${v}`, slavele: v => `手下 ≤ ${v}`, slavelt: v => `手下 < ${v}`, damagedgt: v => `受到傷害 > ${v}`,
  mystatuson: v => `自己有 ${v}`, mystatusoff: v => `自己沒有 ${v}`, friendstatuson: v => `同伴有 ${v}`, friendstatusoff: v => `同伴沒有 ${v}`,
};
const secs = ms => +(ms / 1000).toFixed(1) + ' 秒';
function mobCard(d) {
  const mode = B.mobMode(d);
  const rank = d.modes?.includes('Mvp') ? 'MVP' : d.class === 'Boss' ? '頭目' : '';
  const habits = MOB_HABITS.filter(([bit]) => mode & bit).map(([, t]) => t)
    .concat(mode & B.MD.CANMOVE ? [] : ['不會移動'], rank ? ['不受異常狀態'] : [], (d.modes || []).map(x => MOB_EXTRA[x]).filter(Boolean));
  // (the skills the fight has: sim.usable; the same one at the same time in a few states, one row)
  const rows = new Map();
  for (const r of d.skills || []) {
    if (!sim.usable(r.skill) || r.skill === 'NPC_EMOTION') continue;
    const key = [r.skill, r.lv, r.cond, r.condValue, r.target].join();
    const x = rows.get(key) || rows.set(key, { r, states: [], rate: 0 }).get(key);
    if (!x.states.includes(r.state)) x.states.push(r.state);
    x.rate = Math.max(x.rate, r.rate);
  }
  const summons = r => (r.skill === 'NPC_SUMMONSLAVE' || r.skill === 'NPC_METAMORPHOSIS') && r.vals?.some(Boolean)
    ? `：${[...new Set(r.vals.filter(Boolean))].map(id => esc(mobName(db.mobs.find(m => m.id === id) || { name: String(id) }))).join('、')}` : '';
  // (element, race and size always, whether the party's attacks care or not: by request)
  const row = (t, v) => `<tr><th>${t}</th><td>${v}</td></tr>`;
  const n = x => Math.round(x).toLocaleString();
  return `<div class="mtitle"><b>${esc(mobName(d))}</b><span class="tag">Lv ${d.level}</span>${rank ? `<span class="tag p2">${rank}</span>` : ''}` +
    '</div>' +
    `<table class="mstat">${row('屬性', `${ELEMENT_ZH[d.element] || d.element} ${d.elementLv}`)}${row('種族', esc(RACE_ZH[d.race] || d.race))}${row('體型', esc(SIZE_ZH[d.size] || d.size))}` +
    row('HP', n(d.hp)) + row('ATK', `${n(d.atk)}　MATK ${n(d.matk)}`) + row('DEF', `${d.def}　MDEF ${d.mdef}`) +
    row('攻擊', d.range > 3 ? `遠距離，${d.range} 格` : `近戰${d.range > 1 ? `，${d.range} 格` : ''}`) +
    row('速度', `移動 ${d.walkSpeed} ms／格　攻擊間隔 ${secs(d.attackDelay)}`) + '</table>' +
    (habits.length ? `<div class="mtags">${habits.map(t => `<span class="tag">${t}</span>`).join('')}</div>` : '') +
    (rows.size ? `<h4>技能</h4><table class="mskill">${[...rows.values()].map(({ r, states, rate }) => {
      const cond = (MOB_COND[r.cond] || (v => `${r.cond} ${v}`))(r.condValue);
      return `<tr><td>${esc(skillZh(r.skill))} <span class="muted">Lv ${r.lv}</span>${summons(r)}<br><span class="muted small">${states.map(x => MOB_STATE[x] || x).join('、')}${cond ? '・' + esc(cond) : ''}` +
        `・對${MOB_TARGET[r.target] || esc(r.target)}${r.cast ? `・詠唱 ${secs(r.cast)}` : ''}</span></td><td class="num">${+(rate / 100).toFixed(1)}%</td></tr>`;
    }).join('')}</table>` : '<div class="muted small">不用技能</div>');
}
// the monsters' standing sprites in the wave list (stage.mobSprite: the fight needs them loaded anyway): each drawn
// on a scratch canvas, cut to what it covers and fitted to its square, standing on its foot (not drawn bigger than it is)
const SCRATCH = 400;
function drawWaveThumbs() {
  for (const cv of document.querySelectorAll('canvas[data-mob]')) stage.mobSprite(cv.dataset.mob).then(spr => {
    if (!spr || !cv.isConnected) return;
    const tmp = document.createElement('canvas');
    tmp.width = tmp.height = SCRATCH;
    const t = tmp.getContext('2d', { willReadFrequently: true });
    t.setTransform(1, 0, 0, 1, SCRATCH / 2, SCRATCH * 0.75);
    t.imageSmoothingEnabled = false;
    LOOK.drawFrame(spr, LOOK.frameOf(spr, 0, 0), 0, 0, null, t);
    const box = alphaBox(t.getImageData(0, 0, SCRATCH, SCRATCH));
    if (!box) return;
    const g = cv.getContext('2d'), pad = 2, room = cv.width - pad * 2;
    const k = Math.min(2, room / box.w, room / box.h), w = box.w * k, h = box.h * k;
    g.clearRect(0, 0, cv.width, cv.height);
    g.imageSmoothingEnabled = k < 1;
    g.drawImage(tmp, box.x, box.y, box.w, box.h, (cv.width - w) / 2, cv.height - pad - h, w, h);
  });
}
// the box of what is not see-through in an ImageData, null when nothing is
function alphaBox({ data, width, height }) {
  let x0 = width, y0 = height, x1 = -1, y1 = -1;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (data[(y * width + x) * 4 + 3] > 8) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

// ---------- the workers (viewer/mapsim.js: the map panel's) ----------
// Each fight in a worker is a whole map in sim.TICK steps; several workers share them out (levels.planMap's: no
// other fights in the background, by request, issue 57). fight(plan, seed, msg): one fight → a promise of its run.
// stop(): what is going on, dropped.
const pool = (() => {
  let workers = null, id = 0, tag = 0, sent = [], pend = new Map(), going = [];
  const start = () => {
    if (workers) return;
    const n = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1));
    workers = Array.from({ length: n }, () => {
      const w = watchWorker(new Worker(new URL('mapsim.js' + new URL(import.meta.url).search, import.meta.url), { type: 'module' }), 'mapsim');  // (game/mapsim.js: why there)
      w.onmessage = ({ data: m }) => {
        if (m.id !== id) return;
        const f = pend.get(m.tag);
        if (!f) return;
        if (m.error) { pend.delete(m.tag); going[f.k]--; return f.reject(new Error(m.error)); }
        pend.delete(m.tag); going[f.k]--; f.resolve(m.run);
      };
      return w;
    });
    sent = workers.map(() => false);
    going = workers.map(() => 0);
  };
  const send = (k, msg) => { workers[k].postMessage({ id, db: sent[k] ? undefined : db, ...msg }); sent[k] = true; };
  return {
    size: () => { start(); return workers.length; },
    stop() { id++; for (const f of pend.values()) f.reject?.(new Error('stale')); pend.clear(); going = going.map(() => 0); },
    fight(plan, seed, msg) {
      start();
      return new Promise((resolve, reject) => {
        const t = ++tag, k = going.indexOf(Math.min(...going));
        going[k]++;
        pend.set(t, { k, resolve, reject });
        send(k, { ...msg, tag: t, plan, seed: 0, runs: [seed] });
      });
    },
  };
})();

// ---------- the fight ----------
// The clock (ms) the fight is stepped up to, moved on each frame by the time gone by × the speed (a frame long in
// coming counts as 250 ms at most), still while paused: while 選項 is open (by request). The speed is 選項's.
const clock = { t: 0, last: performance.now(), paused: false };
let run = null;  // the map on: { plan, start (beginFight's), map (fight.js MapRun), simT, T (s: the last wave down), over, end (ms: when it was over),
                //   replay ({ dur, playing, on }: the fight over, to watch again up to its end (run.end): seekFight; on while its bar is up,
                //   the clock its; else, under the result's window, the field goes on from where it is: by request, issue 25) }
let quiet = false;
const loud = f => (...x) => quiet ? undefined : f(...x);
async function startFight() {
  const pvp = G.fight?.pvp, mvp = G.fight?.mvp;  // (對戰: its map and the rival team, pvpFight; an MVP's map, mvpFight)
  const plan = pvp ? pvp.plan : mvp ? mvp.plan : G.train ? trainPlan() : await planNext();
  show(null);
  $('h-wave').textContent = $('h-lv').textContent = ''; $('h-mini').hidden = $('h-clock').hidden = true; hudMap = null;
  loadingScreen(true);
  // (issue 41) one of the monsters the map has over the bar: an MVP's map its MVP, any other one at random of its
  // waves' (Math.random: not the fight's dice); 對戰 has none
  const pool = (mvp ? [plan.waves[0]?.[0]] : plan.waves.flat()).filter(Boolean);
  loadingMob(pool.length ? pool[Math.floor(Math.random() * pool.length)].sprite : null);
  folk.stop();
  fadeSet(false);  // (from 出發's black: the loading screen's black, its bar)
  // the dice and the bag as the map starts, kept: the page loaded again fights it the same
  G.fight ??= { seed: R.newSeed(), bag: structuredClone(G.bag), zeny: G.zeny };
  put();
  // (the dev server's, in before anything else can hang: the fight as kept and the party as it goes in)
  if (devOn()) devlogNow('fight-load', { fight: G.fight, plan: pvp ? undefined : plan, builds: W.chars.map(buildOf), names: W.chars.map(c => c.name) });
  // (對戰's rival team: made as kept, their sprites loaded with the rest)
  const rivals = pvp ? pvp.rivals.chars.map(saved => { const c = sim.newChar(saved); c.name = saved.name || jobLabel(c.look.job); sim.calc(c); LOOK.loadLook(c.look, () => {}); return c; }) : null;
  // (and, one with a card that turns monsters into others, what it may turn one into: sim.classChangeMobs)
  // (and an alchemist's homunculus, called in the fight: its own, or any of them before it has one: sim.homunMobs; and
  // what its 生物調撥 and 氣泡蟲召喚 summon, sim.alchemistMobs — by report: without their sprites both failed as cast, summonFail)
  const defs = [...plan.waves.flat(), ...[...W.chars, ...rivals || []].some(c => c.cardFx?.classChange) ? sim.classChangeMobs() : [],
    ...[...W.chars, ...rivals || []].flatMap(c => [...sim.homunMobs(c), ...sim.alchemistMobs(c)])];
  const names = [...new Set(defs.flatMap(d => [...sim.spritesOf(d)]))];
  let got = 0;
  const part = p => p.then(x => { loadingScreen(++got / (names.length + 2)); return x; });
  const rivalsReady = async () => { for (let i = 0; i < 200 && !(rivals || []).every(c => stage.motion.ready(c)); i++) await sleep(50); };
  const [sprs, floor] = await Promise.all([Promise.all(names.map(n => part(stage.mobSprite(n)))), part(A.loadFloor(plan.floor)), part(waitReady().then(rivalsReady)),
    new Promise(r => setTimeout(r, 900))]);  // (on a moment at least, whatever was loaded already: not a flash)
  fadeSet(true);
  loadingScreen(false);
  if (sprs.some(s => !s)) { fadeSet(false); $('h-wave').textContent = '讀不到怪物的圖，無法開始'; return; }
  const shown = plan.floor && floor && floor.key === plan.floor.map + '_' + plan.floor.i ? floor : null;
  beginFight(plan, { floor: shown, builds: W.chars.map(buildOf), seed: G.fight.seed, bag: G.fight.bag, zeny: G.fight.zeny, act: ACT_MS, lead: ARRIVE_MS,
    ...pvp && { rivals: { ...pvp.rivals, units: rivals } } });
  if (plan.train) W.chars.forEach(c => { c.undying = true; });
  teleportIn(FADE_MS * 0.6, null, clock.t);  // (the map's clock: at 0; all of them in by ARRIVE_MS)
  for (const c of W.rivals) stage.arrive(c, clock.t + FADE_MS * 0.6 + Math.random() * TP_SPREAD);  // (the rival team teleporting in as the party does)
  fadeOut(false);
  bagKey = null;
  playBgm(plan.bgm || plan.theme.map);
}
// the training ground (TRAIN) as a map: one wave of its monsters, not roused (fight.js MapRun: calm), on a floor of it
function trainPlan() {
  const waves = TRAIN.mobs.map(([id, n]) => Array(n).fill(L.scaled(db.mobs.find(m => m.id === id), TRAIN.k)));
  return { train: true, calm: true, theme: { id: TRAIN.map, map: TRAIN.map, label: TRAIN.label, level: 1 }, phase: { name: '普通' }, shape: 'swarm',
    waves, lull: 1, drop: 1, bgm: TRAIN.bgm, floor: L.floorOf(TRAIN.map, L.fixed(TRAIN.map)) };
}
// the fight from its start (startFight, and a replay going back): the party fresh as built (the sandbox's
// freshFight), the dice at seed, the bag and zeny as the map began
function beginFight(plan, start, replay = null) {
  folk.stop();
  sim.setFloor(plan.floor, start.floor && start.floor.heights);
  A.showFloor(start.floor);
  const list = [...W.chars];
  for (const c of list) { A.remove(c.w); sim.removeChar(c); }
  const fresh = (c, build) => {
    const { id, look, ...v } = sim.newChar(build);
    Object.assign(c, v);
    sim.calc(c);
  };
  list.forEach((c, i) => fresh(c, start.builds[i]));
  // (對戰: the rival team fresh as kept too, with its own bag and zeny: in again with the party, sim.resetWorld)
  if (start.rivals) {
    // (off the field too before they are made anew: fresh's newChar leaves c.w null, so setRivals's removeChar left
    // their movers there, standing in the way, each replay another three: by report, no two replays alike)
    for (const c of [...W.rivals]) { stage.drop(c); sim.removeChar(c); }
    start.rivals.units.forEach((c, i) => { fresh(c, start.rivals.chars[i]); c.name = start.rivals.chars[i].name || jobLabel(c.look.job); });
    sim.setRivals(start.rivals.units, structuredClone(start.rivals.bag), start.rivals.zeny);
  }
  if (!replay) { G.bag = structuredClone(start.bag); G.zeny = start.zeny; }
  R.seed(start.seed);
  W.allAggressive = false;
  sim.resetWorld(list, replay ? structuredClone(start.bag) : G.bag, start.zeny);
  stage.restart(list);
  run = { plan, start, map: plan.pvp ? new PvpRun() : new F.MapRun(plan, def => stage.placeMob(def, stage.loadedSprite(def.sprite)), F.limitOf(plan)), simT: 0, T: 0, over: false, end: null, replay, kills: 0, down: new Set() };
  footReset();  // (the log and the strip from nothing: each map, each replay from its start or seeked back)
  // (戰後報告's lowest point: the party's HP and its healers' SP as healing, levels.meter, as fight.js's margin)
  if (!replay) { const m = L.meter(list); run.low = { m, full: m(c => c.pc.maxHp, c => c.pc.maxSp), k: 1, wave: 0 }; }
  run.map.next = start.lead || 0;  // (the first wave once the party has teleported in: kept in start, a replay the same)
  for (const c of [...list, ...W.rivals]) c.canAct = start.act || 0;  // (and nobody doing anything till a moment after: ACT_MS)
  clock.t = 0;
  // (the dev server's: what the fight starts from, to fight it again headless, and everyone's status as worked out)
  if ((TRAIL.on = devOn())) {
    Object.assign(TRAIL, { events: [], snaps: [], pre: null, snapAt: -Infinity });
    beats();
    if (!replay) traceConfig();
    if (!replay) {
      // (not start.floor: the floor as shown, a three.js scene — plan.floor is what it is made from)
      const { units, ...rivals } = start.rivals || {};
      devlogNow('fight-start', { pvp: !!plan.pvp, plan, start: { ...start, floor: undefined, rivals: start.rivals ? rivals : undefined },
        units: [...list, ...W.rivals].map(c => ({ n: nameOf(c), tactic: c.tactic, rules: c.rules ? c.rules : undefined, cards: c.cards, pc: c.pc })) });
    }
  }
}
// 全滅's replay (by request): the map fought again from its start (the same dice, party and bag: the same fight),
// to its end (run.end) and no further; a seek back fights it from its start again, either way stepped up to `to`
// silently
function seekFight(to) {
  const r = run;
  if (!r || !r.replay) return;
  to = Math.floor(Math.max(0, Math.min(to, r.replay.dur)) / sim.TICK) * sim.TICK;
  if (to < r.simT) {
    beginFight(r.plan, r.start, r.replay);
    if (allocOn && !$('s-alloc').hidden && allocOn.w) A.setFocus([allocOn.w], { cellPx: FOCUS_CELL });
    else if (foot.sel) { selNow(true); selCam(); }  // (the one picked: on its new mover)  // (in again, each on a new mover: the camera on the one shown still)
  }
  // (the frame at `to` drawn while still quiet: what the seek put off till its time — an effect queued, a sound a while
  // after its effect — goes off there, all at once; by request, not heard: as sandbox.js seekReplay)
  quiet = true;
  try {
    while (run.simT + sim.TICK <= to) tick(run.simT += sim.TICK);
    clock.t = run.simT;
    stage.render(run.simT);
  } finally { quiet = false; }
}
// the loading screen as a map is entered: black with a bar (by request, not the client's pictures; on: true to show
// it, a share 0–1 for the bar, false to take it away)
function loadingScreen(on) {
  const el = $('loading');
  if (on === false) { el.hidden = true; loadingMob(null); return; }
  if (on === true) {
    el.querySelector('i').style.width = '0';
    el.hidden = false;
    loadingMob(null);
    return;
  }
  el.querySelector('i').style.width = pct(on);
}
// (issue 41, by request) one of the map's monsters (sprite name; null: none) standing on the loading screen's bar, in
// the middle, still, playing its standing (facing JC_DIR) for as long as the screen is up: the sprite the town's wave
// list has drawn already. Shown once every frame of its standing is in (none drawn before: not a flicker), the canvas
// as big as what they all cover (cut out of a scratch canvas, as the wave list's), at the characters' scale (as the
// MVPs', 150 px for 120)
const LMOB_W = 512, LMOB_FOOT = 400;  // (the scratch canvas, its foot)
let loadMob = null;
function loadingMob(sprite) {
  const cv = $('loading').querySelector('.lmob');
  if (loadMob) cancelAnimationFrame(loadMob.raf);
  loadMob = null;
  cv.hidden = true;
  if (!sprite) return;
  const me = loadMob = { raf: 0, box: null };
  stage.mobSprite(sprite).then(spr => {
    if (loadMob !== me || !spr) return;
    const a = spr.act.actions[JC_DIR]?.frames.length ? JC_DIR : 0, act = spr.act.actions[a];
    if (!act) return;
    const frames = act.frames.map((_, i) => LOOK.frameOf(spr, a, i));
    const loaded = f => !f || f.layers.every(l => { const p = LOOK.layerPath(spr, l); if (!p) return true; const im = LOOK.img(p); return im.complete && im.naturalWidth > 0; });
    const draw = (g, f, x, y) => { g.setTransform(1, 0, 0, 1, x, y); g.imageSmoothingEnabled = false; LOOK.drawFrame(spr, f, 0, 0, null, g); };
    const tick = t => {
      if (loadMob !== me) return;
      me.raf = requestAnimationFrame(tick);
      if (!me.box) {
        if (!frames.every(loaded)) return;
        const tmp = document.createElement('canvas');
        tmp.width = tmp.height = LMOB_W;
        const g = tmp.getContext('2d', { willReadFrequently: true });
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const f of frames) {
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.clearRect(0, 0, LMOB_W, LMOB_W);
          draw(g, f, LMOB_W / 2, LMOB_FOOT);
          const b = alphaBox(g.getImageData(0, 0, LMOB_W, LMOB_W));
          if (b) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h); }
        }
        if (x1 < 0) { cancelAnimationFrame(me.raf); return; }
        me.box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
        cv.width = me.box.w; cv.height = me.box.h;
        cv.style.width = `${me.box.w * 150 / 120}px`;
        cv.style.height = `${me.box.h * 150 / 120}px`;
        cv.hidden = false;
      }
      const g = cv.getContext('2d');
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, cv.width, cv.height);
      draw(g, frames[Math.floor(t / Math.max(1, act.delay_ms || 150)) % frames.length], LMOB_W / 2 - me.box.x, LMOB_FOOT - me.box.y);
    };
    me.raf = requestAnimationFrame(tick);
  });
}
function stopFight() {
  allocClose?.();
  $('replaybar').hidden = true;
  if (run) townT = run.simT;
  run = null;
  // (對戰's rival team gone with it: sim.resetWorld would bring it in again)
  for (const c of W.rivals) stage.drop(c);
  if (W.rivals.length) sim.setRivals([]);
  $('hud').hidden = true;
  footHide();
}
function tick(t) {
  if (TRAIL.on) trailStep(t);
  if (TRACE.from != null) {
    sim.debug.mark = gridDebug.mark = traceOn(t) ? traceMark : null;
    if (sim.debug.mark) devlogNow('tick', { t, n: ++TRACE.n, units: unitsNow() });
    if (t === TRACE.dumpAt) devlogNow('dump', { t, W: { t: W.t, tick: W.tick, unitNext: W.unitNext }, units: [...W.chars, ...W.rivals, ...W.mobs].map(u => dumpOf(u)) });
  }
  sim.step(t);
  footStep(t);
  if (run.over) return;
  run.map.step(t);
  // (by request, issue 51: from the last wave down — the loot picked up — or a side's win, sim.W.peace: statuses take
  // no HP, and no one drinks, throws or casts, so the bag kept is the one 結算 shows; the waits between waves as ever)
  if (run.map.state === 'loot' || run.map.over) W.peace = true;
  if (run.map.state === 'fight') run.T = (t - (run.start.lead || 0)) / 1000;  // (from the first wave in, as the chain's par)
  if (run.low && run.map.state === 'fight') {
    const lo = run.low, k = lo.m(c => c.dead == null ? c.hp : 0, c => c.sp) / lo.full;
    if (k < lo.k) { lo.k = k; lo.wave = run.map.wave; }
  }
  if (run.plan.train) return trainStep(t);
  if (run.map.over && !run.over) { run.over = true; run.end = t; if (!run.replay) setTimeout(() => run?.plan.pvp ? pvpOver() : run?.plan.mvp ? mvpOver() : mapOver(t), 1200); }
}
// on the training ground: each of its monsters down a level (base and job) for the Novice up to TRAIN.top; the
// map over (its loot picked up), 結算 as after any map, then the job menu (by request: mapOver, trainOver); wiped,
// the game over as on any map
function trainStep(t) {
  const lead = W.chars[0];
  // (run.map.mobs: the wave on's only; run.down, those of every wave down so far)
  for (const m of run.map.mobs) if (m.dead != null && !run.down.has(m)) {
    run.down.add(m); run.kills++;
    if (lead.blv < TRAIN.top) sim.levelUp(lead, t);
  }
  if (!run.map.over) return;
  run.over = true; run.end = t;
  setTimeout(() => mapOver(t), 1500);  // (the level up seen first)
}
// ---------- the fight's foot (issue 45, by request) ----------
// At the screen's foot in the fight (its replay too, over the replay's bar): a strip of everyone on the field, the
// party on the left (in order, each one's homunculus and summons after it), the other side on the right (monsters as
// they came in, the map's boss or MVP first with a faint red glow, no frame (by request: no boxes on the strip); 對戰's rival team), no HP bars (by request) — a monster
// gone from it once down, one of the party greyed. Tapping one is tapping it on the field (clickField): one of the
// party, its window; a monster, its card (mobOpen: mobCard with its HP and statuses now, the fight going on, the
// camera following it as a character's). Over the strip, as wide as the screen, the log (as the client's chat window, a fixed 6 lines,
// scrolled back by hand): what everyone did — skills (as they go off: no line as a cast starts, by request, issue 71) and what they did to whom, heals,
// items, statuses on and off, who went down, loot picked up; normal attacks only when they killed (by request, no
// misses nor crits).
// Only listening to the fight's events (footEvent) and looking at it after each step (footStep): the fight the same.
// Emptied as each fight starts (footReset: a replay's start, and a seek back, fight it again from the start, so the
// log is the fight's up to the moment shown), its last FOOT_LOG lines kept. Put away while a character's window or a
// monster's card is open (on a phone they would cover the field together). Each shown or not by 選項's 頭像列, 戰鬥紀錄.
// The one whose window or card is open has a ▼ over its head (by request).
const FOOT_LOG = 200, FOOT_ST_EVERY = 4, FOOT_OPEN_MS = 5000;  // (statuses looked at every 4th step; a skill's hits counted to it for 5 s)
const foot = { log: [], now: [], open: [], ver: 0, shown: -1, alive: new Set(), sts: new WeakMap(), ids: new WeakMap(), n: 0, units: new Map(),
               key: '', mob: null, mobHtml: '', thumbs: new Map(), heads: new WeakMap(), strip: -1, rb: -1, step: 0,
               sel: null, selFor: 0, selWin: false, calm: true };
const footId = u => { let k = foot.ids.get(u); if (!k) foot.ids.set(u, k = ++foot.n); return k; };
const ourSide = u => u.isPc ? u.side !== sim.RIVAL : W.chars.some(c => c.side === u.side);
const unitLabel = u => u.isPc ? u.name || jobLabel(u.look.job) : mobName(u.def);
const unitOfW = w => w && ([...W.chars, ...W.rivals, ...W.mobs].find(u => u.w === w) || null);
const footBoss = m => !m.isPc && !!(m.st?.boss || (run?.plan.theme?.boss && String(m.def.id).split('@')[0] === String(run.plan.theme.boss.id)));
function footReset() {
  Object.assign(foot, { log: [], now: [], open: [], alive: new Set(), sts: new WeakMap(), step: 0, calm: true });
  foot.ver++;
  mobClose();
}
// (by request) one tapped in the fight — on the strip or the field — is picked (foot.sel), not its window opened: the
// camera on it and, between the log and the strip, one row of buttons scrolling sideways (by request, one layer): three
// switches — 紀錄 (on as it is picked): the log only the lines it is in (its doing, or done to it), shown even with
// 戰鬥紀錄 off in 選項; 特效: on the field only its effects, numbers, arrows and sounds (those on it or its doing; what
// stays on a unit or the ground, an ice block, a status, a wall, still shown: stage.only); 鏡頭 (on as it is picked): the
// camera following it, else the whole party as without one picked — then its window's tabs (a character's 狀態 技能
// 卡片 行動, a homunculus' 狀態 技能, a monster's 資訊), each opening its window at that tab over the row (its
// own tabs put away), the one open tapped again closing it. Tapping it again, or the ground, lets it go (the camera
// back on the party); so does another map, the fight's end, or a monster of it falling. A monster made anew as a
// replay is seeked back (fought again from its start) is still the one picked (footKin: the same `n`).
const footKin = (a, b) => a === b || !!a && !!b && !a.isPc && !b.isPc && a.n === b.n && a.def?.id === b.def?.id;
const footIn = (e, u) => [e.by, e.on, e.u].some(x => footKin(x, u)) || !!e.hits && [...e.hits.keys()].some(x => footKin(x, u));
const SEL_SW = [['log', '紀錄'], ['fx', '特效'], ['cam', '鏡頭']];
const winOpen = () => !$('s-alloc').hidden || !!foot.mob;
const homunOwner = u => !u.isPc && [...W.chars, ...W.rivals || []].find(c => c.homun?.unit === u) || null;
// the picked one's window's tabs on the row: [key, label], key `a:` a character's (ALLOC_TABS), `h:` a homunculus'
// (HOM_TABS), `m:` a monster's card
const selTabs = u => u.isPc ? ALLOC_TABS.map(([k, l]) => ['a:' + k, l]) : homunOwner(u) ? HOM_TABS.map(([k, l]) => ['h:' + k, l]) : [['m:mob', '資訊']];
function selTabOn(u) {
  if (foot.mob) return foot.mob === u ? 'm:mob' : '';
  if ($('s-alloc').hidden || !allocOn) return '';
  return allocOn === u ? 'a:' + allocTab : allocOn === homunOwner(u)?.homun ? 'h:' + homTab : '';
}
function selOpen(u) {
  allocClose?.(); mobClose(false);
  foot.sel = { u, start: run?.start || null, log: true, fx: false, cam: true };
  foot.ver++;
  selCam();
}
function selClose(back = true) {
  if (!foot.sel) return;
  foot.sel = null;
  foot.ver++;
  stage.only(null);
  if (back) { A.setFocus(null); A.setView(0, 0); }
}
// the camera: 鏡頭 on, following the one picked; off, on the party as without one picked (by request)
function selCam() {
  const s = foot.sel, w = s?.u.w;
  if (!s) return;
  A.setFocus(s.cam && w?.pos ? [w] : null, s.cam ? { cellPx: FOCUS_CELL } : {});
  if (winOpen()) { if (!$('s-alloc').hidden) frame(); else mobFrame(); } else selFrame();
}
// (framed in what the foot leaves free, as the windows' camera; the whole screen for the party)
// (by request, the row plainly scrolling sideways: at a side with more past it, that side fades out; no arrows, by request)
function selArrows() {
  const el = $('f-sel'), w = $('f-selw'), l = el.scrollLeft > 2, r = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
  if (w.classList.contains('ml') !== l) w.classList.toggle('ml', l);
  if (w.classList.contains('mr') !== r) w.classList.toggle('mr', r);
}
function selFrame() {
  if (!foot.sel || winOpen() || $('foot').hidden) return;
  if (!foot.sel.cam) return A.setView(0, 0);
  const H = innerHeight;
  A.setView($('setbtn').getBoundingClientRect().bottom / H, (H - $('foot').getBoundingClientRect().top) / H);
}
// one of its window's tabs tapped on the row: the window open at it (another tab: its own tab button, as tapped there;
// the one open: closed, back to the row)
function selTab(key) {
  const u = foot.sel.u, [kind, k] = key.split(':');
  const own = !$('s-alloc').hidden && $('alloc').querySelector(`[data-${kind}tab="${k}"]`);
  if (own && selTabOn(u)) return own.click();  // (before clickGuard: it would drop this click)
  clickGuard = performance.now() + 400;
  if (kind === 'm') { if (foot.mob === u) return mobClose(false); mobOpen(u); return selCam(); }
  if (kind === 'h') { homTab = k; setTab?.(null); homunWindow(homunOwner(u)); return selCam(); }
  allocTab = k;
  setTab?.(null);
  teamOpen(u);
}
// a character's window opened in the fight (or on the result): swiped, the next one's of its team as the portraits have
// them (allocRow), that one the one picked then
function teamOpen(u, peek = false) {
  const i = W.chars.indexOf(u), o = i >= 0 ? null : { char: u, w: u.w, row: () => teamRow(u) };
  if (peek) return allocate(i, o, true);
  if (foot.sel && foot.sel.u !== u) { foot.sel.u = u; foot.ver++; }
  allocate(i, o);
  selCam();
}
const teamRow = u => { const team = W.chars.includes(u) ? W.chars : W.rivals || []; return { at: team.indexOf(u), who: team, open: team.map(c => peek => teamOpen(c, peek)) }; };
// every frame: the one picked still there (another map or the fight over: let go; a monster fallen: let go; one made
// anew: found again), the row as it is, the effects shown
function selNow(on) {
  const s = foot.sel;
  if (!s) return;
  if (!on || s.start !== (run?.start || null)) return selClose(on);
  if (!s.u.isPc && !W.mobs.includes(s.u)) { const m = W.mobs.find(m => footKin(m, s.u)); if (m) { s.u = m; selCam(); } }
  if (!s.u.isPc && (s.u.dead != null || !W.mobs.includes(s.u))) return selClose();
  stage.only(s.fx ? s.u.w : null);
}
function footHide() {
  mobClose();
  $('foot').hidden = true;
  // (by report: no footFrame in the town to take the strip's room back, a character's window there kept it under it)
  foot.strip = foot.rb = 0;
  for (const k of ['--strip', '--rbh']) document.documentElement.style.setProperty(k, '0px');
}
// a skill's line its hits (and heals) are counted on: the last of by's with it, not long ago; else a new one (a skill
// that went off with no skill event, as an attack's autocast)
function footSkill(by, name, t) {
  for (let i = foot.open.length - 1; i >= 0; i--) { const e = foot.open[i]; if (e.by === by && e.sk === name && t - e.t < FOOT_OPEN_MS) return e; }
  return footAdd({ k: 'skill', by, sk: name, on: null, hits: new Map(), t });
}
function footAdd(e) {
  foot.now.push(e);
  if (e.k === 'skill') { foot.open.push(e); if (foot.open.length > 20) foot.open.shift(); }
  return e;
}
const hitOf = (e, u) => { let x = e.hits.get(u); if (!x) e.hits.set(u, x = { dmg: 0, miss: false, crit: false, heal: 0, kill: false }); return x; };
function footEvent(type, a) {
  const t = W.t;
  if (type === 'skill') {
    const [name, w, tw] = a, by = unitOfW(w);
    if (!by || name === 'NPC_EMOTION') return;
    const on = unitOfW(tw);
    footAdd({ k: 'skill', by, sk: name, on: on === by ? null : on, hits: new Map(), t });
  } else if (type === 'hit') {
    const [h] = a, r = h.r, miss = r.type === 'miss' || r.type === 'lucky';
    if (h.skill) {
      const x = hitOf(footSkill(h.from, h.skill.name, t), h.to);
      x.at = t;
      if (r.damage > 0) x.dmg += r.damage; else if (miss) x.miss = true;
      if (r.type === 'crit') x.crit = true;
      foot.ver++;
    } else foot.now.push({ k: 'hit', by: h.from, on: h.to, dmg: r.damage > 0 ? r.damage : 0, miss, crit: r.type === 'crit', kill: false, t });
  } else if (type === 'heal') {
    const [u, r] = a;
    // (what a character's cards gave or took, HP and SP: a line of its own, one for the same moment and kind; by request)
    if (r.card) {
      let e = foot.now.find(e => e.k === 'card' && e.u === u && e.why === r.card && e.t === t);
      if (!e) e = footAdd({ k: 'card', u, why: r.card, hp: 0, sp: 0, t });
      e[r.sp ? 'sp' : 'hp'] += r.type === 'loss' ? -r.damage : r.damage;
      foot.ver++;
      return;
    }
    if (r.sp || !(r.damage > 0)) return;
    // (to the skill or item that healed it, this very moment; regen and the like not logged)
    const all = [...foot.now, ...foot.open.filter(e => !foot.now.includes(e))].reverse();
    const e = all.find(e => e.t === t && (e.k === 'item' ? e.by === u && !e.heal : e.k === 'skill' && (e.on === u || e.by === u || e.hits.has(u))));
    if (!e) return;
    if (e.k === 'item') e.heal = r.damage; else hitOf(e, u).heal += r.damage;
    foot.ver++;
  } else if (type === 'potion') {
    const [c, id] = a;
    footAdd({ k: 'item', by: c, id, heal: 0, t });
  } else if (type === 'pickup') {
    const [c, it] = a;
    footAdd({ k: 'pick', by: c, id: it.id, t });
  }
}
// after each step: who went down (the hit that did it marked 擊倒, else a line of its own), statuses on and off, the
// step's lines in (a normal attack only if it missed, crit or killed)
function footStep(t) {
  const units = [...W.chars, ...W.rivals, ...W.mobs.filter(m => !sim.isTrap(m))];
  const sts = foot.step++ % FOOT_ST_EVERY === 0;
  for (const u of units) {
    if (u.dead == null) {
      foot.alive.add(u);
      if (!sts || u.offstage) continue;
      const was = foot.sts.get(u) || new Map(), now = new Map(statesOn(u, t).map(x => [x.key, x]));
      for (const [k, x] of now) if (!was.has(k)) foot.now.push({ k: 'st', u, name: stateName(x), on: true, t });
      for (const [k, x] of was) if (!now.has(k)) foot.now.push({ k: 'st', u, name: stateName(x), on: false, t });
      foot.sts.set(u, now);
      continue;
    }
    if (!foot.alive.has(u)) continue;
    foot.alive.delete(u);
    foot.sts.delete(u);
    let marked = false;
    for (const e of foot.now) {
      if (e.k === 'hit' && e.on === u) { e.kill = marked = true; }
      if (e.k === 'skill' && e.hits.get(u)?.at === t) { e.hits.get(u).kill = marked = true; }
    }
    if (!marked) for (const e of foot.open) if (e.hits.get(u)?.at === t) { e.hits.get(u).kill = marked = true; foot.ver++; }
    if (!marked) foot.now.push({ k: 'down', u, t });
  }
  if (!foot.now.length) return;
  for (const e of foot.now) if (e.k !== 'hit' || e.kill) foot.log.push(e);  // (a normal attack only as it kills: by request, no misses nor crits)
  foot.now = [];
  if (foot.log.length > FOOT_LOG) foot.log.splice(0, foot.log.length - FOOT_LOG);
  foot.ver++;
}
// a line of the log as shown: names blue (the party's side) or red (the other), as the client's chat window
// (what made a card's HP and SP line: cardRegain's why)
const FOOT_CARD = { drain: '卡片吸取', kill: '卡片擊倒回復', every: '卡片效果' };
const footName = u => `<span class="${ourSide(u) ? 'al' : 'fo'}">${esc(unitLabel(u))}</span>`;
// (no Miss nor 爆擊, by request: a skill's target it missed not listed, the skill's own target then shown bare)
const footDmg = x => (x.dmg ? ` ${x.dmg.toLocaleString()}` : '') +
  (x.heal ? ` <span class="hl">+${x.heal.toLocaleString()}</span>` : '') + (x.kill ? ' <b>擊倒</b>' : '');
function footLine(e) {
  const item = id => esc(db.items[id]?.name || id);
  switch (e.k) {
    case 'skill': {
      const hits = [...e.hits].filter(([, x]) => x.dmg || x.heal || x.kill);
      const on = hits.length ? hits.slice(0, 4).map(([u, x]) => footName(u) + footDmg(x)).join('、') + (hits.length > 4 ? ` 等 ${hits.length} 個` : '')
        : e.on ? footName(e.on) : '';
      return `${footName(e.by)} → ${esc(skillZh(e.sk))}${on ? ` → ${on}` : ''}`;
    }
    case 'hit': return `${footName(e.by)} → ${footName(e.on)}${footDmg(e)}`;
    case 'item': return `${footName(e.by)} 使用 ${item(e.id)}${e.heal ? ` <span class="hl">+${e.heal.toLocaleString()}</span>` : ''}`;
    case 'pick': return `${footName(e.by)} 撿起 ${item(e.id)}`;
    case 'st': return e.on ? `${footName(e.u)} 獲得 ${esc(e.name)}` : `${footName(e.u)} 的 ${esc(e.name)} 解除`;
    case 'down': return `${footName(e.u)} 倒下`;
    case 'card': {
      const n = (v, sp) => v ? ` <span class="${v < 0 ? 'ls' : sp ? 'sp' : 'hl'}">${sp ? 'SP ' : ''}${v > 0 ? '+' : '−'}${Math.abs(v).toLocaleString()}</span>` : '';
      return `${footName(e.u)} ${FOOT_CARD[e.why] || '卡片'}${n(e.hp, false)}${n(e.sp, true)}`;
    }
  }
  return '';
}
// who is on the strip, in its order
function footUnits() {
  const owned = c => W.mobs.filter(m => m.owner === c && m.dead == null && !sim.isTrap(m));
  const allies = W.chars.flatMap(c => [c, ...owned(c)]), foes = W.rivals.flatMap(c => [c, ...owned(c)]);
  const mobs = W.mobs.filter(m => m.dead == null && !m.owner && !sim.isTrap(m)).sort((a, b) => footBoss(b) - footBoss(a) || a.n - b.n);
  return { allies, foes: [...foes, ...mobs] };
}
// a monster's standing sprite fitted to a 64 px square, each sprite drawn once (as the wave list's: drawWaveThumbs)
function footThumb(sprite) {
  if (!foot.thumbs.has(sprite)) foot.thumbs.set(sprite, stage.mobSprite(sprite).then(spr => {
    if (!spr) return null;
    const tmp = document.createElement('canvas');
    tmp.width = tmp.height = SCRATCH;
    const t = tmp.getContext('2d', { willReadFrequently: true });
    t.setTransform(1, 0, 0, 1, SCRATCH / 2, SCRATCH * 0.75);
    t.imageSmoothingEnabled = false;
    LOOK.drawFrame(spr, LOOK.frameOf(spr, 0, 0), 0, 0, null, t);
    const box = alphaBox(t.getImageData(0, 0, SCRATCH, SCRATCH));
    if (!box) return null;
    const cv = document.createElement('canvas'), g = cv.getContext('2d'), pad = 2;
    cv.width = cv.height = 64;
    const k = Math.min(2, 60 / box.w, 60 / box.h), w = box.w * k, h = box.h * k;
    g.imageSmoothingEnabled = k < 1;
    g.drawImage(tmp, box.x, box.y, box.w, box.h, (64 - w) / 2, 64 - pad - h, w, h);
    return cv;
  }).catch(() => null));
  return foot.thumbs.get(sprite);
}
function footPortrait(b, u) {
  const cv = b.querySelector('canvas');
  if (u.isPc) {
    if (!u.look.ch?.body) return;
    LOOK.drawPortrait(cv, u.look.ch);
    b.dataset.drawn = '1';
  } else {
    b.dataset.drawn = '1';
    footThumb(u.def.sprite).then(img => { if (img) { const g = cv.getContext('2d'); g.clearRect(0, 0, 64, 64); g.drawImage(img, 0, 0); } });
  }
}
function footButton(u) {
  const b = document.createElement('button');
  b.className = `pt ${ourSide(u) ? 'al' : 'fo'}${footBoss(u) ? ' boss' : ''}`;
  b.dataset.u = footId(u);
  // (no letter behind the picture till it is drawn: by request)
  b.setAttribute('aria-label', unitLabel(u));
  // (a very thin HP bar along its foot, by request, issue 69 — not the bar under it issue 45 asked away: green ours, red
  // the other side's, in place of the line between the two sides)
  b.innerHTML = '<canvas width="64" height="64"></canvas><i class="hp"><b></b></i>';
  footPortrait(b, u);
  return b;
}
// every frame of the fight: what of the foot is shown, the strip as the field is, the log's new lines, the card's
// HP and statuses, the ▼
function footFrame() {
  const el = $('foot'), on = !!run && ((!$('hud').hidden && $('s-result').hidden) || !!(run.replay && !$('replaybar').hidden));  // (the hud kept on a result: show's)
  if (foot.mob && (!on || foot.mob.dead != null || !W.mobs.includes(foot.mob))) mobClose(on);
  selNow(on);
  const sel = foot.sel, open = winOpen();
  // (the one picked's lines shown even with 戰鬥紀錄 off: by request)
  // (one picked: its 紀錄 alone shows or hides the log, whatever 戰鬥紀錄 in 選項 is — by request, it hid nothing
  // with 戰鬥紀錄 on; none picked: 選項's)
  const strip = on && settings.strip, log = on && (sel ? !!sel.log : settings.blog) && !open, row = on && !!sel;
  el.hidden = !strip && !log && !row;
  $('f-stripw').hidden = !strip;
  $('f-log').hidden = !log;
  $('f-selw').hidden = !row;
  // (the statuses only on the log's layer, by request — not under a window; the log itself put away, still there, their
  // captions too; put away, a status's caption open with them closed)
  const stHide = !row || open;
  if (stHide && !$('f-states').hidden) { stPick = null; stShown = null; $('f-states').querySelector('.stcap').hidden = true; }
  $('f-states').hidden = stHide;
  document.body.classList.toggle('picked', row);  // (its window's own tabs put away: the row has them)
  // (made anew only for another one picked: a tap on it leaves it scrolled where it was, by request; its buttons' on
  // and off as they are)
  const sid = row ? footId(sel.u) : 0;
  if (sid !== foot.selFor) {
    foot.selFor = sid;
    $('f-sel').innerHTML = row ? SEL_SW.map(([k, label]) => rb(label, `data-sel="${k}"`)).join('') + '<i class="sep"></i>' +
      selTabs(sel.u).map(([k, label]) => rb(label, `data-tab="${k}"`)).join('') : '';
    $('f-sel').scrollLeft = 0;
    stShown = null;
  }
  if (row) {
    const tabOn = selTabOn(sel.u);
    // (紀錄 shown as off while a window is open: the log put away under it, by request)
    for (const b of $('f-sel').querySelectorAll('.rb')) b.classList.toggle('on', b.dataset.sel ? !!sel[b.dataset.sel] && !(b.dataset.sel === 'log' && open) : b.dataset.tab === tabOn);
    selArrows();
  }
  // (its window closed: the row back, the camera on it again)
  if (sel && foot.selWin && !open) selCam();
  foot.selWin = !!sel && open;
  if (row && !open) selFrame();
  // (the windows over the strip, over the replay's bar: their room under them, CSS --strip)
  const rbh = $('replaybar').hidden ? 0 : Math.ceil($('replaybar').getBoundingClientRect().height) + 6;
  if (rbh !== foot.rb) { foot.rb = rbh; document.documentElement.style.setProperty('--rbh', rbh + 'px'); }
  const sh = (strip ? Math.ceil($('f-stripw').getBoundingClientRect().height) + 6 : 0) + (row ? Math.ceil($('f-selw').getBoundingClientRect().height) + 6 : 0);  // (and the picked one's row: its window over it)
  if (sh !== foot.strip) { foot.strip = sh; document.documentElement.style.setProperty('--strip', sh + 'px'); if (!$('s-alloc').hidden) frame(); mobFrame(); }
  if (strip) footStrip();
  if (log && foot.shown !== foot.ver) {
    const box = $('f-log'), end = box.scrollTop + box.clientHeight >= box.scrollHeight - 4;  // (at the end: kept there; scrolled back: left)
    foot.shown = foot.ver;
    const only = sel?.log ? sel.u : null, lines = only ? foot.log.filter(e => footIn(e, only)) : foot.log;
    box.innerHTML = lines.map(e => `<div>${footLine(e)}</div>`).join('') || (only ? `<div class="none">${footName(only)} 還沒有紀錄</div>` : '');
    if (end) box.scrollTop = box.scrollHeight;
  }
  if (foot.mob) mobNow();
  if (on) footPick();
}
// The strip as the field is (by request, issue 69): a monster (a summoned one, a homunculus too) down sinks 8 px and
// fades out (STRIP_OUT_MS, not tappable meanwhile) and only then leaves, the ones after it sliding over (STRIP_SLIDE_MS);
// one come rises 8 px and fades in, those come together one after another (STRIP_STAGGER_MS each, STRIP_STAGGER_MAX at
// most); a character down stays, going grey bit by bit (CSS). In s of the screen, not the fight's speed. None of it as
// the strip is made from nothing (foot.calm: each map, a replay from its start or seeked back — till the other side is
// in), and with 減少動態效果 (prefers-reduced-motion) only the fading, no moving.
const STRIP_OUT_MS = 350, STRIP_SLIDE_MS = 200, STRIP_STAGGER_MS = 40, STRIP_STAGGER_MAX = 300;
const stillMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function footStrip() {
  const { allies, foes } = footUnits(), key = allies.map(footId).join() + '|' + foes.map(footId).join();
  const sel = foot.mob || (allocOn && !$('s-alloc').hidden ? (allocOn.w ? allocOn : allocOn.unit) : null) || foot.sel?.u;
  if (key !== foot.key) {
    foot.key = key;
    const strip = $('f-strip'), calm = foot.calm, still = calm || stillMotion();
    if (calm) for (const b of strip.querySelectorAll('.pt.out')) b.remove();  // (made anew: those on their way out gone at once)
    if (calm && foes.length) foot.calm = false;
    const at = still ? null : stripPlaces();
    const keep = new Map();
    for (const b of strip.querySelectorAll('[data-u]:not(.out)')) keep.set(+b.dataset.u, b);
    foot.units = new Map();
    let k = 0;
    for (const [box, list] of [[strip.querySelector('.al'), allies], [strip.querySelector('.fo'), foes]]) {
      // (one leaving keeps its place among them till it has faded: after the one before it, as it stood)
      const was = [...box.children], next = list.map(u => {
        foot.units.set(footId(u), u);
        let b = keep.get(footId(u));
        if (!b) {
          b = footButton(u);
          if (!calm) { b.classList.add('in'); b.style.animationDelay = Math.min(k++ * STRIP_STAGGER_MS, STRIP_STAGGER_MAX) + 'ms'; b.addEventListener('animationend', () => b.classList.remove('in'), { once: true }); }
        }
        keep.delete(footId(u));
        return b;
      });
      for (const [i, b] of was.entries()) if (b.classList.contains('out') || keep.has(+b.dataset.u)) {
        const before = was.slice(0, i).reverse().find(x => next.includes(x));
        next.splice(before ? next.indexOf(before) + 1 : 0, 0, b);
      }
      // (in order, moving only those out of place: by report, issue 69 — appending each again took every one out of the
      // page and back, and one put back is styled anew, so the one going out had no fade, it was just gone, and a
      // teammate greying or one sliding jumped to its end; one there already not drawn again either)
      let cur = box.firstChild;
      for (const b of next) { if (b === cur) cur = cur.nextSibling; else box.insertBefore(b, cur); }
    }
    for (const b of keep.values()) {
      if (still && calm) { b.remove(); continue; }
      // (one down while still coming in, by report at 4×: its pt-in holds opacity and transform over the fade's
      // transition, so that ended and it was gone at once; stopped where it is shown, then faded from there)
      if (b.classList.contains('in')) {
        const cs = getComputedStyle(b);
        b.style.opacity = cs.opacity; b.style.transform = cs.transform;
        b.classList.remove('in'); b.style.animationDelay = '';
        void b.offsetWidth;
        b.style.opacity = b.style.transform = '';
      }
      b.classList.add('out');
      b.querySelector('.hp b').style.transform = 'scaleX(0)';
      setTimeout(() => { const at = stillMotion() ? null : stripPlaces(); b.remove(); stripSlide(at); }, STRIP_OUT_MS);
    }
    stripSlide(at);
    stripEdges();
  }
  for (const b of $('f-strip').querySelectorAll('[data-u]:not(.out)')) {
    const u = foot.units.get(+b.dataset.u);
    if (!u) continue;
    if (b.dataset.drawn !== '1' && performance.now() > (+b.dataset.at || 0)) { b.dataset.at = performance.now() + 1000; footPortrait(b, u); }  // (a character's sprites not in yet: tried again)
    b.classList.toggle('dead', u.dead != null);
    b.classList.toggle('on', u === sel);
    const hp = Math.max(0, Math.min(1, u.dead != null ? 0 : u.hp / (u.isPc ? u.pc.maxHp : u.st.maxHp))) || 0;
    if (b.hpNow !== hp) { b.hpNow = hp; b.querySelector('.hp b').style.transform = `scaleX(${hp})`; }
  }
}
// where each portrait stands now, to slide them from there to where they go (FLIP: stripSlide). Its layout's place in
// the strip's own px (offsetLeft, less the scroll), not the screen's: the strip is zoomed (--z) and translate is in its px
const stripX = b => b.offsetLeft - $('f-strip').scrollLeft;
function stripPlaces() {
  const at = new Map();
  for (const b of $('f-strip').querySelectorAll('.pt')) at.set(b, stripX(b));
  return at;
}
function stripSlide(at) {
  if (!at) return stripEdges();
  const moved = [];
  for (const [b, x] of at) {
    if (!b.isConnected) continue;
    const dx = x - stripX(b);
    if (Math.abs(dx) < 0.5) continue;
    b.classList.remove('slide'); b.style.translate = `${dx}px 0`;
    moved.push(b);
  }
  if (moved.length) {
    void $('f-strip').offsetWidth;  // (from where it was, at once; then on to its place)
    for (const b of moved) { b.classList.add('slide'); b.style.translate = ''; }
    setTimeout(() => moved.forEach(b => b.classList.remove('slide')), STRIP_SLIDE_MS + 50);
  }
  stripEdges();
}
// (by request, issue 69) the strip's side with more to scroll to fades out, as the picked one's row's (selArrows):
// each as it is scrolled, the window resized, the strip changed
function stripEdges() {
  const el = $('f-strip'), w = $('f-stripw'), l = el.scrollLeft > 2, r = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
  if (w.classList.contains('ml') !== l) w.classList.toggle('ml', l);
  if (w.classList.contains('mr') !== r) w.classList.toggle('mr', r);
}
// the ▼ over a head, by request exactly the client's own over what is targeted (sprite/cursors, action 3), drawn here so
// that no pack need have it: its pixels, and how many px over its lowest it is, a frame each of ms
const PICK = {
  px: ['.AAAAAAAAAAAA.', 'AABBBBBCCCDDAA', 'ABBBBBBCCCCCDA', 'ABBBBBBCCCCCDA', '.ABBBBBCCCCDA.', '..ABBBBCCCDA..', '...ABBBCCDA...', '....ABBCDA....', '.....ABDA.....', '......AA......'],
  col: { A: '#000', B: '#fff', C: '#cecce0', D: '#958ba7' },
  up: [10, 9, 7, 4, 1, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 10, 10], ms: 100,
};
// the ▼ over the one whose window or card is open (on the overlay, as drawn by stage.render this frame)
function footPick() {
  pickMark(foot.mob || (allocOn && !$('s-alloc').hidden ? (allocOn.w ? allocOn : allocOn.unit) : null) || foot.sel?.u);
}
// (a ▼ over u's head: also the town's, over whom a card held up goes to — aimMark; bar: room for the cast bar under
// it, as in a fight — none in the town, so lower there: by request, issue 77)
function pickMark(u, bar = true) {
  if (!u || !u.w || u.offstage || (!u.isPc && u.dead != null)) return;
  const g = $('fx').getContext('2d'), a = A.anchor(u.w);
  if (!(a.z < 1)) return;
  // (its tip at the lowest, above the cast bar; whole screen px, so that its pixels stay even)
  const y = -(u.isPc ? 95 : u.top || 60) - (bar ? 20 : 4) - PICK.up[Math.floor(performance.now() / PICK.ms) % PICK.up.length];
  const k = Math.max(1, Math.round(a.s)), w = PICK.px[0].length;
  g.setTransform(k, 0, 0, k, Math.round(a.x - w * k / 2), Math.round(a.y + y * a.s) - PICK.px.length * k);
  PICK.px.forEach((row, j) => [...row].forEach((c, i) => { if (PICK.col[c]) { g.fillStyle = PICK.col[c]; g.fillRect(i, j, 1, 1); } }));
}
// a monster's card in the fight (by request: the town's mobCard, its HP and statuses now over it)
function mobOpen(m) {
  foot.mob = m;
  foot.mobHtml = '';
  $('mobwin').innerHTML = win('怪物資訊', `<div class="mnow"></div>${mobCard(baseMob(m.def))}`, null, 'mobcard dlg', true); 
  $('mobwin').querySelector('.tb .x').onclick = mobClose;
  $('s-mob').hidden = false;
  mobNow();
  // (by request: the camera on it, as on a character whose window is open — FOCUS_CELL, framed over the card)
  A.setFocus([m.w], { cellPx: FOCUS_CELL });
  mobFrame();
}
// (back: the camera on the party again, as a character's window closed; not as the fight ends, the result's own view kept)
function mobClose(back = true) {
  if (!foot.mob && $('s-mob').hidden) return;
  foot.mob = null;
  $('s-mob').hidden = true;
  $('mobwin').innerHTML = '';
  A.setFocus(null);
  if (back !== false) A.setView(0, 0);
}
// the camera's view the room over the card (as frame() over a character's window)
function mobFrame() {
  const card = foot.mob && $('mobwin').firstElementChild;
  if (!card) return;
  const H = innerHeight;
  A.setView($('setbtn').getBoundingClientRect().bottom / H, (H - card.getBoundingClientRect().top) / H);
}
addEventListener('resize', mobFrame);
function mobNow() {
  const m = foot.mob, box = $('mobwin').querySelector('.mnow');
  if (!box) return;
  const sts = statesOn(m, W.t).map(stateName);
  const html = `<div class="mhp"><span class="k">目前 HP</span><div class="gauge${m.hp <= m.st.maxHp / 4 ? ' low' : ''}"><i style="width:${pct(Math.max(0, m.hp / m.st.maxHp))}"></i></div>` +
    `<span>${Math.max(0, m.hp).toLocaleString()} / ${m.st.maxHp.toLocaleString()}</span></div>` +
    `<div class="msts"><span class="k">狀態</span>${sts.length ? sts.map(s => `<span class="tag">${esc(s)}</span>`).join('') : '<span class="muted">沒有</span>'}</div>`;
  if (html !== foot.mobHtml) { foot.mobHtml = html; box.innerHTML = html; mobFrame(); }
}
function footInit() {
  $('f-sel').onscroll = selArrows;
  $('f-sel').onclick = e => {
    const t = e.target.closest('[data-tab]'), s = foot.sel;
    if (t && s) return selTab(t.dataset.tab);
    const b = e.target.closest('[data-sel]');
    if (!b || !s) return;
    const k = b.dataset.sel;
    // (紀錄 with a window open: the window closed, the log back with only its lines; by request)
    if (k === 'log' && winOpen()) { allocClose?.(); mobClose(false); s.log = true; foot.ver++; return; }
    s[k] = !s[k];
    foot.ver++;
    if (k === 'cam') selCam();
    if (k === 'fx') stage.only(s.fx ? s.u.w : null);
  };
  $('f-strip').onscroll = stripEdges;
  addEventListener('resize', stripEdges);
  for (const el of $('f-states').querySelectorAll('.kit, .strow')) { el.onscroll = () => rowEdges(el); addEventListener('resize', () => rowEdges(el)); }
  $('f-strip').onclick = e => {
    const b = e.target.closest('[data-u]'), u = b && foot.units.get(+b.dataset.u);
    if (u && u.w) clickField(u.w);
  };
}
function loop(now) {
  const dt = Math.min(now - clock.last, 250);
  const watch = run?.replay?.on;
  if (!clock.paused && !(watch && !run.replay.playing)) clock.t += dt * settings.speed * (watch ? replayRate : 1);
  clock.last = now;
  // (a knight on the Peco or off it by itself, Riding learned or unlearned: sim.calc) its sprites again
  for (const c of W.chars) if (LOOK.mountStale(c.look)) LOOK.loadLook(c.look, () => {});
  if (watch) {
    if (clock.t >= run.replay.dur) { clock.t = run.replay.dur; run.replay.playing = false; }
    replayShown();
  }
  if (run) {
    for (let i = 0; i < MAX_STEPS && run.simT + sim.TICK <= clock.t; i++) tick(run.simT += sim.TICK);
    sim.debug.mark?.('render');
    stage.render(run.over || run.replay ? run.simT : clock.t);
    sim.debug.mark?.('hud');
    hud();
    footFrame();
    sim.debug.mark?.('frame done');
  } else if (db && G) {  // (no game: nothing on the field, the title over it)
    stage.only(null);
    folk.step(townT += dt);
    homunsWander(dt);
    leaderBulb();
    stage.render(townT, { bars: false });  // (no HP, SP bars in the town: by request)
    aimMark();
  }
  requestAnimationFrame(loop);
}
let bagKey = null, hudMap = null;
function hud() {
  const m = run.map, p = run.plan, n = p.waves.length;
  // the map's minimap, by it the level, its map and the wave, the bag in a row under them (by request)
  if (hudMap !== p) {
    hudMap = p;
    $('h-lv').textContent = p.train ? p.theme.label : p.pvp ? `對戰・${p.theme.label}` : p.mvp ? `MVP・${p.theme.label}` : `第 ${noOf(G)} 關・${p.theme.label}`;
    const img = $('h-mini');
    img.onload = () => { img.hidden = false; };
    img.onerror = () => { img.hidden = true; };
    img.src = `../assets/png/minimap/small/${encodeURIComponent(p.theme.map)}.png`;
  }
  // the wave as 1/4: the one fought, or the one coming between them; all of them once done
  const up = xs => xs.filter(c => c.dead == null).length;  // (對戰: who of each side is standing)
  // the last 30 s of a wave's time (by request, issue 29: every mode's), then 時間到 till it is over
  const left = m.left(W.t), ck = $('h-clock');
  ck.hidden = left == null || left > 30000;
  if (!ck.hidden) {
    ck.textContent = left > 0 ? String(Math.ceil(left / 1000)) : '時間到';
    ck.classList.toggle('up', left <= 0);
  }
  $('h-wave').textContent = p.pvp ? `${up(W.chars)} : ${up(W.rivals)}` : p.train ? `${run.kills}/${p.waves.flat().length}` : `${m.state === 'fight' ? m.wave + 1 : m.state === 'rest' ? Math.min(n, m.wave + 2) : m.state === 'wiped' ? Math.max(1, Math.min(n, m.wave + 1)) : n}/${n}`;
  // (the character shown on 行動: the rule it is on marked as it goes)
  if (allocOn && allocTab === 'act') $('alloc').querySelectorAll('.rules > li').forEach(li => li.classList.toggle('on', allocOn.rule === +li.dataset.i));
  stateIcons();
  // the bag and the zeny in a row under it (by request: no heads; a character tapped on the field shows its status)
  // (what each character drew for this map, its own, is over its statuses instead: kitRow; by request, issue 63)
  const leaves = G ? leavesOf(G) : null, key = JSON.stringify(W.bag) + W.zeny + '/' + leaves;
  if (key === bagKey) return;
  bagKey = key;
  const bag = Object.entries(W.bag).filter(([, k]) => k > 0);
  putBag('h', bag, W.zeny, leaves);
}

// ---------- after the map ----------
function mapOver(t) {
  if (!run) return;
  allocClose?.();
  const won = run.map.state === 'done', train = run.plan.train;
  G.fight = null;
  G.zeny = W.zeny;  // (what the fight brought in: Mug's, the cards' bGetZenyNum)
  if (!won) return gameOver();
  if (!train) W.chars.forEach(c => sim.levelUp(c, t));  // (the training ground's levels came with its kills)
  const bonds = train ? [] : homunBonds();
  // (a recruit at the job level it was to change jobs at changes in town, once the party has landed there: by
  // request, not here; recruitJobs)
  // the loot sold (with the party's best Overcharge), and a chain's map cleared faster than its base party did pays
  // the speed bonus (the sandbox's settle)
  const { rate, sold, gain } = lootSold(), par = run.plan.chain && run.plan.par, speed = par ? L.speedBonus(run.plan.income, par, run.T) : 0;
  const used = { ...W.used }, before = G.zeny, plan = run.plan, T = run.T, left = supplyLeft(run.start.bag, W.bag);
  G.zeny += gain + speed;
  // (by request, issue 5: what is left of the supply gone with the map; the potions picked up were sold with the loot)
  G.bag = {};
  if (train) G.train = { step: 'job' };  // (結算 paid: a game loaded from here goes on at the job menu)
  else {
    G.maps = (G.maps || 0) + 1;
    G.level++;
    G.plan = null;
    G.base = leaderBase();  // (the points the level brought, spent at the map ahead)
    G.town = null;  // (another town: goTown)
    G.depart = null;
    // (by request, issue 5: the cards on sale in town, drawn now for this map: shopCards)
    G.shop = shopOf(plan);
  }
  keep();
  if (run.plan.phase?.name === 'BOSS') { G.recruits = makeRecruits(); recCame = false; recGone = []; put(); }
  // (by request: a BOSS map won brings a headgear at random, the party's to give one of it)
  const hatWon = !train && run.plan.phase?.name === 'BOSS' ? anyOf(Object.keys(db.headgear || {})) : null;
  if (hatWon) { (G.hats ??= []).push(+hatWon); put(); }
  // (the ores, FORGE.md 3: each blacksmith that fought it and can forge brings its share)
  const ores = train ? {} : FG.oresWon(W.chars);
  if (Object.keys(ores).length) { G.ores ??= {}; for (const [id, n] of Object.entries(ores)) G.ores[id] = (G.ores[id] || 0) + n; put(); }
  const sumHtml = (`<div class="head good">過關！</div><div class="muted">${train ? '' : `第 ${noOf(G, G.level - 1)} 關${plan.hard ? '（困難）' : ''}・`}${esc(plan.theme.label)}・${Math.round(T)} 秒</div>` +
    `<div class="two"><div>${lootHtml(rate, sold, gain)}` +
    (par ? `<h4>通關速度獎勵</h4><div class="${speed ? '' : 'muted'}">${speed ? `＋${speed.toLocaleString()} z` : '沒有比基準隊伍快'}（${Math.round(T)} 秒，基準 ${Math.round(par)} 秒）</div>` : '') +
    `</div><div>` +
    `<h4>戰後報告</h4>${bagReport(run.start.bag, used, W.bag)}${left != null ? `<div>補給剩 ${pct(left)}${left >= 0.995 ? '，這關沒用上' : ''}<span class="muted small">（剩下的不會帶到下一關）</span></div>` : ''}` +
    `<div>最危險：第 ${run.low.wave + 1} 波，隊伍剩 ${pct(Math.max(0, run.low.k))}<span class="muted small">（HP＋補師的 SP）</span></div>` +
    (downs(W.chars) ? `<div>倒下 ${downs(W.chars)} 次</div>` : '') +
    `<h4>Zeny</h4><div class="zbig">${G.zeny.toLocaleString()} z</div><div class="muted">原有 ${before.toLocaleString()} z ＋ ${(gain + speed).toLocaleString()} z</div>` +
    `<h4>升級</h4><div>${W.chars.map(c => `${esc(c.name || jobLabel(c.look.job))}　Base Lv. ${c.blv}　Job Lv. ${c.jlv}`).join('<br>')}</div>` +
    (bonds.length ? `<h4>生命體</h4><div>${bonds.map(b => `${esc(b.c.name || jobLabel(b.c.look.job))}的${esc(b.label)}　${b.lv > b.was ? `Lv ${b.was} → <b>${b.lv}</b>　` : ''}親密度 ＋${b.gain}（${b.now} / 1000）` +
      (b.evolved ? '，<b>進化了！</b>' : '')).join('<br>')}</div>` : '') +
    (Object.keys(ores).length ? `<h4>鍛造材料</h4><div class="bagrow">${ORE_IDS().filter(id => ores[id]).map(id => `<span class="bagit" title="${esc(db.items[id]?.name || id)}">${itemIcon(id)}＋${ores[id]}</span>`).join('')}</div>` +
      `<div class="muted">現在有：${ORE_IDS().map(id => `${esc(db.items[id]?.name || id)} ${G.ores[id] || 0}`).join('、')}</div>` : '') +
    (hatWon ? `<h4>頭飾</h4><div>${hatIcon(hatWon)}得到了${esc(db.headgear[hatWon].name)}，可以在角色的裝備裡給一個人戴</div>` : '') +
    (G.recruits?.length ? `<h4>招募</h4><div>有 ${G.recruits.length} 位冒險者在城裡想加入，出發前可以招募</div>` : '') +
    (G.shop?.ids.length ? `<h4>卡片</h4><div>城裡的商店有 ${G.shop.ids.length} 張這關的卡片，每張 ${cardPrice().toLocaleString()} z</div>` : '') + `</div></div>`);
  // (by request, two tabs under the window as a character's info: 結算, and 統計, what each of the party did)
  const statHtml = tallyHtml(T);
  // (by request: a map won watched again too, as 全滅's; not the training ground, whose kills level the leader up as
  // it goes: trainStep)
  if (!train) armReplay(true);
  resultLayer(rewardOf(sumHtml, statHtml, train ? trainOver : null));
}
// The result layer of a map won (resultLayer): 結算 and 統計, 回城 at their foot (by request, issue 5: the cards on sale
// in town now, not taken here) going to town (goTown). on: what it does instead (the training ground's: trainOver).
function rewardOf(sum, stat, on = null) {
  // (重播 while its fight is still on the field)
  const replay = () => !!run?.replay?.won;
  return { title: '結算', sum, stat,
    foot: () => (replay() ? `${rb('重播', 'id="r-replay"')}<span class="grow"></span>` : '') + rb(on ? '下一步' : '回城', 'id="r-go"'),
    wire: () => { $('r-go').onclick = on || (() => { run.replay = null; goTown(); }); if (replay()) $('r-replay').onclick = startReplay; } };
}
// What is left of the supply taken into a map (start: the bag then; left: now), by what its HP potions heal, else by
// how many: null when nothing was taken
function supplyLeft(start, left) {
  const of = (bag, f) => Object.entries(bag || {}).reduce((n, [id, k]) => n + f(+id) * k, 0);
  const hp = id => { const h = (db.items[id] || {}).heal; return h ? (h[0] + h[1]) / 2 : 0; };
  const all = of(start, hp) ? hp : () => 1, was = of(start, all);
  return was ? Math.min(1, of(left, all) / was) : null;
}
// An alchemist's homunculus after a map won (by request, 11-29; rAthena raises it only by feeding, which the game
// leaves out for now, items with it): its intimacy (0–1000; made at 21, hom_create's 2100) up by HOMUN_BOND at random,
// and at Loyal (homunculus_evo_intimacy_need, 911) it evolves, with no Stone of Sage (by request, for now): the
// evolved one comes out on the next map. Its intimacy stays (rAthena's evolution puts it back to 10, and the evolved
// skill asks for 910 again: by choice not, as some 30 maps to Loyal leave none for a second time). Paced (by request)
// for an alchemist that changed jobs on 第 40–50 關 and called it a few maps later to evolve on 第 75–80 關 or so:
// 890 to go at 30 a map on average. → [{ c, label, gain, now, evolved }]
const HOMUN_BOND = { min: 15, max: 45, start: 21, loyal: 911 };
// Its level (by request: rising, not its master's at once): made at HOMUN_GROW.start (sim.homunGrow), then a map won
// gives it HOMUN_GROW.share of the base EXP its master's level just gained took (renewal's homunculus_exp_gain is 10%
// of each kill's), up exp_homun.yml (sim.homunGain): called at about 47, Lv 24 by 50, 36 by 60, 52 by 76, 74 by 90, 98 by 99
const HOMUN_GROW = { start: 20, share: 0.3, callJlv: 3 };
// (by request, with 設定's Debug 重抽生命體: a save's homunculus from before its own level, at its master's, or any) character
// c's homunculus's level as HOMUN_GROW would have it now: made at its second job's level callJlv (its build calls it
// about then), each map since (a job level a map) giving it its share of the base level its master had then; its
// intimacy and evolution kept (evolved at a level above this one: at this one)
function homunRegrow(c) {
  const k = c.homun, jj = sim.jobFor(c);
  if (!k || jj.tier < 2) return;
  const n = Math.max(0, Math.min(c.jlv - HOMUN_GROW.callJlv, c.blv - 1));
  Object.assign(k, { lv: HOMUN_GROW.start, exp: 0 });
  for (let b = c.blv - n; b < c.blv; b++) sim.homunGain(c, Math.floor((jj.baseExp[b - 1] || 0) * HOMUN_GROW.share));
  if (k.evolved && k.evoLv != null) k.evoLv = Math.min(k.evoLv, k.lv);
  sim.homunRefresh(c);
}
sim.homunGrow.start = HOMUN_GROW.start;
function homunBonds() {
  const out = [];
  for (const c of W.chars) {
    const k = c.homun, h = k && (db.homuns || []).find(x => x.id === k.id);
    if (!h) continue;
    const gain = HOMUN_BOND.min + Math.floor(Math.random() * (HOMUN_BOND.max - HOMUN_BOND.min + 1));
    k.intimacy = Math.min(1000, (k.intimacy ?? HOMUN_BOND.start) + gain);
    const was = sim.homunLv(c), jj = sim.jobFor(c);
    if (k.lv != null) sim.homunGain(c, Math.floor((jj.baseExp[c.blv - 2] || 0) * HOMUN_GROW.share));  // (the level its master just left)
    const evolved = !k.evolved && k.intimacy >= HOMUN_BOND.loyal;
    if (evolved) Object.assign(k, { evolved: true, evoLv: sim.homunLv(c) });
    out.push({ c, label: h.label, gain, now: k.intimacy, evolved, was, lv: sim.homunLv(c) });
  }
  return out;
}
// the loot picked up on the map, sold (with the party's best Overcharge): { rate (%), sold: [{ id, n, unit, sum }]
// the dearest first, gain (z) }, and as 結算 shows it
function lootSold() {
  const rate = L.sellRate(Math.max(0, ...W.chars.map(c => c.levels.MC_OVERCHARGE || 0)));
  const sold = Object.entries(W.loot).map(([id, n]) => { const unit = Math.floor(((db.items[id] || {}).sell || 0) * (100 + rate) / 100); return { id, n, unit, sum: unit * n }; })
    .sort((a, b) => b.sum - a.sum);
  return { rate, sold, gain: sold.reduce((z, x) => z + x.sum, 0) };
}
function lootHtml(rate, sold, gain) {
  const name = id => esc((db.items[id] || {}).name || id);
  return `<h4>撿到的雜物${rate ? `（商人抬價 +${rate}%）` : ''}</h4>` +
    (sold.length ? `<table>${sold.map(x => `<tr><td>${itemIcon(x.id)}</td><td>${name(x.id)} ×${x.n}</td><td class="num">${x.sum.toLocaleString()} z</td></tr>`).join('')}` +
      `<tr class="total"><td></td><td>賣得</td><td class="num">${gain.toLocaleString()} z</td></tr></table>` : '<div class="muted">什麼都沒撿到</div>');
}
// 戰後報告's bag (by request: to tell how much to take next time): each potion taken in, drunk and left, as a table
function bagReport(start, used, left) {
  const ids = [...new Set([...Object.keys(start || {}), ...Object.keys(used || {})])].filter(id => (start[id] || 0) + (used[id] || 0) > 0);
  if (!ids.length) return '<div class="muted">沒帶藥水</div>';
  const name = id => esc((db.items[id] || {}).name || id);
  return `<table class="bagrep"><tr><th></th><th></th><th class="num">帶</th><th class="num">喝</th><th class="num">剩</th></tr>` +
    ids.map(id => `<tr><td>${itemIcon(id)}</td><td>${name(id)}</td><td class="num">${start[id] || 0}</td><td class="num">${used[id] || 0}</td><td class="num">${left[id] || 0}</td></tr>`).join('') + '</table>';
}
const downs = chars => chars.reduce((n, c) => n + (sim.tallyOf(c).downs || 0), 0);
const RESULT_TABS = [['sum', '結算'], ['stat', '統計']];
let resTab = 'sum';
// 統計 (by request): what each of the party did on the map (sim.tallyOf), a column each; T: the map's time (s)
// (對戰's: both teams', chars, the party's first `ours` of them, the rival team's headed in red)
function tallyHtml(T, chars = W.chars, ours = chars.length) {
  const n = v => Math.round(v).toLocaleString(), none = '<span class="muted">—</span>';
  const items = x => Object.entries(x.items).map(([id, k]) => `<span class="bagit">${itemIcon(id)}×${k}</span>`).join('') || none;
  const rows = [
    ['造成傷害', x => n(x.dealt)], ['DPS', x => (x.dealt / Math.max(1, T)).toFixed(1)], ['最高一擊', x => n(x.best)], ['擊殺', x => x.kills],
    ['承受傷害', x => n(x.taken)], ['治療量', x => x.heals ? n(x.heals) : none], ['回復 HP', x => n(x.healed)],
    ['消耗 SP', x => n(x.sp)], ['使用技能', x => `${x.skills} 次`], ['用掉的道具', items],
    ['倒下', x => x.downs ? `${x.downs} 次` : none]];
  const xs = chars.map(sim.tallyOf), rv = i => i >= ours ? ' rv' : '';
  // (by request, each column headed by the character's head: drawn once on the page, tallyHeads; its name on hover)
  return `<div class="tallyscroll"><table class="tally"><tr><th></th>${chars.map((c, i) => `<th class="${rv(i)}" title="${esc(c.name || jobLabel(c.look.job))}"><canvas width="80" height="80"></canvas></th>`).join('')}</tr>` +
    rows.map(([k, f]) => `<tr><td class="k">${k}</td>${xs.map((x, i) => `<td class="num${rv(i)}">${f(x)}</td>`).join('')}</tr>`).join('') + '</table></div>' +
    `<div class="muted small">DPS：造成傷害 ÷ ${Math.round(T)} 秒。治療量：技能補給隊伍（含自己）的 HP。回復 HP：自己補回的（技能、藥水，不含自然回復）。</div>`;
}
// 招募 (by request): after a BOSS map won, RECRUITS adventurers in town who would join, there until the party sets
// off again (G.recruits): each a first job and one of its two second jobs (`second`, by request: the one it is on its
// way to) on one of that second job's stat and skill build pairs by chance (builds.js recruitPairs: the skills its
// stats are for, by request, issue #3), none as one of the party is, and no two of
// them of one job (by request), nor of a job in `not` (the leader's, as the first two come: joinScene), each with a
// hairstyle and hair colour at random (by request), at a job level of its own (recruitLevel). One taken takes the
// place of a member but the leader at that one's base level and EXP (no cost and no catching up: by request), and the
// one it replaces leaves for good.
const RECRUITS = 2;
const anyOf = a => a[Math.floor(Math.random() * a.length)];
const between = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const recruitKey = r => [r.second || r.job, r.build, r.skillBuild].join('|');
function makeRecruits(not = [], lead = W.chars[0]) {
  const seen = new Set(G.chars.map(recruitKey)), out = [];
  for (let n = 0; out.length < RECRUITS && n < 100; n++) {
    const r = newRecruit(anyOf(FIRST_JOBS.filter(j => !out.some(x => x.job === j) && !not.includes(j))), lead);
    if (seen.has(recruitKey(r))) continue;
    seen.add(recruitKey(r));
    out.push(r);
  }
  return out;
}
// one who would join as first job `job` (makeRecruits'; 對戰's rival teams too): its second job, builds, sex, hair,
// job level and headgear by chance
function newRecruit(job, lead) {
  const second = anyOf(secondJobsOf(job)) || null;
  const of = id => !second || [...buildsFor(second), ...skillBuildsFor(second)].some(b => b.id === id);
  const [build = null, skillBuild = null] = anyOf(recruitPairs(job).filter(([b, k]) => of(b) && of(k))) || [];
  const r = { job, second, sex: anyOf(['남', '여']), build, skillBuild };
  const h = anyOf(LOOK.heads(r.sex));  // (a hairstyle and colour at random, not the job's own: by request)
  const lv = recruitLevel(lead);
  return { ...r, ...lv, hair: h.id, hdye: anyOf([null, ...h.dyes]), hats: rollHats(lv.firstJlv && second ? second : job, lead?.blv || 1) };
}
// A recruit's job level (by request, issue 19): from its base level, the leader's, as a job level a map would have it
// (第 n 關 Base n+9, Job n: the chain's start, base and job, apart), not the leader's job; CHANGE, the first job's
// levels to change at (its 50 a second job's 1 at once: none a first job 50). Under 40 a first job at it, changing at
// 40–50 by chance; from 40 on, any one of what it could be by then, all alike (by request): a first job at it (under
// 50), changing at one of the levels after, or a second job changed at 40–50, a job level a map since (job level 1 at
// the one it changed at), 50 at most.
const CHANGE = { from: 40, top: 50 };
function recruitLevel(lead) {
  const s = chain.start || { blv: 10, jlv: 1 }, j = Math.max(1, (lead?.blv || s.blv) - s.blv + s.jlv);
  if (j < CHANGE.from) return { jlv: j, changeAt: between(CHANGE.from, CHANGE.top) };
  const first = j < CHANGE.top ? 1 : 0, hi = Math.min(j - CHANGE.from + 1, 50), lo = Math.min(Math.max(1, j - CHANGE.top + 1), hi);
  const k = between(1 - first, hi - lo + 1);
  if (k < 1) return { jlv: j, changeAt: between(j + 1, CHANGE.top) };
  const jlv = lo + k - 1;
  return { firstJlv: Math.max(CHANGE.from, Math.min(CHANGE.top, j - jlv + 1)), jlv };
}
// recruit r as a character at character `from`'s base level and EXP and its own job level (r.jlv; one kept before
// there were: from's), a second job if it has changed (r.firstJlv), its stats and skills as its builds have them there
function recruitChar(r, from) {
  const two = !!(r.firstJlv && r.second), job = two ? r.second : r.job, jlv = r.jlv || from.jlv;
  const same = jlv === from.jlv && (sim.jobFor(from).tier >= 2) === two;  // (its job EXP the other's only at one job level)
  const c = sim.newChar({ job, sex: r.sex, hair: r.hair, hdye: r.hdye, blv: from.blv, jlv, bexp: from.bexp, jexp: same ? from.jexp : 0,
    ...two ? { firstJlv: r.firstJlv } : { second: r.second, changeAt: r.changeAt },
    weapon: LOOK.defaultWeapon(job, r.sex) || '', tactic: tacticOfBuild(r.skillBuild, r.build), build: r.build, skillBuild: r.skillBuild });
  c.hands = handsOfBuild(r.build, r.sex);  // (its weapon its build's, issue 27: as a first job the best it can hold till it changes)
  sim.refitStats(c); sim.refitSkills(c); autoGear(c); sim.calc(c);
  c.name = jobLabel(job);
  if (r.hats) { c.look.hats = { ...r.hats }; c.ownHats = [...new Set(Object.values(r.hats).filter(Boolean))]; }
  return c;
}
// (by request) character c changes to second job `job` (sim.changeJob): its equipment the new job's best (autoGear:
// what it held kept when the job holds it too); its name (its job's) the new job's
// character c's look as it would be as job `job` (changeTo on a copy: its gear the job's, the headgear the job cannot
// wear off), the party as it is (轉職's carousel at the map ahead)
// (what they hold there, by request: none a shield but the crusader, with a one-handed sword; an assassin a katar,
// a rogue a dagger, a monk a knuckle, a dancer a whip and a bard an instrument; c.hands as the 裝備 tab's)
const PREVIEW_HANDS = { 크루세이더: { right: '1hSword', left: 'shield' }, 어세신: { right: 'Katar' }, 로그: { right: 'Dagger' }, 몽크: { right: 'Knuckle' },
  무희: { right: 'Whip' }, 바드: { right: 'Musical' } };
function jobPreview(c, job) {
  const x = sim.newChar(savedOf(c));
  sim.changeJob(x, job);
  x.hands = { ...x.hands, left: 'none', ...PREVIEW_HANDS[job === '바드/무희' ? (x.look.sex === '여' ? '무희' : '바드') : job] };
  autoGear(x);
  for (const k of HAT_SLOTS) { const id = x.look.hats?.[k]; if (id && !L.canWear(sim.jobFor(x), db.headgear[id])) x.look.hats[k] = null; }
  return x.look;
}
function changeTo(c, job) {
  const was = c.look.job;
  sim.changeJob(c, job);
  autoGear(c);
  for (const k of HAT_SLOTS) { const id = c.look.hats?.[k]; if (id && !L.canWear(sim.jobFor(c), db.headgear[id])) takeOffHat(c, k); }
  if (!c.name || c.name === jobLabel(was)) c.name = jobLabel(job);
  LOOK.loadLook(c.look, () => {});
  sim.calc(c);
}
// The party's look for recruits (by request, as a party is made in RO): 招募 tapped, the party sitting, the leader with a chat
// room over it, and after a while those who would join (G.recruits) walk in from off the screen to before the party
// (townfolk.js actors), the camera turned on them from where the town's models hide them least. One tapped shows
// its status as a member's (allocate), with 確定選擇; picked, the camera goes back to the party, sitting, for
// the one to leave (the leader cannot), asked once more. Then that one waves (/bo) and walks off the screen, the one
// picked walks to where it stood and joins, and the other walks off. 招募 tapped again, another tab or the party
// setting off: the recruits walk off and stay on offer (rec: the look going on, null for none).
let rec = null, recId = 0;
const RECRUIT_WAIT = 2500, ET_WRAP = 12, ROOM_AFTER = 500;  // (ROOM_AFTER: ms sat before its chat room opens)  // (ms before they come; /bo, the open hand: a wave)
let recCame = false, recGone = [];  // (recGone: the actors of the look given up last, walking off)  // (they came once for these recruits: the next look has them walk up at once, by request)
// the azimuth (arena.js turnTo) the camera looks from at the front of one facing cell direction h (lineUp's face)
const frontOf = h => Math.atan2(h[0], -h[1]);
// of the azimuths 45° apart from frontOf(h) round to its back, the nearest it from which the town's models hide these
// cells least (by report, issue 12: at Prontera's gates the recruits' front looked from behind the gate's walls)
// (the ground's walls too, as lineUp's)
const clearFront = (cells, h) => { const f = frontOf(h), q = Math.PI / 4; return A.clearAzimuth(cells, [0, 1, -1, 2, -2, 3, -3, 4].map(k => f + k * q), true); };
const recruitText = {
  wait: () => '隊長開了聊天室徵隊友，等等看有沒有人來…',
  come: () => `有 ${G.recruits.length} 位冒險者過來了…`,
  look: () => '點冒險者看他的資訊，可以的話按「確定選擇」',
  pick: () => '點一位隊員讓他離開（隊長不能離開）',
  lead: () => '隊長不能離開，點另一位隊員',
  ask: () => '確定這樣交換嗎？離開的隊員不會再回來。',
  go: () => '',
};
// 招募's window (by request): the one joining's head, an arrow, the one leaving's (an empty square till each is
// picked), what to do under them; 取消招募 only while neither is picked
function drawRecruit() {
  const el = $('p-recruit');
  if (!el || !rec) return;
  el.closest('.pane').classList.toggle('waiting', rec.phase === 'wait' || rec.phase === 'come');  // (shown once they are there: by request)
  const comer = rec.pick != null ? rec.cands[rec.pick] : null, leaver = rec.phase === 'ask' || rec.phase === 'go' ? rec.leaver : null;
  const head = (c, k, none) => `<div class="rslot${c ? '' : ' empty'}">${c ? `<canvas width="80" height="80" data-rh="${k}"></canvas>` : '<span>?</span>'}` +
    `<small>${c ? `${esc(c.name)} Lv ${c.blv}` : none}</small></div>`;
  const none = rec.pick == null && rec.out == null, text = recruitText[rec.phase]();
  el.innerHTML = `<div class="rswap">${head(comer, 0, '新隊友')}<span class="rarrow">→</span>${head(leaver, 1, '離開的隊員')}</div>` +
    (text ? `<div class="rtext">${text}</div>` : '');
  // (the buttons at the window's foot, on the right: by request)
  $('p-rfoot').innerHTML = (rec.phase === 'ask' ? rb('確定', 'data-rc="yes"') + rb('重選', 'data-rc="no"') : rec.phase === 'pick' || rec.phase === 'lead' ? rb('重選', 'data-rc="back"') : '') +
    (none && rec.phase !== 'go' ? rb('取消招募', 'data-rc="end"') : '');
  el.querySelectorAll('canvas[data-rh]').forEach(cv => { const c = cv.dataset.rh === '0' ? comer : leaver; LOOK.loadLook(c.look, () => LOOK.drawPortrait(cv, c.look.ch || {})); LOOK.drawPortrait(cv, c.look.ch || {}); });
  for (const b of $('p-rfoot').querySelectorAll('[data-rc]')) b.onclick = () => ({
    yes: recruitSwap, no: () => { A.mark(null); rec.out = null; rec.phase = 'pick'; seat(); drawRecruit(); }, back: recruitLook,
    end: () => { endRecruit(); setTab?.(null); A.turnTo(frontOf(W.chars[0].w.heading || [1, 1])); } })[b.dataset.rc]();  // (back to the party's front: by request)
  frame();
}
// the cells n recruits stand on before a leader at (x, y) facing `face`: RECRUIT_AHEAD steps before it, a cell
// between each across (lineUp keeps them open)
const RECRUIT_AHEAD = 4;
const recruitAt = (x, y, face, right, n = 2) => Array.from({ length: n }, (_, k) => { const side = n === 1 ? 0 : k * 2 - (n - 1);
  return [x + face[0] * RECRUIT_AHEAD + right[0] * side, y + face[1] * RECRUIT_AHEAD + right[1] * side]; });
// cells about the party for n recruits to stand on: a few steps before the leader, a cell or so either side; not
// there, the row of them moved whole (by report: each pushed off on its own at the patch's edge, out of line), nearer
// the leader first, then aside; nowhere so, each the free cell nearest its own
function recruitSpots(n) {
  const L = W.chars[0].w.cell, f = W.chars[0].w.heading || [1, 1], r = [-f[1], f[0]], used = new Set(W.chars.map(c => c.w.cell.join()));
  const want = recruitAt(...L, f, r, n), free = p => W.field.open(...p) && !used.has(p.join());
  for (const a of [0, -1, 1, -2, 2, -3]) for (const l of [0, 1, -1, 2, -2, 3, -3]) {
    const row = want.map(p => [p[0] + f[0] * a + r[0] * l, p[1] + f[1] * a + r[1] * l]);
    if (row.every(free)) return row;
  }
  const out = [];
  for (const w of want) {
    let best = null;
    for (let d = 0; d < 5 && !best; d++) for (let y = -d; y <= d && !best; y++) for (let x = -d; x <= d && !best; x++) {
      const p = [w[0] + x, w[1] + y];
      if (Math.max(Math.abs(x), Math.abs(y)) === d && free(p)) best = p;
    }
    best ??= w;
    used.add(best.join());
    out.push(best);
  }
  return out;
}
const towardOf = (from, to) => [Math.sign(to[0] - from[0]), Math.sign(to[1] - from[1])];
async function recruitScene() {
  allocClose?.();
  const my = ++recId;
  rec = { phase: 'wait', cands: [], actors: [], spots: [], pick: null, out: null };
  W.chars[0].room = { title: '徵隊友' };
  folk.keepOut(true);  // (the townsfolk off the screen meanwhile, by request)
  seat();  // (all sitting while they recruit: by request)
  drawRecruit();
  if (!recCame) await sleep(RECRUIT_WAIT);
  recCame = true;  // (given up from here on, the next look has no wait: by request)
  if (my !== recId) return;
  rec.cands = G.recruits.map(r => recruitChar(r, W.chars[1] || W.chars[0]));
  rec.spots = recruitSpots(rec.cands.length);
  rec.phase = 'come';
  drawRecruit();
  let left = rec.cands.length;
  const there = () => { if (my === recId && --left <= 0 && rec.phase === 'come') recruitLook(); };
  rec.actors = rec.cands.map((c, k) => {
    LOOK.loadLook(c.look, () => {});
    // (one still walking off from the look given up turns back: by request, no wait)
    const back = recGone[k] && folk.reclaim(recGone[k]) ? recGone[k] : null, f = back || folk.actor(c.look, null, rec.spots[k]);
    if (!f) { there(); return null; }
    if (c.blv >= stage.AURA_LV) folk.aura99(f);  // (the level 99 aura under one of that level, as under the party's: by request)
    f.cand = k;
    if (!folk.walk(f, rec.spots[k], () => { f.w.heading = towardOf(rec.spots[k], W.chars[0].w.cell); there(); })) there();
    return f;
  });
  setTimeout(() => { if (my === recId && rec.phase === 'come') recruitLook(); }, 20000);  // (one stuck on the way)
}
// the recruits to look at: the camera on them, turned where the town's models hide them least
function recruitLook() {
  if (!rec) return;
  A.mark(null);
  rec.phase = 'look'; rec.pick = rec.out = null;
  const ws = rec.actors.filter(Boolean).map(f => f.w);
  A.setFocus(ws.length ? ws : null);
  recCame = true;
  // (from their front, by request: they face the leader; as near it as the town's models leave them in sight)
  const at = rec.actors.filter(Boolean).map(folk.cellOf);
  if (at.length) { const L = W.chars[0].w.cell, mid = at.reduce((a, c) => [a[0] + c[0] / at.length, a[1] + c[1] / at.length], [0, 0]); A.turnTo(clearFront(at, [L[0] - mid[0], L[1] - mid[1]])); }
  seat();  // (all sitting while they recruit: by request)
  drawRecruit();
}
// recruit k picked: the camera back on the party, sitting, to tap the one to leave (it alone stands up: recruitClick)
function recruitPick(k) {
  rec.pick = k; rec.phase = 'pick';
  allocClose?.();
  A.setFocus(null);
  A.turnTo(frontOf(W.chars[0].w.heading || [1, 1]));  // (from the party's front, by request)
  setTab?.('recruit');
  drawRecruit();
}
// a recruit's status open (swiped, the other's: allocRow)
function recruitShow(f, peek = false) {
  if (!peek) A.turnTo(clearFront([folk.cellOf(f)], f.w.heading));
  return allocate(-1, { char: rec.cands[f.cand], w: f.w, pick: () => recruitPick(f.cand), row: () => {
    const row = rec.actors.filter(Boolean).sort((a, b) => A.anchor(a.w).x - A.anchor(b.w).x);
    return { at: row.indexOf(f), who: row.map(x => rec.cands[x.cand]), open: row.map(x => peek => recruitShow(x, peek)) };
  }, closed: () => { if (rec?.phase === 'look') { setTab?.('recruit'); recruitLook(); } } }, peek);
}
// a tap on the field while recruiting (clickField) → true when it was taken
function recruitClick(m) {
  if (!rec) return false;
  const f = rec.actors.find(x => x && x.w === m);
  if (rec.phase === 'look' && f) {
    clickGuard = performance.now() + 400;
    setTab?.(null);  // (招募's window under the status, as a member's: clickField)
    allocPan(rec.cands[f.cand], () => recruitShow(f));
    return true;
  }
  const i = W.chars.findIndex(c => c.w === m);
  if ((rec.phase === 'pick' || rec.phase === 'lead' || rec.phase === 'ask') && i >= 0) {
    if (i === 0) { A.mark(null); rec.out = null; rec.phase = 'lead'; seat(); }
    else { A.mark(m); rec.out = i; rec.leaver = W.chars[i]; rec.phase = 'ask'; seat(i); }  // (only the one picked standing up)
    drawRecruit();
    return true;
  }
  return rec.phase !== 'look';  // (nothing else while it goes on; looking, the status of one shown closes as ever)
}
// the swap asked for: the one leaving waves and walks off (an actor in its place), the one picked walks to where it
// stood and joins at its level and EXP, the other walks off; the map ahead drawn again
async function recruitSwap() {
  const my = recId, k = rec.pick, i = rec.out, old = W.chars[i], r = G.recruits[k], cand = rec.cands[k];
  const cell = [...old.w.cell], heading = old.w.heading;
  rec.phase = 'go';
  drawRecruit();
  A.mark(null);
  W.chars[0].room = null;
  G.recruits = null;
  put();
  if (old.sitting) sim.sit(old, false);
  const gone = folk.actor(old.look, cell, null, true);
  // (the camera held on the party as it stood, the leader in the middle, the place left kept in it: by request, not
  // closing in on the two left while the one leaving and the one joining walk)
  A.setFocus([...W.chars.filter(c => c !== old).map(c => c.w), folk.spotAt(cell)]);
  returnHats(old);
  put();  // (what it gave back saved at once: a reload while they walk keeps it)
  sim.removeChar(old); stage.drop(old);
  if (gone) { gone.w.heading = heading; folk.emoteOf(gone, ET_WRAP); if (old.blv >= stage.AURA_LV) folk.aura99(gone); }
  rec.actors.forEach((f, j) => { if (f && j !== k) folk.away(f); });
  await sleep(1500);
  if (gone) folk.away(gone);
  const f = rec.actors[k];
  await new Promise(done => { if (!f || !folk.walk(f, cell, done)) done(); setTimeout(done, 15000); });
  if (my !== recId) return;
  if (f) folk.drop(f);
  const c = recruitChar(r, old);
  c.look = cand.look;
  // (the cards of the one leaving on the one joining in its place, by request, issue 77: no stack for them to go back
  // to — kept on the one leaving till now, so a reload as they walk keeps them)
  if (old.cards?.length) { c.cards = old.cards; c.cardNew = old.cardNew; old.cards = []; sim.calc(c); }
  c.hp = c.pc.maxHp; c.sp = c.pc.maxSp;
  sim.enter(c);
  W.chars.splice(i, 0, c);
  W.field.placeNear(c.w, cell);
  c.w.heading = heading;
  stage.show(c);
  A.setFocus(null);
  keep();
  rec = null;
  folk.keepOut(false);
  await sleep(400);
  if (!$('s-prep').hidden) { prepTab = null; prep(); }
}
// the look for recruits given up (or over): those come walk off, the leader's chat room gone
function endRecruit() {
  if (!rec) return;
  recId++;
  for (const f of rec.actors) if (f) folk.away(f);
  recGone = rec.actors;
  if (W.chars[0]) W.chars[0].room = null;
  A.mark(null);
  folk.keepOut(false);
  const was = rec;
  rec = null;
  if (allocOn && was.cands.includes(allocOn)) allocClose?.();
  A.setFocus(null);
  seat();
}
// ---------- the training ground over (TRAIN) ----------
// its 結算 closed (mapOver, which kept the game at the job menu): the job menu
function trainOver() {
  if (!run || !run.plan.train || !G) return;
  jobMenu();
}
// 轉職 (by request): the six first jobs on a carousel, each one's figure in what it will wear (asJob: the Novice's own
// hair, the job's gear), all facing front-left (by request, not turning), the one in the middle large, in its battle
// stance, its neighbours small and faded at its sides, both in sight however narrow the screen (by request; no ‹ ›
// either); dragged, it follows the finger (or the mouse), let go it springs to the nearest one; a neighbour tapped,
// or the arrow keys turn it too, 轉職 takes the one in the middle there (pickJob); under it its town's minimap and
// name on the left, its own name on the right (by request)
// where a figure stands by how far it is from the middle (0, 1, 2 places: between them on a line): px off the middle
// (a neighbour's JC_X[1] at most, nearer on a narrow screen to keep it whole in sight: jcX), scale and opacity;
// JC_DRAG, the px dragged a place moves by; JC_DIR, the facing (front-left: south-west); JC_W, a figure's width
const JC_X = [0, 150, 260], JC_W = 150, JC_SCALE = [1, 0.62, 0.4], JC_ALPHA = [1, 0.5, 0], JC_DRAG = 150, JC_DIR = 1;
function jobMenu() {
  const looks = FIRST_JOBS.map(j => { const c = asJob(j); LOOK.loadLook(c.look, () => {}); return c.look; });
  $('result').innerHTML = win('轉職', `<div class="head good">升到 ${TRAIN.top} 級了！</div><p class="jchint">選一個職業，轉職後到那個職業的城市招募兩位隊友。</p>` +
    carouselHtml(FIRST_JOBS.map(j => jobLabel(j))) +
    `<div class="jcname"><span class="town"><img id="j-map" alt=""><small id="j-town"></small></span><b id="j-name"></b></div>`,
    `<span class="grow"></span>${rb('轉職', 'id="j-go"')}`, 'dlg');
  const car = carousel($('result').querySelector('.jcs'), looks, i => {
    const j = FIRST_JOBS[i];
    $('j-name').textContent = jobLabel(j);
    $('j-town').textContent = TOWN_ZH[HOME_TOWN[j]];
    const src = `../assets/png/minimap/small/${encodeURIComponent(HOME_TOWN[j])}.png`;
    if ($('j-map').getAttribute('src') !== src) $('j-map').src = src;
  });
  $('j-go').onclick = () => { car.stop(); pickJob(FIRST_JOBS[car.cur()]); };
  show('s-result');
  car.fit();  // (once shown: its width known)
  A.setView(0, 0.5);
}
// a figure (sprites ch) on canvas cv at page time t, facing JC_DIR: in its battle stance (group 4, looping) when
// `stance`, else standing; drawn anew each frame (轉職's carousel and its two second jobs)
function figureAt(cv, ch, stance, t) {
  const g = cv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, cv.width, cv.height);
  if (!ch || !ch.body) return;
  const grp = stance ? 4 : 0, act = ch.body.act.actions[grp * 8 + JC_DIR];
  const fi = !stance || !act ? 0 : Math.floor(t / Math.max(1, act.delay_ms || 150));
  g.setTransform(1, 0, 0, 1, cv.width / 2, cv.height - 18);
  g.imageSmoothingEnabled = false;
  LOOK.drawHuman(g, grp * 8 + JC_DIR, fi, ch);
}
// a carousel's strip (carousel), a canvas for each of the figures titled `titles`
const carouselHtml = titles => `<div class="jcs">${titles.map((t, i) => `<canvas class="jc" data-i="${i}" width="120" height="136" title="${esc(t)}"></canvas>`).join('')}</div>`;
// The figures of looks `looks` on strip `strip` as a carousel (轉職's, by request: jobMenu, and prep's for the second
// jobs): the one in the middle large in its battle stance, its neighbours small and faded at its sides, all facing
// JC_DIR; dragged it follows the finger (or the mouse) and springs to the nearest let go; a neighbour tapped or the
// arrow keys (while it is on the screen) turn it. Round and round with more than 3 figures, else from the first to
// the last (the one past the end pulled at a third). `shown(i)`: figure i is in the middle now. `drawAt(cv, i, mid,
// t)` draws figure i (mid: in the middle; the MVPs': mobAt), else looks[i] a character's; `start`, the one in the
// middle at first. → { cur(), fit(), stop() };
// it stops by itself once the strip is off the page.
// (`opt`, another strip's measures (the 裝備 tab's items: GC): { x, scale, alpha: by places off the middle, as JC_X ...;
// drag, JC_DRAG's; wrap: round and round; settled(i): i in the middle once it has sprung there and stopped; surface,
// what takes the drag, the strip and more (the 裝備 tab's row, its words too: by request), a tap off the strip nothing;
// whole: none cut at the window's top; up: a place with more than one on it, scrolled up and down while in the middle
// and round and round (the 裝備 tab's weapons, by element: by request) { n(i): how many, ring(i): how many it goes round by
// (its [data-v]), start: [the one shown of each], drag: px a step, place(el, v): put them where v, the one in
// the middle of them (unwrapped), has them },
// shown and settled told that one second })
// Moved by its own clock (SPRING_MS), not CSS transitions: going round, one leaves by one end and comes in by the other,
// which a transition drew as it flying across the strip (by report); faded out by the point it changes ends (rim)
const SPRING_MS = 300;
// (o places off, on a ring of m: the shorter way round)
const around = (o, m) => (((o + m / 2) % m) + m) % m - m / 2;
const lerpIn = (t, a) => { const k = Math.min(a.length - 1, t), i = Math.min(a.length - 2, Math.floor(k)); return a[i] + (a[i + 1] - a[i]) * (k - i); };
function carousel(strip, looks, shown, drawAt = (cv, i, mid, t) => figureAt(cv, looks[i].ch, mid, t), start = 0, opt = {}) {
  const n = looks.length, cvs = [...strip.children], wrap = n > 2 && (opt.wrap ?? n > 3), up = opt.up;  // (two: nothing to go round)
  const SCALE = opt.scale || JC_SCALE, ALPHA = opt.alpha || JC_ALPHA, DRAG = opt.drag || JC_DRAG;
  let pos = start, raf = 0, last = '';  // (pos: the place in the middle, a fraction of one while it moves, unwrapped)
  const vs = up ? [...up.start] : [];  // (each place's own, up and down: likewise)
  let tw = null, due = false;  // (tw: on its way { t0, from, to, i: the place moving up or down, null: the strip }; due: settled to be told)
  const mod = (v, m) => ((v % m) + m) % m;
  const goal = () => tw && tw.i == null ? tw.to : pos;
  const cur = () => wrap ? mod(Math.round(goal()), n) : Math.max(0, Math.min(n - 1, Math.round(goal())));
  const many = i => up ? up.n(i) : 1;
  const goalV = i => tw && tw.i === i ? tw.to : vs[i], curV = (i = cur()) => up ? mod(Math.round(goalV(i)), many(i)) : 0;
  const off = (i, p = pos) => wrap ? around(i - p, n) : i - p;  // (i's places from the middle)
  const rim = d => wrap ? Math.max(0, Math.min(1, (n / 2 - d) * 2)) : 1;
  // (a neighbour JC_X[1] off the middle at most, nearer to be whole in sight on a narrow strip)
  const jcX = () => { if (opt.x) return opt.x; const x1 = Math.max(90, Math.min(JC_X[1], strip.clientWidth / 2 - JC_W * JC_SCALE[1] / 2 - 2)); return [0, x1, x1 + JC_X[2] - JC_X[1]]; };
  // the figures where pos puts them (`onWay`: a step of its own way there, which opt.moved was told of as it set off)
  const place = (onWay = false) => {
    if (!onWay) opt.moved?.(goal(), false);
    const X = jcX();
    // (the window's top, CSS px up from the strip's foot: the neighbours cut there, as the window would; the one in
    // the middle not, by request, an MVP over the window whole)
    const box = strip.closest('.wb') || strip, sr = strip.getBoundingClientRect();
    const room = (sr.bottom - box.getBoundingClientRect().top) * (strip.offsetHeight / Math.max(1, sr.height));
    cvs.forEach((cv, i) => {
      const o = off(i), d = Math.abs(o), k = lerpIn(d, SCALE), alpha = lerpIn(d, ALPHA) * rim(d);
      cv.style.transform = `translateX(${(Math.sign(o) * lerpIn(d, X)).toFixed(1)}px) scale(${k.toFixed(3)})`;
      if (!opt.whole) cv.style.clipPath = `inset(${Math.round(d) === 0 ? 0 : Math.max(0, cv.offsetHeight - room / k).toFixed(1)}px 0 0 0)`;
      cv.style.opacity = alpha.toFixed(3);
      cv.style.zIndex = String(10 - Math.round(d * 2));
      cv.style.pointerEvents = d > SCALE.length - 1.5 || !alpha ? 'none' : '';
      up?.place(cv, vs[i]);
    });
    const i = cur(), v = curV(i), is = i + ':' + v;
    if (is !== last) { last = is; shown(i, v); }
  };
  const go = d => {
    const to = Math.round(goal()) + d;
    if (tw && tw.i != null) vs[tw.i] = tw.to;
    tw = { t0: performance.now(), from: pos, to: wrap ? to : Math.max(0, Math.min(n - 1, to)), i: null };
    opt.moved?.(tw.to, true);
    place(true);
  };
  // (the one in the middle's own, d up or down)
  const goV = d => {
    const i = cur(), to = Math.round(goalV(i)) + d;
    if (tw && tw.i == null) pos = tw.to;
    tw = { t0: performance.now(), from: vs[i], to, i };
    place(true);
  };
  const step = () => {
    const k = Math.max(0, Math.min(1, (performance.now() - tw.t0) / SPRING_MS)), at = k === 1 ? tw.to : tw.from + (tw.to - tw.from) * (1 - (1 - k) ** 3);
    if (tw.i == null) pos = at; else vs[tw.i] = at;
    if (k === 1) { tw = null; due = true; }
    place(true);
  };
  const keys = e => {
    if (!strip.offsetParent) return;
    if (e.key === 'ArrowLeft') go(-1);
    else if (e.key === 'ArrowRight') go(1);
    else if (many(cur()) > 1 && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) goV(e.key === 'ArrowUp' ? -1 : 1);
  };
  const sized = new ResizeObserver(() => place());  // (the screen turned, or the strip shown: in sight still)
  const stop = () => { cancelAnimationFrame(raf); removeEventListener('keydown', keys); sized.disconnect(); };
  // each figure drawn every frame while it is up: the middle one in its battle stance (group 4), the rest standing
  const frame = t => {
    if (!strip.isConnected) return stop();
    raf = requestAnimationFrame(frame);
    if (tw) step();
    if (due && !drag) { due = false; opt.settled?.(cur(), curV()); }  // (not under a finger: what it does may draw the strip anew)
    if (!strip.offsetParent || !drawAt) return;
    cvs.forEach((cv, i) => {
      const o = off(i);
      if (Math.abs(o) <= 2) drawAt(cv, i, Math.round(o) === 0, t);
    });
  };
  // dragged: following it; let go, to the nearest; hardly moved, a tap (a neighbour tapped: to it)
  let drag = null;
  const down = e => {
    drag = { x: e.clientX, y: e.clientY, axis: null, id: e.pointerId, on: e.target.closest('[data-i]'), card: e.target.closest('[data-v]'), strip: strip.contains(e.target), v: speed() };
    if (!opt.taps) e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.axis) {
      // (which way it goes, up and down only where there is more than one: kept to till let go)
      if (many(cur()) > 1 && Math.abs(dy) > 6 && Math.abs(dy) > Math.abs(dx)) drag.axis = 'y';
      else if (Math.abs(dx) > 6) drag.axis = 'x';
      else return;
      // (caught on its way: the strip from where it is, what moves the other way there at once)
      if (tw && (tw.i == null) !== (drag.axis === 'x')) { if (tw.i == null) pos = tw.to; else vs[tw.i] = tw.to; }
      tw = null; due = false;
      if (opt.taps) e.currentTarget.setPointerCapture(e.pointerId);
      drag.i = cur(); drag.from = drag.axis === 'x' ? pos : vs[drag.i];
    }
    if (drag.axis === 'x') { drag.v.add(e.clientX); pos = drag.from - dx / DRAG; if (!wrap) pos = pos < 0 ? pos / 3 : pos > n - 1 ? n - 1 + (pos - n + 1) / 3 : pos; }
    else vs[drag.i] = drag.from - dy / up.drag;
    place();
  };
  const drop = e => {
    if (!drag || e.pointerId !== drag.id) return;
    const was = drag; drag = null;
    if (was.axis === 'x') {
      // (flicked, `flick`: on from where it was, a hard one some places further)
      const v = opt.flick ? was.v.get() : 0, by = flick(v);
      return go(by ? Math.round(was.from) - Math.sign(v) * Math.max(by, Math.round(Math.abs(pos - was.from))) - Math.round(pos) : 0);
    }
    if (was.axis) return goV(0);
    if (e.type === 'pointercancel') return;  // (the page scrolled instead: no tap)
    // (a neighbour tapped; or, on a strip whose figures take no taps (the MVPs'), the side of the middle tapped)
    const r = strip.getBoundingClientRect(), dx = e.clientX - r.left - r.width / 2;
    const o = was.on ? Math.round(off(+was.on.dataset.i, goal())) : was.strip && Math.abs(dx) > jcX()[1] / 2 ? Math.sign(dx) : 0;
    if (o) go(o);
    else if (was.card) {
      const i = cur(), dv = around(+was.card.dataset.v - Math.round(goalV(i)), up.ring(i));
      if (dv) goV(dv);
    }
  };
  for (const s of [opt.surface || strip].flat()) {
    s.onpointerdown = down; s.onpointermove = move; s.onpointerup = drop; s.onpointercancel = drop;
    if (up) s.onwheel = e => { if (many(cur()) > 1 && e.deltaY) { e.preventDefault(); if (!tw) goV(Math.sign(e.deltaY)); } };
  }
  addEventListener('keydown', keys);
  sized.observe(strip);
  place();
  raf = requestAnimationFrame(frame);
  return { cur, fit: () => place(), stop };
}
// the leader as it will be once it is job `job` (at its base level, job level 1 as the chain starts: chainStart; its
// hair as the Novice's, its equipment the job's best: autoGear), not yet in the party
function asJob(job) {
  const was = G.chars[0];
  const c = sim.newChar({ ...was, job, weapon: LOOK.defaultWeapon(job) || '', arm: null, armL: null, shield: '', body: null, hands: null,
    jlv: chainStart(chain).jlv, bexp: 0, jexp: 0, build: null, skillBuild: null, levels: {} });
  unlearn(c);
  autoGear(c);
  sim.calc(c);
  c.name = jobLabel(job);
  return c;
}
// the training ground with the Novice standing on it, nothing else there (a game loaded at the job menu: by
// request, not an empty field), as a town is entered (enterTown)
async function trainField() {
  const plan = trainPlan(), floor = await A.loadFloor(plan.floor), shown = plan.floor && floor && floor.key === plan.floor.map + '_' + plan.floor.i ? floor : null;
  sim.setFloor(shown ? plan.floor : null, shown && shown.heights);
  A.showFloor(shown);
  const list = [...W.chars];
  for (const c of list) { A.remove(c.w); sim.removeChar(c); }
  list.forEach(c => {
    const { id, look, ...fresh } = sim.newChar(buildOf(c));
    Object.assign(c, fresh);
    sim.calc(c);
  });
  W.allAggressive = false;
  sim.resetWorld(list, G.bag, G.zeny);
  stage.restart(list);
  townT = W.t;
  lineUp();
  playBgm(plan.bgm);
}
// job `job`'s room for a character of sex `sex` (the bard's or the dancer's for the node of two)
const roomOf = (job, sex) => JOB_ROOM[job === '바드/무희' ? (sex === '여' ? '무희' : '바드') : job];
// the cells about a job room's patch the Novice can walk (townfolk.js start's around): Geffen's door is 27 off the NPC
const ROOM_AROUND = 32, ROOM_IN = 9;
// how far a job change room's camera turns from north up at most (jobRoom)
const ROOM_TURN = Math.PI / 4;
// where the Novice walks off the training ground (by request: to the bridge north of it), new_zone03's cell
const TRAIN_EXIT = [105, 83];
// rAthena's dir (0 north, counter-clockwise) as a step on the field (+y north)
const DIR_STEP = [[0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1]];
// The Novice changes to job `job` (at its base level, job level 1 as the chain starts: chainStart; its stats as they
// are, its skills unlearned: the points of the job's levels to come spent by hand). By request, it walks off toward
// the training ground's bridge as the screen fades; the job's room fades in, where it walks in from off the screen to
// stand before the NPC, and with a job level up it changes; it walks off, and the job's town (HOME_TOWN, about one of
// its Kafras) fades in, where it walks in to where the party stands and the recruits come (joinScene). Walked by
// townfolk.js's actors, the party itself off the field meanwhile. A page loaded on the way lands in the town as before
// (arriveHome).
async function pickJob(job) {
  show('s-prep'); $('prep').innerHTML = '';
  A.setView(0, 0); A.setFocus(null);
  const was = G.chars[0], lead = W.chars[0], novice = lead.look;
  const c = asJob(job);
  LOOK.loadLook(c.look, () => {});  // (its sprites in by the time it changes)
  G.chars = [{ ...savedOf(c), hair: was.hair, hdye: was.hdye }];
  G.train = { step: 'join' };
  G.town = L.floorOf(HOME_TOWN[job]);
  G.recruits = makeRecruits([job], c);
  put();
  // off the training ground, toward the bridge; the screen going black on the way (by request: not once it is gone)
  stopFight();
  const train = trainPlan().floor, tw = train && (FLOORS[train.map] || [])[train.i];
  await folk.start(townT, tw ? { map: train.map, ...tw } : null, false);
  const from = lead.w.cell, f = folk.actor(novice, from, null, true);
  if (f) f.w.heading = lead.w.heading;
  for (const x of [...W.chars]) { sim.removeChar(x); stage.drop(x); }  // (the party off the field: its look walks)
  W.chars = [];
  if (f && tw) {
    // (no training ground's ground to walk past the field — a pack from before it was in the game's assets: needs.js —
    // toward the bridge to the field's edge, not standing still: by report)
    const exit = [TRAIN_EXIT[0] - tw.x, TRAIN_EXIT[1] - tw.y];
    if (!folk.walk(f, exit)) folk.walk(f, [Math.max(0, Math.min(W.field.w - 1, exit[0])), Math.max(0, Math.min(W.field.h - 1, exit[1]))]);
    await sleep(600);
  }
  await fadeOut(true);
  if (await jobRoom(JOB_ROOM[job], novice, c.look) === false) await fadeOut(true);
  // the town: the party on it as ever, the leader unseen till it has walked in to its place
  bringParty();
  G.base = leaderBase();
  put();
  await waitReady();
  await enterTown();
  const me = W.chars[0], to = me.w.cell, g = folk.actor(me.look, null, to, true, OFF_SCREEN);
  if (g) { stage.drop(me); me.offstage = true; }
  await sleep(250);
  fadeOut(false);
  playBgm(G.town ? G.town.map : null);
  if (g) {
    await walkActor(g, to);
    folk.drop(g);
    stage.show(me);
    me.offstage = false;
  }
  joinScene();
}
// cells from where it is going that one walking in to the party's place in town starts (by request: just off the
// screen, not at the town's edge)
const OFF_SCREEN = 10;
// actor f walking to field cell `to` → a promise, once there (or stuck: given up after a while)
const walkActor = (f, to) => new Promise(done => { if (!folk.walk(f, to, done)) done(); setTimeout(done, 15000); });
// The leader changes to second job `job` (by request, as the Novice to its first: pickJob): it walks off the screen
// from where the party stands in town, the rest of the party staying, as the screen fades; the job's room fades in
// (roomOf), where it walks in to the NPC and changes with a job level up, then walks off; the town fades in again and
// it walks back to its place in the party, and the map ahead is up again. The change itself is kept at once (a page
// loaded on the way finds it changed in town).
// (party member k, by request a recruit too: recruitJobs; the map ahead drawn again after it, but with `more`)
async function secondJobScene(job, k = 0, more = false) {
  show('s-prep'); $('prep').innerHTML = '';
  A.setView(0, 0); A.setFocus(null);
  const lead = W.chars[k], from = lead.w.cell;
  const was = sim.newChar(savedOf(lead)).look;  // (its look as it is, for the one walking off)
  LOOK.loadLook(was, () => {});
  const carts = [sim.hasCart(lead)];  // (a merchant's cart along with it, by request, and a blacksmith's or an alchemist's back)
  changeTo(lead, job);
  carts.push(sim.hasCart(lead));
  if (!k) G.base = leaderBase();  // (the new job's skills from none)
  keep();
  stage.drop(lead); lead.offstage = true;
  const f = folk.actor(was, from, null, true);
  if (f) {
    f.w.heading = lead.w.heading;
    if (carts[0]) stage.tow(f.w, true);
    if (lead.blv >= stage.AURA_LV) folk.aura99(f);  // (its level 99 aura along with it, by request)
    // (off the screen, away from the camera's side of the party: back the way it faces, else to the nearest edge)
    const h = lead.w.heading || [0, -1], to = [from[0] - Math.sign(h[0]) * OFF_SCREEN, from[1] - Math.sign(h[1]) * OFF_SCREEN];
    if (!folk.walk(f, to)) folk.away(f);
    await sleep(900);
  }
  await fadeOut(true);
  if (f) stage.tow(f.w, false);
  for (const x of [...W.chars]) { sim.removeChar(x); stage.drop(x); }  // (the party off the field: its look walks)
  W.chars = [];
  const room = roomOf(job, lead.look.sex);
  if (!room || await jobRoom(room, was, lead.look, carts) === false) await fadeOut(true);
  bringParty();
  put();
  await waitReady();
  await enterTown();
  const me = W.chars[k], to = me.w.cell, g = folk.actor(me.look, null, to, true, OFF_SCREEN);
  if (g) { stage.drop(me); me.offstage = true; if (carts[1]) stage.tow(g.w, true); if (me.blv >= stage.AURA_LV) folk.aura99(g); }
  await sleep(250);
  fadeOut(false);
  playBgm(G.town ? G.town.map : null);
  if (g) {
    await walkActor(g, to);
    stage.tow(g.w, false);
    folk.drop(g);
    stage.show(me);
    me.offstage = false;
  }
  if (!more) prep();
}
// job `job`'s room faded in (from black), the Novice (look `novice`) walking in from the room's door to stand before
// the NPC, a job level up, it in its new look (`look`), and back out it walks, the screen going black on the way
// (as it leaves the training ground) → false: no room to show (its floor missing), the screen left black
async function jobRoom(room, novice, look, carts = [false, false]) {
  const { map, door, out } = room, i = room.i || 0, cut = (FLOORS[map] || [])[i], win = cut && { map, i, open: cut.open };
  const floor = win && await A.loadFloor(win);
  if (!floor || floor.key !== map + '_' + i || !cut.at) return false;
  folk.stop();
  sim.setFloor(win, floor.heights);
  A.showFloor(floor);
  await folk.start(townT, { map, ...cut }, false, ROOM_AROUND);
  // before the NPC, a little way off (by request: across its counter): the open cell 3, 2 or 4 steps the way it faces,
  // else of those 3 (then 2, 4, 5…) cells off it the one nearest the way it faces
  const at = cut.at, npc = (await folk.npcsNear({ map, ...cut })).find(n => n.x === at[0] && n.y === at[1]), step = DIR_STEP[npc ? npc.dir : 4];
  // (or the room's own, JOB_ROOM's stand)
  let stand = room.stand ? [room.stand[0] - cut.x, room.stand[1] - cut.y] : [3, 2, 4].map(d => [at[0] + step[0] * d, at[1] + step[1] * d]).find(p => W.field.open(...p));
  for (const r of [3, 2, 4, 5, 6, 7, 8]) {
    if (stand) break;
    const ring = [];
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
      if (Math.max(Math.abs(dx), Math.abs(dy)) === r && W.field.open(at[0] + dx, at[1] + dy)) ring.push([dx, dy]);
    ring.sort((a, b) => Math.hypot(a[0] / r - step[0], a[1] / r - step[1]) - Math.hypot(b[0] / r - step[0], b[1] / r - step[1]));
    if (ring.length) stand = [at[0] + ring[0][0], at[1] + ring[0][1]];
  }
  stand ||= at;
  // the camera turned so the NPC is above the Novice on the screen and to a side, 45° from straight up as far as
  // the room's models leave the Novice in sight (by request: it unhidden first), else nearer straight up or further
  // round (OrbitControls' azimuth: 0 has north up, π/2 west)
  const up = Math.atan2(-(at[0] - stand[0]), at[1] - stand[1]), e = Math.PI / 8;
  // (a room's `npc: 'right'`, by request: the NPC to the upper right only, 45° then 22.5°, 67.5°; +k puts it right;
  // `npc: 'left'` the same to the upper left)
  // Only from the south, 45° off it at most (by report: the rooms are built for the client's camera, north up, their
  // south and west walls left out and the walls' black tops showing from the other sides): those of the turns that
  // are, else the one of them nearest north up (a room's `from: 'north'`, by request: only from the north instead,
  // 45° off it at most, nearest south up)
  const turns = room.npc === 'right' ? [2, 1, 3] : room.npc === 'left' ? [-2, -1, -3] : [2, -2, 1, -1, 3, -3, 0];
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), azs = turns.map(k => wrap(up + k * e));
  const north = room.from === 'north', off = a => north ? wrap(a - Math.PI) : a;  // (from the north: π is "up")
  const fine = azs.filter(a => Math.abs(off(a)) <= ROOM_TURN + 1e-6);
  const near = wrap(Math.max(-ROOM_TURN, Math.min(ROOM_TURN, off(azs[0]))) + (north ? Math.PI : 0));
  A.turnTo(A.clearAzimuth([stand], fine.length ? fine : [near], true), true);
  A.setFocus([folk.spotAt(at), folk.spotAt(stand)]);
  const f = folk.actor(novice, folk.onWay([door[0] - cut.x, door[1] - cut.y], stand, ROOM_IN), null, true);
  if (f) f.born = townT;  // (fading in as it comes)
  if (f && carts[0]) stage.tow(f.w, true);  // (carts: [before, after] the change, each one towing one)
  await sleep(250);
  fadeOut(false);
  playBgm(map);
  if (!f) return true;
  await walkActor(f, stand);
  f.w.heading = [Math.sign(at[0] - stand[0]), Math.sign(at[1] - stand[1])];
  await sleep(1000);
  // (the new look as the job level up goes off, by request: not after it)
  const g = folk.actor(look, folk.cellOf(f), null, true);
  if (g) { g.w.heading = f.w.heading; stage.tow(f.w, false); folk.drop(f); if (carts[1]) stage.tow(g.w, true); }
  E.play('EF_JOBLVUP', (g || f).w, townT);
  await sleep(1500);
  folk.walk(g || f, [out[0] - cut.x, out[1] - cut.y]);
  await sleep(600);
  await fadeOut(true);
  stage.tow(f.w, false);
  if (g) stage.tow(g.w, false);
  folk.stop();
  A.setFocus(null);
  return true;
}
// in the job's town (G.town; from black, or the loading screen): the party lands there, and the recruits come
async function arriveHome() {
  await waitReady();
  await enterTown();
  W.chars.forEach(c => stage.arrive(c, Infinity));  // (unseen till they teleport in)
  G.base ??= leaderBase();
  loadingScreen(false);
  await sleep(250);  // (the camera on the party there before it shows)
  fadeOut(false);
  playBgm(G.town ? G.town.map : null);
  await teleportIn(FADE_MS * 0.6, null);
  joinScene();
}
// The party's look for its first members (by request, as 招募's, recruitScene, but nobody to pick): the leader sits
// with a chat room over it, and after a while the recruits (G.recruits) walk in from off the screen to its left and
// right, where they join as they get there, nothing written on the screen meanwhile (by request); then the map ahead, no window open (by request)
async function joinScene() {
  const my = ++recId, lead = W.chars[0];
  show('s-prep');
  $('prep').innerHTML = '';  // (no words meanwhile, by request: the chat room says it)
  folk.keepOut(true);  // (the townsfolk off the screen meanwhile)
  seat();
  await sleep(ROOM_AFTER);  // (sat down first, by request)
  if (my !== recId) return;
  lead.room = { title: '徵隊友' };
  await sleep(RECRUIT_WAIT);
  if (my !== recId) return;
  const cands = G.recruits.map(r => recruitChar(r, lead)), spots = sideSpots();
  const actors = await Promise.all(cands.map((c, k) => new Promise(done => {
    LOOK.loadLook(c.look, () => {});
    const f = folk.actor(c.look, null, spots[k]);
    if (!f) return done(null);
    const there = () => { f.w.heading = lead.w.heading; done(f); };
    if (!folk.walk(f, spots[k], there)) there();
    setTimeout(there, 20000);  // (one stuck on the way)
  })));
  if (my !== recId) return;
  cands.forEach((c, k) => {
    if (actors[k]) folk.drop(actors[k]);
    c.hp = c.pc.maxHp; c.sp = c.pc.maxSp;
    sim.enter(c);
    W.chars.push(c);
    W.field.placeNear(c.w, spots[k]);
    c.w.heading = lead.w.heading;
    stage.show(c);
  });
  lead.room = null;
  folk.keepOut(false);
  G.recruits = null;
  G.train = null;
  keep();
  await sleep(600);
  if (my !== recId) return;
  prepTab = null;
  await prep();
}
// the cells to the leader's left and right, a cell between (as lineUp's row), or the free ones nearest them
function sideSpots() {
  const L = W.chars[0].w.cell, f = W.chars[0].w.heading || [1, 1], r = [-f[1], f[0]], used = new Set([L.join()]);
  return [-2, 2].map(k => {
    const want = [L[0] + r[0] * k, L[1] + r[1] * k];
    for (let d = 0; d < 6; d++) for (let y = -d; y <= d; y++) for (let x = -d; x <= d; x++) {
      const p = [want[0] + x, want[1] + y];
      if (Math.max(Math.abs(x), Math.abs(y)) === d && W.field.open(...p) && !used.has(p.join())) { used.add(p.join()); return p; }
    }
    return want;
  });
}
// 結算 closed, to town (by request): the party teleports away, the screen fades to black and back on a town, where
// they teleport in, a little apart, and sit, no window open (by request: prep)
async function goTown() {
  show('s-prep', !!run);  // (the fight's bar kept till the town's is drawn, by request: not the last town's at once)
  $('prep').innerHTML = '';
  A.setView(0, 0); A.setFocus(null);  // (結算 gone: the camera on the party as in the fight, by request, as 出發's)
  await sleep(600);
  await teleportOut(run ? run.simT : townT, true);
  await fadeOut(true);
  stopFight();
  await enterTown();
  await sleep(250);  // (the camera on the party there before it shows)
  fadeOut(false);
  prep('arrive', teleportIn(FADE_MS * 0.6));
}
// (by request, 設定's Debug 回城鎮繼續, on the 全滅 screen or its replay) the party wiped back in town at the same map
// ahead, as it stood as the map began: its record taken back off 過往紀錄 and its save put back, its money and the
// cards on sale as it set off (backToDepart), no level gained, no leaf used; no teleport out, as the party is down
let wiped = null;  // { start, rec, save, ended (its record written and save gone) }: the map lost (gameOver), while it is still on screen (its replay too: run.start the same)
const canRevive = () => !!(run && wiped && wiped.start === run.start);
async function reviveTown() {
  store.set(HIST_KEY, (store.get(HIST_KEY) || []).filter(r => r.at !== wiped.rec.at));
  G = wiped.save; wiped = null;  // (gameOver let G go and threw its save away: both back)
  backToDepart();
  await backInTown();
}
// 使用天地樹之葉 (by request, issue 5), on the 全滅 screen with one left: back in town at the same map ahead, a leaf
// fewer, as the party set off — its money (the supply it took given back, picked again: 無 till then), its cards (none
// gained in a fight) and the cards on sale in town, 重抽's price too (G.depart); not its stat and skill points (as an
// MVP's or 對戰's, by request: the leader's as they are, none to take back, G.base); recruits in town as after a BOSS
// map (by request: a chance, not a sure thing, to put the party right), gone as it sets off; the map fought again
// from new dice (G.fight none: startFight); nothing written to 過往紀錄 (gameOver wrote none)
async function useLeaf() {
  if (!wiped || wiped.ended) return;
  G = wiped.save; wiped = null;
  G.leaves = leavesOf(G) - 1; G.leavesUsed = (G.leavesUsed || 0) + 1;
  backToDepart();
  await backInTown(() => {
    G.base = leaderBase();
    G.recruits = makeRecruits(); recCame = false; recGone = [];
  });
}
// (reviveTown's and useLeaf's) G's money and the cards on sale as the party set off (G.depart: the supply given back,
// none picked); a game from before G.depart, the money as the map began
function backToDepart() {
  const d = G.depart;
  G.zeny = d ? d.zeny : run.start.zeny;
  G.shop = d ? d.shop : G.shop ?? null;
  G.bag = {}; G.supply = null; G.depart = null; G.fight = null;
}
// (reviveTown's and useLeaf's) the party in town as saved when the map began, whatever it got in the fight gone (no
// teleport out, as the party is down); then(), once it is there
async function backInTown(then = null) {
  put();
  show('s-prep');
  $('prep').innerHTML = '';
  A.setView(0, 0); A.setFocus(null);
  await fadeOut(true);
  stopFight();
  bringParty();
  if (then) { then(); put(); }
  await enterTown();
  await sleep(250);
  fadeOut(false);
  prep('arrive', teleportIn(FADE_MS * 0.6));
}
// the party standing up and teleporting away from where it is (as its own Teleport: stage.depart), each a moment
// apart by chance (by request), at t on the clock the field is drawn at → a promise, once they are gone
// (quiet: no 瞬間移動!! over their heads, neither as they set off for a map nor as the map won takes them home: by request)
async function teleportOut(t, quiet = false) {
  for (const c of [...W.chars, ...W.rivals]) if (c.dead == null) {
    if (c.sitting) sim.sit(c, false);
    stage.depart(c, t + Math.random() * TP_SPREAD, quiet);  // (its homunculus fading with it: stage.js homunsWithMasters)
  }
  await sleep(TP_SPREAD + 450);
}
// the screen black at once (on), or not (fadeOut fades)
function fadeSet(on) {
  const el = $('fade');
  el.style.transition = 'none';
  el.classList.toggle('on', on);
  void el.offsetWidth;
  el.style.transition = '';
}
// the party teleporting in where it stands in town, after `after` ms, each a moment apart by chance (by request),
// then sitting (but for the leader, standing for its status: stand) → a promise, once they sit
const TP_SPREAD = 300;
// On a map (its clock, by request): the party teleports in (teleportIn: FADE_MS × 0.6, then up to TP_SPREAD apart,
// each landing 550 ms), all landed by LANDED_MS; nobody acts (自動: sim.js think waits for canAct) until ACT_MS,
// 500 ms after; the first wave comes in at ARRIVE_MS, 500 ms after that. The same each time (a reload, a replay).
const LANDED_MS = FADE_MS * 0.6 + TP_SPREAD + 550, ACT_MS = LANDED_MS + 500, ARRIVE_MS = ACT_MS + 500;
function teleportIn(after, stand = 0, now = townT) {
  const ts = W.chars.map(() => after + Math.random() * TP_SPREAD);
  W.chars.forEach((c, i) => stage.arrive(c, now + ts[i]));
  return sleep(Math.max(...ts) + 500).then(() => stand != null && seat(stand));
}
// The skill tree as the sandbox's (sandbox.js buildSkills; by request): a square per skill, its icon and level, a
// skill its job's tree wants others learned first for a column to the right of the deepest of them, on the row of
// the first where that is free, joined to each by a line (amber while that one is below the level asked); each
// skill needing none heads a branch, laid out whole below the branches before it; those that neither need nor are
// needed follow on their own → { at: {skill: [column, row]}, needs, cols, rows }
const SK = 32, SK_COL = 46, SK_ROW = 38, SK_ICON = [4, 28, 15];  // a square, a column's and a row's step; the icon's left, right and middle
// (requires: the skills each needs first, the job's tree's unless given: a homunculus's, homunWindow)
function treeLayout(c, list, requires = sim.jobFor(c).requires || {}) {
  const names = new Set(list.map(sk => sk.name));
  const needs = Object.fromEntries(list.map(sk => [sk.name, (requires[sk.name] || []).filter(([n]) => names.has(n))]));
  const linked = new Set();
  for (const [n, rs] of Object.entries(needs)) if (rs.length) { linked.add(n); rs.forEach(([r]) => linked.add(r)); }
  const depth = {}, col = n => depth[n] ??= Math.max(-1, ...needs[n].map(([r]) => col(r))) + 1;
  const roots = {}, root = n => roots[n] ??= needs[n].length ? root(needs[n][0][0]) : n;
  const order = list.map(sk => sk.name), branch = n => order.indexOf(root(n));
  const at = {}, taken = new Set();
  let rows = 0, cols = 0;
  for (const sk of list.filter(x => linked.has(x.name)).sort((a, b) => branch(a.name) - branch(b.name) || col(a.name) - col(b.name))) {
    const x = col(sk.name), first = needs[sk.name][0];
    let y = first ? at[first[0]][1] : rows;
    while (taken.has(y + ',' + x)) y++;
    taken.add(y + ',' + x);
    at[sk.name] = [x, y];
    rows = Math.max(rows, y + 1); cols = Math.max(cols, x + 1);
  }
  return { at, needs, cols, rows };
}
// A skill's details over the status and skills (edit: false, the other two's: only shown) (as the sandbox's openSkill): its icon and names, the client's description,
// the skills it needs first and the levels the leader has of them, and its levels, each with its SP and the client's
// line for that level. Its level is changed by ◀ ▶ or by picking a level, only within the points not yet spent
// (by request): no lower than it was before this 配點 (had), nor so low that a skill learned before then would be
// unlearned; no higher than the points left reach (with what it needs first, raised along: sim.learnSkill).
const LV_LINE = /^\[Lv\s*(\d+)\]\s*:\s*(.*)$/i;
// the skill's window down to just above the character window's tabs, up to under the 選項 gear (by request, issue 58):
// where the tabs start, from the screen's foot (--skfoot), and the room left (--skmax); again as the screen changes
function skillFoot() {
  const box = $('s-skill'), tabs = $('s-alloc').hidden ? null : $('alloc').querySelector('.charinfo > .tabs');
  if (box.hidden) return;
  const r = tabs?.getBoundingClientRect(), b = box.getBoundingClientRect();
  if (!r || !r.height) { box.style.removeProperty('--skfoot'); box.style.removeProperty('--skmax'); return; }
  const foot = Math.ceil(b.bottom - r.top + 6), top = parseFloat(getComputedStyle(box).paddingTop) || 0;
  box.style.setProperty('--skfoot', foot + 'px');
  box.style.setProperty('--skmax', Math.max(0, Math.floor(b.height - foot - top)) + 'px');
}
addEventListener('resize', skillFoot);
function skillInfo(c, name, had, changed, edit = true) {
  const zh = n => (db.skills[n] || {}).zh || (db.skills[n] || {}).en || n;
  const requires = sim.jobFor(c).requires || {};
  // the least it may go down to: what it had, and what the skills learned before need of it
  const floorOf = () => Math.max(had[name] || 0, ...Object.entries(requires).filter(([n]) => (had[n] || 0) > 0)
    .flatMap(([, rs]) => rs.filter(([r]) => r === name).map(([, l]) => l)));
  const draw = () => {
    const sk = sim.jobSkills(c).find(x => x.name === name), fit = sim.fitSkills(c), lv = c.levels[name] || 0, low = floorOf(), top = fit.top[name] ?? lv;
    const perLv = {}, about = [];
    for (const line of sk.desc || []) { const m = line.match(LV_LINE); if (m) perLv[+m[1]] = m[2]; else about.push(line); }
    const head = about.filter(l => /^(系列|類型|對象|屬性)\s*:/.test(l)), body = about.filter(l => !head.includes(l));
    while (body.length && !body[body.length - 1]) body.pop();
    const reqs = requires[name] || [];
    const reqRow = ([r, l]) => {
      const left = r in fit.hidden || !sim.jobSkills(c).some(x => x.name === r), have = left ? (fit.hidden[r] || 0) : c.levels[r] || 0, icon = (db.skills[r] || {}).icon;
      return `<li class="${!left && have < l ? 'bad' : ''}">${icon ? `<img src="../assets/${icon}" alt="">` : '<span></span>'}<span>${esc(zh(r))} Lv ${l}</span>` +
        `<span class="muted">${left ? '學這個技能時一併扣點' : `目前 Lv ${have}`}</span></li>`;
    };
    const quest = sim.questSkill(name), why = l => quest ? '任務技能，不用技能點' : !edit ? '照技能配點自動學' : l < low ? (l < (had[name] || 0) ? '之前配的點不能收回' : '已學的技能需要這個等級') :
      fit.lacking[name] ? '技能點數不夠學前置技能' : '技能點數不夠';
    const along = l => l > lv ? Object.entries(fit.plan(name, l).want).filter(([n]) => n !== name) : [];
    const ok = l => edit && !quest && l !== lv && l >= low && l <= top;
    const row = l => {
      const more = ok(l) ? along(l) : [], also = more.length ? `一併學 ${more.map(([n, ml]) => `${zh(n)} Lv ${ml}`).join('、')}` : '';
      return `<button data-lv="${l}" class="${l === lv ? 'on' : ''}"${l !== lv && !ok(l) ? ` disabled title="${why(l)}"` : also ? ` title="${esc(also)}"` : ''}>` +
        `<b>${l ? 'Lv ' + l : '未學'}</b><span class="sp">${l ? `SP ${sk.sp[l - 1] || 0}` : ''}</span><span class="txt">${l ? esc(perLv[l] || '') : ''}</span></button>`;
    };
    $('skill').innerHTML = win(esc(sk.zh || sk.en), `<div class="skhead">${sk.icon ? `<img src="../assets/${sk.icon}" alt="">` : ''}` +
      `<div><b>${esc(sk.zh || sk.en)}</b><div class="muted">${esc(sk.en)}　MAX Lv ${sk.max}</div></div>` +
      `<div class="sklv"><button class="arw l" data-k="-1"${ok(lv - 1) ? '' : ' disabled'} aria-label="−1"></button><b>Lv ${lv} / ${sk.max}</b>` +
      `<button class="arw r" data-k="1"${ok(lv + 1) ? '' : ' disabled'} aria-label="+1"></button></div></div>` +
      (head.length ? `<div class="skmeta">${head.map(l => `<span>${esc(l.replace(/\s*:\s*/, '：'))}</span>`).join('')}</div>` : '') +
      (body.length ? `<div class="skdesc">${body.map(l => l ? `<p>${esc(l.replace(/^內容\s*:\s*/, ''))}</p>` : '<br>').join('')}</div>` : '') +
      (quest ? `<p class="muted">任務技能：靠任務學會，不用技能點${sim.QUEST_JLV[name] && sim.jobFor(c).tier <= sim.QUEST_JLV[name][1] ? `；Job Lv ${sim.QUEST_JLV[name][0]} 起自動學會` : ''}${sim.ELEM_CHANGES.includes(name) ? '；四種元素轉換轉職時隨機學會一種，之後不能換' : ''}。</p>` : '') +
      (reqs.length && !quest ? `<h4>前置技能</h4><ul class="skreqs">${reqs.map(reqRow).join('')}</ul>` : '') +
      `<h4>各級數值</h4><div class="sklvs">${Array.from({ length: sk.max + 1 }, (_, l) => row(l)).join('')}</div>`,
      (edit ? `<span class="grow" style="padding-left:4px">Skill Point : <b style="color:var(--accent)">${fit.left}</b></span>` : '<span class="grow"></span>') + rb('關閉', 'id="k-x"'), 'dlg skwin', true);
    const set = l => { if (!ok(l)) return; sim.learnSkill(c, name, l); changed(); draw(); };
    for (const b of $('skill').querySelectorAll('.sklvs button')) b.onclick = () => set(+b.dataset.lv);
    for (const b of $('skill').querySelectorAll('.sklv .arw')) b.onclick = () => set(lv + +b.dataset.k);
    $('skill').querySelector('.tb .x').onclick = $('k-x').onclick = close;
  };
  const close = () => { $('s-skill').hidden = true; };
  $('s-skill').onclick = e => { if (e.target === $('s-skill')) close(); };
  draw();
  $('s-skill').hidden = false;
  skillFoot();
}
// the leader's stats and skill levels as they are: the least allocate takes them back to
const leaderBase = () => ({ stats: { ...W.chars[0].stats }, levels: { ...W.chars[0].levels } });
// a click on the field: a character, at the map ahead, opens its status and skills
// a click on the field at the map ahead: a character opens its status and skills (the tab's window closed: by
// request), anything else closes them
// (a character tapped at the map ahead, or in the fight too, by request: its status and skills, the camera on it)
function clickField(m) {
  // (the replay too, by request: its bar up, the result's window hidden under it)
  const fighting = run && ((!run.over && !$('hud').hidden) || (run.replay && !$('replaybar').hidden));
  const onResult = !fighting && res && !$('s-result').hidden;  // (the result layer, issue 50: only the party shown)
  if (!fighting && !onResult && ($('s-prep').hidden || !prepChanged)) return;
  if (!fighting && !onResult && recruitClick(m)) return;
  const i = W.chars.findIndex(c => c.w === m);
  // (by request) in the fight, one tapped — on the field or its portrait — is picked (selOpen: the camera on it, the
  // row 資訊 紀錄 特效 鏡頭); a window or card open (資訊's): a tap closes it, back to that row — or picks another; the
  // one picked tapped again from its row, or the ground, lets it go
  if (fighting) {
    let u = unitOfW(m);
    if (u && !u.isPc && (u.dead != null || sim.isTrap(u))) u = null;
    const open = winOpen();
    if (open) { allocClose?.(); mobClose(false); }
    if (!u || foot.sel && footKin(foot.sel.u, u)) { if (!open) selClose(); return; }
    clickGuard = performance.now() + 400;
    return selOpen(u);
  }
  // (對戰, issue 24: one of the rival team tapped, its status window as a member's, only shown)
  const r = i < 0 && fighting ? (W.rivals || []).find(c => c.w === m) : null;
  if (r) {
    if (allocOn === r && !$('s-alloc').hidden) return allocClose?.();
    clickGuard = performance.now() + 400;
    return teamOpen(r);
  }
  // (an alchemist's homunculus tapped, by request: its own status and skills)
  const owner = i < 0 && !onResult ? [...W.chars, ...fighting ? W.rivals || [] : []].find(c => c.homun?.unit?.w === m) : null;
  if (owner) {
    if (allocOn === owner.homun && !$('s-alloc').hidden) return allocClose?.();
    clickGuard = performance.now() + 400;
    setTab?.(null);
    return homunWindow(owner);
  }
  if (i < 0) return allocClose?.();
  if (allocOn === W.chars[i] && !$('s-alloc').hidden) return allocClose?.();  // (the one shown tapped again: closed, by request)
  clickGuard = performance.now() + 400;  // (the tap's own click, after it, falls on the window it opened: dropped)
  // (from 商店, by request, issue 5: at 卡片, and 商店 open again as it closes: shopReturn, prep's prepChanged)
  if (!onResult && prepTab === 'shop' && !$('s-prep').hidden) { shopReturn ??= { tab: allocTab }; allocTab = 'card'; }
  setTab?.(null);
  allocPan(W.chars[i], () => allocate(i));
}
// An alchemist's homunculus in town (by request): now and then it walks to a cell about its master (within
// WANDER.near), stands there a while (WANDER.wait ms) and goes on; the town's world has no fight stepping it (loop),
// so its mover is advanced here
const WANDER = { near: 2, wait: [2500, 7000] };
function homunsWander(dt) {
  for (const c of W.chars) {
    const m = c.homun?.unit;
    if (!m || m.dead != null || !m.w.pos || !c.w?.pos) continue;
    m.w.advance(dt);
    m.animT = (m.animT || 0) + dt;  // (standing, its idle frames: the town has no sim.step to run its clock)
    if (m.w.moving) continue;
    if (m.wanderAt == null) { m.wanderAt = townT + WANDER.wait[0] + Math.random() * (WANDER.wait[1] - WANDER.wait[0]); continue; }
    if (townT < m.wanderAt) continue;
    m.wanderAt = null;
    const busy = W.field.taken(m.w), [cx, cy] = c.w.cell, cells = [];
    for (let dy = -WANDER.near; dy <= WANDER.near; dy++) for (let dx = -WANDER.near; dx <= WANDER.near; dx++) {
      const x = cx + dx, y = cy + dy;
      if ((dx || dy) && W.field.open(x, y) && !busy.has(x + ',' + y) && (x !== m.w.cell[0] || y !== m.w.cell[1])) cells.push([x, y]);
    }
    if (cells.length) m.w.walkTo(...anyOf(cells));
  }
}
// character c's homunculus's status and skills (by request: it tapped, in town or in the fight), as the client's
// homunculus window: its stats on the left and what they make beside them, its HP, SP and intimacy; 技能 its four,
// laid out as a job's tree (treeLayout), learned by itself (sim.homunLevels: a point every third level), a tap
// showing one's details (homunSkillInfo). Only shown.
const HOM_TABS = [['stat', '狀態'], ['skill', '技能']];
let homTab = 'stat';
function homunWindow(c) {
  const fighting = !!run, k = c.homun, h = (db.homuns || []).find(x => x.id === k.id);
  if (!h) return;
  const close = allocClose = () => {
    if ($('s-alloc').hidden) return;
    $('s-alloc').hidden = true; $('s-skill').hidden = true; A.setFocus(null); allocClose = allocOn = null;
    if (fighting) A.setView(0, 0); else frame();
  };
  const draw = () => {
    const m = k.unit, levels = m?.homunLevels || sim.homunLevels(c), lv = sim.homunLv(c);
    const st = m?.st || B.homunStatus(h, lv, c.pc.walkSpeed, { evolved: k.evolved, levels, intimacy: k.intimacy });
    const hp = m ? m.hp : k.state === 'dead' ? 0 : Math.min(k.hp ?? st.maxHp, st.maxHp), sp = m ? m.sp : Math.min(k.sp ?? st.maxSp, st.maxSp);
    const bond = k.intimacy ?? 21;  // (made at 21: game.js HOMUN_BOND, kept from the first map won)
    const right = [['Atk', `${st.atkMin} ~ ${st.atkMax}`, 'Def', `${st.def} + ${st.def2}`], ['Matk', st.matkMin, 'Mdef', `${st.mdef} + ${st.mdef2}`],
      ['Hit', st.hit, 'Flee', st.flee], ['Crit', st.cri / 10 | 0, 'Aspd', Math.round(200 - st.amotion / 10)],
      ['HP', `${hp} / ${st.maxHp}`, 'SP', `${sp} / ${st.maxSp}`], ['親密度', `${bond} / 1000`, '', '']];
    const stats = `<div class="statwin auto">${B.STATS.map((s, i) => { const r = right[i];
      return `<span class="k">${s[0].toUpperCase() + s.slice(1)}</span><span class="v">${st.stats[s]}</span>` +
        `<span class="k${i === 5 ? ' wide' : ''}">${r[0]}</span><span>${r[1]}</span>${i === 5 ? '' : `<span class="k">${r[2]}</span><span>${r[3]}</span>`}`;
    }).join('')}</div>` +
      `<div class="muted" style="padding:4px 2px 0">${RACE_ZH[h.race] || h.race}・${ELEMENT_ZH[h.element] || h.element}屬性・${SIZE_ZH[h.size] || h.size}` +
      `・${{ out: '出場中', rest: '休息中', dead: '倒下' }[k.state] || ''}${k.evolved ? '・已進化' : `・親密度 911 進化`}</div>`;
    const list = h.skills.map(([name, max]) => ({ ...db.skills[name], name, max }));
    const requires = Object.fromEntries(h.skills.map(([name, , req]) => [name, Object.entries(req)]));
    const { at, needs, cols, rows } = treeLayout(c, list, requires);
    const square = sk => { const l = levels[sk.name] || 0, pos = at[sk.name];
      return `<button class="skt${l ? '' : ' unlearned'}" data-hsk="${sk.name}" title="${esc((sk.zh || sk.en) + ` Lv ${l}/${sk.max}`)}"` +
        (pos ? ` style="left:${pos[0] * SK_COL}px;top:${pos[1] * SK_ROW}px"` : '') + `>${sk.icon ? `<img src="../assets/${sk.icon}" alt="">` : ''}<b>${l || ''}</b></button>`; };
    const lines = Object.entries(at).flatMap(([n, [x, y]]) => needs[n].map(([r, l]) => {
      const [px, py] = at[r], x1 = px * SK_COL + SK_ICON[1], y1 = py * SK_ROW + SK_ICON[2], x2 = x * SK_COL + SK_ICON[0], y2 = y * SK_ROW + SK_ICON[2], xm = (x1 + x2) / 2;
      return `<path${(levels[r] || 0) < l ? ' class="bad"' : ''} d="M${x1} ${y1}H${xm}V${y2}H${x2}"/>`;
    }));
    const skills = (rows ? `<div class="sktree" style="width:${cols * SK_COL - (SK_COL - SK)}px;height:${rows * SK_ROW - (SK_ROW - SK)}px">` +
      `<svg width="1" height="1">${lines.join('')}</svg>${list.filter(sk => at[sk.name]).map(square).join('')}</div>` : '') +
      `<div class="skloose">${list.filter(sk => !at[sk.name]).map(square).join('')}</div>`;
    const info = homTab === 'skill' ? `<span class="muted">每 3 級 1 點，自動學（Lv ${lv}：${Math.trunc(lv / 3)} 點）</span>` : '';
    $('alloc').innerHTML = `<div class="charinfo">` +
      win(`${esc(c.name || jobLabel(c.look.job))}的${esc(h.label)}　Lv. ${lv}`, homTab === 'stat' ? stats : skills,
        info ? `<span style="margin-right:auto;padding-left:4px">${info}</span>` : null, `dlg tab-${homTab}`, true) +
      `<nav class="tabs">${HOM_TABS.map(([t, label]) => rb(label, `data-htab="${t}"`, t === homTab)).join('')}</nav></div>`;
    for (const b of $('alloc').querySelectorAll('[data-htab]')) b.onclick = () => { if (b.dataset.htab === homTab) return close(); homTab = b.dataset.htab; draw(); frame(); };
    for (const b of $('alloc').querySelectorAll('[data-hsk]')) b.onclick = () => homunSkillInfo(h, b.dataset.hsk, levels, !!k.evolved);
    if ($('alloc').querySelector('.tb .x')) $('alloc').querySelector('.tb .x').onclick = close;
  };
  draw();
  $('s-alloc').hidden = false;
  allocOn = k;
  if (k.unit) A.setFocus([k.unit.w], { cellPx: FOCUS_CELL });
  frame();
}
// one of homunculus h's skills, its details (as skillInfo's, only shown): its icon and names, the client's words, what
// it needs first (its other skills', or evolving) and its levels' lines; levels, what it has learned
// (the homunculi's words have a space before the level and no colon after it: ' [Lv 1] 速度增加 : 10%')
const HOM_LV_LINE = /^\s*\[Lv\s*(\d+)\]\s*:?\s*(.*)$/i;
function homunSkillInfo(h, name, levels, evolved) {
  const sk = db.skills[name] || { en: name, desc: [] }, [, max, req, evo] = h.skills.find(x => x[0] === name), lv = levels[name] || 0;
  const zh = n => (db.skills[n] || {}).zh || (db.skills[n] || {}).en || n;
  const perLv = {}, about = [];
  for (const line of sk.desc || []) { const m = line.match(HOM_LV_LINE); if (m) perLv[+m[1]] = m[2]; else about.push(line); }
  const head = about.filter(l => /^(系列|類型|對象|屬性)\s*:/.test(l)), body = about.filter(l => !head.includes(l));
  while (body.length && !body[body.length - 1]) body.pop();
  const reqs = Object.entries(req).map(([r, l]) => { const icon = (db.skills[r] || {}).icon, have = levels[r] || 0;
    return `<li class="${have < l ? 'bad' : ''}">${icon ? `<img src="../assets/${icon}" alt="">` : '<span></span>'}<span>${esc(zh(r))} Lv ${l}</span><span class="muted">目前 Lv ${have}</span></li>`; });
  if (evo) reqs.push(`<li class="${evolved ? '' : 'bad'}"><span></span><span>生命體進化後</span><span class="muted">${evolved ? '已進化' : '還沒進化'}</span></li>`);
  const close = () => { $('s-skill').hidden = true; };
  $('skill').innerHTML = win(esc(sk.zh || sk.en), `<div class="skhead">${sk.icon ? `<img src="../assets/${sk.icon}" alt="">` : ''}` +
    `<div><b>${esc(sk.zh || sk.en)}</b><div class="muted">${esc(sk.en || name)}　MAX Lv ${max}</div></div>` +
    `<div class="sklv"><b>Lv ${lv} / ${max}</b></div></div>` +
    (head.length ? `<div class="skmeta">${head.map(l => `<span>${esc(l.replace(/\s*:\s*/, '：'))}</span>`).join('')}</div>` : '') +
    (body.length ? `<div class="skdesc">${body.map(l => l ? `<p>${esc(l.replace(/^內容\s*:\s*/, ''))}</p>` : '<br>').join('')}</div>` : '') +
    (reqs.length ? `<h4>前置條件</h4><ul class="skreqs">${reqs.join('')}</ul>` : '') +
    `<h4>各級數值</h4><div class="sklvs">${Array.from({ length: max }, (_, i) => i + 1).map(l =>
      `<button class="${l === lv ? 'on' : ''}" disabled><b>Lv ${l}</b><span class="sp">SP ${(sk.sp || [])[l - 1] || 0}</span><span class="txt">${esc(perLv[l] || '')}</span></button>`).join('')}</div>`,
    '<span class="grow" style="padding-left:4px"><span class="muted">生命體自己學，不用技能點</span></span>' + rb('關閉', 'id="k-x"'), 'dlg skwin', true);
  $('skill').querySelector('.tb .x').onclick = $('k-x').onclick = close;
  $('s-skill').onclick = e => { if (e.target === $('s-skill')) close(); };
  $('s-skill').hidden = false;
  skillFoot();
}
let allocClose = null;
// (狀態 the status window with 裝備 under it: issue 44, by request one tab)
const ALLOC_TABS = [['stat', '狀態'], ['skill', '技能'], ['card', '卡片'], ['act', '行動']];
let gearOpen = null;  // (裝備's slot whose carousel is shown: none each time the window or the tab is opened, by request)
let allocTab = 'stat', allocOn = null;  // (allocOn: the character shown)
// 行動: the rules character c follows on 自動 (sim.js: its preset's, 基本 or its job line's), as the sandbox's list
// reads them, only shown for now (by request), those for skills not learned left out; in the fight the rule it is
// on is marked (hud)
const RULE_ACT = { attack: '普攻', move: '移動', sit: '坐下（坐到 SP 滿）', wait: '等待', dropEle: '解除武器屬性', pickup: '撿東西', layTraps: '佈陷阱', laySummons: '佈植物、海洋球', potion: '喝藥水', spPotion: '喝藍色藥水', speedPotion: '喝攻速藥水' };
const RULE_ICON = { potion: 501, spPotion: 505, speedPotion: 645 };
const RULE_WHO = { target: '對象', self: '自己' };
function rulesHtml(c) {
  const actName = d => Array.isArray(d) ? '箭類（挑傷害最高的）' : RULE_ACT[d] || db.skills[d]?.zh || d;
  const actIcon = d => { if (RULE_ICON[d]) return itemIcon(RULE_ICON[d]); const sk = db.skills[Array.isArray(d) ? d[0] : d]; return sk && sk.icon ? `<img src="../assets/${sk.icon}" alt="">` : ''; };
  const sel = it => { const d = sim.SELECT[it.k]; return !d ? it.k : typeof d.zh === 'function' ? d.zh(it.v || d.v) : d.zh; };
  const clause = x => {
    const n = x.n ?? 'any', who = x.who === 'foe' ? '怪物' : '隊友';
    const head = RULE_WHO[x.who] || (n === 'none' ? '沒有' + who : n === 'any' ? '有' + who : `至少 ${n} ${x.who === 'foe' ? '隻怪物' : '個隊友'}`);
    const is = x.is.map(sim.condText).join('、');
    return head + (is ? '：' + is : '');
  };
  return `<ol class="rules">${sim.rulesOf(c).map((r, i) => {
    if (!sim.ruleOn(c, { ...r, off: false })) return '';
    const tg = r.target && (r.target || []).length ? `<div class="rp"><span class="lab">對象</span>${r.target.map(sel).join(' → ')}</div>` : '';
    const ifs = (r.if || []).length ? `<div class="rp"><span class="lab">如果</span>${r.if.map(clause).map(esc).join('；')}</div>` : '';
    return `<li data-i="${i}" class="${r.off ? 'off' : ''}${c.rule === i ? ' on' : ''}"><div class="rdo">${actIcon(r.do)}${esc(actName(r.do))}</div>${tg}${ifs}</li>`;
  }).join('')}</ol>`;
}
// at the map ahead the party sits (by request), but for the one whose status is open (standing: i)
function seat(i = -1) {
  W.chars.forEach((c, k) => { if (c.dead == null && !!c.sitting !== (k !== i)) sim.sit(c, k !== i); });
}
// A character's window dragged sideways: the one beside it (by request) — in town as they stand on the screen, in the
// fight as the portraits are; and panned the same way to one tapped on the field with a window open (by request:
// allocPan). allocRow: whose window is open (c) and row() → { at, who: [each one's character], open: [peek => its window
// opened; peek: only its HTML given, nothing changed] } (allocate; o.row for those not of the party: the recruits, a
// rival team). The one beside comes in next to it as it is dragged, both in sight (by request): made once, as the drag
// first goes its way, a picture of what opens (.beside: no ids, takes no taps), then both only moved. The tabs stay. Not
// from what has a sideways drag of its own (the hand of cards, the gear's carousel); a skill tree wider than its window
// is scrolled by it first (touch-action pan-y: not by the browser), the window going once at its end.
let allocRow = null;
const partyRow = c => {
  if (run || res) return teamRow(c);
  const who = heroesOnScreen().sort((a, b) => a.x - b.x).map(h => h.c);
  return { at: who.indexOf(c), who, open: who.map(x => peek => allocate(W.chars.indexOf(x), null, peek)) };
};
// c's window by open(), panned to from the one open where c is of its row; else opened as ever
let allocPan = (c, open) => open();
{
  const box = $('alloc'), SWIPE = { ms: 240, by: 80, gap: 16 };  // (px far enough to go, let go there; px between two)
  let d = null, busy = 0, near = {};  // (near: the pictures of those beside, by side: 1 the right, -1 the left)
  const mine = () => !$('s-alloc').hidden && allocRow && allocRow.c === allocOn;
  const rowNow = () => mine() && allocRow.row?.() || null;
  const beside = (r, k) => r && r.at >= 0 && r.open[r.at + k] || null;
  const zoom = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--z')) || 1;
  const real = () => box.querySelector('.charinfo:not(.beside)');
  // (卡片: only its card's description goes; the hand is folded up as the drag begins and dealt once let go, the next
  // one's or its own again, where hands are: by request)
  const parts = el => el ? [...el.querySelectorAll(':scope > .win, :scope > .cardfloat > .cinfo')] : [];
  const handAway = () => {
    const fan = real()?.querySelector('.cardfloat > .fan');
    if (!fan || fan.style.visibility) return;
    cardsLeave(box, true, null, true);  // (a copy of it folding)
    fan.style.visibility = 'hidden';
  };
  const handBack = () => {
    const fan = real()?.querySelector('.cardfloat > .fan');
    if (!fan?.style.visibility) return;
    fan.style.visibility = '';
    tabHand?.deal();
  };
  const step = () => (real()?.getBoundingClientRect().width || innerWidth) + SWIPE.gap;
  // (x px over; on a screen wider than the two, fading out toward a place beside)
  const look = (x, w, z = zoom()) => ({ transform: `translateX(${(x / z).toFixed(1)}px)`, opacity: innerWidth > w * 1.4 ? String(Math.max(0, 1 - Math.abs(x) / w)) : '1' });
  const put = (el, x, w, z) => { const s = look(x, w, z); for (const p of parts(el)) Object.assign(p.style, x ? s : { transform: '', opacity: '' }); };
  const slide = (el, from, to, w) => { put(el, to, w); return parts(el).map(p => p.animate([look(from, w), look(to, w)], { duration: SWIPE.ms, easing: 'cubic-bezier(.2,.7,.3,1)' }).finished.catch(() => {})); };
  const clear = () => { near = {}; for (const el of box.querySelectorAll('.beside')) el.remove(); };
  const scrolls = el => [...el.querySelectorAll('.wb')].map(x => [x.scrollLeft, x.scrollTop]);
  // el over the window, its foot on its foot
  const layer = (el, at) => {
    const r = real().getBoundingClientRect();
    el.classList.add('beside');
    for (const x of el.querySelectorAll('[id]')) x.removeAttribute('id');
    Object.assign(el.style, { left: r.left + 'px', width: r.width + 'px', bottom: innerHeight - r.bottom + 'px' });
    box.append(el);
    el.querySelectorAll('.wb').forEach((x, i) => { if (at[i]) [x.scrollLeft, x.scrollTop] = at[i]; });
  };
  const peek = (r, k) => {
    const open = beside(r, k);
    if (!open || near[k]) return;
    const t = document.createElement('template');
    t.innerHTML = open(true);
    const el = near[k] = t.content.firstElementChild;
    layer(el, scrolls(real()).map(([, y]) => [0, y]));  // (as high up as what opens: draw keeps it)
    if (allocTab === 'card') cardPeek(el, r.who[r.at + k]);
  };
  // the one beside on side k opened, the windows going on from where the drag left them (from)
  const go = async (k, open, from = 0) => {
    const id = ++busy, w = step(), old = real(), at = scrolls(old);
    clear();
    handAway();
    open();  // (its hand dealt where it is to be as the window comes in)
    layer(old, at);
    await Promise.all([...slide(old, from, -k * w, w), ...slide(real(), from + k * w, 0, w)]);
    if (id !== busy) return;
    busy = 0; clear();
  };
  allocPan = (c, open) => {
    const r = rowNow(), to = r && r.at >= 0 ? r.who.indexOf(c) : -1;
    if (to < 0 || to === r.at) return open();
    d = null;
    go(Math.sign(to - r.at), open);
  };
  box.addEventListener('dragstart', e => e.preventDefault());  // (an icon under the mouse: not picked up)
  box.addEventListener('pointerdown', e => {
    if (busy || e.button || !e.isPrimary || e.target.closest('.fan, .gcrow, .tabs, input')) return;
    d = { x: e.clientX, y: e.clientY, id: e.pointerId, wb: e.target.closest('.wb'), v: speed(), axis: false, dx: 0 };
  });
  box.addEventListener('pointermove', e => {
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.axis) {
      if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) { d = null; return; }
      if (Math.abs(dx) <= 8) return;
      const { wb } = d;
      d.wide = wb ? Math.max(0, wb.scrollWidth - wb.clientWidth) : 0;
      d.row = rowNow();
      if (!d.wide && !(d.row?.open.length > 1)) { d = null; return; }
      Object.assign(d, { axis: true, x: e.clientX, left: d.wide ? wb.scrollLeft : 0, z: zoom(), w: step() });
      box.setPointerCapture(e.pointerId);
      handAway();
      return;
    }
    // (what is wider than its window scrolled first, only what is left of the drag moving the window)
    const left = Math.max(0, Math.min(d.wide, d.left - dx / d.z)), rest = dx - (d.left - left) * d.z;
    if (d.wide) d.wb.scrollLeft = left;
    d.panned = Math.abs(d.left - left) > 1;
    d.v.add(e.clientX);
    const k = rest < 0 ? 1 : -1;
    d.dx = beside(d.row, k) ? rest : rest / 4;
    if (Math.abs(rest) >= 1 && mine()) peek(d.row, k);
    put(real(), d.dx, d.w, d.z);
    for (const s in near) put(near[s], d.dx + s * d.w, d.w, d.z);
  });
  const drop = async e => {
    if (!d || e.pointerId !== d.id) return;
    const { axis, panned, dx, v, w, row } = d;
    d = null;
    if (!axis) return;
    clickGuard = performance.now() + 300;  // (what it was let go over is not tapped)
    if (Math.abs(dx) < 1 || !mine()) { put(real(), 0, w); handBack(); return clear(); }
    const k = dx < 0 ? 1 : -1, open = beside(row, k), s = v.get();
    if (e.type === 'pointerup' && open && (Math.abs(dx) > SWIPE.by && s * k <= 0.1 || Math.abs(s) > 0.35 && s * k < 0 && (!panned || Math.abs(dx) > SWIPE.by / 2))) return go(k, open, dx);
    const id = ++busy;
    handBack();
    await Promise.all([...slide(real(), dx, 0, w), ...Object.entries(near).flatMap(([s, el]) => slide(el, dx + s * w, s * w, w))]);
    if (id !== busy) return;
    busy = 0; clear();
  };
  box.addEventListener('pointerup', drop);
  box.addEventListener('pointercancel', drop);
}
const FOCUS_CELL = 44;  // (CSS px a cell, the character tapped: about 115 px tall)
let clickGuard = 0;
document.addEventListener('click', e => { if (performance.now() < clickGuard) { e.stopPropagation(); e.preventDefault(); } }, true);
// Character i's status window and skill tree, side by side (as the client's), over the map ahead. The leader's
// stat and skill points are spent here (what was spent before this map stays: G.base); the other two's only shown
// (they grow by their builds). In the fight only shown, the leader's too (what it fights with is as the map began).
// (o: one not of the party shown instead, as 招募's recruits are: { char, w its mover, pick() for 確定選擇, closed(), row() those beside it:
// allocRow; peek: only the HTML of its window as it would open given back, nothing else changed)
function allocate(i, o = null, peek = false) {
  const fighting = !!run || !!res, c = o ? o.char : W.chars[i], star = !o && i === 0, lead = star && !fighting && !G?.view, base = lead ? G.base || leaderBase() : { stats: c.stats, levels: c.levels };
  const floor = base.stats, had = base.levels;
  // (closed: the camera back on the whole party)
  const close = () => {
    if ($('s-alloc').hidden) return;
    // (the hand folding up and going, by request; its description gone at once, issue 50; under 商店's window as that
    // comes back, by request, issue 5: shopReturn)
    if (allocTab === 'card') cardsLeave($('alloc'), true, shopReturn && $('p-cards') ? { before: $('p-cards') } : null, true);
    $('s-alloc').hidden = true; $('s-skill').hidden = true; A.setFocus(null); allocClose = allocOn = null;
    stage.stance(null);
    if (fighting) return A.setView(0, 0);
    if (o) { frame(); return o.closed?.(); }
    frame(); seat(); prepChanged?.();
  };
  const gearEdit = !fighting && !o && !G?.view;  // (what it holds picked at the map ahead, by a member of the party; not a record's: viewRecord)
  // (the camera on it in what the windows leave free, always as big: by request; a 對戰 rival not on the field yet: the
  // party, as close as with 對戰 open, tabFocus; its 卡片 at the map ahead: on the whole party, whom a card goes to — by request, issue 77 —
  // no further off: by request)
  const focus = () => {
    const one = !(allocTab === 'card' && gearEdit) && (!o || o.w);
    A.setFocus(one ? [o ? o.w : c.w] : W.chars.filter(x => x.w && !x.offstage).map(x => x.w), { cellPx: FOCUS_CELL });
  };
  const draw = () => {
    if (gearEdit && autoGear(c)) LOOK.loadLook(c.look, () => {});  // (a skill or a stat point changes what it may have)
    sim.calc(c);
    const fit = sim.fitSkills(c), jj = sim.jobFor(c), left = B.pointsTotal(db, jj, c.blv) - B.pointsSpent(c.stats), pc = c.pc;
    // (as the client's status window: the stats on the left, what they make in two columns beside them)
    const right = [['Atk', `${pc.batk} + ${pc.watk}`, 'Def', `${pc.def} + ${pc.def2}`], ['Matk', pc.matk, 'Mdef', `${pc.mdef} + ${pc.mdef2}`],
      ['Hit', pc.hit, 'Flee', `${pc.flee} + ${pc.flee2 / 10 | 0}`], ['Crit', pc.cri / 10 | 0, 'Aspd', pc.aspd], ['HP', pc.maxHp, 'SP', pc.maxSp],
      lead ? ['Status Point', `<b style="color:var(--accent)">${left}</b>`, '', ''] : ['配點', esc(buildLabel(c.build) || '自訂'), '', '']];
    const stats = `<div class="statwin${lead ? '' : ' auto'}">${B.STATS.map((s, k) => {
      const v = c.stats[s], cost = B.statCost(v), r = right[k];
      return `<span class="k">${s[0].toUpperCase() + s.slice(1)}</span><span class="v">${v}</span>` +
        (lead ? `<button class="arw sl" data-stat="${s}" data-k="-1"${v > floor[s] ? '' : ' disabled'} aria-label="${s} −1"></button>` +
          `<button class="arw sr" data-stat="${s}" data-k="1"${cost <= left && v < jj.maxStat ? '' : ' disabled'} aria-label="${s} +1"></button><span class="c">${cost}</span>` : '') +
        `<span class="k${k === 5 ? ' wide' : ''}">${r[0]}</span><span>${r[1]}</span>${k === 5 ? '' : `<span class="k">${r[2]}</span><span>${r[3]}</span>`}`;
    }).join('')}</div>`;
    // (the tree: tapping a skill opens its details, where the leader's level is changed; the quest skills in it too,
    // see-through until their job level comes, as any not learned: by request)
    const list = sim.jobSkills(c), { at, needs, cols, rows } = treeLayout(c, list);
    const zh = n => (db.skills[n] || {}).zh || n;
    const square = sk => { const lv = c.levels[sk.name] || 0, pos = at[sk.name], lack = fit.lacking[sk.name];
      return `<button class="skt${lv ? '' : ' unlearned'}${lv > (had[sk.name] || 0) ? ' new' : ''}" data-sk="${sk.name}"` +
        ` title="${esc((sk.zh || sk.en) + ` Lv ${lv}/${sk.max}` + (lack ? `（要先學：${lack.map(([r, l]) => `${zh(r)} Lv ${l}`).join('、')}）` : '') +
          (!lv && sim.QUEST_JLV[sk.name] ? `（任務技能：Job Lv ${sim.QUEST_JLV[sk.name][0]} 學會）` : ''))}"` +
        (pos ? ` style="left:${pos[0] * SK_COL}px;top:${pos[1] * SK_ROW}px"` : '') + `>${sk.icon ? `<img src="../assets/${sk.icon}" alt="">` : ''}<b>${lv || ''}</b></button>`; };
    const lines = Object.entries(at).flatMap(([n, [x, y]]) => needs[n].map(([r, l]) => {
      const [px, py] = at[r], x1 = px * SK_COL + SK_ICON[1], y1 = py * SK_ROW + SK_ICON[2], x2 = x * SK_COL + SK_ICON[0], y2 = y * SK_ROW + SK_ICON[2], xm = (x1 + x2) / 2;
      return `<path${(c.levels[r] || 0) < l ? ' class="bad"' : ''} d="M${x1} ${y1}H${xm}V${y2}H${x2}"/>`;
    }));
    const skills = !list.length ? '<div class="muted">這個職業還沒有技能</div>' :
      (rows ? `<div class="sktree" style="width:${cols * SK_COL - (SK_COL - SK)}px;height:${rows * SK_ROW - (SK_ROW - SK)}px">` +
        `<svg width="1" height="1">${lines.join('')}</svg>${list.filter(sk => at[sk.name]).map(square).join('')}</div>` : '') +
      `<div class="skloose">${list.filter(sk => !at[sk.name]).map(square).join('')}</div>`;
    const skillPlan = (skillBuildsFor(c.look.job).find(b => b.id === c.skillBuild) || {}).label || '自訂';
    // (by request: one window, 狀態, 技能 or 行動, picked by the tabs under it, at the map ahead and in the fight alike)
    // (by request: the leader's 行動 offers its line's presets, when it has more than one: sim.JOB_VARIANTS, picked at
    // the map ahead only, as its stats and skills)
    const variants = star && sim.jobVariants(c), onVar = variants && (variants.some(([k]) => k === c.tactic) ? c.tactic : 'job');
    const tacs = variants ? `<div class="tacs"><span class="lab">策略</span>${variants.map(([k, label]) =>
      rb(esc(label), `data-tac="${k}"${lead ? '' : ' disabled'}`, k === onVar)).join('')}</div>` : '';
    if (!gearEdit) gearOpen = null;
    // (a hand's slot open: it stands in its battle stance, which shows what it holds, by request)
    if (!peek) stage.stance(allocTab === 'stat' && (gearOpen === 'right' || gearOpen === 'left') ? c : null);
    // (鍛造, a blacksmith's at the map ahead: game/FORGE.md, right of 行動)
    const tabs = gearEdit && FG.smithJob(c) ? [...ALLOC_TABS, ['forge', '鍛造']] : ALLOC_TABS;
    if (!tabs.some(([k]) => k === allocTab)) allocTab = 'stat';
    const body = { stat: stats, skill: skills, card: allocTab === 'card' ? cardTabHtml(c, gearEdit) : '', act: tacs + rulesHtml(c), forge: allocTab === 'forge' ? forgeHtml(c) : '' }[allocTab];
    const info = allocTab === 'skill' ? (lead ? `Skill Point : <b style="color:var(--accent)">${fit.left}</b>` : `<span class="muted">技能：${esc(skillPlan)}（自動）</span>`)
      : allocTab === 'act' ? `<span class="muted">照順序，第一條符合的就做</span>`
      : '';  // (鍛造: no words at its foot, 打造 only: by request)
    // (狀態: the status window, 裝備's window under it, issue 44 by request: two windows, not one; the foot, a
    // recruit's 確定選擇, on the lower)
    const gear = allocTab === 'stat', foot = info || o?.pick || allocTab === 'forge' ? `<span style="margin-right:auto;padding-left:4px">${info}</span>${o?.pick ? rb('確定選擇', 'id="a-pick"') : ''}` +
      (allocTab === 'forge' ? rb('打造', `id="f-go"${forgeNow(c).ok && !forging ? '' : ' disabled'}`) : '') : null;
    const html = `<div class="charinfo">` + (allocTab === 'card' ? body :  // (卡片: no window, by request)
      win(`${star ? '★' : ''}${esc(c.name || jobLabel(c.look.job))}　Base Lv. ${c.blv}　Job Lv. ${c.jlv}`, body, gear ? null : foot, `dlg tab-${allocTab}`, true)) +  // (no 關閉: by request, the × does)
      (gear ? win('裝備', gearHtml(c, gearOpen, gearEdit), foot, 'dlg gearwin') : '') +
      `<nav class="tabs">${tabs.map(([k, label]) => rb(label, `data-atab="${k}"`, k === allocTab)).join('')}</nav></div>`;
    if (peek) return html;
    const scrolled = [...$('alloc').querySelectorAll('.wb')].map(x => x.scrollTop);  // (a pick drawn anew: where each was scrolled kept)
    $('alloc').innerHTML = html;
    $('alloc').querySelectorAll('.wb').forEach((x, k) => { x.scrollTop = scrolled[k] || 0; });
    // (the tab on tapped again: the window closed, by request, as the map ahead's tabs)
    for (const b of $('alloc').querySelectorAll('[data-atab]')) b.onclick = () => { if (b.dataset.atab === allocTab) return close(); if (allocTab === 'card') cardsLeave($('alloc'), true, null, true); allocTab = b.dataset.atab; gearOpen = null; draw(); focus(); frame(); };
    for (const b of $('alloc').querySelectorAll('[data-stat]')) b.onclick = () => {
      const s = b.dataset.stat, k = +b.dataset.k, l = B.pointsTotal(db, jj, c.blv) - B.pointsSpent(c.stats);
      if (k > 0 && (B.statCost(c.stats[s]) > l || c.stats[s] >= jj.maxStat)) return;
      if (k < 0 && c.stats[s] <= floor[s]) return;
      c.stats[s] += k;
      keep(); draw();
    };
    if (gearEdit) for (const b of $('alloc').querySelectorAll('[data-gear]')) b.onclick = () => { gearOpen = gearOpen === b.dataset.gear ? null : b.dataset.gear; draw(); frame(); };  // (frame: it in sight over the window as that grows)
    if (gearEdit && gearOpen && allocTab === 'stat') gearCarousel($('alloc'), c, gearOpen, () => { keep(); draw(); frame(); });
    for (const b of $('alloc').querySelectorAll('[data-tac]')) b.onclick = () => { if (!lead || b.dataset.tac === onVar) return; sim.setRules(c, null, b.dataset.tac); keep(); draw(); };
    for (const b of $('alloc').querySelectorAll('[data-sk]')) b.onclick = () => skillInfo(c, b.dataset.sk, had, () => { keep(); draw(); }, lead);
    if (allocTab === 'card') cardTabOn(c, gearEdit, put => { if (put) { keep(); townHud(); } draw(); frame(); }, gearEdit);  // (sold anywhere in the town, by request — not only opened from 商店)
    for (const b of $('alloc').querySelectorAll('[data-fw]')) b.onclick = () => { forgePick.item = +b.dataset.fw; draw(); };
    for (const b of $('alloc').querySelectorAll('[data-fe]')) b.onclick = () => { forgePick.ele = b.dataset.fe; draw(); };
    if ($('f-go')) $('f-go').onclick = () => {
      const now = forgeNow(c);
      if (!now.ok || forging) return;
      const pr = FG.gloriaBy(W.chars, c);
      const f = FG.forge(c, now.item, now.ele, G.ores ??= {}, { gloria: !!pr });
      if (f) (G.forged ??= []).push({ uid: 'f' + (G.forgeN = (G.forgeN || 0) + 1), ...f });
      wearAll();  // (one on 自動 may have use of it)
      keep();  // (kept at once: by request, no reloading for another go; shown as the smith forges)
      forging = true;
      $('f-go').disabled = true;
      const t = townT, mine = allocClose, at = pr ? t + GLORIA_MS : t;
      if (pr) {
        stage.pose(pr, FORGE_POSE, t, 0, GLORIA_MS);
        W.chars.forEach((x, i) => { if (x.w) E.play('EF_GLORIA', x.w, t, undefined, { silent: i > 0 }); });
      }
      // (on the town's clock, as drawn: a slow frame or a hidden page all the same; gone to a map, at once, unseen)
      const later = (when, fn) => { const wait = () => run || townT >= when ? fn() : requestAnimationFrame(wait); requestAnimationFrame(wait); };
      later(at, () => {
        if (!run) { stage.pose(c, FORGE_POSE, townT, 0, FORGE_SHOW_MS); E.play(f ? 'EF_REFINEOK' : 'EF_REFINEFAIL', c.w, townT); }
        if (allocClose === mine) draw();  // (the ores and the list as they are now; 打造 still off)
        later(townT + FORGE_SHOW_MS, () => { forging = false; if (allocClose === mine) draw(); });
      });
    };
    if ($('alloc').querySelector('.tb .x')) $('alloc').querySelector('.tb .x').onclick = close;
    if (o?.pick && $('a-pick')) $('a-pick').onclick = () => o.pick();
    stShown = null; stateIcons();
  };
  if (peek) {
    const was = [allocTab, gearOpen];
    gearOpen = null;
    try { return draw(); } finally { [allocTab, gearOpen] = was; }
  }
  allocClose = close;
  gearOpen = null;
  draw();
  $('s-alloc').hidden = false;
  allocOn = c;
  allocRow = { c, row: o ? o.row : () => partyRow(c) };
  if (!fighting && !o) seat(i);  // (it stands up, the others sit)
  focus();
  frame();
}
// The statuses on the one picked in the fight (issue 8, by request: only then; first over its 狀態 window, issue 13,
// now over the log, by request: stateIcons), as the
// client's icons (viewer/states.json, png/state/<efst>.png) in a row over the log, more rows going up when one is
// full; the time each has left as how much of it is still there, from the foot up (by request: the rest
// half transparent, the icon under it at 40%; all of it when put on, half at half the time), a tap on one its name, the time and what it does
// under the row (stateLines: its figures on the character; the client's words for an ailment). A unit's statuses: its sc (skills', items'), and the ailments sim.js keeps on it of
// their own (u.frozen ...); one with no start, its start as first seen here.
const AILS = ['frozen', 'stunned', 'asleep', 'poison', 'curse', 'silenced', 'confused', 'bleeding', 'blind'];
const AIL_ZH = { frozen: '冰凍', stunned: '暈眩', asleep: '睡眠', stone: '石化', stoning: '石化中', poison: '中毒', curse: '詛咒', silenced: '沉默', confused: '混亂', bleeding: '出血', blind: '黑暗' };
const ailSeen = new WeakMap();
let stShown = null, stPick = null;
function statesOn(u, t) {
  const out = [], seen = new Set(), E = STATES.states;
  const put = (key, start, until) => {
    const e = E[key];
    if (e == null || seen.has(e) || !(t < until)) return;
    seen.add(e);
    out.push({ key, e, start, until });
  };
  const since = x => { if (!ailSeen.has(x)) ailSeen.set(x, t); return ailSeen.get(x); };
  for (const s of u.sc || []) put(s.name, s.start ?? since(s), s.until);
  for (const k of AILS) if (u[k]) put(k, since(u[k]), u[k].until);
  if (u.stone) put(u.stone.on ? 'stone' : 'stoning', u.stone.start, u.stone.on ? u.stone.until : u.stone.wait);
  return out;
}
function stateName(x) {
  const own = db.skills[x.key]?.zh || B.BUFF_SKILLS[x.key]?.name || AIL_ZH[x.key];
  return own || (STATES.text[x.e] || [])[0]?.replace(/\s*\([^)]*\)\s*$/, '') || x.key;
}
// (issue 40, by request) a status' words in place of the client's: what it does on this character, with its figures as
// they are on it (the level it went on at; a song's from its player's stats, sim.js songValues; a stat's as playerStatus
// added it, pc.buffStats), one line a thing. null: the client's words kept (an ailment, or a status not worked out here).
const sgn = n => n < 0 ? `−${-n}` : `+${n}`;
const tenth = n => Math.round(n) / 10;
const ALL_BUT_NEUTRAL = 9;  // (Acoustic Rhythm's: every element but neutral)
const CP_ZH = { AM_CP_WEAPON: '武器', AM_CP_SHIELD: '盾牌', AM_CP_ARMOR: '鎧甲', AM_CP_HELM: '頭盔' };
// (the lines a status has besides its figures, or in their place: those with nothing to show as a number)
const STATE_MORE = {
  INTRAVISION: () => ['看得見隱身的敵人'],
  PR_SLOWPOISON: () => ['中毒時不扣 HP，HP、SP 照常自然恢復'],
  AS_POISONREACT: (s, c) => s.boost ? [`下一次普通攻擊 ATK +${30 * (c.levels?.AS_POISONREACT || s.lv)}%，50% 使對方中毒`]
    : ['擋下毒屬性怪物的普通攻擊並反擊', `被攻擊時 50% 以施毒 Lv 5 反擊（剩 ${s.left ?? Math.max(1, Math.trunc(s.lv / 2))} 次）`],
  SA_AUTOSPELL: s => s.spell ? [`攻擊時 ${2 * s.lv}% 自動施放${db.skills[s.spell]?.zh || s.spell} Lv ${s.max} 以下`] : [],
  SM_AUTOBERSERK: () => ['HP 25% 以下時 ATK +32%、DEF −55%'],
  KN_AUTOCOUNTER: () => ['擋下下一次近戰攻擊並反擊'],
  RG_CLOSECONFINE: () => ['無法移動'],
  MO_EXPLOSIONSPIRITS: () => ['SP 自然恢復慢一半'],
  MO_EXTREMITYFIST: () => ['SP 不會自然恢復'],
  MO_STEELBODY: () => ['受到的傷害 −90%', '無法使用技能'],
  CR_AUTOGUARD: s => [`格擋機率 ${B.guardRate(s.lv)}%`],
  CR_REFLECTSHIELD: s => [`反射近戰傷害 ${B.reflectRate(s.lv)}%`],
  CR_SHRINK: () => ['格擋時 50% 使對方暈眩'],
  CR_DEVOTION: () => ['受到的傷害由十字軍承受'],
  ...Object.fromEntries(Object.entries(CP_ZH).map(([k, z]) => [k, () => [`${z}不會被破壞或脫下`]])),
  SA_MAGICROD: s => [`吸收單體魔法，回復該技能 SP 的 ${20 * s.lv}%`],
  BA_APPLEIDUN: s => s.from?.v?.heal ? [`每 6 秒回復 HP ${s.from.v.heal}`] : [],
  BD_RICHMANKIM: s => [`經驗值 +${25 + 11 * s.lv}%`],
  BD_INTOABYSS: () => ['使用技能不消耗藍、紅寶石'],
  MG_SIGHT: () => ['顯示周圍 7×7 隱身的敵人'],
  AL_RUWACH: () => ['顯示周圍 5×5 隱身的敵人，並造成聖屬性傷害'],
  MG_ENERGYCOAT: (s, c) => { const e = B.energyCoat(c.sp, c.pc.maxSp); return [`受到的傷害 −${e.cut}%${e.cost ? `，每次消耗 ${e.cost} SP` : ''}（依剩餘 SP）`]; },
  TF_HIDING: s => ['隱身，無法移動、攻擊', `每 ${s.lv + 3} 秒消耗 1 SP`],
  AS_CLOAKING: () => ['隱身，可以移動', 'CRIT ×2'],
  BS_MAXIMIZE: s => [`每 ${s.lv} 秒消耗 1 SP，SP 不會自然恢復`],
  SM_ENDURE: s => s.hits ? [`被怪物打 ${s.hits} 次後結束`] : [],
  PR_KYRIE: s => s.barrier != null ? [`擋下 ${Math.max(0, s.barrier)} 傷害（剩 ${s.left} 次）`] : [],
};
// (Improve Concentration's: the % its stats went up by)
const STATE_PCT = { AC_CONCENTRATION: lv => 2 + lv };
function stateLines(c, s) {
  // (Auto Berserk's Provoke on its user: a STATUS_SKILLS one)
  if (s.name === 'SM_PROVOKE' && s.effect) return [`ATK +${s.effect.atk}%、DEF −${s.effect.def}%`];
  // (a monster's Elemental Change, issue 75: what it turned it to)
  if (sim.ELEM_CHANGE_ELE[s.name]) return [`屬性變成${ELEMENT_ZH[sim.ELEM_CHANGE_ELE[s.name]]} ${s.eleLv || 1}`];
  const k = B.BUFF_SKILLS[s.name];
  if (!k || !c.pc) return null;
  const lv = s.lv, f = key => typeof k[key] === 'function' ? k[key](lv, s) : k[key] || 0, out = [];
  const add = (key, line) => { const n = f(key); if (n) out.push(line(n)); };
  const up = c.pc.buffStats?.[s.name];
  if (up) out.push(Object.entries(up).map(([st, n]) => `${st.toUpperCase()} ${sgn(n)}`).join('、') + (STATE_PCT[s.name] ? `（+${STATE_PCT[s.name](lv)}%）` : ''));
  add('batk', n => `ATK ${sgn(n)}`);
  add('atkRate', n => `ATK ${sgn(n)}%`);
  add('watk', n => `武器 ATK ${sgn(n)}`);
  add('watk4', n => `武器 ATK ${sgn(n)}（4 級武器）`);
  add('matk', n => `MATK ${sgn(n)}`);
  if (k.ele) out.push(`武器屬性：${ELEMENT_ZH[k.ele]}`);
  if (k.magicEle) for (const [e, n] of Object.entries(k.magicEle(lv))) out.push(`${ELEMENT_ZH[e]}屬性魔法傷害 +${n}%`);
  if (k.attrUp) for (const [e, n] of Object.entries(k.attrUp(lv))) out.push(`${ELEMENT_ZH[e]}屬性攻擊傷害 +${n}%`);
  if (k.armor) out.push(`防具屬性：${ELEMENT_ZH[k.armor]}`);
  if (k.poison) out.push(`攻擊時 ${k.poison(lv)}% 使對方中毒`);
  add('def', n => `DEF ${sgn(n)}`);
  if (k.def2) out.push(`VIT DEF +${k.def2(lv, c.pc.stats)}`);
  add('mdef', n => `MDEF ${sgn(n)}`);
  add('hit', n => `HIT ${sgn(n)}`);
  add('flee', n => `FLEE ${sgn(n)}`);
  add('flee2', n => `完全迴避 +${tenth(n)}`);
  add('cri', n => `CRIT +${tenth(n)}`);
  add('cut', n => `攻擊速度 +${tenth(n)}%`);
  add('quick', n => `攻擊速度 +${tenth(n)}%${k.noBow && c.pc.weapon === 'Bow' ? '（拿弓無效）' : ''}`);
  add('aspd', n => `ASPD ${sgn(n)}%`);
  add('slowAspd', n => `攻擊速度 −${tenth(n)}%`);
  add('haste', n => `移動速度 +${n}%`);
  add('slow', n => `移動變慢 ${n}%`);
  if (k.plod) out.push('移動速度最快每格 0.2 秒');
  if (k.steel) out.push('移動速度固定每格 0.2 秒');
  add('maxHp', n => `MaxHP ${sgn(n)}`);
  add('maxHpRate', n => `MaxHP ${sgn(n)}%`);
  add('maxSpRate', n => `MaxSP ${sgn(n)}%`);
  add('spRate', n => `SP 自然恢復速度 ×${(100 + n) / 100}`);
  add('healIn', n => `受到的治療 +${n}%`);
  add('varCast', n => `變動詠唱時間 −${n}%`);
  add('delayCut', n => `技能延遲 −${n}%`);
  add('spCut', n => `SP 消耗 −${n}%`);
  if (k.subEle) {
    const e = Object.entries(k.subEle(lv));
    if (e.length >= ALL_BUT_NEUTRAL) out.push(`受到無屬性以外的屬性傷害 −${e[0][1]}%`);
    else for (const [x, n] of e) out.push(`受到${ELEMENT_ZH[x]}屬性傷害 −${n}%`);
  }
  if (k.subRace) for (const [r, n] of Object.entries(k.subRace(lv))) out.push(`受到${RACE_ZH[r] || r}型傷害 −${n}%`);
  add('rangedCut', n => `受到遠距離物理傷害 −${n}%`);
  add('ailResist', n => `異常狀態抵抗 +${n}%`);
  if (k.perfect) out.push('武器傷害不受體型影響');
  if (k.maximize) out.push('武器 ATK 固定為最大值');
  if (k.endure) out.push('受到攻擊不會硬直');
  out.push(...STATE_MORE[s.name]?.(s, c) || []);
  return out.length ? out : null;
}
// (by request, over the log now: the one picked's, not the 狀態 window's)
// What the one picked drew for this map (by request, issue 63: its own bottles, gemstones and elemental stones,
// sim.setBrew), a row over its statuses: each kind with its icon and how many are left, gone once used up as the
// bag's are; none drawn, no row (.kit:empty)
let kitShown = null;
function kitRow(u) {
  const el = $('f-states').querySelector('.kit');
  const kit = u.dead == null ? Object.entries(u.brew || {}).filter(([, k]) => k > 0) : [];
  const key = kit.join();
  if (key === kitShown && el.dataset.u === String(footId(u))) return;
  kitShown = key;
  el.dataset.u = footId(u);
  const rows = el.offsetHeight;
  el.innerHTML = kit.map(([id, k]) => `<span title="${esc((db.items[id] || {}).name || '')}">${itemIcon(id)}${k}</span>`).join('');
  rowEdges(el);
  if (el.offsetHeight !== rows) selFrame();  // (a row more or less: the camera framed again)
}
// a row over the log scrolled sideways (the draws, the statuses: by request, issue 63), more past a side: that side
// fading out (.ml / .mr, as selArrows' row)
function rowEdges(el) {
  const l = el.scrollLeft > 2, r = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
  if (el.classList.contains('ml') !== l) el.classList.toggle('ml', l);
  if (el.classList.contains('mr') !== r) el.classList.toggle('mr', r);
}
function stateIcons() {
  const box = $('f-states'), u = foot.sel?.u;
  if (box.hidden || !u || !run) return;
  kitRow(u);
  const t = W.t, list = u.dead == null ? statesOn(u, t) : [];
  const ids = list.map(x => x.e).join();
  const row = box.querySelector('.strow'), cap = box.querySelector('.stcap');
  if (ids !== stShown) {
    const rows = row.offsetHeight;
    stShown = ids;
    row.innerHTML = list.map(x => `<button class="st${x.key === stPick ? ' on' : ''}" data-st="${x.key}" aria-label="${esc(stateName(x))}">` +
      `<img class="bg" src="../assets/png/state/${x.e}.png" alt=""><img src="../assets/png/state/${x.e}.png" alt=""></button>`).join('');
    for (const b of row.querySelectorAll('[data-st]')) b.onclick = () => { stPick = stPick === b.dataset.st ? null : b.dataset.st; stShown = null; stateIcons(); };
    rowEdges(row);
    if (row.offsetHeight !== rows) selFrame();  // (a row more or less: the camera framed again)
  }
  list.forEach((x, k) => {
    const left = x.until - t, all = x.until - x.start;
    row.children[k].style.setProperty('--left', isFinite(x.until) && all > 0 ? `${Math.max(0, Math.min(1, left / all)) * 100}%` : '100%');
  });
  const on = list.find(x => x.key === stPick);
  cap.hidden = !on;
  if (on) {
    const s = on.key === 'SM_PROVOKE' || B.BUFF_SKILLS[on.key] || sim.ELEM_CHANGE_ELE[on.key] ? (u.sc || []).find(x => x.name === on.key) : null;
    const lines = s && stateLines(u, s) || (STATES.text[on.e] || []).slice(1);
    const html = `<b>${esc(stateName(on))}</b>${isFinite(on.until) ? `　剩 ${Math.ceil((on.until - t) / 1000)} 秒` : ''}` +
      lines.map(l => `<div>${esc(l)}</div>`).join('');
    if (cap.innerHTML !== html) cap.innerHTML = html;
  }
}
// A party as it stood as its last map began (G.chars: kept then), whole: what 過往紀錄 brings back to town read-only
// (viewRecord) and, by request, what a PVP fight will take it from later. v: its shape's version.
const snapOf = s => ({ v: 1, chars: structuredClone(s.chars), bag: structuredClone(s.fight?.bag || s.bag || {}), zeny: s.fight?.zeny ?? s.zeny,
  hats: [...s.hats || []], ores: { ...s.ores || {} }, forged: structuredClone(s.forged || []), town: s.town || null, chain: s.chain, off: s.off || 0, level: s.level, hard: !!s.hard, maps: s.maps || 0, started: s.started });
// A map lost (by request, issue 5): with a Leaf of Yggdrasil left, 全滅 offers it (useLeaf), the game kept as it was
// as the map began (a page loaded meanwhile fights the map again, the same) and nothing written to 過往紀錄 yet; 放棄
// ends the game as with none left: the record written (with the leaves used), the save gone.
function gameOver() {
  const plan = run.plan, leaves = plan.train ? 0 : leavesOf(G);
  const rec = { at: Date.now(), started: G.started, level: noOf(G), chain: G.chain, hard: !!plan.hard, maps: G.maps || 0, map: plan.theme.label, leavesUsed: G.leavesUsed || 0,
    party: W.chars.map(c => ({ job: c.look.job, blv: c.blv, name: c.name, sex: c.look.sex, hair: c.look.hair, hdye: c.look.hdye })), zeny: G.zeny, snap: snapOf(G) };
  const id = G.id, end = () => { store.set(HIST_KEY, [rec, ...(store.get(HIST_KEY) || [])].slice(0, 100)); store.del(saveKey(id)); };
  if (!leaves) end();
  if (!plan.train) wiped = { start: run.start, rec, save: structuredClone(G), ended: !leaves };  // (設定's Debug 回城鎮繼續 can take it back: reviveTown; G is let go below)
  $('result').innerHTML = win('全滅', `<div class="head bad">全滅了…</div><p>${esc(chainName(rec.chain))}・第 ${rec.level} 關${rec.hard ? '（困難）' : ''}・${esc(rec.map)}</p>` +
    `<p class="muted">過了 ${rec.maps} 關。隊伍：${esc(partyText(rec.party))}</p>` +
    `<h4>戰後報告</h4><div>倒在第 ${Math.max(1, run.map.wave + 1)}/${plan.waves.length} 波${run.T ? `（開打 ${Math.round(run.T)} 秒）` : ''}${run.map.timeUp ? `・時間到（每波 ${run.map.limit / 60000} 分鐘）` : ''}</div>${bagReport(run.start.bag, W.used, W.bag)}` +
    (leaves ? `<p>還有 ${leaves} 片天地樹之葉。用一片就回到城裡重打這一關：錢、卡片和商店回到出發前，補給重選，城裡有冒險者想加入；素質和技能點不會還原，怪物的出法也會不一樣。</p>`
      : `<p>${rec.leavesUsed ? `${rec.leavesUsed} 片天地樹之葉都用完了。` : ''}這次的冒險結束了，只能重新開始。</p>`),
    // (by request, two ways on: 重播, the fight watched again with its timeline at the screen's foot and the window
    // put away meanwhile, or 回標題, the title; with a leaf left, by request, issue 5: 使用天地樹之葉, or 放棄)
    leaves ? `${rb('重播', 'id="r-replay"')}<span class="grow"></span>${rb('放棄', 'id="r-go"')}${rb(`使用天地樹之葉（剩 ${leaves} 片）`, 'id="r-leaf"')}`
      : `${rb('重播', 'id="r-replay"')}<span class="grow"></span>${rb('回標題', 'id="r-go"')}`, 'dlg');
  // (by request, asked first: the 全滅 screen and its replay are gone once left)
  $('r-go').onclick = () => {
    if (!confirm(leaves ? `放棄？還有 ${leaves} 片天地樹之葉。這次的冒險會結束，記進過往紀錄。` : '回標題？離開後就不能再看這場的重播。')) return;
    if (leaves) { end(); if (wiped) wiped.ended = true; }
    title();
  };
  if (leaves) $('r-leaf').onclick = useLeaf;
  armReplay();
  $('r-replay').onclick = startReplay;
  G = null;
  show('s-result', true);
}
// the fight over (gameOver, 對戰's pvpOver): watched again (seekFight) with the timeline at the screen's foot
// (startReplay: from a button on the result's window, put away meanwhile; 結束 brings it back)
function startReplay() {
  $('s-result').hidden = true;
  $('replaybar').hidden = false;
  seekFight(0);
  run.replay.on = run.replay.playing = true;
  clock.last = performance.now();
}
// won: a map won (mapOver), whose party goes on: as the replay ends, back as the map left it (partyBack)
function armReplay(won = false) {
  run.replay = { dur: run.end, playing: false, on: false, won };
  $('rp-seek').max = run.end;
  $('rp-seek').step = sim.TICK;
  // 結束: the replay at its last frame (by request), put away, the result's window again (the field going on from there)
  $('rp-end').onclick = () => { allocClose?.(); run.replay.playing = false; seekFight(run.replay.dur); if (run.replay.won) partyBack(); run.replay.on = false; clock.last = performance.now(); $('replaybar').hidden = true; $('s-result').hidden = false; };
  // (by request: the replay slowed to 50% or 25% of 選項's speed, a tap going on to the next; kept for later replays)
  $('rp-rate').onclick = () => { replayRate = REPLAY_RATES[(REPLAY_RATES.indexOf(replayRate) + 1) % REPLAY_RATES.length]; replayShown(); };
  $('rp-play').onclick = () => {
    const r = run.replay;
    if (!r.playing && run.simT >= r.dur) seekFight(0);
    r.playing = !r.playing;
    clock.last = performance.now();
  };
  let seekTo = null;  // (a drag seeks once a frame, to where it is then)
  $('rp-seek').oninput = e => {
    if (seekTo == null) requestAnimationFrame(() => { const to = seekTo; seekTo = null; seekFight(to); });
    seekTo = +e.target.value;
  };
}
// A map won watched again fought it from its start, the party as it went in (beginFight: start.builds); as the
// replay ends, each back as the map left it (mapOver kept it in G.chars: its levels and EXP, its homunculus's bond),
// where it stands on the field and as hurt as it is there, ready for the town
const PARTY_KEPT = ['blv', 'jlv', 'bexp', 'jexp', 'firstJlv', 'second', 'changeAt', 'stats', 'build', 'skillBuild', 'levels', 'tactic', 'rules',
  'arm', 'armL', 'body', 'hands', 'cards', 'cardNew', 'ownHats'];
function partyBack() {
  W.chars.forEach((c, i) => {
    const s = G?.chars[i];
    if (!s) return;
    const f = sim.newChar(s);
    for (const k of PARTY_KEPT) c[k] = f[k];
    if (c.homun && f.homun) for (const k of ['intimacy', 'lv', 'exp', 'evolved', 'evoLv']) c.homun[k] = f.homun[k];
    sim.calc(c, false);
    c.hp = Math.min(c.hp, c.pc.maxHp); c.sp = Math.min(c.sp, c.pc.maxSp);
  });
}

// ---------- 對戰 (by request) ----------
// At the map ahead, by 地圖 (the chain's map), 對戰: PVP_TEAMS rival teams to pick from, made as recruits are
// (newRecruit: first jobs, the same one twice or more in a team too (by request), as many as the party, at the leader's base level), each with cards
// by chance, about as many as the maps to the party's level would have brought (rivalCards), put on whom they suit
// best (giveCards). Kept in G.pvp till one is fought (or the leader's level changes). One picked and 開戰: the party
// teleports off as to a map, onto a patch of one of TOWNS by chance (issue 24: no NPCs nor townsfolk there, the fight
// not starting townfolk.js), the rival team teleporting in across the floor facing it (sim.js W.rivals, on their own 自動, bag and zeny), the two fighting it out. No game over: 結算 and 統計
// as after a map, 重播, and back to the same town; nothing gained nor lost (the bag and zeny as they set off).
const PVP_TEAMS = 3, PVP_MAX = 180000;  // (ms: a fight on longer is judged by the share of HP each side has left)
const pvpKey = () => JSON.stringify([W.chars.length, W.chars[0].blv, W.chars[0].jlv, ourCards()]);
// the party's cards, on its members: a rival team has no fewer (issue 24)
const ourCards = () => W.chars.reduce((n, c) => n + (c.cards?.length || 0), 0);
function pvpTeams() {
  if (G.pvp?.key === pvpKey()) return G.pvp.teams;
  G.pvp = { key: pvpKey(), teams: Array.from({ length: PVP_TEAMS }, () => rivalTeam(W.chars.length, W.chars[0])) };
  put();
  return G.pvp.teams;
}
// n characters, as recruits at character lead's level (recruitChar), with their cards on → as kept (savedOf)
function rivalTeam(n, lead) {
  const chars = Array.from({ length: n }, () => recruitChar(newRecruit(anyOf(FIRST_JOBS), lead), lead));
  giveCards(chars, rivalCards(chars));
  return chars.map(savedOf);
}
// a rival team's cards (issue 24: by the party's, ourCards, not the maps passed): as many as the party has ×1–1.4
// by chance, never fewer; as many MVP's of them as the party has; each one a member of `chars` gets something of
// (cardSuits), so giveCards leaves none out
function rivalCards(chars) {
  const every = cardPool(), isMvp = new Set(every.filter(x => x.mvp).map(x => +x.id));
  const all = every.filter(x => chars.some(c => cardSuits(x, c) > 0)), pool = all.filter(x => !x.mvp), mvps = all.filter(x => x.mvp);
  const ours = W.chars.flatMap(c => c.cards || []);
  const n = Math.round(ours.length * (1 + Math.random() * 0.4)), m = ours.filter(id => isMvp.has(+id)).length;
  const out = [];
  while (out.length < m && mvps.length) out.push(anyOf(mvps).id);
  while (out.length < n && (pool.length || mvps.length)) out.push(anyOf(pool.length ? pool : mvps).id);
  return out;
}
// What a card does, roughly (by its bonuses: cards.js activeCalls on the character), and what each kind of character
// wants of it: a melee fighter hitting harder, an archer (or a bard, a dancer) shooting, a caster its spells, a healer
// its heals, and everyone a little of not being hurt. Each card goes to whom it suits best, less so the more cards
// one has already (as even as it fairly can); one nobody gets anything of is left out.
const CARD_KIND = [
  ['econ', /^b(AddMonsterDrop|ExpAdd|GetZeny|AddGetZeny)/],
  ['def', /^b(Vit|Def|Mdef|MaxHP|HPrecov|HPRegen|Sub|MagicSub|Flee|ResEff|NearAtkDef|LongAtkDef|NoKnockback|Unbreakable|AbsorbDmg|\w*DamageReturn|NoMagicDamage|AutoSpellWhenHit|AddEffWhenHit|DefEle|RestartFullRecover|AddItem)/],
  ['heal', /^bHealPower/],
  ['magic', /^b(Int|Matk|Magic|VariableCastrate|FixedCastrate|MaxSP|SPrecov|SPRegen|NoCastCancel|UseSPrate|SkillUseSP|NoGemStone)/],
  ['range', /^b(Dex|LongAtk|CriticalLong)/],
  ['phys', /^b/]];
const ROLE_WANTS = {
  melee: { phys: 3, def: 1.5, range: 0.3, magic: 0.2, heal: 0, econ: 0.3 },
  range: { range: 3, phys: 2, def: 1, magic: 0.2, heal: 0, econ: 0.3 },
  magic: { magic: 3, range: 1, def: 1, phys: 0.1, heal: 0.5, econ: 0.3 },
  heal: { heal: 3, magic: 2, def: 1.5, range: 0.5, phys: 0.1, econ: 0.3 } };
const RANGED = new Set(['Bow', 'Musical', 'Whip']);
function roleOf(c) {
  const s = c.stats;
  if (RANGED.has(c.pc?.weapon) || (s.dex > s.str && s.dex >= s.int)) return 'range';
  if (s.int > Math.max(s.str, s.dex)) return c.levels.AL_HEAL ? 'heal' : 'magic';
  return 'melee';
}
function cardSuits(x, c) {
  const kinds = new Set(activeCalls(x, sim.cardWho(c)).map(k => k.call === 'autobonus2' ? 'def' : k.call === 'autobonus' ? 'phys'
    : (CARD_KIND.find(([, re]) => re.test(String(k.args[0]))) || ['phys'])[0]));
  const want = ROLE_WANTS[roleOf(c)], ws = [...kinds].map(k => want[k] ?? 0.3);
  return ws.length ? Math.max(...ws) + 0.2 * (ws.length - 1) : 0;
}
function giveCards(chars, ids) {
  for (const id of ids) {
    const x = sim.cardOf(id);
    if (!x) continue;
    let best = null, top = 0;
    for (const c of chars) {
      const k = cardSuits(x, c) / (1 + 0.3 * (c.cards?.length || 0)) * (0.9 + Math.random() * 0.2);
      if (k > top) { top = k; best = c; }
    }
    if (best) { (best.cards ??= []).push(+id); sim.calc(best); }
  }
}
// the 對戰 tab's list: the teams, each its heads with job and level and how many cards it has; one tapped picked.
// Two tabs of it (by request): 隨機, the rival teams made (pvpTeams), and 存檔, the parties of the other games
// going (pvpSaves), each fought as it was last kept, with its own bag and zeny
let pvpPick = 0, pvpSrc = 'rand';
// the other games going, past the training ground (a party of its own): the last played first
const pvpSaves = () => saves().filter(s => s.id !== G.id && !s.train && s.chars?.length);
const teamCards = t => t.reduce((n, c) => n + (c.cards?.length || 0), 0);
function drawPvp() {
  const el = $('p-pvp');
  if (!el) return;
  const list = pvpSrc === 'save' ? pvpSaves().map(s => ({ chars: s.chars, title: `${esc(chainName(s.chain))}・${whereOf(s)}`, small: `卡片 ${teamCards(s.chars)} 張・${s.zeny.toLocaleString()} z` }))
    : pvpTeams().map((t, i) => ({ chars: t, title: `隊伍 ${i + 1}`, small: `卡片 ${teamCards(t)} 張` }));
  pvpPick = Math.max(0, Math.min(pvpPick, list.length - 1));
  el.innerHTML = `<div class="subtabs">${rb('隨機', 'data-src="rand"', pvpSrc === 'rand')}${rb('存檔', 'data-src="save"', pvpSrc === 'save')}</div>` +
    `<div class="muted small pvpnote">${pvpSrc === 'save' ? '挑一個進行中的遊戲的隊伍對打，照它最後存檔的樣子，用它自己的錢買得起的最多補給。' : '挑一支隊伍對打，等級和隊伍一樣，補給跟你一樣（有買就帶）。'}你帶商店買的補給。點頭像看素質、技能、裝備和卡片。輸了不會結束遊戲；不會得到經驗、金錢或卡片，補給也不會用掉。</div>` +
    (list.length ? '' : '<div class="muted small">沒有其他進行中的遊戲。</div>') +
    list.map((t, i) => `<div class="save pvpteam${i === pvpPick ? ' on' : ''}" data-v="${i}">` +
      `<div class="where">${t.title}<small>${t.small}</small></div>` +
      `<div class="who">${t.chars.map((c, j) => `<span data-head="${j}"><canvas width="80" height="80"></canvas><small>${esc(jobName(c.job, c.sex))} Lv ${c.blv}</small></span>`).join('')}</div></div>`).join('');
  const go = $('p-vgo');
  if (go) go.disabled = !list.length;
  for (const b of el.querySelectorAll('[data-src]')) b.onclick = () => { if (pvpSrc !== b.dataset.src) { pvpSrc = b.dataset.src; pvpPick = 0; drawPvp(); frame(); } };
  const cards = el.querySelectorAll('.pvpteam');
  list.forEach((t, i) => t.chars.forEach((c, j) => {
    const look = { sex: c.sex, job: c.job, weapon: '', hair: c.hair ?? null, hdye: c.hdye ?? null, hats: c.hats || null, id: `pvp${i}-${j}` };
    const cv = cards[i].querySelectorAll('canvas')[j];
    LOOK.loadLook(look, () => LOOK.drawPortrait(cv, look.ch || {}), { portrait: true });
  }));
  for (const b of cards) b.onclick = () => { pvpPick = +b.dataset.v; for (const x of cards) x.classList.toggle('on', x === b); };
  // (issue 24: a head tapped, that rival's status window as a recruit's, the tab back as it is closed; the team picked too)
  for (const h of el.querySelectorAll('[data-head]')) h.addEventListener('click', () => {
    const team = list[+h.closest('.pvpteam').dataset.v].chars;
    const open = (j, peek = false) => {
      const c = sim.newChar(team[j]);
      c.name = team[j].name || jobLabel(c.look.job);
      return allocate(-1, { char: c, closed: () => setTab?.('pvp'), row: () => ({ at: j, who: team.map((_, k) => k === j ? c : null), open: team.map((_, k) => p => open(k, p)) }) }, peek);
    };
    setTab?.(null);
    playBgm([PVP_BGM, G.town?.map], 'fade');  // (still 對戰's: its tab is back after)
    open(+h.dataset.head);
  });
}
// 開戰: the team picked, a town by chance (a patch of it by chance: issue 24), the dice: kept in G.fight, so a page
// loaded again fights the same (startFight). Each side with its own supply (by request, issue 5): the party the one it
// picked (G.bag, set by 開戰); a made team the same as the party's, its zeny the party's; a saved game's the most its
// own money buys (L.SUPPLY's 多, else 少, else 無), paid out of it. Each made for its own characters as they are.
const rivalSupply = zeny => [...L.SUPPLY].reverse().find(o => o.price <= zeny) || L.SUPPLY[0];
function pvpFight() {
  const s = pvpSrc === 'save' ? pvpSaves()[pvpPick] : null, town = anyOf(TOWNS);
  const calcd = list => list.map(x => { const c = sim.newChar(x); sim.calc(c); return c; });
  const rivals = s ? (() => { const z = s.fight?.zeny ?? s.zeny ?? 0, o = rivalSupply(z), chars = structuredClone(s.chars);
      return { chars, bag: supplyFor(null, o.key, calcd(chars)), zeny: z - o.price }; })()
    : (() => { const chars = pvpTeams()[pvpPick]; return { chars, bag: supplyFor(null, G.supply?.key, calcd(chars)), zeny: G.zeny }; })();
  const plan = { pvp: true, theme: { id: 'pvp', map: town, label: TOWN_ZH[town], level: G.level }, phase: { name: '對戰' }, waves: [], lull: 1, drop: 1,
    bgm: [PVP_BGM, town], floor: L.floorOf(town) };
  G.fight = { seed: R.newSeed(), bag: structuredClone(G.bag), zeny: G.zeny, pvp: { plan, rivals } };
  if (!s) G.pvp = null;  // (other teams next time)
  put();
}
// a 對戰 going on (as fight.js MapRun, for tick and hud): 'rest' till the party is in (next), then 'fight' till
// either side is all down ('done': the party won; 'wiped': it lost, both down at once too), or PVP_MAX has gone by
// (timeUp: the side with more of its HP left wins)
class PvpRun {
  constructor() { Object.assign(this, { wave: 0, mobs: [], state: 'rest', next: 0, timeUp: false }); W.drop = 1; sim.setBrew(null); }
  get over() { return this.state === 'done' || this.state === 'wiped'; }
  left(t) { return this.state === 'fight' ? this.next + PVP_MAX - t : null; }  // (as MapRun's: the HUD's countdown)
  step(t) {
    if (this.state === 'rest' && t >= this.next) this.state = 'fight';
    if (this.state !== 'fight') return;
    // (a team down: its characters all fallen and, by request, none of their homunculi standing either: sim.homunOf)
    const down = xs => xs.every(c => c.dead != null && !sim.homunOf(c)), hp = xs => xs.reduce((n, c) => n + (c.dead == null ? c.hp : 0), 0) / Math.max(1, xs.reduce((n, c) => n + c.pc.maxHp, 0));
    if (down(W.chars)) this.state = 'wiped';
    else if (down(W.rivals)) this.state = 'done';
    else if (t - this.next >= PVP_MAX) { this.timeUp = true; this.state = hp(W.chars) >= hp(W.rivals) ? 'done' : 'wiped'; }
  }
}
// 對戰 over: won or lost, 結算 and 統計 (both teams'), 重播 and 回城鎮 (the same town, the bag and zeny as they set off)
function pvpOver() {
  allocClose?.();
  const won = run.map.state === 'done', plan = run.plan, T = run.T, start = run.start, used = { ...W.used }, left = { ...W.bag };
  G.fight = null;
  G.bag = {}; G.zeny = start.zeny;  // (the supply picked kept, not used up: by request, issue 5, 對戰 gives back what it took)
  put();
  const alive = xs => xs.filter(c => c.dead == null).length, all = [...W.chars, ...W.rivals];
  const sumHtml = `<div class="head ${won ? 'good' : 'bad'}">${won ? '勝利！' : '落敗…'}</div>` +
    `<div class="muted">對戰・${esc(plan.theme.label)}・${Math.round(T)} 秒${run.map.timeUp ? '・時間到，比剩下的 HP' : ''}</div>` +
    `<div class="two"><div><h4>雙方</h4><div>我方剩 ${alive(W.chars)}/${W.chars.length} 人，對手剩 ${alive(W.rivals)}/${W.rivals.length} 人</div>` +
    `<h4>對手</h4><div>${esc(partyText(W.rivals))}</div><div class="muted small">卡片共 ${W.rivals.reduce((n, c) => n + (c.cards?.length || 0), 0)} 張</div></div>` +
    `<div><h4>戰後報告</h4>${bagReport(start.bag, used, left)}` + (downs(W.chars) ? `<div>倒下 ${downs(W.chars)} 次</div>` : '') +
    `<div class="muted small">對戰不會得到經驗、金錢或卡片，用掉的道具已經還回來。</div></div></div>`;
  const statHtml = tallyHtml(T, all, W.chars.length);
  armReplay();
  resultLayer(replayOf('對戰結算', sumHtml, statHtml, all));
}
// The result layer (resultLayer) of a fight with no cards after it (對戰, an MVP's): 結算 and 統計, 重播 and 回城鎮
function replayOf(title, sum, stat, all = W.chars) {
  return { title, sum, stat, all,
    foot: () => `${rb('重播', 'id="r-replay"')}<span class="grow"></span>${rb('回城鎮', 'id="r-go"')}`,
    wire: () => { $('r-replay').onclick = startReplay; $('r-go').onclick = () => { run.replay = null; goTown(); }; } };
}
// ---------- MVP (by request) ----------
// Once the level chain is done (by request: its maps past base 99 fought first), 地圖 has no map planned for the
// party any more: the MVPs
// (places.js MVPS) on a carousel as the first jobs are (each standing, the one in the middle large and moving, its
// neighbours small and faded), under it its name, level and element, its map and its HP as it will be, how many times
// the party has beaten it, and 資訊 (its details, mobCard); behind it the world map, its map there (issue 79). 出發 fights the one in the middle on its
// map's patch (mvpPlan), alone in one wave as rAthena has it (its slaves as it calls them), its HP times its k and its
// cut skills (MVPS), no time limit. Won: the loot sold, back to town (no level, no card); lost: no game over (by
// request, as 對戰), back to town, what was drunk gone. Kept in G: the one picked (G.mvp), the times each was beaten
// (G.mvpWins).
const mvpTime = () => !!G && G.level > chainLast();
const mvpEntry = () => MVPS.find(e => e.id === G.mvp) || MVPS[0];
// MVPS entry e as a map: its def with its HP times e.k (Heal on it as much less: sim.js healScale) and e.cut's
// skills at those levels (0: none), on its patch of its map
function mvpPlan(e) {
  const d = db.mobs.find(m => m.id === e.id), k = e.k ?? 1;
  const skills = e.cut ? d.skills.flatMap(r => r.skill in e.cut ? e.cut[r.skill] ? [{ ...r, lv: e.cut[r.skill] }] : [] : [r]) : d.skills;
  const def = k === 1 && !e.cut ? d : { ...d, skills, hp: Math.round(d.hp * k), ...k < 1 && { healScale: k }, id: `${d.id}@${k}` };
  const cut = (FLOORS[e.map] || [])[e.i], mp = (db.maps || []).find(m => m.map === e.map);
  return { mvp: e.id, theme: { id: 'mvp' + e.id, map: e.map, label: mp?.label || e.map, level: d.level }, phase: { name: 'MVP' }, shape: 'boss',
    waves: [[def]], lull: 1, drop: 1, floor: cut ? { map: e.map, i: e.i, open: cut.open } : null };
}
// 出發 at an MVP: its map and the dice kept in G.fight, so a page loaded again fights the same (startFight)
function mvpFight(plan) {
  G.fight = { seed: R.newSeed(), bag: structuredClone(G.bag), zeny: G.zeny, mvp: { plan } };
  put();
}
// the MVP carousel in el (prep's 地圖): picked(e), the MVPS entry now in the middle; info(def), 資訊 tapped
function mvpCarousel(el, pane, picked, info) {
  const at = Math.max(0, MVPS.indexOf(mvpEntry())), sprs = MVPS.map(() => null);
  el.innerHTML = carouselHtml(MVPS.map(e => mobName(db.mobs.find(m => m.id === e.id)))).replace('class="jcs"', 'class="jcs mvps"') +
    `<div class="wmcap"><b id="m-name"></b><span class="tag p2" id="m-lv"></span><span class="tag" id="m-ele"></span></div>` +
    `<div id="m-hp" class="muted small"></div>`;
  if (!$('m-info')) pane.querySelector('.bb').insertAdjacentHTML('afterbegin', rb('資訊', 'id="m-info"'));  // (by 出發: a row less over the map)
  // (by request, issue 79: over the world map, only the map of the one in the middle there; swiped anywhere)
  world?.stop();
  world = worldMap($('worldmap'), { places: MVPS.map(e => e.map), wrap: true, at, town: G.town?.map,
    foot: () => pane.getBoundingClientRect().top - 32 });
  let first = true;
  // (only each one's act.json: its images loaded as they are drawn, mobAt, the standing of the few in sight; by
  // request: stage.mobSprite loaded and decoded every frame of all 28, 1757 images, and the phone stuck as it opened)
  MVPS.forEach((e, i) => { const path = 'png/monster/' + db.mobs.find(m => m.id === e.id).sprite; LOOK.loadAct(path).then(act => { sprs[i] = { path, act, dye: null }; }).catch(() => {}); });
  let def = null;
  const car = carousel(el.querySelector('.jcs'), MVPS, i => {
    const e = MVPS[i], plan = mvpPlan(e), won = G.mvpWins?.[e.id] || 0;
    def = plan.waves[0][0];
    if (G.mvp !== e.id) { G.mvp = e.id; put(); }
    $('m-name').textContent = mobName(def);
    $('m-lv').textContent = `Lv ${def.level}`;
    $('m-ele').textContent = `${ELEMENT_ZH[def.element] || def.element} ${def.elementLv}`;
    pane.querySelector('.tb').textContent = `MVP ${i + 1}／${MVPS.length}`;
    $('m-hp').textContent = `${plan.theme.label}・HP ${def.hp.toLocaleString()}${(e.k ?? 1) < 1 ? `（原本的 ${Math.round(e.k * 100)}%）` : ''}${won ? `・打倒過 ${won} 次` : ''}`;
    picked(e);
  }, (cv, i, mid, t) => mobAt(cv, sprs[i], mid, t, MVPS[i].id), at,
    { surface: [pane.querySelector('.wb'), $('worldmap').querySelector('.whit')], taps: true, flick: true,
      moved: (pos, anim) => { if (!first) world.pan(pos, anim ? 420 : 0); first = false; } });
  $('m-info').onclick = () => def && info(def);
  requestAnimationFrame(() => car.fit());
  return car;
}
// a monster's figure on a carousel's canvas cv at page time t (the MVPs'): its sprite spr standing, facing JC_DIR,
// its standing moving when `mid`, at the characters' scale (by request: each as big as it is drawn, beside the others
// and the characters; no scaling of its own, so its pixels stay whole), the canvas made as big as it (mobSize)
const mobSized = new WeakMap();
function mobAt(cv, spr, mid, t, id) {
  const g = cv.getContext('2d');
  if (!spr) { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height); return; }
  const a = spr.act.actions[JC_DIR]?.frames.length ? JC_DIR : 0, act = spr.act.actions[a];
  const foot = mobSize(cv, spr, id);
  // (by request: one not loaded yet stood still on its first frame till every frame of its standing is in, not
  // flickering through the frames still loading; a frame not all in yet not drawn, what was drawn kept)
  const loaded = f => f.layers.every(l => { const p = LOOK.layerPath(spr, l); if (!p) return true; const im = LOOK.img(p); return im.complete && im.naturalWidth > 0; });
  const still = !(spr.stands ||= act.frames.map(loaded).every(Boolean));  // (map: each one's images asked for at once)
  const fi = mid && act && !still ? Math.floor(t / Math.max(1, act.delay_ms || 150)) : 0, frame = LOOK.frameOf(spr, a, fi);
  if (frame && !loaded(frame)) return;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, cv.width, cv.height);
  g.setTransform(1, 0, 0, 1, cv.width / 2, cv.height - foot);
  g.imageSmoothingEnabled = false;
  LOOK.drawFrame(spr, frame, 0, 0, null, g);
}
// canvas cv made big enough for every frame of sprite spr's standing, standing on the same foot as the characters
// (figureAt: 18 px up; lower when it reaches below its foot further), no smaller than theirs, shown at their scale
// (CSS: .jc's 150 px for 120): bottom centred as theirs, so past the strip upwards and at the sides (by request: the
// strip as the first jobs', the MVP over it). How far it reaches is places.js MVP_FIG (scripts/mvpfig.py), worked out
// once beforehand: measured here, off its pixels on a 1024 px canvas, it ran iOS out of canvas memory while the
// images loaded after a reload, and the page crashed
function mobSize(cv, spr, id) {
  const was = mobSized.get(cv);
  if (was?.spr === spr) return was.foot;
  const [up, down, side] = MVP_FIG[id] || [118, 0, 58];
  const foot = Math.max(18, Math.ceil(down) + 1);
  mobSized.set(cv, { spr, foot });
  const w = Math.max(120, 2 * Math.ceil(side) + 4), h = Math.max(136, Math.ceil(up) + foot + 2);
  const css = 150 / 120;
  cv.width = w; cv.height = h;
  cv.style.width = `${w * css}px`;
  cv.style.height = `${h * css}px`;
  cv.style.marginLeft = `${-w * css / 2}px`;
  return foot;
}
// an MVP fought, won or lost: 結算 (the loot sold, 戰後報告) and 統計, 重播 and 回城鎮 (as 對戰's); no game over
function mvpOver() {
  allocClose?.();
  const won = run.map.state === 'done', plan = run.plan, T = run.T, start = run.start, used = { ...W.used };
  const boss = run.map.mobs[0], left = boss && boss.dead == null ? boss.hp / Math.max(1, boss.st?.maxHp || boss.def.hp) : 0;
  G.fight = null;
  G.zeny = W.zeny;
  const { rate, sold, gain } = lootSold(), before = G.zeny, supply = supplyLeft(start.bag, W.bag);
  G.zeny += gain;
  G.bag = {}; G.depart = null;  // (what is left of the supply gone with the map: by request, issue 5)
  if (won) (G.mvpWins ??= {})[plan.mvp] = (G.mvpWins[plan.mvp] || 0) + 1;
  keep();
  const who = esc(mobName(baseMob(plan.waves[0][0])));
  const sumHtml = `<div class="head ${won ? 'good' : 'bad'}">${won ? `打倒${who}了！` : '全滅了…'}</div>` +
    `<div class="muted">MVP・${who}・${esc(plan.theme.label)}・${Math.round(T)} 秒${!won && run.map.timeUp ? `・時間到（${run.map.limit / 60000} 分鐘）` : ''}</div>` +
    `<div class="two"><div>${lootHtml(rate, sold, gain)}</div><div>` +
    `<h4>戰後報告</h4>${bagReport(start.bag, used, W.bag)}${supply != null ? `<div>補給剩 ${pct(supply)}</div>` : ''}` +
    (won ? '' : `<div>${who}還剩 ${pct(left)} HP</div>`) + (downs(W.chars) ? `<div>倒下 ${downs(W.chars)} 次</div>` : '') +
    `<h4>Zeny</h4><div class="zbig">${G.zeny.toLocaleString()} z</div><div class="muted">原有 ${before.toLocaleString()} z ＋ ${gain.toLocaleString()} z</div>` +
    (won ? `<div class="muted small">打倒過 ${G.mvpWins[plan.mvp]} 次</div>` : '<div class="muted small">打 MVP 輸了不會結束遊戲，補給不會還回來。</div>') + '</div></div>';
  const statHtml = tallyHtml(T);
  armReplay();
  resultLayer(replayOf('結算', sumHtml, statHtml));
}
const REPLAY_RATES = [1, 0.5, 0.25];
let replayRate = 1;
const mmss = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms % 60000 / 1000)).padStart(2, '0')}`;
function replayShown() {
  const r = run.replay, seek = $('rp-seek');
  if (!seek) return;
  if (document.activeElement !== seek) seek.value = run.simT;
  $('rp-play').textContent = r.playing ? '❚❚' : '▶';
  $('rp-rate').textContent = `${replayRate * 100}%`;
  $('rp-time').textContent = `${mmss(Math.min(run.simT, r.dur))} / ${mmss(r.dur)}`;
}
// 過往紀錄 (by request, as 繼續遊戲's list): a card a party lost, the last first: when it ended, the chain and map it
// fell at, its three heads with each one's job and level. One tapped is brought back to town read-only (viewRecord);
// a record from before the party was kept whole (no snap) only listed.
const recDay = ms => new Date(ms).toLocaleString('zh-TW', { dateStyle: 'short', timeStyle: 'short' });
const recWhere = r => `${r.chain ? esc(chainName(r.chain)) + '・' : ''}第 ${r.level} 關${r.hard ? '（困難）' : ''}`;
function showHistory() {
  const list = store.get(HIST_KEY) || [];
  const who = r => r.snap?.chars || r.party || [];
  $('hist').innerHTML = win('過往紀錄', list.length ? list.map((r, i) => `<div class="save${r.snap ? '' : ' old'}" data-i="${i}">` +
    `<div class="when"><span>${recDay(r.at)}</span>${r.snap ? '' : '<span>舊紀錄・不能載入</span>'}</div>` +
    `<div class="where">${recWhere(r)}<small>${esc(r.map || '')}${r.leavesUsed ? `・用了 ${r.leavesUsed} 片天地樹之葉` : ''}</small></div>` +
    `<div class="who">${who(r).map(c => `<span><canvas width="80" height="80"></canvas><small>${esc(jobLabel(c.job))} Lv ${c.blv}</small></span>`).join('')}</div></div>`).join('')
    : '<p class="muted">還沒有紀錄。</p>', rb('回標題', 'id="h-back"'), 'dlg savedlg', true);
  // (the heads as their sprites come in, as pickSave's; a record from before sex and hair were kept: a boy, the
  // job's own hair)
  const cards = $('hist').querySelectorAll('.save');
  list.forEach((r, i) => who(r).forEach((c, j) => {
    const look = { sex: c.sex || '남', job: c.job, weapon: '', hair: c.hair ?? null, hdye: c.hdye ?? null, hats: c.hats || null, id: `hist${i}-${j}` };
    const cv = cards[i].querySelectorAll('canvas')[j];
    LOOK.loadLook(look, () => LOOK.drawPortrait(cv, look.ch || {}), { portrait: true });
  }));
  for (const el of cards) if (!el.classList.contains('old')) el.onclick = () => viewRecord(list[+el.dataset.i]);
  $('h-back').onclick = title;
  $('hist').querySelector('.x').onclick = title;
  show('s-hist');
}
// A record's party back in town as it stood as its last map began (by request, read-only, ahead of PVP: a party kept
// to fight later): each one tapped opens its status, skills, gear, cards and 行動 as at the map ahead, nothing to
// change there (G.view: allocate), no map to set off for, no shop, no recruits; nothing of it saved (put). Its one
// window, the record's, put away while a character's is open; 回紀錄 back to the list.
async function viewRecord(r) {
  if (!r?.snap) return;
  unload();
  G = { ...structuredClone(r.snap), id: 'view:' + r.at, view: true, recruits: null, plan: null, fight: null, train: null };
  cardsToLeader(G);
  const id = ++prepId;
  loadingScreen(true);
  bringParty();
  show('s-prep');
  const box = $('prep');
  box.innerHTML = '';
  await waitReady();
  loadingScreen(0.5);
  await enterTown();
  if (id !== prepId) return;
  W.chars.forEach(c => stage.arrive(c, Infinity));  // (unseen till the loading screen goes)
  playBgm(G.town ? G.town.map : null);
  box.innerHTML = `<main class="panes" data-tab="view">${win('過往紀錄',
    `<div class="recview"><div class="where">${recWhere(r)}・${esc(r.map || '')}</div>` +
    `<div class="muted small">${recDay(r.at)} 全滅・過了 ${r.maps || 0} 關・${(r.snap.zeny || 0).toLocaleString()} z</div>` +
    `<div class="muted small">點角色看素質、技能、裝備、卡片（唯讀）</div></div>`,
    `<span class="tag">唯讀</span><span class="grow"></span>${rb('回紀錄', 'id="v-hist"')}`, 'pane', false, 'data-pane="view"')}</main>`;
  setTab = k => { box.querySelector('.panes').dataset.tab = k || ''; frame(); };
  prepTab = null;
  prepChanged = () => { if ($('s-alloc').hidden) setTab('view'); };  // (a character's window closed: the record's again)
  $('v-hist').onclick = () => { title(); showHistory(); };
  frame();
  loadingScreen(false);
  teleportIn(200, -1);
}

// ---------- 設定 ----------
// Opened from the ⚙ in the top right corner, there on every screen (the fight goes on under it). Remembered in
// SET_KEY: res, the arena's resolution (arena.js setResolution: 1, 0.5 or 0.25 of the screen's), speed, the fight's, strip and blog, the fight's portrait strip and log shown
// (issue 45, by request; the strip on at first, the log off: by request, issue 71). blogOff: 1, the log turned off
// once for those saved before issue 71 (saved with it on, then the default); their own choice kept after that,
// and the volumes, 0–1: bgm the music's, sfx the sounds', played at vol(): squared (by request: the ear hears the
// gain's ratios, so on a straight line only the slider's bottom was heard to change), up to VOL_MAX (the viewer's
// sliders' top: by request there, louder is too loud). vol: 2, the volumes kept squared (those saved before, on a
// straight line, are made so: the same loudness). No 全螢幕 nor 難度 (by request, issue 57: the game asks for full
// screen no more, and the map ahead's grade is gone); full and odds saved before are dropped as it is read.
const VOL_MAX = 0.2, vol = v => v * v * VOL_MAX;
const settings = (({ full, odds, ...old } = {}) => ({ res: 1, speed: 1, strip: true, blog: false, bgm: Math.SQRT1_2, sfx: Math.SQRT1_2, ...old, vol: 2,
  blogOff: 1, ...!old.blogOff && { blog: false }, ...old.vol !== 2 && { bgm: Math.sqrt(old.bgm ?? 0.5), sfx: Math.sqrt(old.sfx ?? 0.5) } }))(store.get(SET_KEY) || undefined);
// 選項 › 版本 (by request): the deployed commit's time and hash, game/version.json (scripts/deploy.py writes it; none locally)
let version = null;
fetch(new URL('version.json', import.meta.url), { cache: 'no-cache' }).then(r => r.ok ? r.json() : null)
  .then(v => { if (v && v.hash) version = v; }).catch(() => {});
const RES = [[1, '1x'], [0.5, '0.5x'], [0.25, '0.25x']], SPEED = [[1, '1×'], [2, '2×'], [4, '4×']];
function settingsInit() {
  A.setResolution(settings.res);
  $('setbtn').onclick = () => showSettings($('s-set').hidden);
}
// (open, by request, the rest of the screen's windows put away and the fight paused, until it is closed)
function showSettings(open) {
  $('s-set').hidden = !open;
  document.body.classList.toggle('setting', open);
  clock.paused = open;
  if (!open) return;
  const seg = (k, opts) => `<span class="seg">${opts.map(([v, label]) => rb(label, `data-set="${k}" data-v="${v}"`, settings[k] === v)).join('')}</span>`;
  $('set').innerHTML = win('選項', `<div class="opt"><span class="k">BGM</span><input type="range" data-vol="bgm" min="0" max="1" step="0.01" value="${settings.bgm}"></div>` +
    `<div class="opt"><span class="k">Effect</span><input type="range" data-vol="sfx" min="0" max="1" step="0.01" value="${settings.sfx}"></div>` +
    `<div class="opt"><span class="k">解析度</span>${seg('res', RES)}</div><div class="muted small" style="margin:-4px 0 4px 56px">場地畫的解析度；低一點比較順</div>` +
    `<div class="opt"><span class="k">速度</span>${seg('speed', SPEED)}</div>` +
    `<div class="opt"><span class="k">頭像列</span>${seg('strip', [[true, '顯示'], [false, '不顯示']])}</div>` +
    `<div class="opt"><span class="k">戰鬥紀錄</span>${seg('blog', [[true, '顯示'], [false, '不顯示']])}</div>` +
    `<div class="opt"><span class="k">離線</span><div id="set-off"></div></div>` +
    `<div class="opt"><span class="k">素材</span><div id="set-assets"></div></div>` +
    (version ? `<div class="opt"><span class="k">版本</span><span class="muted small">${esc(version.date)} · ${esc(version.hash)}</span></div>` : '') +
    ((dbg => dbg + `<div class="opt"><span class="k">${dbg ? '' : 'Debug'}</span>${rb(`錯誤紀錄（${ERRORS.length}）`, 'id="set-errs"')}</div>`)(debugHtml())),
    // (回標題 here, by request, wherever the game is but the title itself)
    ($('s-title').hidden || $('s-title').classList.contains('back') ? rb('回標題', 'id="set-title"') + '<span class="grow"></span>' : '') + rb('關閉', 'id="set-close"'), 'dlg', true);
  $('set').querySelector('.x').onclick = () => showSettings(false);
  $('set').querySelector('.win').style.width = '300px';
  for (const b of $('set').querySelectorAll('[data-set]')) b.onclick = () => {
    const k = b.dataset.set, v = ['strip', 'blog'].includes(k) ? b.dataset.v === 'true' : +b.dataset.v;
    settings[k] = v;
    store.set(SET_KEY, settings);
    if (k === 'res') A.setResolution(v);
    showSettings(true);
  };
  for (const el of $('set').querySelectorAll('[data-vol]')) {
    el.oninput = () => { settings[el.dataset.vol] = +el.value; if (el.dataset.vol === 'bgm') playBgm(); };
    el.onchange = () => { store.set(SET_KEY, settings); if (el.dataset.vol === 'sfx') LOOK.playSound('_hit_sword.wav'); };  // (a sound to hear it by)
  }
  offlineShown();
  assetsShown();
  self.Packs?.usage?.().then(u => { ASSETS.usage = u; assetsShown(); });  // (as it is now)
  debugInit();
  $('set-errs').onclick = showErrors;
  $('set-close').onclick = () => showSettings(false);
  if ($('set-title')) $('set-title').onclick = () => { showSettings(false); title(); };
}

// 選項's Debug, 錯誤紀錄 (by request): the errors kept (ERRORS), the latest first, each with its time; 清除, 返回 選項
function showErrors() {
  const at = d => d.toLocaleTimeString('zh-TW', { hour12: false });
  $('set').innerHTML = win(`錯誤紀錄（${ERRORS.length}）`, ERRORS.length ?
    ERRORS.map(e => `<div style="border-bottom:1px solid var(--line, #ccd);padding:6px 0"><div class="muted small">${at(e.at)}</div>` +
      `<div class="small" style="white-space:pre-wrap;word-break:break-all">${esc(e.text)}</div></div>`).join('') :
    '<div class="muted">沒有錯誤</div>', rb('清除', 'id="err-clear"') + '<span class="grow"></span>' + rb('返回', 'id="err-back"'), 'dlg', true);
  $('set').querySelector('.win').style.width = '300px';
  const body = $('set').querySelector('.wb');
  if (body) { body.style.maxHeight = '60vh'; body.style.overflow = 'auto'; }
  $('set').querySelector('.x').onclick = () => showSettings(false);
  $('err-clear').onclick = () => { ERRORS.length = 0; showErrors(); };
  $('err-back').onclick = () => showSettings(true);
}

// ---------- debug ----------
// (by request, to try changing jobs without the maps before) at the map ahead, 設定's Debug: 跳到 第 n 關 (one after
// the map ahead on), each of the party levelled up as the maps between would have (a base and a job level a map; a
// recruit changing jobs on the way at its changeAt), its new points spent by its builds (the leader's by its job's
// first ones, the builds left 自訂: with 主角配點 自動, else left to spend); 重抽招募, recruits anew for the map ahead;
// 重抽生命體, another homunculus;
// 加錢, zeny added; 重置素質 (resetStats); and 換關卡鏈 (switchChain)
let debugAuto = true;
const atPrep = () => !!(G && !G.train && !G.view && !run && prepChanged && !$('s-prep').hidden);
const debugHtml = () => canRevive() ? `<div class="opt"><span class="k">Debug</span>${rb('回城鎮繼續', 'id="dbg-revive"')}</div>` : !atPrep() ? '' :
  `<div class="opt"><span class="k">Debug</span><span>跳到第 <input type="number" id="dbg-n" min="${noOf(G) + 1}" value="${Math.max(noOf(G) + 1, 40)}" style="width:4em"> 關 ${rb('跳', 'id="dbg-go"')}</span></div>` +
  `<div class="opt"><span class="k"></span><span class="seg">${rb('主角自動配點', 'data-dbg="1"', debugAuto)}${rb('自己配', 'data-dbg="0"', !debugAuto)}</span></div>` +
  `<div class="opt"><span class="k"></span>${rb('重抽招募', 'id="dbg-rec"')}</div>` +
  `<div class="opt"><span class="k"></span>${rb('重置素質', 'id="dbg-stats"')}</div>` +
  (W.chars.some(c => c.homun) ? `<div class="opt"><span class="k"></span>${rb('重抽生命體', 'id="dbg-homun"')}</div>` : '') +
  `<div class="opt"><span class="k"></span><span>加錢 <input type="number" id="dbg-z" min="1" value="10000" style="width:6em"> z ${rb('加', 'id="dbg-zgo"')}</span></div>` +
  `<div class="opt"><span class="k"></span><span>換關卡鏈 <select class="rs" id="dbg-chain">${chains.map(x => `<option value="${esc(x.file)}"${x.file === G.chain ? ' selected' : ''}>${esc(chainName(x.file))}</option>`).join('')}</select> ${rb('換', 'id="dbg-chgo"')}</span></div>`;
function debugInit() {
  if ($('dbg-revive')) $('dbg-revive').onclick = () => { showSettings(false); if (canRevive()) reviveTown(); };
  if (!$('dbg-go')) return;
  for (const b of $('set').querySelectorAll('[data-dbg]')) b.onclick = () => { debugAuto = b.dataset.dbg === '1'; showSettings(true); };
  $('dbg-go').onclick = () => { const n = Math.trunc(+$('dbg-n').value); if (n > noOf(G)) { showSettings(false); jumpTo(n); } };
  $('dbg-chgo').onclick = () => { const f = $('dbg-chain').value; if (f && f !== G.chain) { showSettings(false); switchChain(f); } };
  // (by request) 加錢: zeny added to the party's, the map ahead drawn again (its shop with it)
  $('dbg-zgo').onclick = () => { const z = Math.trunc(+$('dbg-z').value); if (z > 0) { G.zeny += z; put(); showSettings(false); prep(); } };
  $('dbg-stats').onclick = () => { showSettings(false); resetStats(); };
  // (by request) 重抽生命體: each of the party's homunculus another of the four (sim.rerollHomun), one out in town
  // swapped where it stands, its level worked out again (homunRegrow)
  if ($('dbg-homun')) $('dbg-homun').onclick = () => { showSettings(false); for (const c of W.chars) { sim.rerollHomun(c, townT); homunRegrow(c); } keep(); prepTab = null; prep(); };
  $('dbg-rec').onclick = () => { showSettings(false); endRecruit(); G.recruits = makeRecruits(); recCame = false; recGone = []; put(); prepTab = null; prep(); };
}
// (by request) 換關卡鏈: the game goes on through chain `file` from the party's level as it is (the maps are by base
// level), numbered as that chain numbers them (G.off: its first map 第 1 關); the map ahead planned anew, normal
async function switchChain(file) {
  allocClose?.(); endRecruit();
  await useChain(file);
  G.chain = file; G.off = chainStart(chain).blv - 1;
  G.plan = null; G.hard = false;
  keep();
  prepTab = null;
  prep();
}
// (by request) 重置素質: every one of the party's stat points taken back, the recruits' spent again on their builds,
// the leader's as 跳到 spends them (主角自動配點: its job's first build; 自己配: left to spend)
function resetStats() {
  allocClose?.();
  W.chars.forEach((c, i) => {
    for (const s of B.STATS) c.stats[s] = 1;
    if (i) sim.refitStats(c);
    else if (debugAuto) {
      const { build } = c;
      c.build = sim.defaultBuild(c.look.job);
      sim.autoStats(c);
      c.build = build;
    }
    sim.calc(c);
  });
  keep();
  prepTab = null;
  prep();
}
function jumpTo(n) {
  const d = n - noOf(G);
  allocClose?.(); endRecruit();
  W.chars.forEach((c, i) => {
    const jj = sim.jobFor(c), two = jj.tier >= 2;
    // (its homunculus the EXP the maps skipped would have given it: homunBonds)
    if (c.homun?.lv != null) for (let b = c.blv; b < Math.min(jj.maxBase, c.blv + d); b++) sim.homunGain(c, Math.floor((jj.baseExp[b - 1] || 0) * HOMUN_GROW.share));
    const p = (two ? (c.firstJlv || 50) - 1 : 0) + c.jlv - 1 + d;  // (job levels from job 1)
    c.blv = Math.min(jj.maxBase, c.blv + d); c.bexp = 0; c.jexp = 0;
    if (!two && c.second && c.changeAt && p + 1 >= c.changeAt) {
      c.jlv = c.changeAt;
      if (i) sim.autoSkills(c);
      changeTo(c, c.second);
      c.jlv = Math.min(50, p - c.changeAt + 2);
    } else c.jlv = Math.min(jj.maxJob, two ? p - (c.firstJlv || 50) + 2 : p + 1);
    if (i) { sim.refitStats(c); sim.autoSkills(c); }
    else if (debugAuto) {
      const { build, skillBuild } = c;
      c.build = sim.defaultBuild(c.look.job); c.skillBuild = sim.defaultSkillBuild(c.look.job);
      sim.autoStats(c); sim.autoSkills(c);
      c.build = build; c.skillBuild = skillBuild;
    }
    sim.calc(c);
  });
  W.chars.forEach(sim.homunRefresh);
  G.level += d; G.plan = null; G.hard = false;
  G.base = leaderBase();
  keep();
  prepTab = null;
  prep();
}

// ---------- music ----------
// the map's music (viewer/bgm.json, as the viewer plays it; name: a map's, or an .mp3's path), at the BGM setting.
// Played through Web Audio, the file decoded and looped (gapless) through a gain (by request: iOS does not let a
// page set an <audio>'s volume, so the slider did nothing but at 0), on a context of its own made on a tap (iOS lets
// one start only within a click / touchend) and closed as the page goes into the background (one back from there
// may play nothing on iOS: look.js); the file is fetched whole, no range requests, so sw.js keeps it for offline play.
// Getting to another place (a map, a town, a room, the title) its music plays from its start, the one before cut at
// once (by request: no fades there). In town, a tab opened or a map picked, one fades in as the other fades out (by
// request), the one before going on till the new one is decoded, and each goes on from where it was left (by request:
// music.left { path: s into it }, till the next place); so does one put away (the page in the background, the BGM
// slider at 0). Setting off (出發, 開戰) it fades back to the town's first (by request), which plays till the map.
let bgmOf = null, bgmName = null;
// {map: its music} (viewer/bgm.json: scripts/map2gltf.py), once loaded
const bgmTable = () => bgmOf ??= fetch('../viewer/bgm.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
// gain: the BGM setting's; now: the track playing { path, buf, src, gain (its own, for the fades), t0 }; key: what was
// asked for last (its paths), asked: that asking (another one since: what it loads is let go), loading: it is not there
// yet; out: the ones fading out; cue: the next place's, loaded ahead { key, track: a promise of it } (setOffBgm)
const music = { ctx: null, gain: null, now: null, key: '', asked: null, loading: false, left: {}, out: new Set(), cue: null };
// a change's fades, s; and how long a pick stays before its music is loaded, ms (the MVPs flicked through: a song
// decoded takes some 80 MB, so not one for each passed)
const BGM_FADE = 0.5, BGM_SETTLE = 150;  // (quick: by request)
function musicCtx() {
  const m = music;
  if (!m.ctx || m.ctx.state === 'closed') {
    m.ctx = new (window.AudioContext || window.webkitAudioContext)();
    m.gain = m.ctx.createGain();
    m.gain.gain.value = vol(settings.bgm);
    m.gain.connect(m.ctx.destination);
    if (m.now) m.now.src = null;
  }
  if (m.ctx.state !== 'running') m.ctx.resume().catch(() => {});
}
// where the track playing is kept, to go on from there (see above)
function keepPlace() {
  const m = music, tr = m.now;
  m.left[tr.path] = (m.ctx.currentTime - tr.t0) % tr.buf.duration;
}
// the track playing let go of, fading out
function fadeMusic() {
  const m = music, tr = m.now;
  if (tr?.src) keepPlace();
  m.now = null;
  if (!tr?.src) return;
  const g = tr.gain.gain, t = m.ctx.currentTime;
  try {
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);  // (from where it is: it may be fading in still)
    g.linearRampToValueAtTime(0, t + BGM_FADE);
    m.out.add(tr);
    tr.src.onended = () => { m.out.delete(tr); tr.gain.disconnect(); };
    tr.src.stop(t + BGM_FADE);
  } catch (e) {}
}
// the music stopped where it is, to go on from there (see above)
function pauseMusic() {
  const m = music, tr = m.now;
  if (!tr?.src) return;
  keepPlace();
  try { tr.src.stop(); } catch (e) {}
  tr.src = null;
}
// music.now started, if it is not playing and may
function startMusic() {
  const m = music, tr = m.now;
  if (!tr || tr.src || m.loading || !m.ctx || m.ctx.state === 'closed' || !vol(settings.bgm) || document.hidden) return;
  tr.src = m.ctx.createBufferSource();
  tr.src.buffer = tr.buf;
  tr.src.loop = true;
  tr.gain = m.ctx.createGain();
  tr.src.connect(tr.gain);
  tr.gain.connect(m.gain);
  const t = m.ctx.currentTime, at = m.left[tr.path] || 0;
  if (tr.fade) { tr.gain.gain.setValueAtTime(0, t); tr.gain.gain.linearRampToValueAtTime(1, t + BGM_FADE); }
  tr.fade = false;
  tr.src.start(0, at);
  tr.t0 = t - at;
}
// the files a music's name (or names) stands for, table the maps' (bgmTable)
const bgmPaths = (name, table) => [name].flat().map(x => x && (/\.mp3$/.test(x) ? x : table[x])).filter(Boolean);
// the first of `paths` there is a file for, decoded, as a track (music.now if it is that one), or null; given up once
// !still()
async function loadTrack(paths, still = () => true) {
  for (const p of paths) {
    if (music.now?.path === p) return music.now;
    const file = await fetch(LOOK.url(p)).then(r => r.ok ? r.arrayBuffer() : null).catch(() => null);
    if (!still()) return null;
    const buf = file && await new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 1, 44100).decodeAudioData(file).catch(() => null);
    if (!still()) return null;
    if (buf) return { path: p, buf, src: null };
  }
  return null;
}
// Setting off for where `name` plays: the town's music again meanwhile, and that loaded ahead, to start as the party
// gets there (playBgm)
async function setOffBgm(name) {
  playBgm(G.town ? G.town.map : null, 'fade');
  const paths = bgmPaths(name, await bgmTable());
  if (vol(settings.bgm)) music.cue = { key: paths.join(), track: loadTrack(paths).then(tr => tr && { path: tr.path, buf: tr.buf, src: null }) };
}
// The music asked for (name: or several, the first there is a file for: 對戰's, which a pack made before it was listed
// lacks); none: what was asked for last, as it may play now (a tap, the slider, the page back). how: 'fade' in town
// (see above), else a place got to.
async function playBgm(name, how = 'cut') {
  if (name === undefined) { name = bgmName; how = null; }
  bgmName = name;
  const table = await bgmTable(), m = music, v = vol(settings.bgm);
  if (bgmName !== name) return;  // (another asked for meanwhile)
  const paths = bgmPaths(name, table), key = paths.join();
  if (how === 'cut') {
    const was = m.now;
    pauseMusic();
    for (const tr of m.out) { try { tr.src.stop(); } catch (e) {} }
    m.left = {};
    if (m.cue?.key !== key) m.cue = null;
    // (its file kept decoded if it is what plays there too)
    m.now = was && paths.includes(was.path) ? { path: was.path, buf: was.buf, src: null } : null;
  }
  if (m.gain) m.gain.gain.value = v;
  if (paths.length && (!v || document.hidden)) { pauseMusic(); return; }
  if (key !== m.key) {
    const asked = m.asked = {};
    m.key = key;
    m.loading = false;
    if (!paths.length) { fadeMusic(); return; }
    if (m.now?.path !== paths[0]) {
      m.loading = true;
      if (m.now?.src) await sleep(BGM_SETTLE);
      if (m.asked !== asked) return;
      const cue = m.cue?.key === key ? m.cue : null;
      if (cue) m.cue = null;
      const next = await cue?.track || await loadTrack(paths, () => m.asked === asked);
      if (m.asked !== asked) return;
      m.loading = false;
      if (next !== m.now) {
        if (next) next.fade = !!m.now?.src;
        fadeMusic();
        m.now = next;
      }
    }
  }
  startMusic();
}
for (const ev of ['click', 'touchend', 'keydown'])
  document.addEventListener(ev, () => { if (bgmName && vol(settings.bgm)) { musicCtx(); playBgm(); } }, { capture: true, passive: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && music.ctx) { pauseMusic(); music.ctx.close().catch(() => {}); music.ctx = null; }
  playBgm();  // (back: on the next tap, which makes the context anew)
});

// ---------- offline ----------
// sw.js (the game's own, apart from the viewer's) keeps the game and what it loads. Service workers need https
// (serve.sh's port 8443) or localhost; on localhost, this Mac itself, it stays off (sprites rebuilt here should show
// at once) unless localStorage ro-sw is '1', for testing, as in the viewer. Once it is on, all that every level chain
// (chains.json's, all their maps) can show is saved in the background, its progress under 選項 › 離線 (by request): the six first jobs'
// bodies and weapons, every hairstyle in every colour, the chain's monsters (and what they summon or turn into),
// their floors (and the textures those name) and minimaps, the drops, the effects, sounds and icons, the cards' illustrations, and the music of
// the towns, job change rooms, title and training ground (by request; not the maps', about 110 MB more). It goes through viewer/save.js (a sprite a request, serve.sh's /bundle) into sw.js's
// game-assets; what is saved already is skipped, so one cut off goes on where it stopped, and OFF_KEY remembers a
// finished one (how many there were).
const OFF_KEY = 'ro-game-offline';
const OFFLINE = { on: false, total: 0, done: 0, running: false, failed: false };
function offlineInit() {
  let test = null;
  try { test = localStorage.getItem('ro-sw'); } catch (e) {}
  OFFLINE.on = 'serviceWorker' in navigator && (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || test === '1');
  if (!OFFLINE.on) {  // (one left from testing here would keep serving saved files)
    if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration('./').then(r => r && r.unregister());
    return;
  }
  // (how the registering went, for 明細: its error, or the worker that came of it ending up 'redundant' — it failed
  // to install — and what sw.js says went wrong)
  navigator.serviceWorker.register('sw.js').then(reg => {
    const w = reg.installing;
    w?.addEventListener('statechange', () => { if (w.state === 'redundant') OFFLINE.regError = '新的 service worker 安裝失敗（redundant）'; });
  }).catch(err => { OFFLINE.regError = `註冊失敗：${err && (err.name + ' ' + err.message) || err}`; console.warn('service worker', err); });
  try { new BroadcastChannel('ro-sw').onmessage = e => { if (e.data?.installError) OFFLINE.installError = e.data.installError; }; } catch (e) {}
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();  // ask not to be evicted
}
// the game's assets (needs.js; every level chain a game can be on, chains.json's, not only the one a new game takes)
let needs = null;
function needList() {
  return needs ||= (async () => {
    const chainsAll = (await Promise.all(chains.map(c => loadChain(c.file).catch(() => null)))).filter(Boolean);
    const npcs = await fetch('../viewer/npcs.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
    return gameNeeds({ db, index: INDEX, chains: chainsAll, floors: FLOORS, npcs, bgm: await bgmTable(), sim, MOUNT: LOOK.MOUNT,
      HIT_SOUND: LOOK.HIT_SOUND, secondJobsOf, effects: E.effectNeeds(), stage: stage.stageNeeds(), states: STATES });
  })();
}
const OFF_CONTROLLED = 'serviceWorker' in navigator && !!navigator.serviceWorker.controller;  // (sw.js had the page from its start)
// A page sw.js does not have yet (the first visit to this scope, or the reload after a first import while the worker
// was still installing) with packs kept: its /assets/ go to the server, which has none (GitHub Pages), and come back
// empty, the title's logo too, till a reload (by report). So the start waits for the worker to take the page (it
// does once installed: skipWaiting, clients.claim); one taking longer than FIRST_WAIT (a slow network: it saves every
// file of the build first) is not waited for, and the page is loaded again once it takes it, if still at the title.
const FIRST_WAIT = 20000;
async function firstControl() {
  const sw = navigator.serviceWorker;
  if (!OFFLINE.on || !sw || sw.controller || !self.Packs) return;
  const packs = await Packs.status().then(st => st.packs.length).catch(() => 0);
  if (!packs || sw.controller) return;
  bootStep('第一次開啟：準備從素材包讀取');
  const took = await new Promise(ok => { sw.addEventListener('controllerchange', () => ok(true), { once: true }); setTimeout(ok, FIRST_WAIT, false); });
  // (index.html's own images, the title's logo, were asked for before: again, past the worker now)
  if (took) {
    for (const i of document.querySelectorAll('img')) if (i.complete && !i.naturalWidth && i.src) i.src = i.src.replace(/\?.*$/, '') + '?again';
    return;
  }
  // (still starting or at the title: not in a game, which a reload would cut)
  const inGame = () => [...document.querySelectorAll('.screen')].some(s => !s.hidden && s.id !== 's-title');
  sw.addEventListener('controllerchange', async () => { await notPicking(); if (!inGame()) location.reload(); }, { once: true });
}
async function saveOffline() {
  if (!OFFLINE.on || OFFLINE.running) return;
  if (!navigator.serviceWorker.controller)  // the first visit: the worker takes the page once installed
    await new Promise(ok => navigator.serviceWorker.addEventListener('controllerchange', ok, { once: true }));
  if (ASSETS.packs.length) return;  // (the packs have them: nothing to download)
  const need = await needList();
  const sprites = need.sprites;  // folder → with its dye/ colours
  const glbs = need.files.filter(f => /^map\/arena\//.test(f)).map(f => '../assets/' + f.split('/').map(encodeURIComponent).join('/'));
  const files = need.files.filter(f => !/^map\/arena\//.test(f));
  const mark = sprites.size + ':' + files.length + ':' + glbs.length;
  if (store.get(OFF_KEY) === mark) return;
  // sw.js told it is saving (none of its NET_WAIT then), again every few seconds while it goes
  let said = 0;
  const saying = () => { if (Date.now() - said > 3000) { said = Date.now(); navigator.serviceWorker.controller?.postMessage('saving'); } };
  saying();
  // the effects first (textures, STR files and their sounds), through effects.js itself, sw.js keeping them: their
  // requests are in the queue ahead of the rest, done long before it
  import('../viewer/effects.js').then(E => Object.keys(E.EFFECTS).forEach(E.preload)).catch(() => {});
  Object.assign(OFFLINE, { running: true, failed: false, done: 0, total: glbs.length + sprites.size });
  offlineShown();
  // first the floors, through sw.js (which keeps them), each read for the textures it names (map/tex/…, by its
  // images' uris): those are saved with the rest
  const tex = new Set();
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < glbs.length && !OFFLINE.failed) {
      const u = new URL(glbs[next++], location.href);
      try {
        const r = await fetch(u);
        if (!r.ok) { OFFLINE.done++; continue; }  // (one the server does not have: passed over)
        const b = await r.arrayBuffer(), n = new DataView(b).getUint32(12, true);
        for (const im of JSON.parse(new TextDecoder().decode(new Uint8Array(b, 20, n))).images || [])
          if (im.uri) tex.add(decodeURIComponent(new URL(im.uri, u).pathname).slice(1));
      } catch (e) { OFFLINE.failed = true; }
      OFFLINE.done++;
      saying();
      offlineShown();
    }
  }));
  if (OFFLINE.failed) { OFFLINE.running = false; offlineShown(); return; }
  const worker = new Worker('../viewer/save.js'), before = glbs.length;
  worker.onmessage = ({ data: st }) => {
    Object.assign(OFFLINE, st, { done: before + st.done, total: before + st.total });
    saying();
    if (st.finished) {
      worker.terminate();
      OFFLINE.running = false;
      // (on the first visit, the effects the page loaded before sw.js had it were not kept, and effects.js does not
      // load them again: not marked done, so the next visit goes over it again, what is saved skipped, those saved)
      if (!st.failed) store.set(OFF_KEY, OFF_CONTROLLED ? mark : 'fx:' + mark);
    }
    offlineShown();
  };
  worker.postMessage({ sprites: [...sprites], files: files.concat([...tex]), wav: INDEX.wav, cache: 'game-assets' });
}
// ---------- the asset packs (issue #9: the player's own client made into packs, scripts/pack.py) ----------
// imported here (選項 › 素材, or the title's button while assets are lacking) into the browser (viewer/packs.js),
// sw.js answers /assets/ out of them. Lacking: what the game needs (needList) that no pack has, or a pack has
// from an older recipe (manifests/revs.json); with no pack, assets the server has (serve.sh: assets/) lack nothing.
// Only with sw.js (OFFLINE.on): on this computer (localhost) serve.sh hands out assets/ and packs/ itself.
const ASSETS = { packs: [], missing: 0, old: 0, server: true, busy: null, error: null, usage: null, list: null, swBroken: null };
async function assetCheck() {
  if (!OFFLINE.on || !self.Packs) return;
  const need = await needList();
  const paths = [...need.files, ...[...need.sprites.keys()].map(f => f + '/act.json')];
  const revs = await fetch('../manifests/revs.json').then(r => r.ok ? r.json() : {}).catch(() => ({}));
  // (the townsfolk's bodies asked of the packs too, though not needed: folk whose body they lack do not come)
  const known = new Set(paths), more = new Set(folk.bodyPaths().map(p => p + '/act.json').filter(p => !known.has(p)));
  const [st, usage] = await Promise.all([Packs.status([...paths, ...more], revs), Packs.usage ? Packs.usage() : null]);
  folk.setLacking(st.packs.length ? st.missing.filter(p => p.endsWith('/act.json')).map(p => p.slice(0, -'/act.json'.length)) : []);
  st.missing = st.missing.filter(p => !more.has(p));
  st.old = st.old.filter(p => !more.has(p));
  Object.assign(ASSETS, { packs: st.packs, missing: st.missing.length, old: st.old.length, usage });
  if (st.missing.length) console.warn('素材包沒有的', st.missing.slice(0, 50));
  // (no pack: the server's, if it has them; a HEAD, past sw.js)
  if (!st.packs.length) ASSETS.server = await fetch('../assets/png/ui/logo.png', { method: 'HEAD', cache: 'no-store' }).then(r => r.ok).catch(() => false);
  assetsShown();
}
function importPacks() {
  pickFiles(async files => {
    ASSETS.error = null;
    ASSETS.busy = '讀取中…';
    assetsShown();
    try {
      // (sw.js lets go of the packs it has open first: the old ones are removed to make room)
      navigator.serviceWorker.controller?.postMessage('packs');
      await Packs.importPacks(files, st => { ASSETS.busy = `${st.step} ${st.file} ${Math.floor(st.at * 100)}%`; assetsShown(); });
      navigator.serviceWorker.controller?.postMessage('packs');
    } catch (e) {
      ASSETS.error = e.message || String(e);
    }
    ASSETS.busy = null;
    // (the first assets this page has: what it asked for before, failed, is asked for again)
    if (!ASSETS.error && !ASSETS.packs.length && !ASSETS.server) return location.reload();
    await assetCheck().catch(() => {});
    assetsShown();
  }, '.zip,application/zip');
}
// the title's line (only while assets are lacking) and 選項 › 素材
// ---------- the service worker kept right (by report: on iOS Chrome an old one stayed on, past the deploys, answering
// /assets/ without the packs: a pack imported whole and nothing of it reaching the game) ----------
const SW_VERSION = 4;  // (sw.js's, the same number)
const SW_RESET = 'ro-sw-reset';  // sessionStorage: this tab reset it once already (no reload loop)
// the worker's answer to 'diag' ({ version, logo, error }), or null when it gives none in time (an older one)
function askWorker(c, wait = 3000) {
  const ch = new MessageChannel();
  return new Promise(ok => { ch.port1.onmessage = e => ok(e.data); c.postMessage('diag', [ch.port2]); setTimeout(() => ok(null), wait); });
}
// why the game cannot get the packs' files through the worker, or null when it can (or there is no telling: the
// packs have no title logo). Asked only with packs kept.
async function workerTrouble() {
  const sw = navigator.serviceWorker;
  if (!(await Packs.file('png/ui/logo.png').catch(() => null))) return null;
  // (just installed: it takes the page in a moment, clients.claim)
  if (!sw.controller) await new Promise(ok => { sw.addEventListener('controllerchange', ok, { once: true }); setTimeout(ok, 5000); });
  const c = sw.controller;
  if (!c) return '沒有 service worker 控制這頁';
  const d = await askWorker(c);
  if (!d) return 'service worker 沒回應';
  if (d.version !== SW_VERSION) return `service worker 是第 ${d.version ?? '?'} 版`;
  const r = await fetch('../assets/png/ui/logo.png', { cache: 'no-store' }).catch(() => null);
  if (!r || !r.headers.get('X-From-Pack')) return '素材不是從素材包讀的';
  return null;
}
// the workers gone, their caches too (the packs and saves stay), and the page loaded again: a new one installs
// (each step given 3 s at most, by report: on Safari one could hang and the page was never loaded again)
async function resetWorker() {
  const soon = p => Promise.race([p.catch(() => {}), new Promise(ok => setTimeout(ok, 3000))]);
  const regs = await soon(navigator.serviceWorker.getRegistrations()) || [];
  await soon(Promise.all(regs.map(r => r.unregister())));
  // (this scope's builds, sw.js SHELL: a preview's or the live game's, not the other's)
  const scope = new URL('./', location.href).pathname, names = await soon(caches.keys()) || [];
  await soon(Promise.all(['game-shell', 'game-assets', ...names.filter(n => n.startsWith('game-shell-') && n.endsWith('@' + scope))].map(n => caches.delete(n))));
  location.reload();
}
// A new build (sw.js, deployed: by request, issue 54): installed while another is on, it waits, every file saved.
// The title checks for one at the start, saying so (by request: 正在檢查新版本…, then 正在下載新版本… while it is
// saved), and takes it at once (it takes over, the page loaded again on it) — nothing shown when there is none or the
// check fails. Not in the middle of a game (a reload would cut it): one found after the title was left is taken on
// the way back to it (swPending, title()), or at the next start (reg.waiting). One replacing a worker from before
// builds (SW_VERSION 3 and older, network first: nothing of an older build to keep the page on) takes over at once.
let swPending = null;
function swUpdates() {
  const sw = navigator.serviceWorker;
  if (!OFFLINE.on || !sw || !sw.controller) return;  // (the first visit: the worker just installing is the newest)
  const line = $('t-update');
  const say = t => { line.hidden = !t; line.textContent = t || ''; };
  let taken = false;
  const take = async w => {
    if (!w || taken) return;
    const d = await askWorker(sw.controller);
    if (!d || !(d.version >= SW_VERSION)) { taken = true; say(''); w.postMessage('skip'); return; }
    swPending = async () => {
      await notPicking();
      if ($('s-title').hidden || taken) return;
      taken = true; swPending = null;
      say('更新到新版本…');
      sw.addEventListener('controllerchange', () => location.reload(), { once: true });
      w.postMessage('skip');
      setTimeout(() => location.reload(), 5000);  // (one that never takes over: the page loaded again anyway)
    };
    if ($('s-title').hidden) say('');
    swPending();
  };
  const installing = w => {
    if (!w) return false;
    if (w.state === 'installed') { take(w); return true; }
    say('正在下載新版本…');
    w.addEventListener('statechange', () => {
      if (w.state === 'installed') take(w);
      else if (w.state === 'redundant') say('');  // (it failed to install: the old one stays, nothing to offer)
    });
    return true;
  };
  sw.getRegistration('./').then(async reg => {
    if (!reg) return;
    if (reg.waiting) return take(reg.waiting);  // (saved on an earlier visit)
    reg.addEventListener('updatefound', () => installing(reg.installing));
    if (reg.installing) return installing(reg.installing);  // (the browser's own check, on opening the page, found it)
    say('正在檢查新版本…');
    // (a check that never answers, a slow network: given up on after a while, the browser checking again next time)
    await Promise.race([reg.update(), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 15000))]).catch(() => {});
    if (!installing(reg.installing) && !reg.waiting) say('');
    else if (reg.waiting) take(reg.waiting);
  }).catch(() => say(''));
}
// at the start, with packs kept: a worker that cannot hand their files out is first asked to update itself (a new
// one takes the page: sw.js skipWaiting, clients.claim), then, still wrong, reset once (resetWorker) — once a tab: one
// still wrong after that is left, the title saying so (ASSETS.swBroken; 選項 › 素材 › 重設程式, 明細)
async function swHeal() {
  let flag = null;
  try { flag = sessionStorage.getItem(SW_RESET); } catch (e) {}
  let why = await workerTrouble();
  if (why) {
    console.warn('service worker', why, '→ 更新');
    const sw = navigator.serviceWorker, reg = await sw.getRegistration('./').catch(() => null);
    const changed = new Promise(ok => { sw.addEventListener('controllerchange', ok, { once: true }); setTimeout(ok, 8000); });
    // (a new one installed waits now, sw.js: told to take over)
    if (reg) { await reg.update().catch(() => {}); (reg.waiting || reg.installing)?.postMessage('skip'); await changed; }
    why = await workerTrouble();
  }
  if (!why) {
    try { sessionStorage.removeItem(SW_RESET); } catch (e) {}
    if (ASSETS.swBroken) { ASSETS.swBroken = null; assetsShown(); }
    return;
  }
  if (!flag) {
    await notPicking();
    console.warn('service worker', why, '→ 重設');
    try { sessionStorage.setItem(SW_RESET, '1'); } catch (e) {}
    return resetWorker();
  }
  ASSETS.swBroken = why;
  assetsShown();
}
// 明細's lines on the service worker: which one has the page, the registrations, and a file asked for the way the game asks
async function workerLines() {
  const L = [], sw = navigator.serviceWorker;
  if (!sw) return ['<span class="bad">沒有 service worker</span>'];
  const c = sw.controller;
  L.push(c ? `控制頁面：${esc(c.scriptURL.replace(location.origin, ''))}（${c.state}）` : '<span class="bad">沒有 service worker 控制這頁</span>');
  if (OFFLINE.regError) L.push(`<span class="bad">${esc(OFFLINE.regError)}</span>`);
  if (OFFLINE.installError) L.push(`<span class="bad">${esc(OFFLINE.installError)}</span>`);
  for (const r of await sw.getRegistrations().catch(() => [])) {
    const st = ['installing', 'waiting', 'active'].filter(k => r[k]).map(k => `${k} ${r[k].state}`).join('、');
    L.push(`註冊 ${esc(r.scope.replace(location.origin, ''))}：${st || '無'}`);
  }
  const r = await fetch('../assets/png/ui/logo.png', { cache: 'no-store' }).catch(e => e);
  L.push(r instanceof Response ? `讀標題圖：${r.status}${r.headers.get('X-From-Pack') ? '，從素材包' : '，不是從素材包'}` : `讀標題圖失敗：${esc(String(r))}`);
  const page = await Packs.file('png/ui/logo.png').catch(e => e);
  L.push(`頁面直接讀素材包：${page instanceof Blob ? mb(page.size) + '（' + page.size + ' bytes）' : esc(String(page))}`);
  if (c) {
    const ch = new MessageChannel();
    const d = await askWorker(c);
    L.push(d ? `service worker 第 ${esc(String(d.version ?? '?'))} 版（頁面要第 ${SW_VERSION} 版），讀素材包：${esc(String(d.logo))}；錯誤 ${esc(String(d.error))}${d.installError ? '；' + esc(d.installError) : ''}` : '<span class="bad">service worker 沒回應（舊版？）</span>');
  }
  return L;
}
const mb = n => n >= 1e9 ? (n / 1e9).toFixed(1) + ' GB' : Math.round(n / 1e6) + ' MB';
function assetsShown() {
  const A = ASSETS, packs = A.packs, lack = !packs.length ? (A.server ? 0 : -1) : A.missing + A.old;
  const day = s => s ? s.slice(0, 10) : '';
  const what = A.busy ? `<span class="small">${esc(A.busy)}</span>`
    : A.error ? `<span class="small bad">${esc(A.error)}</span>`
    : A.swBroken ? `<span class="small bad">素材讀不到（${esc(A.swBroken)}）：選項 › 素材 › 重設程式</span>`
    : lack < 0 ? '<span class="small">還沒有素材：匯入素材包</span>'
    : packs.length && A.missing ? `<span class="small bad">素材包缺 ${A.missing} 個檔${A.old ? `、${A.old} 個是舊版` : ''}：做一份新的再匯入</span>`
    : packs.length && A.old ? `<span class="small bad">素材包有 ${A.old} 個檔是舊版：做一份新的再匯入</span>`
    : '';
  const t = $('t-assets');
  if (t) {
    t.hidden = !OFFLINE.on || !(A.busy || A.error || A.swBroken || lack);
    t.innerHTML = what + ' ' + (A.busy ? '' : rb('匯入素材', 'id="t-import"'));
    if ($('t-import')) $('t-import').onclick = importPacks;
  }
  const el = $('set-assets');
  if (!el) return;
  el.innerHTML = !OFFLINE.on ? '<span class="muted small">這台電腦直接從 server 讀素材（assets/、packs/）</span>'
    : (what || (packs.length ? `<span class="small">${packs.map(p => `${esc(p.name)} ${day(p.made)}${p.parts > 1 ? `（${p.part}/${p.parts}）` : ''}・${p.count} 個檔`).join('<br>')}</span>`
      : '<span class="muted small">從 server 讀</span>')) +
    // (what the browser holds for this site: leftovers no pack lists show here, and 清除 takes them too)
    (A.usage?.usage != null ? `<br><span class="muted small">瀏覽器存了 ${mb(A.usage.usage)}${A.usage.quota ? `／可用 ${mb(A.usage.quota)}` : ''}</span>` : '') +
    (A.busy ? '' : ' ' + rb('匯入', 'id="as-import"') + rb('清除', 'id="as-clear"') + (self.Packs?.inventory ? rb('明細', 'id="as-list"') : '') + rb('重設程式', 'id="as-reset"')) +
    (A.list ? `<div class="small muted" style="word-break:break-all">${A.list}</div>` : '');
  if ($('as-import')) $('as-import').onclick = importPacks;
  // (what the browser really holds, beside what it counts: the files kept, the blobs, the caches and any errors)
  if ($('as-list')) $('as-list').onclick = async () => {
    A.list = '讀取中…';
    assetsShown();
    const v = await Packs.inventory(), sz = n => typeof n === 'number' ? mb(n) : n;
    const sum = v.opfs.concat(v.blobs).reduce((t, [, n]) => t + (typeof n === 'number' ? n : 0), 0);
    A.list = [`實際的檔共 ${mb(sum)}；索引 ${v.files ?? '?'} 筆`,
      ...v.opfs.map(([n, s]) => `檔案 ${esc(n)}：${sz(s)}`), ...v.blobs.map(([n, s]) => `IndexedDB ${esc(String(n))}：${sz(s)}`),
      ...v.caches.map(([n, c]) => `快取 ${esc(n)}：${c} 個`), ...v.errors.map(e => `<span class="bad">錯誤 ${esc(e)}</span>`),
      ...await workerLines()].join('<br>');
    assetsShown();
  };
  // (the service worker that hands the packs' files out: everything kept, but none of it reaching the game, by report)
  if ($('as-reset')) $('as-reset').onclick = async () => {
    if (!confirm('重設程式？（素材包和存檔都留著，清掉程式的快取和 service worker 再重新載入）')) return;
    await resetWorker();
  };
  if ($('as-clear')) $('as-clear').onclick = async () => {
    if (!confirm('清除已匯入的素材包？')) return;
    navigator.serviceWorker.controller?.postMessage('packs');
    ASSETS.error = null;
    await Packs.clear().catch(e => { ASSETS.error = e.message || String(e); });
    ASSETS.list = null;
    navigator.serviceWorker.controller?.postMessage('packs');
    await assetCheck();
  };
}

// 選項 › 離線, as it is now
function offlineShown() {
  const el = $('set-off');
  if (!el) return;
  const O = OFFLINE, pc = O.total ? Math.floor(O.done * 100 / O.total) : 0;
  el.innerHTML = ASSETS.packs.length ? '<span class="small">用匯入的素材包（選項 › 素材）</span>'
    : !ASSETS.server ? '<span class="muted small">這個網站沒有素材：匯入素材包（選項 › 素材）就能離線玩</span>'
    : !O.on ? `<span class="muted small">${window.isSecureContext ? '這台電腦（localhost）不用離線功能' : '離線要用 https：serve.sh 印出的 https 網址'}</span>`
    : O.running ? `<div class="offbar"><i style="width:${pc}%"></i></div><span class="small">下載中 ${pc}%</span>`
    : /^fx:/.test(store.get(OFF_KEY)) ? '<span class="small">已存好，只剩特效：下次開啟時補上</span>'
    : store.get(OFF_KEY) ? `<span class="small">所有關卡的素材已存好</span> ${rb('清除', 'id="off-clear"')}`
    : O.failed ? `<span class="small bad">沒下載完（連不到 server）</span> ${rb('重試', 'id="off-go"')}`
    : '<span class="muted small">準備中…</span>';
  if ($('off-go')) $('off-go').onclick = () => saveOffline();
  if ($('off-clear')) $('off-clear').onclick = () => {
    const sw = navigator.serviceWorker.controller;
    if (!sw || !confirm('清除已存的素材？（之後會重新下載）')) return;
    store.del(OFF_KEY);
    navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'cleared') saveOffline(); }, { once: true });
    sw.postMessage('clear');
    offlineShown();
  };
}

boot().catch(e => { window.BOOT?.fail(e.message || e); document.body.insertAdjacentHTML('beforeend', `<p class="bad" style="position:fixed;top:10px;left:10px">載入失敗：${esc(e.message || e)}</p>`); });
