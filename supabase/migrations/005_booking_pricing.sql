-- Hybrid pricing snapshot captured at quote time so later customer emails
-- (booking confirmed / dispatch replies) show the same itemised breakdown.
alter table public.bookings
  add column if not exists pricing_breakdown jsonb;
