-- Corporate accounts, members, saved routes, cost centres, recurring
-- schedules and monthly statements/invoices.
create table if not exists public.corporate_accounts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  registration_number text,
  vat_number text,
  billing_email text not null,
  billing_phone text,
  billing_address text,
  payment_terms_days integer not null default 30 check (payment_terms_days between 0 and 120),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now()
);

create table if not exists public.corporate_members (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.corporate_accounts(id) on delete cascade,
  email text not null,
  name text not null,
  role text not null default 'booker' check (role in ('admin', 'booker', 'viewer')),
  invited_at timestamptz,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (account_id, email)
);

create index if not exists idx_corporate_members_email
  on public.corporate_members (lower(email));

create table if not exists public.corporate_cost_centres (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.corporate_accounts(id) on delete cascade,
  code text not null,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (account_id, code)
);

create table if not exists public.corporate_saved_routes (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.corporate_accounts(id) on delete cascade,
  label text not null,
  pickup text not null,
  dropoff text not null,
  service text not null default 'corporate',
  vehicle text not null default 'suzuki-dzire',
  passengers integer not null default 1 check (passengers between 1 and 14),
  luggage integer not null default 1 check (luggage between 0 and 20),
  cost_centre_id uuid references public.corporate_cost_centres(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.corporate_recurring_schedules (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.corporate_accounts(id) on delete cascade,
  saved_route_id uuid references public.corporate_saved_routes(id) on delete set null,
  cost_centre_id uuid references public.corporate_cost_centres(id) on delete set null,
  label text not null,
  pickup text not null,
  dropoff text not null,
  service text not null default 'corporate',
  vehicle text not null default 'suzuki-dzire',
  passengers integer not null default 1 check (passengers between 1 and 14),
  luggage integer not null default 1 check (luggage between 0 and 20),
  pickup_time text not null,
  frequency text not null check (frequency in ('daily', 'weekly', 'monthly')),
  day_of_week integer check (day_of_week between 0 and 6),
  day_of_month integer check (day_of_month between 1 and 31),
  starts_on date not null,
  ends_on date,
  status text not null default 'active' check (status in ('active', 'paused')),
  created_by_email text,
  created_at timestamptz not null default now()
);

create table if not exists public.corporate_invoices (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.corporate_accounts(id) on delete cascade,
  period text not null check (period ~ '^[0-9]{4}-[0-9]{2}$'),
  invoice_number text not null unique,
  status text not null default 'issued' check (status in ('draft', 'issued', 'paid')),
  subtotal_cents integer not null default 0,
  total_cents integer not null default 0,
  line_items jsonb not null default '[]'::jsonb,
  issued_at timestamptz not null default now(),
  due_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (account_id, period)
);

create index if not exists idx_corporate_invoices_account_period
  on public.corporate_invoices (account_id, period);

alter table public.corporate_accounts enable row level security;
alter table public.corporate_members enable row level security;
alter table public.corporate_cost_centres enable row level security;
alter table public.corporate_saved_routes enable row level security;
alter table public.corporate_recurring_schedules enable row level security;
alter table public.corporate_invoices enable row level security;

-- Corporate trips are billed monthly, so the bookings payment method check
-- must accept "corporate" alongside the existing EFT and cash options.
alter table public.bookings
  drop constraint if exists bookings_payment_method_check;

alter table public.bookings
  add constraint bookings_payment_method_check check (
    payment_method in ('eft', 'cash', 'corporate')
  );

-- Link bookings to corporate accounts and cost centres for monthly billing.
alter table public.bookings
  add column if not exists corporate_account_id uuid references public.corporate_accounts(id) on delete set null,
  add column if not exists cost_centre_id uuid references public.corporate_cost_centres(id) on delete set null;

create index if not exists idx_bookings_corporate_account
  on public.bookings (corporate_account_id, trip_date);
