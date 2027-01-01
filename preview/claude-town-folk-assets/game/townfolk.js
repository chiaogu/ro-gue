// Townsfolk (by request): other players going about the town while the party gets ready, only for show — their jobs,
// sexes, hairstyles, hair colours and headgear picked at random, a hunter with its falcon, a merchant with its cart, a
// knight or a crusader on its Peco now and then (issue 34). Some walk in and sit down a while, some walk straight across,
// some walk in, stand a little and walk off; now and then one shows an emote or uses a skill of its job's. They come
// in from off the screen and go off it again (by request): they walk the town's own GAT (its .gat from the client's
// data) AROUND cells about the patch, beyond what is seen (the patch's floor shows MARGIN cells of the town about
// it: scripts/map2gltf.py); without it, the patch only, fading in and out at its edge. Drawn as props: no click
// falls on them, the camera does not follow them and the edge's wall does not light for them. Stepped by game.js's
// loop at the town's clock (step), begun as the party gets to town (start) and gone as it leaves (stop).
// Only jobs whose body is at hand come (by request, 12-27: the pack has only the party's jobs, up to the second ones, and
// two in five of the folk were a shadow alone): all with the client's assets (serve.sh), and with a pack those it has
// (setLacking), so a pack with more of them has more folk. One is seen once its body is loaded, its shadow, cart,
// falcon and aura too.
// The town's NPCs stand there too (by request): where rAthena's scripts put them, facing their way, in their sprites
// (scripts/townnpc.py: viewer/npcs.json, png/npc), the patch's and those about it within the folk's AROUND.
import * as A from '../viewer/arena.js';
import * as E from '../viewer/effects.js';
import * as LOOK from '../viewer/look.js';
import * as stage from '../viewer/stage.js';
import { Mover, findPath, parseGat, walkable } from '../viewer/grid.js';
import { keyed, spriteId, lookKey } from '../viewer/walker.js';
import { W } from '../viewer/sim.js';
import { canWear } from '../viewer/levels.js';

