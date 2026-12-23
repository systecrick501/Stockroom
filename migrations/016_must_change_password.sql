-- Admin-created accounts and admin password resets require a new password on the next sign-in.
-- Existing accounts and the first admin keep the password they already chose.
alter table app_users
  add column if not exists must_change_password boolean not null default false;
