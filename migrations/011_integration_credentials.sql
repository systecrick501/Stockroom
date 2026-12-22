-- API connections entered in Settings. The client secret is AES-256-GCM ciphertext; its key lives
-- outside the database. Disconnecting clears the secret but keeps base_url, so reconnecting to a
-- different instance can be detected and its stale company and device links dropped.
create table integration_credentials (
  provider text primary key check (provider in ('halo', 'ninja')),
  base_url text not null,
  tenant text not null default '',
  client_id text not null default '',
  secret_ciphertext text,
  updated_by text not null default '',
  updated_at timestamptz not null default now()
);