const MOST = 8, MOST_SITTING = 3;       // folk on the patch at once, and of them sitting
const COME_MS = [1500, 5000];           // between one coming in and the next
const FADE_MS = 500;                    // fading in at the edge, and out
const STAND_MS = [2000, 6000], SIT_MS = [15000, 40000];  // a stop's length, a sit's
const DO_MS = [4000, 10000];            // between one's emotes or skills while it stays
const AROUND = 14;                      // cells about the patch they walk (off the screen)
const TOP = 95;                         // (sprite px above the feet, as stage.js's PC_TOP)
// the emotes they show (clif_emotion's ET_ ids: E.EMOTE_ACTION)
const EMOTES = [0, 1, 2, 3, 4, 5, 9, 10, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 26, 28, 29, 30, 31];
// the skills a job can show off in town (on itself), and their effects (as stage.js's SKILL_EFFECTS: one or a list),
// [name, effects, ms, need (look → whether it may: what the skill asks to be held)]; a job shows its own and those of
// the jobs it comes from. The second jobs' (by request): the ones on the user alone that show on it
const twoHanded = l => l.held === '양손검', shield = l => !!l.shieldShown;
const SKILLS = {
  검사: [['SM_ENDURE', 'EF_ENDURE']],
  궁수: [['AC_CONCENTRATION', 'EF_CONCENTRATION']],
  마법사: [['MG_SIGHT', 'EF_SIGHT', 3000], ['MG_ENERGYCOAT', 'EF_ENERGYCOAT']],
  성직자: [['AL_HEAL', 'EF_HEAL'], ['AL_INCAGI', 'EF_INCAGILITY'], ['AL_BLESSING', 'EF_BLESSING'], ['AL_ANGELUS', 'EF_ANGELUS']],
  상인: [['MC_LOUD', 'EF_LOUD']],
  기사: [['KN_TWOHANDQUICKEN', 'EF_TWOHANDQUICKEN', undefined, twoHanded]],
  크루세이더: [['CR_AUTOGUARD', 'EF_GUARD', undefined, shield], ['CR_REFLECTSHIELD', 'EF_REFLECTSHIELD', undefined, shield],
    ['CR_DEFENDER', 'EF_DEFENDER', undefined, shield]],
  프리스트: [['PR_IMPOSITIO', 'EF_IMPOSITIO'], ['PR_GLORIA', 'EF_GLORIA'], ['PR_KYRIE', 'EF_KYRIE'], ['PR_MAGNIFICAT', 'EF_MAGNIFICAT'],
    ['PR_ASPERSIO', 'EF_ASPERSIO']],
  제철공: [['BS_ADRENALINE', ['EF_ADRENALINE_CAST', 'EF_ADRENALINE']], ['BS_WEAPONPERFECT', 'EF_PERFECTION'],
    ['BS_MAXIMIZE', ['EF_MAXPOWER_SOUNDS', 'EF_MAXPOWER']]],
  연금술사: [['AM_BERSERKPITCHER', 'EF_POTION_BERSERK']],
  어세신: [['AS_ENCHANTPOISON', 'EF_ENCHANTPOISON'], ['AS_POISONREACT', 'EF_POISONREACT']],
};
// what a job line holds (by request, for its skills: a knight's two-handed sword, a crusader's shield), the first of
// the job and those it comes from in the list; else its first job's usual weapon (LOOK.defaultWeapon)
const HOLDS = {
  기사: { weapons: ['양손검', '양손검', '검', '창', '양손창'] },
  크루세이더: { weapons: ['검', '창'], shields: ['버클러', '쉴드', '가드', '미러쉴드'] },
  어세신: { weapons: ['카타르_카타르', '단검_단검', '단검'] },
};
// what comes along (by issue 34): a hunter's falcon and a merchant's cart always, up to the transcendent jobs (the
// third ones have other beasts and carts), a knight or a crusader on its Peco half the time (LOOK.MOUNT: its body)
const FALCON_JOBS = new Set(['헌터', '스나이퍼']);
const CART_JOBS = new Set(['상인', '제철공', '연금술사', '화이트스미스', '크리에이터']);
const RIDE_SHARE = 0.5;
// the level 99 aura (EF_LEVEL99 under it, as stage.js auras; issue 22): on AURA_SHARE of the second jobs and later
// (index.json tier 2 and up), fading in and out with it
const AURA_SHARE = 0.08;
// A monk (by request) summons its spirit spheres one by one (EF_SPHERES round it, as stage.js spheres), up to MAX_SPHERES, and
// with them all uses Fury or Mental Strength, which takes them (its effect as it goes off, its lightning ZAP_MS after);
// it may come in with some already. A bard plays a song, a dancer dances (by request): its ground (EF_SONG_*, round it
// as it plays: no music, the town's goes on) SONG_MS long, playing as stage.js's (songPose: its 詠唱 action's 2nd to
// 4th frames over and over at half their rate, turning another way every SONG_TURN_MS). Either stops a while longer to
// (PERFORM_STAY), doing something every so often (ACT_SOON while a monk's spheres are still coming)
const MAX_SPHERES = 5, ZAP_MS = 8000, SPHERE_SHARE = 0.6;
const MONK_FINISH = [['MO_EXPLOSIONSPIRITS', 'EF_GUMGANG2', 'EF_FURY_ZAPS'], ['MO_STEELBODY', 'EF_STEELBODY', 'EF_STEELBODY_ZAPS']];
const SONG_MS = [8000, 14000], SONG_TURN_MS = [1500, 4000], PERFORM_STAY = [10000, 18000], ACT_SOON = [700, 1400];
const songsOf = prefix => Object.keys(E.EFFECTS).filter(n => n.startsWith('EF_SONG_' + prefix)).map(n => n.slice(8));
// headgear (by issue 34, looks only: the game's, jobs.json headgear), each slot by its odds, one its job can wear
// (levels.js canWear) whose slots are all still free
const HAT_ODDS = { top: 0.5, mid: 0.25, low: 0.15 };
const SKILL_GROUP = 12;  // the skill action

let db = null, dataDir = '', human = {}, jobs = [], folk = [], now = 0, nextAt = 0, uid = 0;
let npcList = null, npcs = [];  // (npcs.json, once fetched; the ones standing now: { n, w, spr })
// rAthena's dir (0 north, counter-clockwise) as a heading (+y north)
const DIRS = [[0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0], [1, 1]];
// where they walk: map (a Mover's: its GAT, pos the patch's south-west cell AROUND cells in), M (AROUND, or 0: the
// patch's own field)
let area = null, gen = 0;
// the bodies not to be had: those the packs lack (setLacking), and those that failed to load since the last start
let lacking = new Set();
const failed = new Set();
// while the party recruits (keepOut): area's map with the patch and KEEP_OUT cells about it shut, for the folk to
// walk about it off the screen
let outer = null;
const KEEP_OUT = 3;
const gats = new Map();  // town → a promise of its GAT
const rand = ([a, b]) => a + Math.random() * (b - a);
const pick = list => list[Math.floor(Math.random() * list.length)];

