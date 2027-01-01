// The game's places and starting points (game.js), apart so the list of the assets the game needs (needs.js) can be
// made in Node too (no DOM here).

// the login screen's music (the client's BGM 01, as roBrowser's LoginEngine plays it), on the title
export const TITLE_BGM = 'bgm/01.mp3';
// the login screen's button sound (by request; the client's "button sound", as roBrowser's LoginEngine and CharEngine play it)
export const BUTTON_SOUND = '버튼소리.wav';
// 對戰's music (by request): the client's of its PvP waiting rooms (pvp_y_room, pvp_n_room: viewer/bgm.json)
export const PVP_BGM = 'bgm/52.mp3';
export const FIRST_JOBS = ['검사', '마법사', '궁수', '성직자', '상인', '도둑'];
// A new game's start (by request): one Novice at level 1 on the training ground (TRAIN: the client's new_zone03, the
// field of its novice grounds, under new_1-x's music), nine of the plain Poring, Lunatic and Fabre there (by
// request: the last one takes it to TRAIN.top), a wave of each in that order (by request; in place of rAthena's new_1-3 Little Porings), their HP and ATK times TRAIN.k (by request: over sooner), that do not
// come for it, the Novice there unable to die (by request: sim.js undying, as renewal's base ATK, STR + level, is
// not scaled); each one down a level up to TRAIN.top, then the job menu, the Novice off to that job's town (HOME_TOWN:
// where it changes jobs in RO), where two recruits walk up and join, and on to the level chain
export const NOVICE = '초보자';
export const TRAIN = { map: 'new_zone03', label: '初心者訓練場', mobs: [[1002, 3], [1063, 3], [1007, 3]], k: 0.1, top: 10, bgm: 'bgm/30.mp3' };
export const HOME_TOWN = { 검사: 'izlude', 마법사: 'geffen', 궁수: 'payon', 성직자: 'prontera', 상인: 'alberta', 도둑: 'morocc' };
export const TOWN_ZH = { prontera: '普隆德拉', izlude: '伊斯魯德', geffen: '吉芬', morocc: '夢羅克', payon: '斐揚', alberta: '艾爾貝塔' };

export const TOWNS = ['prontera', 'izlude', 'geffen', 'morocc', 'payon', 'alberta'];  // 普隆德拉, 伊斯魯德, 吉芬, 夢羅克, 斐揚, 艾爾貝塔

