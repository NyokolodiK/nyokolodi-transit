-- Corporate quote requests from the website / AI assistant.
create table if not exists public.quotes (
  id uuid primary key default gen_random_uuid(),
  quote_id text unique not null,
  company_name text not null,
  contact_name text not null,
  phone text not null,
  email text,
  service_type text,
  estimated_vehicles text,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_quotes_quote_id on public.quotes (quote_id);

alter table public.quotes enable row level security;

-- Per-number WhatsApp assistant state (rolling history + pending request).
create table if not exists public.whatsapp_conversations (
  wa_id text primary key,
  history jsonb not null default '[]'::jsonb,
  pending jsonb,
  updated_at timestamptz not null default now()
);

alter table public.whatsapp_conversations enable row level security;

-- Processed inbound message ids, so Meta retries never double-book.
create table if not exists public.whatsapp_messages (
  message_id text primary key,
  created_at timestamptz not null default now()
);

alter table public.whatsapp_messages enable row level security;