// o: db (jobs.json, for the skills' names), index (viewer/index.json: the jobs and their bodies), dataDir (the
// client's extracted data/: the towns' .gat)
export function init(o) {
  db = o.db;
  dataDir = o.dataDir;
  human = o.index.human;
  jobs = o.index.jobs.filter(n => !/^other:/.test(n.id));
  for (const list of Object.values(SKILLS)) for (const [, fx] of list) [fx].flat().forEach(E.preload);
  ['EF_SPHERES', 'EF_LEVEL99', ...MONK_FINISH.flatMap(([, a, b]) => [a, b]), ...[...songsOf('BA_'), ...songsOf('DC_')].map(n => 'EF_SONG_' + n)].forEach(E.preload);
  npcList = fetch(new URL('../viewer/npcs.json', import.meta.url)).then(r => r.ok ? r.json() : {}).catch(() => ({}));
  E.preload('EF_EMOTE');
}

// the sprite folder of job node n's body for `sex` (riding: on its mount), or null when there is none
function bodyPath(n, sex, riding = false) {
  const name = riding ? LOOK.MOUNT[n.id] && `${LOOK.MOUNT[n.id]}_${sex}` : n.bodies[sex];
  return name && human[sex].bodies.find(b => b.name === name)?.path || null;
}
const canShow = (n, sex, riding) => { const p = bodyPath(n, sex, riding); return !!p && !lacking.has(p) && !failed.has(p); };
const sexesOf = n => Object.keys(n.bodies).filter(sex => canShow(n, sex));
// every body a townsman may have, and those of them the packs do not have (game.js assetCheck asks the packs' index:
// asking for each file would go to the network for every one lacking)
export const bodyPaths = () => [...new Set(jobs.flatMap(n => Object.keys(n.bodies).flatMap(sex => [bodyPath(n, sex), bodyPath(n, sex, true)])).filter(Boolean))];
export function setLacking(paths) { lacking = new Set(paths); }

// the town's folk begun at time t on the floor now shown, win: its patch of the town ({ map, x, y } as floors.json
// has it; null: none, the field alone): a couple already sitting about; crowd false: no folk, only its NPCs and
// room for the game's actors to walk (the training ground, a job change room); around: the cells about the patch
// they walk (AROUND; more for a job room's door far off it)
export async function start(t, win = null, crowd = true, around = AROUND) {
  stop();
  A.setEdgeWall(false);  // (no field's edge in a town, by request: on again as it is left)
  const my = ++gen;
  failed.clear();
  now = t;
  nextAt = crowd ? t + rand(COME_MS) : Infinity;
  area = { map: W.field.map, M: 0 };
  const big = win && await townArea(win, around);
  if (my !== gen) return;
  if (big) area = big;
  await showNpcs(win);
  if (my !== gen) return;
  for (let i = 0, n = crowd ? 1 + Math.floor(Math.random() * 2) : 0; i < n; i++) {
    const at = spot();
    if (!at) break;
    const f = make();
    if (!f) break;
    f.w.spawn(area.map, ...at);
    f.w.heading = pick([[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]]);
    stay(f, 'sit');
    f.until = t + rand(SIT_MS) / 2;
  }
}
// all of them gone (leaving the town)
export function stop() {
  A.setEdgeWall(true);
  for (const f of folk) unshow(f);
  for (const n of npcs) A.remove(n.w);
  npcs = [];
  folk = [];
  area = null;
  outer = null;
  gen++;
}
// the patch of the town and AROUND cells about it as a map to walk ({ map, M }), its heights as the patch's floor
// has them (less the height its middle was taken down by: the town's GAT and the field's differ by that at a cell)
async function townArea(win, M = AROUND) {
  if (!gats.has(win.map))
    gats.set(win.map, fetch(LOOK.url(dataDir + '/' + win.map + '.gat')).then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(parseGat)
      .catch(err => { console.warn('town GAT', win.map, err); gats.delete(win.map); return null; }));
  const full = await gats.get(win.map), fg = W.field.map.gat;
  if (!full) return null;
  const n = fg.w + 2 * M, h0 = full.heights[(win.y * full.w + win.x) * 4] - fg.heights[0];
  const gat = { w: n, h: n, heights: new Float32Array(n * n * 4), walk: new Uint8Array(n * n), wall: new Uint8Array(n * n), walls: 0 };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const gx = win.x - M + x, gy = win.y - M + y;
    if (gx < 0 || gy < 0 || gx >= full.w || gy >= full.h) continue;
    const i = y * n + x, j = gy * full.w + gx;
    gat.walk[i] = full.walk[j];
    for (let k = 0; k < 4; k++) gat.heights[i * 4 + k] = full.heights[j * 4 + k] - h0;
  }
  return { map: { name: 'town', pos: { x: -M, y: -M, h: 0 }, gat }, M };
}

