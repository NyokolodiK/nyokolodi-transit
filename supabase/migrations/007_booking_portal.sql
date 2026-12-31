-- Customer booking portal change requests. Customers never mutate dispatch
-- records directly; they submit a reschedule/cancel request for the team.
create table if not exists public.booking_change_requests (
  id uuid primary key default gen_random_uuid(),
  booking_reference text not null references public.bookings(reference) on delete cascade,
  request_type text not null check (request_type in ('reschedule', 'cancel')),
  requested_date text,
  requested_time text,
  reason text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'withdrawn')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists idx_booking_change_requests_reference
  on public.booking_change_requests (booking_reference);

alter table public.booking_change_requests enable row level security;
