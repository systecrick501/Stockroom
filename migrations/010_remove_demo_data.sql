-- Removes the fictional records from 002_seed_demo.sql. Every seeded row shares the exact
-- demo_seeded_at timestamp, so anything a person added later is left alone. Categories,
-- locations, accounts and settings stay. Customers already linked to Halo or NinjaOne stay too.
create temporary table demo_seed on commit drop as
  select value::timestamptz as at from app_settings where key = 'demo_seeded_at';

create temporary table demo_items on commit drop as
  select id from items where created_at in (select at from demo_seed);
create temporary table demo_devices on commit drop as
  select id from devices
  where (created_at in (select at from demo_seed) and halo_asset_id is null and ninja_device_id is null)
     or serial_number = 'REPLACE-TEST-1';
create temporary table demo_customers on commit drop as
  select id from customers
  where created_at in (select at from demo_seed) and halo_client_id is null and ninja_org_id is null
    and id not in (select customer_id from company_mappings);

-- Sessions that only ever moved demo stock or loaned a demo device.
delete from checkout_sessions s
where (exists (select 1 from checkout_lines l where l.session_id = s.id) or s.loaner_device_id is not null)
  and not exists (
    select 1 from checkout_lines l where l.session_id = s.id and l.item_id not in (select id from demo_items)
  )
  and (s.loaner_device_id is null or s.loaner_device_id in (select id from demo_devices));

delete from checkout_lines where item_id in (select id from demo_items);
delete from items where id in (select id from demo_items);
delete from devices where id in (select id from demo_devices);
delete from customers where id in (select id from demo_customers);