// The NPCs of town patch win ({ map, x, y }) and about it, in the patch's cells (as lineUp takes them):
// [{ x, y, dir, name, sprite }]
export async function npcsNear(win) {
  const all = win ? (await npcList || {})[win.map] || [] : [], M = AROUND, n = W.field.w;
  return all.map(o => ({ ...o, x: o.x - win.x, y: o.y - win.y })).filter(o => o.x >= -M && o.y >= -M && o.x < n + M && o.y < n + M);
}
// the NPCs put on the town (area: about the patch, or the patch alone), each in its sprite as that comes in
async function showNpcs(win) {
  for (const o of await npcsNear(win)) {
    const x = o.x + area.M, y = o.y + area.M, g = area.map.gat;
    if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue;
    const w = new Mover(), n = { o, w, spr: null };
    w.spawn(area.map, x, y);
    w.cell = [x, y]; w.pos = [x + 0.5, y + 0.5];  // (where it stands, a cell no one walks on too: behind a counter)
    w.heading = DIRS[o.dir];
    w.top = TOP;
    w.alpha = 0;  // (not its shadow alone while its sprite loads)
    LOOK.loadSprite('npc' + uid++, 'png/npc/' + o.sprite, null, spr => { n.spr = spr; w.alpha = 1; }).catch(() => {});
    A.show(w, keyed((g, group, dir, clock, same) => drawNpc(n, g, dir, same)), 'prop');
    npcs.push(n);
  }
}
// NPC n facing `dir` on the screen (a sprite with one way only: that one), its standing frames looping
// (same: painted only when that changes, walker.js keyed)
function drawNpc(n, g, dir, same) {
  const acts = n.spr && n.spr.act.actions, ai = acts && (acts.length >= 8 ? dir : 0), act = acts && acts[ai];
  if (!act || !act.frames.length) return false;
  const fi = Math.floor(now / Math.max(1, act.delay_ms || 100)) % act.frames.length;
  if (same(`${ai}:${fi}:${spriteId(n.spr)}`)) return true;
  LOOK.drawFrame(n.spr, act.frames[fi], 0, 0, null, g);
  return true;
}

// the town at time t
export function step(t) {
  const dt = Math.max(0, t - now);
  now = t;
  if (!area) return;
  if (t >= nextAt) {
    nextAt = t + rand(COME_MS);
    if (folk.length < MOST) come();
  }
  for (const f of [...folk]) {
    f.w.advance(dt);
    if (f.actor && f.gone == null) { f.w.alpha = Math.min(1, (t - f.born) / FADE_MS); continue; }  // (the game moves it: actor)
    if (f.song && t >= f.song.until) f.song = null;
    if (f.gone != null) {
      if (t - f.gone >= FADE_MS) { unshow(f); folk.splice(folk.indexOf(f), 1); }
    } else if (f.state === 'stay') {
      if (t >= f.until) go(f);
      else if (t >= f.doAt && f.ready) { f.doAt = t + rand(DO_MS); act(f); }
    } else if (f.state === 'walk' && f.ready && f.emoteAt != null && t >= f.emoteAt) { f.emoteAt = null; emote(f); }
    f.w.alpha = !f.ready ? 0 : Math.max(0, Math.min(1, (t - f.born) / FADE_MS, f.gone != null ? 1 - (t - f.gone) / FADE_MS : 1));
    if (f.aura) f.aura.alpha = f.w.alpha;
  }
}

