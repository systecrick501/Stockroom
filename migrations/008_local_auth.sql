-- Built-in email/password credentials and database-backed sessions for self-hosted Docker deploys
-- (STOCKROOM_SELF_HOSTED=1). Grok Build published apps ignore these columns and use platform identity.

alter table app_users
  add column if not exists password_hash text;

create table if not exists app_sessions (
  id serial primary key,
  user_id integer not null references app_users(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists app_sessions_user_idx on app_sessions (user_id);
create index if not exists app_sessions_expires_idx on app_sessions (expires_at);
