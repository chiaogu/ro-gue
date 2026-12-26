// What all the cards on a character do together (by request, issue 1 顯示累加效果: the 卡片 tab's 合計): each card's
// calls that work on it (cards.js activeCalls: its conditions kept) and its sets', summed bonus by bonus — the same
// bonus on the same thing (bSubEle on Water) added up, as cards.js cardBonus adds them for the simulation —, in
// Chinese, by section. The chance ones (autospells, statuses put on, autobonuses …) are not added: sim.js rolls each
// card's on its own, so one of the same that many times goes off at 1 − Π(1 − p) (two at 5 %: 9.75 %), shown so.
// No DOM: names (skill, item, mob, card, group) from the caller.
import { activeCalls, activeSets, scriptCalls } from './cards.js';

const ELE = { Neutral: '無', Water: '水', Earth: '地', Fire: '火', Wind: '風', Poison: '毒', Holy: '聖', Dark: '暗', Ghost: '念', Undead: '不死', All: '所有' };
const RACE = { Formless: '無形', Undead: '不死', Brute: '動物', Plant: '植物', Insect: '昆蟲', Fish: '魚貝', Demon: '惡魔', Demihuman: '人形',
  Angel: '天使', Dragon: '龍族', Player_Human: '人類', Player_Doram: '貓族', All: '所有種族' };
const RACE2 = { Goblin: '哥布林', Kobold: '犬妖', Orc: '獸人', Golem: '魔像' };
const SIZE = { Small: '小型', Medium: '中型', Large: '大型', All: '所有體型' };
const CLASS = { Normal: '一般怪物', Boss: '頭目', All: '所有怪物' };
const EFF = { stun: '昏迷', freeze: '冰凍', stone: '石化', sleep: '睡眠', poison: '中毒', curse: '詛咒', silence: '沉默', confuse: '混亂',
  blind: '黑暗', bleed: '出血' };
const GROUP = { Juice: '果汁', Food: '料理', Recovery: '回復藥', Potion: '藥水', Herb: '藥草', Meat: '肉類', Fish: '魚類', Candy: '糖果' };
// (cards.js's names: RC_DemiHuman → Demihuman, Eff_Stun → stun)
const tg = a => { const k = String(a).replace(/^(RC2?|Ele|Size|Class)_/, ''); return k === 'DemiHuman' ? 'Demihuman' : k; };
const eff = e => { const k = String(e).replace(/^Eff_/, ''); return EFF[{ Confusion: 'confuse', Bleeding: 'bleed' }[k] || k.toLowerCase()] || k; };
const ele = a => (ELE[tg(a)] || tg(a)) + '屬性';
const race = a => RACE[tg(a)] || tg(a);
const size = a => SIZE[tg(a)] || tg(a);
const cls = a => CLASS[tg(a)] || tg(a);
const sgn = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(+n.toFixed(2));
const pct = p => +(100 * p).toFixed(p < 0.01 ? 2 : 1) + '%';  // (a chance 0…1)
const secs = ms => +(ms / 1000).toFixed(1) + ' 秒';

