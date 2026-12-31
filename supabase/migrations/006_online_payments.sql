-- Online payments / deposits (initialised through Paystack hosted checkout).
-- Booking status remains the dispatch lifecycle; payment status is tracked
-- independently so deposits can be collected before a trip is finalised.

alter table public.bookings
  drop constraint if exists bookings_payment_method_check;

alter table public.bookings
  add constraint bookings_payment_method_check check (
    payment_method in ('eft', 'cash', 'online')
  );

alter table public.bookings
  add column if not exists payment_status text not null default 'unpaid',
  add column if not exists paid_cents integer not null default 0,
  add column if not exists payment_provider text,
  add column if not exists payment_reference text;

alter table public.bookings
  drop constraint if exists bookings_payment_status_check;

alter table public.bookings
  add constraint bookings_payment_status_check check (
    payment_status in (
      'unpaid',
      'pending',
      'deposit_paid',
      'paid',
      'failed',
      'refunded'
    )
  );

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_reference text not null references public.bookings(reference) on delete cascade,
  provider text not null default 'paystack',
  provider_reference text unique not null,
  kind text not null check (kind in ('deposit', 'balance', 'full')),
  amount_cents integer not null check (amount_cents > 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'abandoned')),
  authorization_url text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create index if not exists idx_payments_booking_reference
  on public.payments (booking_reference);
create index if not exists idx_payments_provider_reference
  on public.payments (provider_reference);

alter table public.payments enable row level security;
