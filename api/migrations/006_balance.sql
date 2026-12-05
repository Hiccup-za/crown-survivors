-- Live balance for the 3D client (game/): remote-config patches and per-run balance fields in telemetry.
-- Idempotent: safe to run more than once.

-- Every published patch is kept; at most one row is active. Publishing inserts a new active row,
-- rolling back re-activates an old one, and "off" deactivates all (players get bundled numbers).
CREATE TABLE IF NOT EXISTS balance_configs (
  id           serial PRIMARY KEY,
  patch        jsonb NOT NULL,
  note         text CHECK (char_length(note) <= 280),
  hash         text CHECK (hash ~ '^[0-9a-f]{8}$'),
  published_by text,
  active       boolean NOT NULL DEFAULT false,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS balance_configs_one_active ON balance_configs (active) WHERE active;

-- Which client and balance version each run used, and what its drafts offered ({"w:bolt": 3, ...}).
ALTER TABLE telemetry_runs ADD COLUMN IF NOT EXISTS client text CHECK (client ~ '^[a-z0-9-]{1,16}$');
ALTER TABLE telemetry_runs ADD COLUMN IF NOT EXISTS balance_version integer CHECK (balance_version >= 0);
ALTER TABLE telemetry_runs ADD COLUMN IF NOT EXISTS balance_hash text CHECK (balance_hash ~ '^[0-9a-f]{8}$');
ALTER TABLE telemetry_runs ADD COLUMN IF NOT EXISTS offers jsonb;
CREATE INDEX IF NOT EXISTS telemetry_runs_client_idx ON telemetry_runs (client, created_at) WHERE client IS NOT NULL;
