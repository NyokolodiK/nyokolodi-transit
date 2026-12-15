create table if not exists public.bookings (
  id uuid primary key default gen_random_uuid(),
  reference text unique not null,
  status text not null check (status in ('awaiting_eft', 'confirmed_cash', 'confirmed_paid', 'cancelled')),
  payment_method text not null check (payment_method in ('eft', 'cash')),
  service text not null,
  pickup text not null,
  dropoff text not null,
  trip_date text,
  trip_time text,
  passengers integer not null default 1,
  luggage integer not null default 0,
  vehicle text not null,
  distance_km numeric,
  hours numeric,
  fare text not null,
  flight_number text,
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);

create index if not exists idx_bookings_reference on public.bookings (reference);
create index if not exists idx_bookings_status on public.bookings (status);

alter table public.bookings enable row level security;
