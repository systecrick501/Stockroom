-- Purchase price paid on a stock-in receipt. Older movements stay blank.
alter table stock_movements add column unit_cost numeric(12, 2);
