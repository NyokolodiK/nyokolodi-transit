-- Dispatch assignment fields and lightweight audit timestamp.
alter table public.bookings
  add column if not exists driver_name text,
  add column if not exists driver_phone text,
  add column if not exists vehicle_registration text,
  add column if not exists assigned_at timestamptz,
  add column if not exists dispatch_notes text,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_bookings_trip_date
  on public.bookings (trip_date);
