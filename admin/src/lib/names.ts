// Display names for the ids the API returns. A missing key shows as its id, title-cased.
// test/names.test.ts checks these against the game files, so a new hero, item or enemy cannot go unnamed.

/** "pumpkin-prince" or "thorn_mother" -> "Pumpkin Prince" */
export const title = (id: string) => id.split(/[-_]/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");

/** [id, name, max level] in shop order: META in public/index.html */
export type Upgrade = [id: string, name: string, max: number];
export const LIVE_UPGRADES: Upgrade[] = [
  ["might", "Might", 10], ["hp", "Vitality", 10], ["armor", "Plating", 3], ["speed", "Swiftness", 5], ["magnet", "Attraction", 5],
  ["greed", "Greed", 5], ["reroll", "Reroll", 3], ["choice", "Insight", 1], ["revive", "Revive", 1],
];
/** META in beta/index.html */
export const BETA_UPGRADES: Upgrade[] = [
  ["might", "Might", 20], ["hp", "Vitality", 20], ["armor", "Plating", 6], ["speed", "Swiftness", 10], ["magnet", "Attraction", 10],
  ["greed", "Greed", 10], ["reroll", "Reroll", 5], ["choice", "Insight", 2], ["revive", "Revive", 2], ["slotW", "Royal Armory", 4], ["slotP", "Royal Satchel", 4],
];

/** CH order in the game files; saves refer to heroes by this index. */
export const HEROES = ["King Cube", "Ruby Knight", "Mint Mage", "Shadow Rogue", "Pumpkin Prince"];

export type ItemKind = "w" | "ps" | "evo" | "mythic";
export const ITEM_KINDS: { value: ItemKind; label: string }[] = [
  { value: "w", label: "Weapons" }, { value: "ps", label: "Passives" }, { value: "evo", label: "Evolutions" }, { value: "mythic", label: "Mythics" },
];
/** WP (n and e), PS and MYTHIC in beta/index.html */
export const ITEMS: Record<ItemKind, Record<string, string>> = {
  w: {
    bolt: "Scepter Bolt", orb: "Orbit Coins", rain: "Gold Rain", aura: "Royal Aura", boom: "Crown Boomerang", zap: "Thunder Block",
    pumpkin: "Magic Pumpkin", lance: "Royal Lance", frost: "Frost Scepter", chalice: "Cursed Chalice", dagger: "Jester Knives",
  },
  ps: {
    might: "Might", tome: "Tome", magnet: "Magnet", area: "Area", armor: "Armor", boots: "Boots", luck: "Luck", heart: "Heart",
    bloom: "Gourd Bloom", haste: "Quicksilver", thorns: "Iron Mantle", vamp: "Sanguine Fang", pierce: "Keen Edge",
  },
  evo: {
    bolt: "Royal Barrage", orb: "Royal Halo", rain: "Midas Torrent", aura: "Throne Aura", boom: "Crown Storm", zap: "Stormcaller",
    pumpkin: "Night Harvest", lance: "Sovereign Halberd", frost: "Glacial Crown", chalice: "Blood Grail", dagger: "Phantom Volley",
  },
  mythic: {
    tempest: "Imperial Tempest", deluge: "Sovereign Treasury", wrath: "Eternal Monarchy", hoarfrost: "Permafrost Sovereign", crimson: "Crimson Masquerade",
  },
};
export const itemName = (kind: string, id: string) => ITEMS[kind as ItemKind]?.[id] ?? title(id);

/** What dealt the last hit: Harvest Moon causes, BOSS, attacks and ENAME in beta/index.html */
export const CAUSES: Record<string, string> = {
  horde: "Horde", boss: "Ritual boss", gourd: "Night Gourd", other: "Other",
  boss0: "Blob King", boss1: "Bat Queen", boss2: "Lava King", boss3: "Thorn Mother", boss4: "Storm Sovereign",
  shot: "Projectile", slam: "Slam attack",
  blob: "Mud Blob", bat: "Night Bat", skel: "Bone Soldier", ghost: "Pale Ghost", imp: "Fire Imp", vine: "Thorn Vine", frog: "Bog Frog",
  wisp: "Cloud Wisp", harpy: "Sky Harpy", charger: "Court Charger", spitter: "Venom Spitter", shield: "Shield Knight", splitter: "Crystal Splitter",
  pip: "Pip", shade: "Shade Bat", cskel: "Candy Skel", jwisp: "Jack Wisp", sknight: "Skelly Knight",
};
export const causeName = (id: string | null) => CAUSES[id ?? "other"] ?? title(id ?? "other");

export const BETA_MODES: Record<string, string> = {
  classic: "Classic", endless: "Endless", daily: "Daily challenge", weekly: "Weekly challenge", monthly: "Monthly challenge", halloween: "Harvest Moon",
};
export const modeName = (id: string) => BETA_MODES[id] ?? title(id);

export const resultName = (r: string) => ({ win: "Won", quit: "Gave up", death: "Died" })[r] ?? title(r);

/** Codex items are "<kind>:<id>" (codexItemKey in the game files), enemies are bare ids. */
export function codexName(key: string): string {
  const [kind, id] = key.includes(":") ? key.split(":") : ["", key];
  return kind ? itemName(kind, id) : causeName(id);
}