// a townsman's job (by request): one up to the second jobs (index.json tier ≤ 2: the Novice, the first and second
// jobs) most of the time, a transcendent, third or fourth one (tier 3–5) LATE_SHARE of the time; of those with a body
// at hand (canShow), the other kind when one has none (null: neither)
const LATE_SHARE = 0.2;
const pickJob = () => {
  const at = jobs.filter(n => sexesOf(n).length), late = at.filter(n => n.tier >= 3), early = at.filter(n => n.tier <= 2);
  return pick(late.length && (Math.random() < LATE_SHARE || !early.length) ? late : early);
};
// a new one, its look loading (not on the floor yet), or null with no job to be had
function make() {
  const node = pickJob();
  if (!node) return null;
  const line = lineage(node);
  const holds = line.map(id => HOLDS[id]).find(Boolean) || {}, sex = pick(sexesOf(node));
  const look = { id: 'folk' + uid++, sex, job: node.id, weapon: holds.weapons ? pick(holds.weapons) : LOOK.defaultWeapon(node.id, sex) || '',
                 shield: holds.shields ? pick(holds.shields) : '', hair: null, hdye: null, hats: hatsFor(node.id),
                 mount: canShow(node, sex, true) && Math.random() < RIDE_SHARE };
  const w = new Mover();
  w.cellMs = rand([140, 190]);
  w.alpha = 0;
  w.top = TOP;
  const f = { look, w, skills: line.flatMap(id => SKILLS[id] || []), state: 'walk', born: now, ready: false, gone: null, sitting: false, anim: null,
             monk: line.includes('몽크'), songs: line.includes('바드/무희') ? songsOf(sex === '여' ? 'DC_' : 'BA_') : null };
  A.show(w, keyed((g, group, dir, clock, same) => draw(f, g, group, dir, clock, same)), 'prop');
  folk.push(f);
  // (its body first: one that cannot be had is gone unseen, its job left out till the next start)
  const path = bodyPath(node, sex, look.mount), here = () => folk.includes(f);
  LOOK.loadAct(path).then(() => { if (here()) LOOK.loadLook(look, () => { if (look.ch.body && !f.ready && here()) ready(f, node); }); },
    () => { failed.add(path); if (here()) drop(f); });
  return f;
}
// townsman f's body loaded: it fades in from now, and what comes along with it
function ready(f, node) {
  f.ready = true;
  f.born = now;
  if (f.gone != null) return;
  if (CART_JOBS.has(node.id)) { f.cart = true; stage.tow(f.w, true); }
  if (FALCON_JOBS.has(node.id)) { f.falcon = true; stage.perch(f.w, true); }
  if (node.tier >= 2 && Math.random() < AURA_SHARE) f.aura = E.play('EF_LEVEL99', f.w, now, 1e9);
  comeWith(f);
}
// one off the floor, its cart and falcon too
function unshow(f) {
  A.remove(f.w);
  endSong(f);
  if (f.orbs) E.stop(f.orbs.fx, now);
  if (f.zaps) E.stop(f.zaps, now);
  if (f.aura) E.stop(f.aura, now);
  if (f.cart) stage.tow(f.w, false);
  if (f.falcon) stage.perch(f.w, false);
}
// its job and the jobs it comes from, its own first
function lineage(node) {
  const byId = Object.fromEntries(jobs.map(n => [n.id, n])), out = [];
  for (let n = node; n; n = byId[n.parent]) out.push(n.id);
  return out;
}
// headgear for one of job `job` at random (HAT_ODDS): { top, mid, low } item ids, or null
function hatsFor(job) {
  const hats = {}, jj = db.jobs[job], all = Object.entries(db.headgear || {});
  for (const [k, odds] of Object.entries(HAT_ODDS)) {
    if (hats[k] || Math.random() >= odds) continue;
    const list = all.filter(([, g]) => g.slots.includes(k) && g.slots.every(x => !hats[x]) && canWear(jj, g));
    if (list.length) { const [id, g] = pick(list); for (const x of g.slots) hats[x] = +id; }
  }
  return Object.keys(hats).length ? hats : null;
}
// one comes in at an edge: to walk across, to stop a while or to sit down
function come() {
  const edges = edgeCells();
  if (edges.length < 2) return;
  if (outer?.none) return;
  const sitting = folk.filter(f => f.kind === 'sit').length, r = Math.random();
  const kind = outer ? 'pass' : r < 0.35 && sitting < MOST_SITTING ? 'sit' : r < 0.65 ? 'stop' : 'pass';
  // (a way there tried a few times: some edge cells lead nowhere, behind a wall)
  let from = null, to = null;
  for (let i = 0; i < 6 && !to; i++) {
    from = pick(edges);
    to = kind === 'pass' ? across(edges, from) : spot();
    if (to && !findPath(walkMap().gat, ...from, ...to)) to = null;
  }
  if (!to) return;
  const f = make();
  if (!f) return;
  f.kind = kind;
  f.w.spawn(walkMap(), ...from);
  if (!f.w.walkTo(...to, () => kind === 'pass' ? leave(f) : stay(f, kind))) return leave(f);
  f.target = to;
  if (kind === 'pass' && Math.random() < 0.3) f.emoteAt = now + rand([2500, 5000]);  // (on the screen by then)
}
// stopping (kind 'stop') or sitting down ('sit') where it walked to, for a while
function stay(f, kind) {
  f.kind = kind;
  f.state = 'stay';
  f.sitting = kind === 'sit';
  f.until = now + rand(kind === 'sit' ? SIT_MS : STAND_MS);
  f.doAt = now + (kind === 'sit' ? rand(DO_MS) : rand([400, 1500]));
  // (one stopping does something only now and then: once, if at all; a monk or a performer stays a while for it)
  if (kind === 'stop' && (f.monk || f.songs)) f.until = now + rand(PERFORM_STAY);
  else if (kind === 'stop' && Math.random() < 0.4) f.doAt = Infinity;
}
// getting up and walking off to an edge
function go(f) {
  endSong(f);
  f.sitting = false;
  f.state = 'walk';
  f.target = null;
  // (one of the nearer third of the edge's cells)
  const edges = edgeCells().sort((a, b) => dist(a, f.w.cell) - dist(b, f.w.cell));
  const to = edges.length ? pick(edges.slice(0, Math.max(1, Math.ceil(edges.length / 3)))) : null;
  if (!to || !f.w.walkTo(...to, () => leave(f))) leave(f);
}
function leave(f) {
  if (f.gone == null) f.gone = now;
  if (f.orbs) setSpheres(f, 0);  // (shrinking away as it fades)
}
// an emote, or (standing, now and then) a skill of its job's
function act(f) {
  if (f.monk && !f.sitting && Math.random() < 0.8) return monkAct(f);
  if (f.songs && !f.sitting && !f.song && Math.random() < 0.7) return perform(f);
  if (f.kind === 'stop' && !f.monk && !f.songs) f.doAt = Infinity;
  const skills = f.skills.filter(([, , , need]) => !need || need(f.look));
  if (skills.length && !f.sitting && Math.random() < 0.6) return skill(f, pick(skills));
  emote(f);
}
function emote(f) {
  const action = E.EMOTE_ACTION[pick(EMOTES)];
  if (action != null && action < 1000) E.play('EF_EMOTE', f.w, now, undefined, { head: TOP, action });
}
// a monk's: a sphere more, or with all of them Fury or Mental Strength
function monkAct(f) {
  const n = f.orbs ? f.orbs.n : 0;
  if (n < MAX_SPHERES) {
    skill(f, ['MO_CALLSPIRITS']);
    setSpheres(f, n + 1);
    if (n + 1 < MAX_SPHERES) f.doAt = now + rand(ACT_SOON);
    return;
  }
  const [name, fx, zap] = pick(MONK_FINISH);
  skill(f, [name, fx]);
  setSpheres(f, 0);
  if (f.zaps) E.stop(f.zaps, now);
  f.zaps = E.play(zap, f.w, now, ZAP_MS);
}
// monk f's spheres round it now n (they come and go one by one: E.setOrbs)
function setSpheres(f, n) {
  if (!f.orbs) { if (!n) return; f.orbs = { fx: E.play('EF_SPHERES', f.w, now, 1e9), n: 0 }; }
  f.orbs.n = n;
  E.setOrbs(f.orbs.fx, n, now);
}
// one coming in, a monk with some spheres already now and then
function comeWith(f) {
  if (f.monk && Math.random() < SPHERE_SHARE) setSpheres(f, 1 + Math.floor(Math.random() * MAX_SPHERES));
}
// a bard's song or a dancer's dance, its ground round it while it plays
function perform(f) {
  const name = pick(f.songs), ms = rand(SONG_MS);
  say(f, name);
  f.song = { name, fx: E.play('EF_SONG_' + name, f.w, now, ms), until: now + ms, off: 0, next: now + rand(SONG_TURN_MS) };
  f.until = Math.max(f.until, f.song.until + 500);
}
function endSong(f) {
  if (f.song) E.stop(f.song.fx, now);
  f.song = null;
}
// skill `name`'s name called out over its head
function say(f, name) {
  const sk = db.skills[name] || {};
  stage.emit('say', f.w, (sk.zh || sk.en || name) + '!!', now);
}
function skill(f, [name, fx, ms]) {
  const body = f.look.ch.body;
  say(f, name);
  const act = body && body.act.actions[SKILL_GROUP * 8];
  const fd = Math.max(1, act && act.delay_ms || 100), n = act ? act.frames.length : 1;
  f.anim = { group: SKILL_GROUP, start: now, fd, end: now + n * fd + 300 };
  for (const x of [fx].flat().filter(Boolean)) E.play(x, f.w, now, ms, { head: TOP });
}

