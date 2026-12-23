-- A customer device can leave the office for warranty repair after it has been on the bench.
alter table devices drop constraint if exists devices_status_check;
alter table devices add constraint devices_status_check
  check (status in ('active', 'in_repair', 'out_for_warranty', 'in_stock', 'loaned', 'retired'));
