-- Selective Halo / Ninja company mappings. Default is no rows, so nothing is opted in.
create table company_mappings (
  id serial primary key,
  customer_id integer not null references customers(id) on delete cascade,
  provider text not null check (provider in ('halo', 'ninja')),
  remote_id integer,
  remote_name text not null default '',
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (customer_id, provider),
  check (remote_id is null or remote_id > 0),
  check (not enabled or remote_id is not null)
);

create unique index company_mappings_remote_id_idx
  on company_mappings (provider, remote_id) where remote_id is not null;
create unique index company_mappings_remote_name_idx
  on company_mappings (provider, lower(remote_name)) where remote_name <> '';