// its figure: walking, a skill's motion, sitting or standing
function draw(f, g, group, dir, clock, same) {
  const body = f.look.ch?.body;
  if (!body) return false;
  const acts = body.act.actions;
  let grp = 0, fi = 0, song = null;
  if (group === 1) grp = 1;
  else if (f.anim && now < f.anim.end) grp = f.anim.group;
  else if (f.song && (song = songPose(acts, songDir(f.song, dir)))) grp = -1;
  else if (f.sitting) grp = 2;
  let action = grp * 8 + dir;
  if (song) [action, fi] = song;
  const act = acts[action];
  if (!act || !act.frames.length) return false;
  const n = act.frames.length;
  if (grp === 1) fi = Math.floor(clock / Math.max(1, act.delay_ms || 100)) % n;
  else if (grp === f.anim?.group) fi = Math.min(n - 1, Math.floor((now - f.anim.start) / f.anim.fd));
  if (same(`${action}:${fi}:${lookKey(f.look.ch)}`)) return true;
  LOOK.drawHuman(g, action, fi, f.look.ch);
  return true;
}
// playing: the 詠唱 action's 2nd to 4th frames over and over, at half its frame rate (as stage.js's songPose):
// [action, frame], or null without such an action
function songPose(acts, dir) {
  const action = SKILL_GROUP * 8 + dir, act = acts[action];
  if (!act || act.frames.length < 2) return null;
  const n = Math.min(3, act.frames.length - 1);
  return [action, 1 + Math.floor(now / (2 * Math.max(1, act.delay_ms || 100))) % n];
}
// the way it faces playing song s: another of the 8 now and then (as stage.js's songDir), turned on top of its heading
function songDir(s, dir) {
  if (now >= s.next) { s.off = (s.off + 1 + Math.floor(Math.random() * 7)) % 8; s.next = now + rand(SONG_TURN_MS); }
  return (dir + s.off) % 8;
}

