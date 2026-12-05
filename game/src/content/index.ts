// Bundled default content (game/content/*.json), validated at import.
import heroes from "../../content/heroes.json";
import weapons from "../../content/weapons.json";
import passives from "../../content/passives.json";
import enemies from "../../content/enemies.json";
import bosses from "../../content/bosses.json";
import stage from "../../content/stage.json";
import player from "../../content/player.json";
import endless from "../../content/endless.json";
import meta from "../../content/meta.json";
import { type Content, parseContent } from "./schema.ts";

export const CONTENT_FILES = ["heroes", "weapons", "passives", "enemies", "bosses", "stage", "player", "endless", "meta"] as const;
export type ContentFile = (typeof CONTENT_FILES)[number];

export const rawDefaults = { heroes, weapons, passives, enemies, bosses, stage, player, endless, meta };

const parsed = parseContent(rawDefaults);
if (!parsed.ok) throw new Error("Bundled content is invalid:\n" + parsed.issues.join("\n"));
export const defaultContent: Content = parsed.content;

export * from "./schema.ts";
