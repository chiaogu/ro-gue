// 鍛造 (game/FORGE.md, 12-02): a blacksmith forges elemental weapons for itself and the party. No zeny: the ores,
// an Oridecon and an elemental stone a weapon, come after each map won, a share for each blacksmith that fought it
// and can forge; the odds of a forge its own (its smithing, job level, DEX, LUK and Weaponry Research). What comes of
// it is a weapon of its own, the party's (G.forged), held by one of the party at a time (levels.js putOnGear:
// c.hands.forged), its element on its attacks (battle.js playerStatus: under a status' or a card's).
// No DOM: game.js draws the 鍛造 tab from it.
import * as sim from '../viewer/sim.js';
import { weaponFrom } from '../viewer/levels.js';
import { ELEMENT_ZH, BUFF_SKILLS } from '../viewer/battle.js';

let db = null;
export function init(o) { ({ db } = o); }

// the ores (item ids, the client's icons and names): an Oridecon, and the four elemental stones
export const ORIDECON = 984;
export const ELES = ['Fire', 'Water', 'Wind', 'Earth'];
export const STONE = { Fire: 994, Water: 995, Wind: 996, Earth: 997 };
// the weapons each smithing skill forges (FORGE.md 4: the strongest of each kind, Lv 3 only): the knuckles by the
// smith's level (levels.js weaponFrom: a Claw from 49, a Finger from 67, a Fist from 85), the rest one each
export const SMITHING = [['BS_DAGGER', [1222]], ['BS_SWORD', [1129]], ['BS_TWOHANDSWORD', [1163]], ['BS_AXE', [1360]],
  ['BS_MACE', [1522]], ['BS_KNUCKLE', [1809, 1811, 1807]], ['BS_SPEAR', [1410]]];

// whether c's job has the smithing (a blacksmith's line: its 鍛造 tab), and whether it can forge (one of them learned)
export const smithJob = c => 'BS_DAGGER' in (sim.jobFor(c).skills || {});
export const canForge = c => SMITHING.some(([sk]) => sim.skillLv(c, sk) > 0);

// what blacksmith c can forge, each smithing skill's: { skill, lv (0: not learned), item (the strongest whose level
// c has reached; null: none yet), next (the next one's item id and level, the knuckles') }
export function forgeable(c) {
  return SMITHING.map(([skill, ids]) => {
    const on = ids.filter(i => db.gear[i] && c.blv >= weaponFrom(db.gear[i])).sort((a, b) => db.gear[b].atk - db.gear[a].atk);
    const later = ids.filter(i => db.gear[i] && c.blv < weaponFrom(db.gear[i])).sort((a, b) => weaponFrom(db.gear[a]) - weaponFrom(db.gear[b]));
    return { skill, lv: sim.skillLv(c, skill), item: on[0] ?? null, next: later[0] != null ? [later[0], weaponFrom(db.gear[later[0]])] : null };
  });
}

// FORGE.md 5: smithing Lv × 5 + job Lv × 0.3 + (DEX + LUK) × 0.3 + Weaponry Research + a random 0–9, at most 100.
// The stats its status' (sim.calc: the job bonus and the cards in); `gloria`: a priest of the party sings Gloria
// first (by request, 12-03: gloriaBy), its LUK on them (battle.js BUFF_SKILLS: +30). → the % without the random part
export const RANDOM = 10;
const GLORIA_LUK = BUFF_SKILLS.PR_GLORIA.stats({ luk: 0 }).luk;
export function rateBase(c, skill, gloria = false) {
  const st = c.pc?.stats || c.stats;
  return sim.skillLv(c, skill) * 5 + (c.jlv || 1) * 0.3 + ((st.dex || 0) + (st.luk || 0) + (gloria ? GLORIA_LUK : 0)) * 0.3 + sim.skillLv(c, 'BS_WEAPONRESEARCH');
}
// the one of `chars` (the party) other than smith c that has learned Gloria, to sing it before c forges; null: none
export const gloriaBy = (chars, c) => chars.find(x => x !== c && sim.skillLv(x, 'PR_GLORIA') > 0) || null;
// the average of it (shown), and its least and most
export const rateOf = (c, skill, gloria = false) => {
  const b = rateBase(c, skill, gloria);
  return { avg: Math.min(100, b + (RANDOM - 1) / 2), lo: Math.min(100, b), hi: Math.min(100, b + RANDOM - 1) };
};

// the ores a map won brings (FORGE.md 3): for each of `chars` (those that fought it) that can forge, an Oridecon and
// a stone of an element at random, the same again with Ore Discovery → { item id: how many }
export function oresWon(chars, rnd = Math.random) {
  const got = {};
  const add = id => { got[id] = (got[id] || 0) + 1; };
  for (const c of chars) {
    if (!canForge(c)) continue;
    for (let k = 1 + (sim.skillLv(c, 'BS_FINDINGORE') > 0 ? 1 : 0); k > 0; k--) { add(ORIDECON); add(STONE[ELES[Math.floor(rnd() * ELES.length)]]); }
  }
  return got;
}

// smith c forges `item` of element `ele` out of `ores` (the party's: { item id: how many }, an Oridecon and the
// element's stone taken whatever comes of it), under Gloria or not (rateBase) → the weapon ({ item, ele, smith (its
// name), refine: 0 }, the uid game.js's), or null: failed (or nothing to make it of)
export function forge(c, item, ele, ores, { gloria = false, rnd = Math.random } = {}) {
  const sk = SMITHING.find(([, ids]) => ids.includes(item));
  if (!sk || sim.skillLv(c, sk[0]) < 1 || !(ores[ORIDECON] > 0) || !(ores[STONE[ele]] > 0)) return null;
  ores[ORIDECON]--; ores[STONE[ele]]--;
  const roll = rateBase(c, sk[0], gloria) + Math.floor(rnd() * RANDOM);
  return rnd() * 100 < Math.min(100, roll) ? { item, ele, smith: c.name || sim.jobFor(c).label, refine: 0 } : null;
}

// a forged weapon's name (FORGE.md 7): 「火屬性 昏迷之錘」 (by request, 12-03: without its smith's name, f.smith kept)
export const forgedName = f => `${ELEMENT_ZH[f.ele] || f.ele}屬性 ${db.gear[f.item]?.name || f.item}`;