// The folk kept off the patch and KEEP_OUT cells about it (on), by request while the party recruits: those on it
// walk off, the rest go round it, and those coming only pass by round it; without the town's GAT about the patch
// (nowhere off the screen to walk) those on it walk off and none come. Off: as before.
export function keepOut(on) {
  if (!area) return;
  if (!on) { outer = null; return; }
  if (outer) return;
  const g = area.map.gat, M = area.M, walk = new Uint8Array(g.walk), lo = M - KEEP_OUT, hiX = M + W.field.w + KEEP_OUT, hiY = M + W.field.h + KEEP_OUT;
  const inside = ([x, y]) => x >= lo && x < hiX && y >= lo && y < hiY;
  if (M) for (let y = Math.max(0, lo); y < Math.min(g.h, hiY); y++) for (let x = Math.max(0, lo); x < Math.min(g.w, hiX); x++) walk[y * g.w + x] = 0;
  outer = M ? { ...area.map, gat: { ...g, walk }, inside } : { inside, none: true };
  for (const f of folk) {
    if (f.actor || f.gone != null) continue;
    if (inside(f.w.cell) || outer.none) { go(f); continue; }
    f.w.map = outer;  // (the same cells: only where it may walk differs)
    if (f.state === 'stay') go(f);
    else if (f.target && !f.w.walkTo(...f.target, f.w.onArrive)) go(f);
  }
}
const walkMap = () => outer && !outer.none ? outer : area.map;