// the sections, in order
export const SECTIONS = ['素質', '攻擊', '增傷', '防禦', '減傷', '抗性', '恢復', '技能', '觸發', '掉寶', '其他'];
// bonus → [section, what it is on (the key: the same one added up), its number, its words (n: the sum)].
// sum: a number added; flag: there or not; max: the most of them
const flat = (sec, label, unit = '', k = 1) => ({ sec, key: () => '', val: a => a[0] * k, text: (a, n) => `${label} ${sgn(n)}${unit}` });
const on = (sec, label, of, unit = '%') => ({ sec, key: a => tg(a[0]), val: a => a[1], text: (a, n) => label(of(a[0]), sgn(n) + unit) });
const sub = of => ({ sec: '減傷', key: a => tg(a[0]), val: a => -a[1], text: (a, n) => `受${of(a[0])} ${sgn(n)}%` });
const flag = (sec, words) => ({ sec, key: () => '', val: () => 1, how: 'flag', text: () => words });
const T = {
  bStr: flat('素質', 'STR'), bAgi: flat('素質', 'AGI'), bVit: flat('素質', 'VIT'), bInt: flat('素質', 'INT'), bDex: flat('素質', 'DEX'), bLuk: flat('素質', 'LUK'),
  bAllStats: flat('素質', '全素質'),
  bBaseAtk: flat('攻擊', 'ATK'), bMatk: flat('攻擊', 'MATK'), bAtkRate: flat('攻擊', 'ATK', '%'), bMatkRate: flat('攻擊', 'MATK', '%'),
  bHit: flat('攻擊', 'HIT'), bCritical: flat('攻擊', '爆擊'), bCritAtkRate: flat('攻擊', '爆擊傷害', '%'), bCriticalLong: flat('攻擊', '弓的爆擊'),
  bLongAtkRate: flat('攻擊', '遠距離傷害', '%'), bAspdRate: flat('攻擊', '攻擊速度', '%'), bAspd: flat('攻擊', 'ASPD'),
  bCriticalAddRace: on('攻擊', (x, n) => `對${x} 爆擊 ${n}`, race, ''),
  bSkillAtk: { sec: '攻擊', key: a => String(a[0]), val: a => a[1], text: (a, n, N) => `${N.skill(a[0])} 傷害 ${sgn(n)}%` },
  bIgnoreDefClass: { sec: '攻擊', key: a => tg(a[0]), val: () => 1, how: 'flag', text: a => `無視${cls(a[0])}的 DEF` },
  bIgnoreMdefClassRate: on('攻擊', (x, n) => `無視${x} MDEF ${n}`, cls),
  bDefRatioAtkClass: { sec: '攻擊', key: a => tg(a[0]), val: () => 1, how: 'flag', text: a => `對${cls(a[0])}：DEF 越高傷害越高` },
  bSplashRange: { sec: '攻擊', key: () => '', val: a => a[0], how: 'max', text: (a, n) => `普攻濺射周圍 ${n} 格` },
  bNoSizeFix: flag('攻擊', '無視體型修正'),
  bPerfectHitRate: { sec: '攻擊', key: () => '', val: a => a[0], how: 'max', text: (a, n) => `${n}% 必中` },
  bPerfectHitAddRate: flat('攻擊', '必中', '%'),
  bAtkEle: { sec: '攻擊', key: () => '', val: () => 1, how: 'flag', text: a => `攻擊變為${ele(a[0])}` },

  bAddRace: on('增傷', (x, n) => `對${x} ${n}`, race), bAddRace2: on('增傷', (x, n) => `對${x} ${n}`, a => RACE2[tg(a)] || tg(a)),
  bAddEle: on('增傷', (x, n) => `對${x} ${n}`, ele), bAddSize: on('增傷', (x, n) => `對${x} ${n}`, size),
  bAddClass: on('增傷', (x, n) => `對${x} ${n}`, cls),
  bMagicAddRace: on('增傷', (x, n) => `魔法對${x} ${n}`, race), bMagicAddEle: on('增傷', (x, n) => `魔法對${x} ${n}`, ele),
  bMagicAddSize: on('增傷', (x, n) => `魔法對${x} ${n}`, size), bMagicAddClass: on('增傷', (x, n) => `魔法對${x} ${n}`, cls),
  bMagicAtkEle: on('增傷', (x, n) => `${x}魔法 ${n}`, ele),
  bAddDamageClass: { sec: '增傷', key: a => String(a[0]), val: a => a[1], text: (a, n, N) => N.mob(a[0]) ? `對${N.mob(a[0])} ${sgn(n)}%` : '' },

  bDef: flat('防禦', 'DEF'), bMdef: flat('防禦', 'MDEF'), bDefRate: flat('防禦', 'DEF', '%'), bMdefRate: flat('防禦', 'MDEF', '%'),
  bFlee: flat('防禦', 'FLEE'), bFlee2: flat('防禦', '完全迴避'),
  bMaxHP: flat('防禦', 'MaxHP'), bMaxHPrate: flat('防禦', 'MaxHP', '%'), bMaxSP: flat('防禦', 'MaxSP'), bMaxSPrate: flat('防禦', 'MaxSP', '%'),
  bDefEle: { sec: '防禦', key: () => '', val: () => 1, how: 'last', text: a => `身體變為${ele(a[0])}` },

  // (less damage taken: shown as − on it)
  bSubEle: sub(ele), bSubRace: sub(race), bSubSize: sub(size), bSubClass: sub(cls),
  bLongAtkDef: flat('減傷', '受遠距離', '%', -1),
  bAddDefMonster: { sec: '減傷', key: a => String(a[0]), val: a => -a[1], text: (a, n, N) => N.mob(a[0]) ? `受${N.mob(a[0])} ${sgn(n)}%` : '' },
  bNoMagicDamage: { sec: '減傷', key: () => '', val: a => a[0], how: 'cap', text: (a, n) => `受魔法 −${n}%${n >= 50 ? '（不會被魔法指定）' : ''}` },
  bShortWeaponDamageReturn: flat('減傷', '反彈近距離物理傷害', '%'),
  bMagicDamageReturn: flat('減傷', '反彈單體魔法', '%'),

  bResEff: { sec: '抗性', key: a => eff(a[0]), val: a => a[1] / 100, how: 'cap', text: a => '', words: (k, n) => `${k} ${n}%` },

  bHPrecovRate: flat('恢復', 'HP 自然回復', '%'), bSPrecovRate: flat('恢復', 'SP 自然回復', '%'),
  bHPRegenRate: { sec: '恢復', key: a => String(a[1]), val: a => a[0], text: (a, n) => `每 ${secs(a[1])} HP ${sgn(n)}` },
  bSPRegenRate: { sec: '恢復', key: a => String(a[1]), val: a => a[0], text: (a, n) => `每 ${secs(a[1])} SP ${sgn(n)}` },
  bHPLossRate: { sec: '恢復', key: a => 'loss' + a[1], val: a => a[0], text: (a, n) => `每 ${secs(a[1])} HP −${n}` },
  bNoRegen: { sec: '恢復', key: a => String(a[0]), val: () => 1, how: 'flag', text: a => a[0] & 1 ? 'HP 不會自然回復' : 'SP 不會自然回復' },
  bHPDrainRate: { sec: '恢復', key: () => '', val: a => a[0], two: a => a[1], text: (a, n, N, m) => `普攻 ${pct(Math.min(1, n / 1000))} 機率吸收傷害 ${m}% 為 HP` },
  bSPDrainRate: { sec: '恢復', key: () => '', val: a => a[0], two: a => a[1], text: (a, n, N, m) => `普攻 ${pct(Math.min(1, n / 1000))} 機率吸收傷害 ${m}% 為 SP` },
  bSPDrainValue: flat('恢復', '每次普攻 SP'),
  bSPGainRace: on('恢復', (x, n) => `近身打倒${x} SP ${n}`, race, ''),
  bSPGainValue: flat('恢復', '近身打倒怪物 SP'), bHPGainValue: flat('恢復', '近身打倒怪物 HP'),
  bHealPower: flat('恢復', '治癒量', '%'),
  bAddItemHealRate: { sec: '恢復', key: a => String(a[0]), val: a => a[1], text: (a, n, N) => `${N.item(a[0])}回復量 ${sgn(n)}%` },
  bAddItemGroupHealRate: { sec: '恢復', key: a => String(a[0]), val: a => a[1], text: (a, n) => `${GROUP[String(a[0]).replace(/^IG_/, '')] || a[0]}回復量 ${sgn(n)}%` },

  bVariableCastrate: { sec: '技能', key: a => a.length > 1 ? String(a[0]) : '', val: a => a[a.length - 1],
    text: (a, n, N) => `${a.length > 1 ? N.skill(a[0]) + ' ' : ''}詠唱時間 ${sgn(n)}%` },
  bUseSPrate: flat('技能', 'SP 消耗', '%'), bDelayrate: flat('技能', '技能後延遲', '%'),
  bNoCastCancel: flag('技能', '詠唱不會被打斷'), bNoGemStone: flag('技能', '不消耗魔力礦石'),
  bAddSkillBlow: { sec: '技能', key: a => String(a[0]), val: a => a[1], text: (a, n, N) => `${N.skill(a[0])} 擊退 ${sgn(n)} 格` },

  bExpAddRace: on('掉寶', (x, n) => `打倒${x} 經驗 ${n}`, race),

  // (chances the simulation adds up, one roll: sim.js cardsOnHit's coma, breaking, class change; not a boss)
  bComaClass: { sec: '觸發', key: () => '', val: a => a[1] / 10000, text: (a, n) => `攻擊時 ${pct(Math.min(1, n))} 使對方 HP 變 1（頭目無效）` },
  bComaRace: { sec: '觸發', key: () => '', val: a => a[1] / 10000, text: (a, n) => `攻擊時 ${pct(Math.min(1, n))} 使${race(a[0])} HP 變 1` },
  bBreakWeaponRate: { sec: '觸發', key: () => '', val: a => a[0] / 10000, text: (a, n) => `攻擊時 ${pct(Math.min(1, n))} 破壞對方武器` },
  bBreakArmorRate: { sec: '觸發', key: () => '', val: a => a[0] / 10000, text: (a, n) => `攻擊時 ${pct(Math.min(1, n))} 破壞對方盔甲` },
  bClassChange: { sec: '觸發', key: () => '', val: a => a[0] / 10000, text: (a, n) => `攻擊時 ${pct(Math.min(1, n))} 把對方變成別的怪物（頭目無效）` },

  bNoKnockback: flag('其他', '不會被擊退'), bNoWalkDelay: flag('其他', '被打不會停頓'), bIntravision: flag('其他', '看得到隱身'),
  bRestartFullRecover: flag('其他', '復活時 HP、SP 全滿'),
  bUnbreakableWeapon: flag('其他', '武器不會損壞'), bUnbreakableArmor: flag('其他', '盔甲不會損壞'),
  bSpeedRate: { sec: '其他', key: () => '', val: a => a[0], how: 'max', text: (a, n) => `移動速度 +${n}%` },
};

