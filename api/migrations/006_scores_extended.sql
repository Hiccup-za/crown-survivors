-- Extended leaderboard rows: mode, period, composite score, metadata (backwards compatible).

ALTER TABLE scores ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'classic';
ALTER TABLE scores ADD COLUMN IF NOT EXISTS period text;
ALTER TABLE scores ADD COLUMN IF NOT EXISTS score bigint NOT NULL DEFAULT 0;
ALTER TABLE scores ADD COLUMN IF NOT EXISTS metadata jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE scores DROP CONSTRAINT IF EXISTS scores_mode_chk;
ALTER TABLE scores ADD CONSTRAINT scores_mode_chk CHECK (mode IN ('classic', 'endless', 'daily', 'weekly', 'monthly', 'challenge'));

CREATE INDEX IF NOT EXISTS scores_mode_period_idx ON scores (mode, COALESCE(period, ''), created_at DESC);
CREATE INDEX IF NOT EXISTS scores_endless_time_idx ON scores (time_s DESC) WHERE mode = 'endless';
CREATE INDEX IF NOT EXISTS scores_score_idx ON scores (score DESC);