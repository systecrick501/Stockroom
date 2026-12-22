-- Extend checkout_sessions to support customer loans (loaner devices + optional accessories and due date).
alter table checkout_sessions drop constraint if exists checkout_sessions_kind_check;
alter table checkout_sessions add constraint checkout_sessions_kind_check check (kind in ('onsite', 'other', 'loan'));

alter table checkout_sessions add column loaner_device_id integer references devices(id) on delete set null;
alter table checkout_sessions add column due_date date;
alter table checkout_sessions add column loaner_returned boolean not null default false;

create index checkout_sessions_loaner_idx on checkout_sessions (loaner_device_id) where loaner_device_id is not null;
create index checkout_sessions_customer_open_idx on checkout_sessions (customer_id, status) where customer_id is not null;