// ---------- actors (by request: 招募) ----------
// One the game moves itself, as a character of the party is drawn (look: loaded), clickable unless `prop`: standing
// on field cell `at`, or (null) coming in at the edge of where the folk walk, nearest field cell `toward` (with
// `within`: put down on the way from there, the first cell of it that many cells or fewer from `toward`, so its walk in is
// short: by request) → its handle (f; f.w its mover), or null when there is no town to walk. Field cells are the
// party's (W.field's); the folk's map has AROUND more on each side.
export function actor(look, at = null, toward = null, prop = false, within = null) {
  if (!area) return null;
  const w = new Mover();
  w.cellMs = 150;
  w.top = TOP;
  const f = { look, w, actor: true, ready: true, state: 'act', born: at ? now - FADE_MS : now, gone: null, sitting: false, anim: null };
  A.show(w, keyed((g, group, dir, clock, same) => draw(f, g, group, dir, clock, same)), prop ? 'prop' : true);
  folk.push(f);
  let from = at && toArea(at);
  if (!from) {
    const edges = edgeCells(), goal = toward ? toArea(toward) : [area.map.gat.w / 2, area.map.gat.h / 2];
    edges.sort((a, b) => dist(a, goal) - dist(b, goal));
    from = edges.slice(0, Math.max(1, Math.ceil(edges.length / 4))).find(e => findPath(area.map.gat, ...e, ...goal)) || edges[0] || goal;
    const path = within != null && findPath(area.map.gat, ...from, ...goal);
    if (path && path.length) from = path.find(p => dist(p, goal) <= within) || from;
  }
  w.spawn(area.map, ...from);
  w.alpha = at ? 1 : 0;
  return f;
}
const toArea = ([x, y]) => [x + area.M, y + area.M];
// on the way from field cell `from` to `to` (the folk's map's walk), the first cell `within` or fewer off `to`
// (from itself when no way leads there)
export function onWay(from, to, within) {
  const path = area && findPath(area.map.gat, ...toArea(from), ...toArea(to));
  const p = path && path.find(c => dist(c, toArea(to)) <= within);
  return p ? [p[0] - area.M, p[1] - area.M] : from;
}
// actor f's field cell
export const cellOf = f => [f.w.cell[0] - area.M, f.w.cell[1] - area.M];
// actor f walking to field cell `to`, then done() (false: it cannot get there)
export function walk(f, to, done = null) { return !!area && f.w.walkTo(...toArea(to), done); }
// actor f showing emote `id` (clif_emotion's ET_ ids) over its head
export function emoteOf(f, id) {
  const action = E.EMOTE_ACTION[id];
  if (action != null && action < 1000) E.play('EF_EMOTE', f.w, now, undefined, { head: TOP, action });
}
// actor f with the level 99 aura under it (by request: a recruit of base level 99 coming to join, or a member of
// that level leaving, as stage.js auras draws it under the party's), fading in and out with it
export function aura99(f) { if (f && !f.aura) f.aura = E.play('EF_LEVEL99', f.w, now, 1e9); }
// actor f walking off to the nearest edge and fading there (then gone with the rest of the folk)
export function away(f) { f.actor = false; go(f); }
// actor f, walking off (away), the game's again → false when it is gone already
export function reclaim(f) {
  if (!f || f.gone != null || !folk.includes(f)) return false;
  f.actor = true; f.state = 'act'; f.target = null;
  return true;
}
// a mover standing unseen on field cell `at`, for the camera to keep in view (arena.js setFocus)
export function spotAt(at) {
  const w = new Mover();
  if (area) w.spawn(area.map, ...toArea(at));
  return w;
}
// actor f gone at once
export function drop(f) {
  unshow(f);
  if (folk.includes(f)) folk.splice(folk.indexOf(f), 1);
}

// ---------- where they go ----------
const dist = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]));
// the open cells along the edges of where they walk
function edgeCells() {
  const { w, h } = area.map.gat, out = [];
  for (let x = 0; x < w; x++) for (let y = 0; y < h; y++)
    if ((x === 0 || y === 0 || x === w - 1 || y === h - 1) && walkable(area.map.gat, x, y)) out.push([x, y]);
  return out;
}
// an edge cell across from `from`, the walk between them going over the patch: on the far side, about as far along
// it as the patch reaches (else any well away)
function across(edges, from) {
  const { w, h } = area.map.gat, M = area.M, lo = M - 2, hi = w - M + 1;
  const side = c => c[1] === 0 ? 0 : c[0] === w - 1 ? 1 : c[1] === h - 1 ? 2 : 3;
  const s = side(from), far = edges.filter(c => side(c) === (s + 2) % 4 && (s % 2 ? c[1] : c[0]) >= lo && (s % 2 ? c[1] : c[0]) <= hi);
  const away = edges.filter(c => dist(c, from) >= w * 0.6);
  return pick(far.length ? far : away.length ? away : edges);
}
// an open cell inside the patch, off its edge, kept clear of the party (lined up about its middle) and of the others
function spot() {
  const { w, h } = W.field, M = area.M, party = W.chars.map(c => c.w.cell).filter(Boolean).map(([x, y]) => [x + M, y + M]);
  const others = folk.flatMap(f => [f.target, f.w.cell]).filter(Boolean);
  for (let i = 0; i < 60; i++) {
    const q = [2 + Math.floor(Math.random() * (w - 4)), 2 + Math.floor(Math.random() * (h - 4))], p = [q[0] + M, q[1] + M];
    if (!W.field.open(...q) || !walkable(area.map.gat, ...p)) continue;
    if (party.some(c => dist(c, p) < 3) || others.some(c => dist(c, p) < 2)) continue;
    return p;
  }
  return null;
}
