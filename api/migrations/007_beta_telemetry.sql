-- Analytics of the passcode-gated beta (docs/beta.md): sessions, runs and latest saves in their own tables, so beta play never
-- mixes with the live game's telemetry. The live game does not use them. Idempotent: safe to run more than once.

-- One row per page load.
CREATE TABLE IF NOT EXISTS beta_sessions (
  session_id uuid PRIMARY KEY,
  install_id uuid NOT NULL,
  user_id    text REFERENCES "user"("id") ON DELETE SET NULL,
  version    text NOT NULL DEFAULT '',
  touch      boolean NOT NULL DEFAULT false,
  runs       integer NOT NULL DEFAULT 0,
  started_at timestamptz NOT NULL DEFAULT now(),
  last_seen  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS beta_sessions_started_idx ON beta_sessions (started_at);
CREATE INDEX IF NOT EXISTS beta_sessions_install_idx ON beta_sessions (install_id);

-- One row per finished run, from every player, signed in or not.
CREATE TABLE IF NOT EXISTS beta_runs (
  id          bigserial PRIMARY KEY,
  install_id  uuid NOT NULL,
  session_id  uuid NOT NULL,
  user_id     text REFERENCES "user"("id") ON DELETE SET NULL,
  version     text NOT NULL DEFAULT '',     -- hash of the beta page the run was played on
  mode        text NOT NULL CHECK (mode IN ('classic', 'endless', 'daily', 'weekly', 'monthly', 'halloween')),
  period      text NOT NULL DEFAULT '',     -- challenge period, empty for the other modes
  event_id    text,
  hero        text NOT NULL,
  result      text NOT NULL CHECK (result IN ('win', 'death', 'quit')),
  death_cause text,                         -- enemy type, boss0..boss4, shot, slam; Harvest Moon keeps its own causes
  time_s      integer NOT NULL,
  kills       integer NOT NULL,
  level       integer NOT NULL,
  gold_earned integer NOT NULL,
  curse       integer,
  bosses      integer,
  crowns      integer,
  rituals     integer,
  night_rank  integer,
  embers      integer,
  build       jsonb NOT NULL DEFAULT '{}',  -- {w, ps, evo, mythic, inf}: key -> level
  loadout     jsonb NOT NULL DEFAULT '{}',  -- what the run started with: {meta, bless, mastery}
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS beta_runs_created_idx ON beta_runs (created_at);
CREATE INDEX IF NOT EXISTS beta_runs_install_idx ON beta_runs (install_id, created_at DESC);

-- Latest beta save per install.
CREATE TABLE IF NOT EXISTS beta_snapshots (
  install_id uuid PRIMARY KEY,
  user_id    text REFERENCES "user"("id") ON DELETE SET NULL,
  gold       integer NOT NULL,
  runs       integer NOT NULL,
  wins       integer NOT NULL,
  kills      bigint NOT NULL,
  best_s     integer NOT NULL,
  max_curse  integer NOT NULL,
  meta       jsonb NOT NULL,                -- shop upgrade levels
  save       jsonb NOT NULL,                -- heroes, wins, codex and the beta's own progress (blessings, forge, challenges, endless)
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS beta_snapshots_last_seen_idx ON beta_snapshots (last_seen);
