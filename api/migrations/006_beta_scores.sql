-- Leaderboard of the passcode-gated beta (docs/beta.md). Its own table, so beta runs never reach the live boards.
-- The live game does not use it. Idempotent: safe to run more than once.

CREATE TABLE IF NOT EXISTS beta_scores (
  id         bigserial PRIMARY KEY,
  user_id    text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
  hero       text NOT NULL CHECK (char_length(hero) BETWEEN 1 AND 32),
  curse      smallint NOT NULL CHECK (curse BETWEEN 0 AND 5),
  won        boolean NOT NULL,
  time_s     integer NOT NULL CHECK (time_s BETWEEN 0 AND 86400),
  kills      integer NOT NULL CHECK (kills BETWEEN 0 AND 50000),
  bosses     smallint NOT NULL CHECK (bosses BETWEEN 0 AND 500),
  mode       text NOT NULL CHECK (mode IN ('classic', 'endless', 'daily', 'weekly', 'monthly')),
  period     text NOT NULL DEFAULT '',
  score      integer NOT NULL CHECK (score >= 0),
  metadata   jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS beta_scores_board_idx ON beta_scores (mode, period, user_id);
CREATE INDEX IF NOT EXISTS beta_scores_user_created_idx ON beta_scores (user_id, created_at DESC);
