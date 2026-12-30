// The API's own types, so a changed response fails the typecheck here instead of breaking the page.
export type { AdminStats } from "../../../api/_src/admin.ts";
export type { BetaStats } from "../../../api/_src/beta-stats.ts";
export type { Device, PlayerRow, Profile } from "../../../api/_src/players.ts";

export type Me = { user: { id: string; name: string; email?: string } | null };

/** A row of /api/admin/leaderboard or an event board; which numbers are set depends on the board. */
export type BoardRow = {
  rank: number; user_id: string; handle: string | null; name: string | null; avatar: string | null; hero: string;
  time_s: number; kills: number; curse?: number; crowns?: number; rituals?: number; first_crown_s?: number;
};

/** One of BetaStats.recent, which the API types loosely */
export type BetaRun = {
  created_at: string; version: string; mode: string; period: string; hero: string; result: string; death_cause: string | null; time_s: number; kills: number; level: number;
  gold_earned: number; curse: number | null; bosses: number | null; crowns: number | null; build: Partial<Record<string, Record<string, number>>> | null;
  install_id: string; name: string | null; handle: string | null;
};
