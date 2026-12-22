alter table public.bookings
  drop constraint if exists bookings_status_check;

alter table public.bookings
  add constraint bookings_status_check check (
    status in (
      'awaiting_dispatch',
      'awaiting_eft',
      'confirmed_cash',
      'confirmed_paid',
      'cancelled'
    )
  );