// the chance ones, one card's each rolled on its own (sim.js cardSpells, cardEff, cardBuffs; the drops, drains and
// coma above add up): [section, key, chance 0…1, words of what goes off]
const ranges = (bf, SHORT, LONG) => (bf & SHORT) && !(bf & LONG) ? '近距離' : (bf & LONG) && !(bf & SHORT) ? '遠距離' : '';
const killed = a => `打倒${a.length > 2 && tg(a[1]) !== 'All' ? race(a[1]) : '怪物'}時`;
const CHANCE = {
  bAddMonsterDropItem: (a, N) => ({ sec: '掉寶', when: killed(a), what: `掉落${N.item(a[0])}`, p: a[a.length - 1] / 10000 }),
  bAddMonsterDropItemGroup: a => ({ sec: '掉寶', when: killed(a), what: `掉落${GROUP[String(a[0]).replace(/^IG_/, '')] || a[0]}`, p: a[a.length - 1] / 10000 }),
  bGetZenyNum: a => ({ sec: '掉寶', when: '打倒怪物時', what: `得到 1～${a[0]} zeny`, p: a[1] / 100 }),
  bAutoSpell: (a, N) => ({ when: '普攻時', what: `施放 ${N.skill(a[0])} Lv${a[1]}${a[3] & 2 ? '（隨機等級）' : ''}${a.length > 3 && !(a[3] & 1) ? '（對自己）' : ''}`, p: a[2] / 1000 }),
  bAutoSpellWhenHit: (a, N) => ({ when: '被打時', what: `施放 ${N.skill(a[0])} Lv${a[1]}`, p: a[2] / 1000 }),
  bAddEff: a => ({ when: '攻擊時', what: `使對方${eff(a[0])}`, p: a[1] / 10000 }),
  bAddEff2: a => ({ when: '攻擊時', what: `使自己${eff(a[0])}`, p: a[1] / 10000 }),
  bAddEffWhenHit: a => ({ when: '被打時', what: (a[2] & 1) && !(a[2] & 2) ? `使自己${eff(a[0])}` : `使對方${eff(a[0])}`, p: a[1] / 10000 }),
  bSPVanishRate: a => ({ when: '攻擊時', what: `消去對方 SP ${a[1]}%`, p: a[0] / 1000 }),
};

