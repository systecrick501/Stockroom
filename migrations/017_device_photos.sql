-- Photos belong to a customer device record. Files live on disk; this table keeps the metadata.
create table device_photos (
  id serial primary key,
  device_id integer not null references devices(id) on delete cascade,
  stored_name text not null,
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  byte_size integer not null check (byte_size > 0 and byte_size <= 5242880),
  original_name text not null default '',
  uploaded_by_sub text not null default '',
  uploaded_by_name text not null default '',
  checkout_session_id integer references checkout_sessions(id) on delete set null,
  created_at timestamptz not null default now()
);

create index device_photos_device_idx on device_photos (device_id, created_at desc, id desc);
