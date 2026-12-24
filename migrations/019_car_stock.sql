-- Split each SKU's quantity between the warehouse and cars.
-- Existing item quantities stay in the warehouse. Car stock starts empty.
alter table locations
  add column kind text not null default 'warehouse'
  check (kind in ('warehouse', 'car'));

create table car_stock (
  item_id integer not null references items(id) on delete cascade,
  location_id integer not null references locations(id) on delete restrict,
  quantity integer not null default 0 check (quantity >= 0),
  primary key (item_id, location_id)
);

create index car_stock_location_idx on car_stock (location_id);

alter table checkout_sessions
  add column car_location_id integer references locations(id) on delete set null;

alter table checkout_lines
  drop constraint checkout_lines_session_id_item_id_key;

alter table checkout_lines
  add column source_location_id integer references locations(id) on delete set null,
  add column added_at_checkin boolean not null default false;

-- Null source is the warehouse. Treat it as 0 so one SKU cannot appear twice from the same place.
create unique index checkout_lines_session_item_source_idx
  on checkout_lines (session_id, item_id, coalesce(source_location_id, 0));

alter table stock_movements
  drop constraint stock_movements_movement_type_check;

alter table stock_movements
  add constraint stock_movements_movement_type_check
  check (movement_type in ('in', 'out', 'adjust', 'transfer'));

alter table stock_movements
  add column from_location_id integer references locations(id) on delete set null,
  add column to_location_id integer references locations(id) on delete set null,
  add column transfer_quantity integer;
