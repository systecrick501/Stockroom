-- Optional successor for a retired customer device. Stockroom-only; never written to Halo or NinjaOne.
alter table devices add column replaced_by_id integer unique references devices(id) on delete set null;
alter table devices add constraint devices_replaced_by_not_self
  check (replaced_by_id is null or replaced_by_id <> id);
