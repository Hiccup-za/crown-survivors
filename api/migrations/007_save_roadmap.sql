-- Optional roadmap progress blob (blessings, cosmetics, forge, challenges, endless bests).

ALTER TABLE player_saves ADD COLUMN IF NOT EXISTS roadmap jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE player_snapshots ADD COLUMN IF NOT EXISTS roadmap jsonb NOT NULL DEFAULT '{}'::jsonb;