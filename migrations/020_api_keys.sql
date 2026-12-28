-- Per-user API keys for read-only HTTP access. Only a SHA-256 hash is stored.
-- Revoking a key sets revoked_at; lookups require revoked_at is null.

create table if not exists api_keys (
  id serial primary key,
  user_id integer not null references app_users(id) on delete cascade,
  name text not null,
  key_prefix text not null,
  key_hash text not null unique,
  created_by_id integer references app_users(id) on delete set null,
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

create index if not exists api_keys_user_idx on api_keys (user_id);
create index if not exists api_keys_active_idx on api_keys (key_hash) where revoked_at is null;
