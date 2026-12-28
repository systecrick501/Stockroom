-- Each car has its own low-stock threshold. Item low stock still uses total on-hand.
alter table locations
  add column low_stock_threshold integer not null default 2
  check (low_stock_threshold >= 0);