// Each job's job change room (by request): the map its NPC stands in (scripts/map2gltf.py JOB_ROOMS: one patch,
// the NPC in its middle; rAthena npc/re/jobs/1-1/*.txt), in its town (HOME_TOWN); `door`, where one comes in by the
// warp nearest it (rAthena npc/re/warps, npc/warps: the warp's destination), and `out`, the warp out there (by
// request: it walks in from that way, from ROOM_IN cells off its place on the way from the door, and back out toward
// it). Geffen's way out of the guild is not among the warps: its door.
export const JOB_ROOM = {
  검사: { map: 'izlude_in', door: [74, 161], out: [74, 158] },    // from izlude (iz04)
  마법사: { map: 'geffen_in', door: [162, 97], out: [162, 97] },  // from geffen (gef05)
  궁수: { map: 'payon_in02', door: [64, 60], out: [64, 56] },     // from pay_arche (payonwarp051)
  성직자: { map: 'prt_church', door: [172, 19], out: [168, 19] }, // from the church's hall (prtch01)
  상인: { map: 'alberta_in', door: [74, 44], out: [78, 44] },     // from alberta (alb06)
  도둑: { map: 'moc_prydb1', door: [56, 115], out: [59, 115] },   // from the pyramid's hall (mocp12-1)
  // the second jobs' (by request: the leader walks there from the town to change, secondJobScene), the NPC that calls
  // Job_Change (rAthena npc/jobs/2-1, 2-2; npc/re/jobs/2-2 for the Crusader's); `i`, its patch's in floors.json
  // when the map has more than one (the church's: the Acolyte's first). Sage's and the Bard's have no warp near:
  // they walk in from across the hall (Juno's academy) or the street (Comodo). `at`, the map whose minimap the 轉職
// tab shows for it (the town or field it is in: the rooms have none), `zh` the place's name there; the priest's
// NPC to the upper right on the screen (`npc`, by request: its room like the acolyte's, seen another way)
  // (the knight's, by request: `stand` across the counter west of the NPC (x 86-87), facing it, not before its
  // enclosure on the side it faces; `from: 'north'`, the view it had turned 180°, as the crusader's)
  기사: { map: 'prt_in', door: [80, 110], out: [80, 113], stand: [85, 101], from: 'north', at: 'prontera', zh: '普隆德拉 騎士團' },        // from prontera (prt11)
  // (the crusader's, by request, issue 43: `stand` across the table north of the NPC, facing it, not on its side by
  // the NPC's facing; `from: 'north'` lifts the camera's south-only limit for this room alone, seen from the north,
  // and `npc: 'left'` its 45° to that side first: the view the room had before, turned 180°)
  크루세이더: { map: 'prt_cas', door: [247, 107], out: [247, 107],  // (out: the warp's own cell cannot be walked to)
    stand: [251, 81], npc: 'left', from: 'north', at: 'prontera', zh: '普隆德拉中央宮' }, // from the castle's crusaders' room (cruroom_in)
  위저드: { map: 'gef_tower', door: [116, 28], out: [116, 31], at: 'geffen', zh: '吉芬 中央塔' },   // from the tower below (geft03)
  세이지: { map: 'yuno_in02', door: [68, 61], out: [68, 61], at: 'yuno', zh: '朱諾 賢者城堡' },
  // (the hunter's NPC to the upper left, by report, issue 12: from the other side the room's east wall, its black
  // top, hid half the screen beside the NPC; `stand` a cell east, not behind the post at the counter's end)
  헌터: { map: 'hu_in01', door: [381, 368], out: [381, 363], npc: 'left', stand: [387, 369], at: 'hugel', zh: '毀葛 獵人公會' },     // from hugel (hugel41)
  바드: { map: 'comodo', door: [256, 123], out: [256, 123], at: 'comodo', zh: '克魔島' },
  // (the dancer's from the hall south of the stage, by report: unseen, as where Comodo's door NPC warps one in, (105,
  // 109), is walled off from it)
  무희: { map: 'job_duncer', door: [95, 70], out: [95, 70], at: 'comodo', zh: '克魔島小劇場' },
  프리스트: { map: 'prt_church', i: 1, door: [27, 19], out: [31, 19], npc: 'right', at: 'prontera', zh: '普隆德拉 大聖堂' }, // from the church's hall (prtch02-1)
  몽크: { map: 'monk_in', door: [98, 30], out: [98, 27], at: 'prt_fild03', zh: '聖卡畢利那修道院' },         // from the monastery's yard (monk01)
  제철공: { map: 'ein_in01', door: [14, 17], out: [14, 14], at: 'einbroch', zh: '艾音布羅克 鐵匠公會' },      // from einbroch (ein_jb01)
  연금술사: { map: 'alde_alche', door: [113, 178], out: [114, 183], at: 'aldebaran', zh: '艾爾帕蘭 鍊金術師公會' }, // from the floor above (alche#1F_2F)
  어세신: { map: 'in_moc_16', door: [18, 11], out: [18, 8], at: 'moc_fild16', zh: '蘇克拉特沙漠 刺客公會' },      // from the desert (16_to_guild)
  // (the rogue's `stand`, where one stands before the NPC, by report: the cells it faces 2 off are behind its
  // counter, y 118-119; across it)
  로그: { map: 'in_rogue', door: [380, 125], out: [375, 125], stand: [363, 117], at: 'cmd_fild07', zh: '燈塔島 流氓公會' },    // from the hall beyond (rogue01-02)
};

