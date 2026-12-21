-- Expand roles to Admin, Inventory Manager, Technician, and Read-only (keeping legacy 'staff' valid
-- so an already-running server never breaks during a rolling deploy), add account deactivation,
-- and allow admins to pre-assign roles by email before a teammate's first sign-in.

alter table app_users drop constraint if exists app_users_role_check;
alter table app_users
  add constraint app_users_role_check
  check (role in ('admin', 'inventory_manager', 'technician', 'viewer', 'staff'));

alter table app_users
  add column if not exists active boolean not null default true;

create table if not exists account_invites (
  id serial primary key,
  email text not null unique,
  name text not null default '',
  role text not null default 'technician'
    check (role in ('admin', 'inventory_manager', 'technician', 'viewer')),
  created_by_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists account_invites_email_lower_idx on account_invites (lower(email));
