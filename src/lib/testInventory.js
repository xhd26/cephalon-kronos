/**
 * testInventory.js
 *
 * Builds a made-up Warframe inventory (same shape as the game's inventory API
 * response) from the real export data, so screens like Foundry and Mastery
 * helper can be tried without syncing an account. Everything is generated
 * from a fixed seed, so the test inventory looks the same on every load.
 *
 * Nothing here talks to the game or the network.
 */

// Small seeded random generator (mulberry32) so results are repeatable.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const asMap = (x) => {
  if (!x) return {};
  if (Array.isArray(x)) return Object.fromEntries(x.filter((e) => e?.uniqueName).map((e) => [e.uniqueName, e]));
  return x;
};

const oid = (n) => ({ $oid: `7e57${String(n).padStart(20, '0')}` });
const date = (ms) => ({ $date: { $numberLong: String(Math.round(ms)) } });

export function buildTestInventory(exports) {
  const rnd = seeded(20261217);
  const pick = (arr, n) => {
    const copy = [...arr];
    const out = [];
    while (copy.length && out.length < n) out.push(copy.splice(Math.floor(rnd() * copy.length), 1)[0]);
    return out;
  };

  const EWf = asMap(exports.ExportWarframes);
  const EW = asMap(exports.ExportWeapons);
  const ES = asMap(exports.ExportSentinels);
  const ER = asMap(exports.ExportRecipes);
  const ERg = asMap(exports.ExportRegions);

  const recipeFor = {};
  for (const [bp, r] of Object.entries(ER)) {
    if (r?.resultType && !bp.includes('Component')) recipeFor[r.resultType] ??= bp;
  }

  const byCat = (map, cat) => Object.keys(map).filter((k) => map[k]?.productCategory === cat && recipeFor[k]).sort();
  const frames = byCat(EWf, 'Suits');
  const primaries = byCat(EW, 'LongGuns');
  const secondaries = byCat(EW, 'Pistols');
  const melees = byCat(EW, 'Melee');
  const sentinels = byCat(ES, 'Sentinels');

  let idn = 1;
  const xpInfo = [];
  // Owned item with a rank between 0 and 30; mastered ones also go in XPInfo.
  const owned = (list, n, perRank) => pick(list, n).map((type) => {
    const rank = rnd() < 0.45 ? 30 : Math.floor(rnd() * 30);
    const xp = rank * rank * perRank;
    if (xp > 0) xpInfo.push({ ItemType: type, XP: xp });
    return { ItemType: type, XP: xp, ItemId: oid(idn++), Polarized: rank === 30 && rnd() < 0.3 ? 2 : 0 };
  });

  const Suits = owned(frames, 18, 1000);
  const LongGuns = owned(primaries, 26, 500);
  const Pistols = owned(secondaries, 22, 500);
  const Melee = owned(melees, 24, 500);
  const Sentinels = owned(sentinels, 3, 1000);

  // Some items mastered in the past but since sold (XPInfo only).
  for (const type of pick([...primaries, ...secondaries, ...melees], 60)) {
    if (!xpInfo.some((x) => x.ItemType === type)) xpInfo.push({ ItemType: type, XP: 450000 });
  }

  // Blueprints: a mix of normal and prime items, with partial resources.
  const Recipes = [];
  const misc = new Map();
  const addMisc = (type, n) => misc.set(type, (misc.get(type) ?? 0) + n);
  const resultPool = [...frames, ...primaries, ...secondaries, ...melees];
  const primePool = resultPool.filter((t) => /Prime/.test(t));
  const normalPool = resultPool.filter((t) => !/Prime/.test(t));
  const chosen = [...pick(primePool, 14), ...pick(normalPool, 30)];
  for (const type of chosen) {
    const bp = recipeFor[type];
    const recipe = ER[bp];
    if (!recipe) continue;
    Recipes.push({ ItemType: bp, ItemCount: 1 + (rnd() < 0.15 ? 1 : 0) });
    for (const ing of recipe.ingredients ?? []) {
      const need = ing.ItemCount ?? 1;
      const roll = rnd();
      const have = roll < 0.55 ? need + Math.floor(rnd() * need) : Math.floor(rnd() * need);
      if (have > 0) addMisc(ing.ItemType, have);
      // Component parts: sometimes own the component blueprint instead.
      if (ing.ItemType.includes('Component') && have === 0 && rnd() < 0.5) {
        Recipes.push({ ItemType: ing.ItemType.replace('Component', 'Blueprint'), ItemCount: 1 });
      }
    }
  }
  addMisc('/Lotus/Types/Items/MiscItems/PrimeBucks', 1590);
  addMisc('/Lotus/Types/Items/MiscItems/ArgonCrystal', 2);
  const MiscItems = [...misc].map(([ItemType, ItemCount]) => ({ ItemType, ItemCount }));

  // Foundry queue: two building, one ready to claim, one long build.
  const now = Date.now();
  const PendingRecipes = pick(chosen, 4).map((type, i) => {
    const bp = recipeFor[type];
    const offsets = [3 * 3600e3, 40 * 60e3, -5 * 60e3, 2.5 * 86400e3];
    return { ItemType: bp, CompletionDate: date(now + offsets[i]), ItemId: oid(idn++) };
  });

  // Star chart: most nodes played, about a third on Steel Path.
  const Missions = [];
  for (const [tag, node] of Object.entries(ERg)) {
    if (node?.nodeType !== 0 && node?.nodeType !== 7) continue;
    if (rnd() < 0.85) Missions.push({ Tag: tag, Completes: 1 + Math.floor(rnd() * 20) });
    if (rnd() < 0.35) Missions.push({ Tag: tag, Completes: 1, Tier: 1 });
  }

  // Pick a Mastery Rank that matches the XP above (each rank r needs r² × 2500
  // in total), so the rank progress bar shows a sensible partial value.
  const PlayerSkills = {
    LPS_TACTICAL: 7, LPS_PILOTING: 10, LPS_ENGINEERING: 10, LPS_GUNNERY: 6, LPS_COMMAND: 4,
    LPS_DRIFT_RIDING: 8, LPS_DRIFT_COMBAT: 10, LPS_DRIFT_OPPORTUNITY: 5, LPS_DRIFT_ENDURANCE: 10
  };
  let totalXP = Object.values(PlayerSkills).reduce((s, r) => s + r * 1500, 0);
  for (const x of xpInfo) {
    const perRank = EWf[x.ItemType] || ES[x.ItemType] ? 1000 : 500;
    const rank = Math.min(30, Math.floor(Math.sqrt(x.XP / perRank)));
    totalXP += rank * (perRank === 1000 ? 200 : 100);
  }
  for (const m of Missions) {
    const node = ERg[m.Tag];
    totalXP += node?.nodeType === 7 ? 1000 : (node?.masteryExp ?? 0);
  }
  const PlayerLevel = Math.min(30, Math.floor(Math.sqrt(totalXP / 2500)));

  return {
    PlayerLevel,
    RegularCredits: 18_450_320,
    PremiumCredits: 1_275,
    FusionPoints: 384_900,
    Suits, LongGuns, Pistols, Melee, Sentinels,
    Recipes,
    MiscItems,
    PendingRecipes,
    XPInfo: xpInfo,
    Missions,
    PlayerSkills,
    InfestedFoundry: { ConsumedSuits: pick(Suits.map((s) => s.ItemType), 3).map((s) => ({ s })) },
    __testInventory: true
  };
}