// The MVPs past base 99 (by request: the 地圖 window's carousel, one to pick and fight): each where rAthena spawns
// it (npc/re/mobs/fields, dungeons: its boss_monster line; the guild dungeons' gld_ left out, Atroce's first of its
// fields), `i` the patch of that map's floor it is fought on (floors.json: the one with the most open cells, as an
// MVP walks anywhere on its map). Awakened Ferre (3073) has no spawn of its own: not here. Lowest level first.
// Its attack as rAthena has it; `k`, its HP times that (by request: an MVP made for many players cut to where a
// party of three with the right jobs and cards wins about 30% of the time, within 90 s or longer: viewer/bench/mvp.mjs,
// mvp.json and mvp-search.json — the better of the base party's and the searched party's; Doppelganger's a guess
// between its 0.9 (23%) and the base party's), Heal on it as much less (sim.js healScale); `cut`, a skill's level
// lowered where no party could stand it (Stormy Knight's 風屬性攻擊 at Lv 1). Past Lv 100 the base party's alone
// (mvp-high.json, not searched yet; Turtle General's won in under 90 s).
export const MVPS = [
  { id: 1087, map: 'gef_fild03', i: 1, k: 1 },                    // 獸人英雄 Lv 50
  { id: 1147, map: 'anthell02', i: 1, k: 0.9 },                   // 蟻后 55
  { id: 1190, map: 'gef_fild10', i: 2, k: 1 },                    // 獸人酋長 55
  { id: 1115, map: 'pay_fild10', i: 0, k: 0.57 },                 // 虎王 65
  { id: 1086, map: 'prt_sewb4', i: 2, k: 1 },                     // 黃金蟲 65
  { id: 1038, map: 'moc_pryd04', i: 0, k: 0.21 },                 // 俄塞里斯 68
  { id: 1511, map: 'moc_pryd06', i: 2, k: 1 },                    // 古埃及王 69
  { id: 1159, map: 'moc_fild17', i: 0, k: 1 },                    // 皮里恩 71
  { id: 1389, map: 'gef_dun01', i: 5, k: 1 },                     // 德古拉男爵 75
  { id: 1046, map: 'gef_dun02', i: 2, k: 0.8 },                   // 死靈 77
  { id: 1059, map: 'mjolnir_04', i: 3, k: 1 },                    // 蜂后 78
  { id: 1150, map: 'pay_dun04', i: 3, k: 1 },                     // 月夜貓 79
  { id: 1688, map: 'ayo_dun02', i: 1, k: 1 },                     // 嗒妮小姐 80
  { id: 1039, map: 'prt_maze03', i: 4, k: 0.57 },                 // 巴風特 81
  { id: 1157, map: 'in_sphinx5', i: 2, k: 1 },                    // 法老王 85
  { id: 1112, map: 'treasure02', i: 0, k: 0.055 },                // 海盜之王 91
  { id: 1251, map: 'xmas_dun02', i: 3, k: 0.27, cut: { NPC_WINDATTACK: 1 } },// 冰暴騎士 92
  { id: 2068, map: 'bra_dun02', i: 3, k: 1 },                     // 波伊塔塔 93
  { id: 1272, map: 'gl_chyard', i: 3, k: 0.48 },                  // 黑暗之王 96
  { id: 1630, map: 'lou_dun03', i: 2, k: 0.3 },                   // 白素貞 97
  { id: 1885, map: 'mosk_dun03', i: 0, k: 0.48 },                 // 青冠龍 97
  { id: 1492, map: 'ama_dun03', i: 2, k: 0.56 },                  // 元靈武士 100
  { id: 1623, map: 'ein_dun02', i: 5, k: 0.37 },                  // RSX-0806 100
  { id: 1418, map: 'gon_dun03', i: 2, k: 0.14 },                  // 墨蛇君 105
  { id: 1312, map: 'tur_dun04', i: 0, k: 0.031 },                 // 烏龜將軍 110
  { id: 1583, map: 'beach_dun', i: 4, k: 0.17 },                  // 塔奧群卡 110
  { id: 3633, map: 'slabw01', i: 3, k: 0.22 },                    // 劇毒凱美拉 110
  { id: 1785, map: 'ra_fild03', i: 1, k: 0.24 },                  // 阿特羅斯 113
];
// How far each one's standing reaches from its feet, [up, down, side] px (game.js mobSize: its canvas on the carousel),
// worked out once by scripts/mvpfig.py from its sprite (run it again after adding one or rebuilding its sprite)
export const MVP_FIG = { 1087: [153, 9, 42], 1147: [141, 25, 79], 1190: [94, 12, 45], 1115: [98, 11, 116], 1086: [41, 9, 35], 1038: [76, 15, 26], 1511: [118, 23, 48], 1159: [110, 8, 82], 1389: [158, 0, 39], 1046: [81, 9, 15], 1059: [78, 0, 20], 1150: [79, 9, 45], 1688: [131, 20, 81], 1039: [115, 15, 76], 1157: [132, 10, 19], 1112: [111, 6, 34], 1251: [128, 10, 88], 2068: [130, 14, 82], 1272: [183, 30, 87], 1630: [108, 0, 33], 1885: [153, 21, 99], 1492: [280, 10, 68], 1623: [195, 11, 121], 1418: [149, 35, 76], 1312: [92, 19, 49], 1583: [90, 4, 62], 3633: [125, 20, 68], 1785: [121, 7, 56] };