// (the sets' names for the same: one sum — battle.js's varCast, spCut)
const SAME = { bCastrate: 'bVariableCastrate', bUseSPRate: 'bUseSPrate' };
// characters' card ids → { cards: n, off: [card x no use to who], sets: [[card ids]], sections: [[name, [line]]] };
// N: { skill(name or id), item(id), mob(id), card(id) } names
export function cardSum(ids, who, cardOf, N) {
  const sums = new Map(), chances = new Map(), off = new Map(), other = [];
  const take = (c, from) => {
    if (c.call === 'autobonus' || c.call === 'autobonus2') {
      const inner = scriptCalls(c.args[0], who).map(k => lineOf(k, N)).filter(Boolean).join('、');
      return chance(`${c.call === 'autobonus2' ? '被打時' : '攻擊時'}|${c.args[0]}|${c.args[2]}`,
        { when: c.call === 'autobonus2' ? '被打時' : '攻擊時', what: `${secs(c.args[2])}內${inner}`, p: c.args[1] / 1000 });
    }
    const [named, ...a] = c.args, name = SAME[named] || named;
    if (CHANCE[name]) { const o = CHANCE[name](a, N); return chance(`${name}|${o.what}|${o.when}`, o); }
    const t = T[name];
    if (!t) { other.push(from); return; }
    const k = name + '|' + t.key(a), was = sums.get(k), v = t.val(a);
    if (!was) { sums.set(k, { t, a, n: v, m: t.two ? t.two(a) : 0 }); return; }
    was.n = t.how === 'max' ? Math.max(was.n, v) : t.how === 'flag' ? 1 : t.how === 'last' ? v : was.n + v;
    if (t.how === 'last') was.a = a;
    if (t.two) was.m += t.two(a);
  };
  const chance = (k, o) => { const was = chances.get(k); if (was) was.ps.push(o.p); else chances.set(k, { ...o, ps: [o.p] }); };
  let n = 0;
  for (const id of ids || []) {
    const x = cardOf(id);
    if (!x) continue;
    n++;
    const calls = activeCalls(x, who);
    if (!calls.length) { off.set(+id, (off.get(+id) || 0) + 1); continue; }
    for (const c of calls) take(c, x);
  }
  const sets = activeSets(ids, who);
  for (const s of sets) for (const c of s.calls) take(c, null);
  // in sections, each as first seen
  const by = new Map(SECTIONS.map(s => [s, []]));
  const order = Object.keys(T), rank = k => order.indexOf(k.split('|')[0]);
  for (const [, { t, a, n: v, m }] of [...sums].sort((x, y) => rank(x[0]) - rank(y[0]))) {
    if (!v && t.how !== 'flag') continue;
    const line = t.words ? t.words(t.key(a), t.how === 'cap' ? Math.min(100, +v.toFixed(2)) : v) : t.text(a, t.how === 'cap' ? Math.min(100, v) : v, N, m);
    if (line) by.get(t.sec).push(line);
  }
  for (const o of chances.values()) {
    const p = 1 - o.ps.reduce((q, p) => q * (1 - Math.min(1, p)), 1);
    by.get(o.sec || '觸發').push(`${o.when} ${pct(p)} ${o.what}`);  // (the chance of it all together only, by request)
  }
  for (const x of new Set(other)) if (x) by.get('其他').push(`${x.name}（見單張說明）`);
  return { cards: n, off: [...off].map(([id, k]) => [cardOf(id), k]), sets: sets.map(s => s.cards),
    sections: [...by].filter(([, l]) => l.length) };
}
// one call in words (an autobonus' bonuses: '爆擊 +100')
function lineOf(c, N) {
  const [named, ...a] = c.args, t = T[SAME[named] || named];
  if (!t) return '';
  const v = t.val(a);
  return t.words ? t.words(t.key(a), v) : t.text(a, v, N, t.two ? t.two(a) : 0);
}
