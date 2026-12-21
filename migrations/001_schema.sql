create table app_users (
  id serial primary key,
  sub text not null unique,
  email text not null default '',
  name text not null default '',
  kind text not null default 'person',
  role text not null default 'viewer' check (role in ('admin', 'staff', 'viewer')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

create table categories (
  id serial primary key,
  name text not null unique,
  created_at timestamptz not null default now()
);

create table locations (
  id serial primary key,
  name text not null unique,
  description text not null default '',
  created_at timestamptz not null default now()
);

create table customers (
  id serial primary key,
  name text not null,
  contact_name text not null default '',
  email text not null default '',
  phone text not null default '',
  notes text not null default '',
  halo_client_id integer unique,
  halo_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table items (
  id serial primary key,
  sku text not null unique,
  name text not null,
  description text not null default '',
  category_id integer references categories(id) on delete set null,
  location_id integer references locations(id) on delete set null,
  quantity integer not null default 0,
  reorder_threshold integer not null default 0,
  reorder_quantity integer not null default 0,
  unit_cost numeric(12, 2) not null default 0,
  barcode text unique,
  supplier text not null default '',
  halo_item_id integer,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index items_name_idx on items (lower(name));

create table stock_movements (
  id serial primary key,
  item_id integer not null references items(id) on delete cascade,
  movement_type text not null check (movement_type in ('in', 'out', 'adjust')),
  quantity_change integer not null,
  quantity_after integer not null,
  reason text not null default '',
  reference text not null default '',
  customer_id integer references customers(id) on delete set null,
  device_id integer,
  user_sub text not null default '',
  user_name text not null default '',
  created_at timestamptz not null default now()
);

create index stock_movements_item_idx on stock_movements (item_id, created_at desc);
create index stock_movements_created_idx on stock_movements (created_at desc);

create table devices (
  id serial primary key,
  asset_tag text not null unique,
  customer_id integer references customers(id) on delete set null,
  device_type text not null default '',
  make text not null default '',
  model text not null default '',
  serial_number text not null default '',
  status text not null default 'active' check (status in ('active', 'in_repair', 'in_stock', 'loaned', 'retired')),
  assigned_to text not null default '',
  site text not null default '',
  purchase_date date,
  warranty_expires date,
  notes text not null default '',
  halo_asset_id integer unique,
  halo_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index devices_customer_idx on devices (customer_id);

create table device_events (
  id serial primary key,
  device_id integer not null references devices(id) on delete cascade,
  event_type text not null,
  from_status text,
  to_status text,
  note text not null default '',
  user_sub text not null default '',
  user_name text not null default '',
  created_at timestamptz not null default now()
);

create index device_events_device_idx on device_events (device_id, created_at desc);

create table halo_sync_runs (
  id serial primary key,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running',
  clients_created integer not null default 0,
  clients_updated integer not null default 0,
  assets_created integer not null default 0,
  assets_updated integer not null default 0,
  message text not null default '',
  triggered_by text not null default ''
);

create table app_settings (
  key text primary key,
  value text not null
);
