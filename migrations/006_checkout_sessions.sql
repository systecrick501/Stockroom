-- Technician checkout sessions stay in Stockroom. Check-out writes stock-out movements;
-- check-in writes stock-in movements for returned quantities. No Halo or Ninja writes.
create table checkout_sessions (
  id serial primary key,
  kind text not null check (kind in ('onsite', 'other')),
  status text not null default 'open' check (status in ('open', 'closed')),
  reason text not null default '',
  reference text not null default '',
  customer_id integer references customers(id) on delete set null,
  device_id integer references devices(id) on delete set null,
  checked_out_by_sub text not null default '',
  checked_out_by_name text not null default '',
  checked_out_at timestamptz not null default now(),
  checked_in_by_sub text not null default '',
  checked_in_by_name text not null default '',
  checked_in_at timestamptz,
  check (kind <> 'other' or reason <> ''),
  check (status <> 'closed' or checked_in_at is not null)
);

create index checkout_sessions_status_idx on checkout_sessions (status, checked_out_at desc);

create table checkout_lines (
  id serial primary key,
  session_id integer not null references checkout_sessions(id) on delete cascade,
  item_id integer not null references items(id),
  quantity_out integer not null check (quantity_out > 0),
  quantity_returned integer not null default 0 check (quantity_returned >= 0),
  unique (session_id, item_id),
  check (quantity_returned <= quantity_out)
);

alter table stock_movements
  add column checkout_session_id integer references checkout_sessions(id) on delete set null;

create index stock_movements_checkout_idx on stock_movements (checkout_session_id);
