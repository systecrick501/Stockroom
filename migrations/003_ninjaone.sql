alter table customers add column ninja_org_id integer unique;
alter table customers add column ninja_synced_at timestamptz;

alter table devices add column ninja_device_id integer unique;
alter table devices add column ninja_synced_at timestamptz;
alter table devices add column ninja_last_contact timestamptz;
alter table devices add column ninja_offline boolean;
-- The asset tag value last written to the device's NinjaOne custom field, so changed tags get re-sent.
alter table devices add column ninja_tag_written text;
alter table devices add column ninja_tag_error text;

-- Hostname is what NinjaOne and HaloPSA usually share, so it is the fallback match between them.
alter table devices add column hostname text not null default '';

create index devices_serial_idx on devices (lower(serial_number));
create index devices_hostname_idx on devices (lower(hostname));

create table ninja_sync_runs (
  id serial primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running',
  orgs_created integer not null default 0,
  orgs_updated integer not null default 0,
  devices_created integer not null default 0,
  devices_updated integer not null default 0,
  tags_written integer not null default 0,
  tag_errors integer not null default 0,
  message text not null default '',
  triggered_by text not null default ''
);

insert into app_settings (key, value) values ('ninja_asset_tag_field', 'assetTag')
on conflict (key) do nothing;
