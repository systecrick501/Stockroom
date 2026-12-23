-- The set price charged to customers, kept apart from unit cost (what SysTec paid).
-- Existing items start at 0 until someone enters a price. Rolling back only needs the column dropped.
alter table items add column customer_price numeric(12, 2) not null default 0;
