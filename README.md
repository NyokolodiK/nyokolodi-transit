# Nyokolodi Transit 🚗

> **People · Places · Possibilities**
> Reliable shuttle services across Centurion, Pretoria, Johannesburg and wider Gauteng.

---

## Overview

Nyokolodi Transit is a professional shuttle and chauffeur service headquartered in **Centurion, Gauteng, South Africa**. This repository contains the public-facing marketing website built with **Next.js 14** and **Tailwind CSS**.

**Business Address:** Lenchen Ave, Rooihuiskraal North, Centurion, 0157, Gauteng  
**Contact:** +27 (0)64 555 4869 | bookings@nyokolodi-transit.co.za
**Operating Hours:** 24 / 7

---

## Services

| Service | Description |
|---|---|
| ✈️ Airport Transfers | OR Tambo (JNB) & Lanseria (HLA) — fixed rates, flight monitoring |
| 💼 Corporate Shuttles | Staff commutes, executive transfers, monthly billing |
| 🗺️ Local & Intercity | Centurion · Pretoria · Johannesburg · Sun City & beyond |
| 🎉 Events & Special Transport | Weddings, conferences, group travel |

---

## Tech Stack

- **Framework:** [Next.js 14](https://nextjs.org/) (App Router)
- **Styling:** [Tailwind CSS](https://tailwindcss.com/)
- **Language:** TypeScript
- **Icons:** [Lucide React](https://lucide.dev/)
- **Forms:** [React Hook Form](https://react-hook-form.com/)
- **Email:** [Resend](https://resend.com/)
- **Images:** Next.js `<Image />` with WebP optimisation

---

## Bookings, Quotes & Pricing

### How submissions work
All three forms (`BookingModal`, `QuoteModal`, `ContactSection`) submit to a
single Next.js Route Handler at `src/app/api/booking/route.ts`, which emails the
details via **Resend**. Bookings additionally offer a **WhatsApp** button so the
customer can send the request details directly to the team.

The same intake pipeline (`src/lib/booking-intake.ts`) powers the AI assistant
on the web and on WhatsApp. Bookings and quote requests are persisted in
Supabase (see `supabase/migrations`) when it is configured; a configured
database save failure is reported instead of showing a successful submission.
Emails go out through Resend.

The website's corporate quote form selects a vehicle from the same currently
available fleet as the booking form, plus the requested fleet size. Apply
`003_quote_vehicle_type.sql` to add the vehicle type to existing Supabase quote
records, `004_booking_dispatch_status.sql` to track new bookings as awaiting
dispatch confirmation instead of treating cash requests as already confirmed,
and `005_booking_pricing.sql` to persist the itemised pricing snapshot with
each booking (booking inserts fall back cleanly until it is applied).

### Customer booking portal
Customers can open **`/bookings/manage`** (linked from the footer and the
booking confirmation modal) to check a booking without creating an account.
Apply `007_booking_portal.sql` first.

- Lookup requires the booking **reference plus the phone number or email** on
  the booking. Phone numbers are normalised to SA E.164 digits; mismatches and
  missing references return the same generic response. Lookups are rate
  limited per IP.
- A successful lookup issues a 30-minute HMAC-signed, httpOnly session token
  bound to that one reference (reusing `CONFIRMATION_SECRET` or the Supabase
  service-role key). Sessions are domain-separated from confirm/reply links.
- Customers can view status, customer-safe trip/fare details, EFT instructions
  and submit **reschedule or cancellation requests**. Requests never mutate the
  booking directly: they are stored as `pending` and dispatch is notified by
  email with a signed reply link.
- Printable invoices are generated on demand at `/api/portal/invoice` from
  customer-safe fields only; internal pricing snapshots are never exposed.

### Dispatch dashboard
Staff manage operations at **`/dispatch`** (login at `/dispatch/login`). Apply
`008_dispatch_operations.sql` first.

- Access is gated by `DISPATCH_ADMIN_PASSWORD` plus a signed, httpOnly 12-hour
  session cookie (`DISPATCH_SESSION_SECRET` → `CONFIRMATION_SECRET` →
  `SUPABASE_SERVICE_ROLE_KEY`). Login attempts are rate limited per IP.
- The dashboard lists bookings with status/search filters, revenue and pipeline
  metrics, customer contact links and internal pricing snapshots (staff only).
- Status changes follow an explicit state machine; marking a booking
  `confirmed_paid` triggers the customer confirmation email once. Drivers,
  vehicle registrations and internal notes are stored on the booking.
- Operations live in `src/lib/dispatch/`: pure rules in `operations.ts`,
  persistence in `store.ts`, orchestration in `service.ts`, auth in `auth.ts`.

### Corporate accounts & monthly invoicing
Corporate clients get a self-service portal at **`/corporate`** (sign-in at
`/corporate/login`). Apply `010_corporate_accounts.sql` first.

- **Passwordless auth**: members request a single-use magic link by email
  (`POST /api/corporate/auth/request`, rate limited). The link expires in 15
  minutes; `GET /api/corporate/auth/verify` exchanges it for an HMAC-signed,
  httpOnly `nyo_corp` session cookie lasting 7 days. Signing uses
  `CORPORATE_SESSION_SECRET` (falls back to `CONFIRMATION_SECRET`, then
  `SUPABASE_SERVICE_ROLE_KEY`).
- **Roles**: `admin` manages members, cost centres and invoices; `booker` books
  trips and manages saved routes/schedules; `viewer` is read-only.
- **Account features**: saved routes, cost centres, recurring schedules
  (daily/weekly/monthly, pause/resume), team invitations, and corporate trip
  booking (`paymentMethod: "corporate"`, linked by `corporate_account_id` and
  `cost_centre_id`). Corporate bookings skip payment and are billed monthly.
- **Monthly statements & invoices**: `/corporate` shows billable trips per
  month grouped by cost centre. Admins issue a single numbered invoice
  (`INV-YYYYMM-…`); a printable/PDF-ready statement is available at
  `GET /api/corporate/statements/print?period=YYYY-MM`. Customer-facing views
  expose only an all-in fare per trip — internal pricing mechanics stay out of
  the portal and statements.
- **Bootstrap a new account** (staff only) with
  `POST /api/corporate/admin/accounts` and
  `Authorization: Bearer $CORPORATE_ADMIN_TOKEN`:
  `{ "name", "billingEmail", "paymentTermsDays", "adminEmail", "adminName" }`.
  An invitation magic link is emailed to the admin when email delivery is
  configured; `inviteSent` in the response reports whether it was accepted.
- **Configuration**: `CORPORATE_SESSION_SECRET`, `CORPORATE_ADMIN_TOKEN`,
  `NEXT_PUBLIC_SITE_URL` (used to build magic links). Business logic lives in
  `src/lib/corporate/` (`security`, `validation`, `statements`, `store`,
  `service`).

### Pricing
Pricing lives in **one pure module**: `src/lib/pricing/` (`config.ts` for the
typed configuration, `holidays.ts` for SA public holidays, `calculateQuote.ts`
for the deterministic quote engine, plus date/format helpers). No database or
network calls are made while calculating a fare. Every consumer — booking
form, route pages, AI chat, WhatsApp assistant and emails — uses the same
hybrid distance + corridor engine. **Rates are per vehicle, never per
passenger**, and include positioning from the Centurion hub.

| Vehicle | Rate / km | Long-distance / km (>100 km) | Minimum fare | Operating cost floor / km | Day charter |
|---|---|---|---|---|---|
| Suzuki Dzire (sedan, 1–4 pax) | R12.50 | R9.20 | R400 | R5.20 | R400/hr (2-hr min) |
| Haval H6 GT (luxury SUV, 1–4 pax) | R15.50 | R11.50 | R650 | R7.70 | R400/hr (2-hr min) |
| Group Shuttle (minibus, 5–14 pax, quote-only) | R18 | R18 | R800 | R10.00 | R600/hr (2-hr min) |

**Fixed daytime one-way airport corridors** (all-inclusive, tolls included,
parking excluded):

| Corridor | Suzuki Dzire | Haval H6 GT |
|---|---|---|
| Centurion ↔ OR Tambo | R590 | R790 |
| Centurion ↔ Lanseria | R650 | R850 |

- **Non-corridor trips up to 100 km:** `tripKm × ratePerKm` plus hub
  positioning. The first 20 km from the Centurion hub to pickup and the first
  20 km from drop-off back to the hub are free; excess positioning is R5.00/km
  per leg, capped at R250 per quote. The vehicle minimum fare is compared
  against this pre-surcharge subtotal.
- **Long-distance trips over 100 km:** no R5/km hub positioning is added. The
  first 100 km use the standard rate and the remaining kilometres use the
  tier's reduced long-distance rate (Dzire R9.20/km, Haval R11.50/km; Group
  Shuttle stays at R18/km). One-way trips without a return load add an
  empty-return recovery of 18% of the one-leg trip cost; round trips and trips
  with a return load do not. For example, a 283 km one-way Dzire trip is
  R2,933.60 trip fare + R528.05 recovery = **R3,460** rounded.
- **No-loss floor:** distance quotes are floored at the vehicle's operating
  cost floor × actual vehicle km driven (including free hub legs and the
  return-to-hub leg). When the normal fare is lower, the difference is applied
  internally (rounded up to R10) and folded into the all-in fare so no internal
  recovery or adjustment lines are shown. The Dzire and Haval floors are set
  to the highest values that keep the required benchmark fares exact (e.g.
  Pinehaven → Lanseria at R750/R500), with the Group Shuttle quote-only vehicle
  repriced above its own floor. Fixed corridor fares remain commercial flat
  rates.
- **Customer-facing display:** quotes, chat, WhatsApp and customer emails show
  a single all-in fare (with a customer-safe explanation only). They do not
  show fare breakdowns, positioning-fee rows, the per-vehicle/hub note,
  `pricingMode`, or minimum-fare/empty-return/cost-floor adjustments. Those
  internal fields and itemised breakdowns remain in the quote data and staff
  notification only.
- **Return trips:** 10% off the return leg only, applied before surcharges.
- **Waiting:** R200/hour, default 0.
- **Time surcharges:** after-hours pickups 21:00–06:00 SAST inclusive add 15%
  of the subtotal, capped at R120. Configured public-holiday/festive dates add
  25% (the festive list takes precedence; both date lists are empty and off by
  default). After-hours and holiday surcharges can both apply.
- **Tolls:** included on fixed corridor fares; custom-route tolls are passed
  through. Parking is always excluded.
- **Rounding:** components are exact to the cent; only the final client-facing
  total is rounded to the nearest R10. The no-loss floor is applied before
  rounding.
- **Dispatch hub:** configured by `DISPATCH_HUB_ADDRESS` (default
  `Centurion, Gauteng, South Africa`) and optional `DISPATCH_HUB_LAT` /
  `DISPATCH_HUB_LNG`. The three distance legs (pickup → drop-off, hub → pickup,
  drop-off → hub) are fetched in parallel with caching. If either hub leg
  cannot resolve, the quote shows "Manual route confirmation required (outside
  instant quote radius)" rather than silently falling back to point-to-point
  pricing.
- **Market position:** corridor entry fares (R590 OR Tambo / R650 Lanseria per
  vehicle, up to 4 passengers) are positioned below typical South African
  private airport-transfer quotes and often below a shared shuttle priced per
  person. For reference, Welcome Pickups' Johannesburg page (checked December
  2026) lists a sedan from about €30 (≈R590) for OR Tambo ↔ Johannesburg CBD
  and about €52 (≈R1,000) for OR Tambo ↔ Lanseria. The operating cost floors
  above are the no-loss guardrail for lower-margin distance trips; review them
  and all rates against fuel, maintenance, insurance, depreciation and driver
  costs in `src/lib/pricing/config.ts`. Each booking persists the actual
  vehicle km, cost floor and recovery adjustment in its pricing snapshot so
  margin can be reviewed from real trip data.
- Day-charter bookings are billed per hour instead of per km.

Edit the typed rates, corridors, surcharges and guardrails in
`src/lib/pricing/config.ts` to change pricing.

### Address lookup & auto distance (Google Maps)
The booking form's pickup/drop-off fields offer **address autocomplete** (via
`/api/places/autocomplete` → Places API (New) Autocomplete, Essentials SKU,
10,000 free calls/month). Selecting a suggestion stores its **place ID**. When
both addresses are set, the form calls `/api/distance` (`computeRoutes`,
Essentials SKU, 10,000 free calls/month) to fill in the **Distance (km)**.

The key stays server-side; both APIs are proxied through Next.js route handlers.
If no key is configured, the fields behave as plain text and distance is entered
manually — the site still works.

1. In [Google Cloud Console](https://console.cloud.google.com/google/maps-apis)
   enable **Routes API** and **Places API (New)**, then create an API key
   (billing account required; the first 10,000 calls per SKU each month are free).
2. Add it to `.env.local`:
   - `GOOGLE_MAPS_API_KEY` — your key. Keep it server-side only.
3. Optionally set a **daily quota cap** on the key to prevent overages.

### Business details
Phone, WhatsApp, email and addresses are centralised in `src/lib/site.ts`.

### Email setup (Resend)
1. Register a domain (e.g. `nyokolodi-transit.co.za`) and create a mailbox.
2. Add and verify the domain in [Resend → Domains](https://resend.com/domains).
3. Create an API key and copy `.env.example` to `.env.local`, then fill in:
   - `RESEND_API_KEY` — your Resend key.
   - `BOOKINGS_FROM_EMAIL` — a sender on your verified domain.
   - `NOTIFICATIONS_EMAIL` — where notifications should arrive (any inbox, incl. Gmail).
4. Restart the dev server. Until the key is set, the API returns
   `503` and the forms fall back to the WhatsApp option.
5. Customers receive a **Booking received** email immediately, followed by a
   separate **Booking confirmed** email when dispatch confirms an EFT payment
   through the signed confirmation link. Both use `bookings@nyokolodi-transit.co.za`
   as the reply-to address.
6. The team notification's **Reply to customer** button opens a signed reply
   page (`/bookings/reply`) where dispatch can send a branded reply email from
   the template, or they can still reply directly in their mail client. The
   reply page uses the same `CONFIRMATION_SECRET` for signing.

### AI Assistant (Gemini)
The site includes a floating chat assistant ("Nyoks") that answers questions
about services, routes and pricing, and helps visitors request a booking.

- **Provider:** Google Gemini free tier via the REST API (no extra SDK).
- **Key:** set `GEMINI_API_KEY` (alias `GOOGLE_API_KEY`) in `.env.local`. The
  model is a comma-separated fallback list in `GEMINI_MODEL`, default
  `gemini-flash-latest,gemini-3.8-flash`; the first that responds is used, so a
  single overloaded model won't take the assistant down. `gemini-2.5-flash` is
  retired for new keys. When no key is set, the widget shows a WhatsApp
  fallback instead of failing.
- **Grounded:** the system prompt in `src/lib/ai/knowledge.ts` is generated at
  runtime from the real repo data (`pricing/`, `routes.ts`, `booking.ts`,
  `site.ts`), so prices, routes and policies stay in sync automatically.
- **Endpoint:** `POST /api/chat` streams Gemini responses as plain text with a
  small in-memory per-IP rate limit.
- **Lead capture:** when the assistant has enough details it emits a hidden
  `APPLY:` directive; the widget shows a confirmation card and, on confirm,
  submits through the existing `/api/booking` pipeline (same emails as the
  forms). Nothing is sent without the visitor pressing **Confirm**.
- **Live fare estimate:** when the pickup and drop-off match a served route,
  the confirmation card shows the distance and fare from the pricing engine -
  the model never invents prices.

### WhatsApp AI Assistant (optional)
The same assistant ("Nyoks") can answer on WhatsApp through the Meta
**WhatsApp Business Cloud API**. Inbound messages hit `/api/whatsapp`, which
verifies Meta's signature, dedupes retries and runs the conversation.

1. Create a Meta app with the WhatsApp product and note the phone number ID
   from API Setup. For production, create a system-user access token with
   `whatsapp_business_messaging` and `whatsapp_business_management` access.
2. Set `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`,
   `WHATSAPP_APP_SECRET` and a currently supported `WHATSAPP_API_VERSION` in
   `.env.local` and your deployment environment (see `.env.example`).
3. Deploy the site to a public HTTPS URL. In Meta's WhatsApp webhook
   configuration, set `https://<your-domain>/api/whatsapp`, enter the same
   `WHATSAPP_VERIFY_TOKEN`, verify it, and subscribe to the `messages` field.
   The route validates `X-Hub-Signature-256` using `WHATSAPP_APP_SECRET`.

- **Conversation state** is stored per number in Supabase
  (`whatsapp_conversations`, `whatsapp_messages`); without Supabase it falls
  back to in-memory state for local development.
- **Booking & quote:** the assistant replies with a summary, an estimated fare
  and **Confirm / Not yet** buttons. Confirming runs the same intake as the
  website forms (Supabase + emails).
- **Pricing:** there is no fixed monthly Cloud API fee. Meta's pricing effective
  October 1, 2026 includes 1,000 free service messages per business phone
  number each month; additional delivered service messages and some templates
  can be charged by category and recipient market. The 24-hour window permits
  free-form replies but does not make every message free. Check Meta's current
  [rate card](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)
  before launch.
- **Templates:** leave the template variables unset until customers have
  explicitly opted in. Booking, quote and contact templates use separate
  environment variables because their required body parameters differ.

---

## Getting Started

### Prerequisites

- Node.js 18+
- npm

### Install & Run

```bash
# Install dependencies
npm install

# Start development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Build for Production

```bash
npm run build
npm start
```

### Tests

Unit tests run on Node's built-in test runner through `tsx`:

```bash
npm test
```

---

## Project Structure

```
nyokolodi-transit/
├── public/               # Static assets (images, logos, fleet photos)
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── booking/route.ts   # Resend email handler for all forms
│   │   │   ├── chat/route.ts      # Gemini streaming chat endpoint
│   │   │   ├── whatsapp/route.ts  # WhatsApp Cloud API webhook (AI assistant)
│   │   │   ├── distance/route.ts  # Google Routes API distance
│   │   │   └── places/            # Google Places address autocomplete
│   │   ├── layout.tsx    # Root layout, SEO metadata & chat widget
│   │   ├── page.tsx      # Home page
│   │   └── globals.css   # Global styles
│   ├── components/
│   │   ├── chat/ChatWidget.tsx    # Floating AI assistant
│   │   ├── booking/, quote/, contact/, ui/  # Feature components
│   │   └── ...           # Section components (Hero, Footer, etc.)
│   ├── emails/           # React Email notification + confirmation templates
│   └── lib/
│       ├── ai/           # Chat protocol, knowledge prompt, Gemini & fare helpers
│       ├── pricing/      # Typed pricing config, SA holidays, quote engine
│       ├── routes.ts     # Service locations & programmatic routes
│       ├── site.ts       # Business contact details
│       ├── whatsapp.ts   # WhatsApp Cloud API client & webhook parsing
│       └── email.tsx     # Resend helpers + send business/customer emails
├── .env.example          # Required environment variables
├── .gitignore
├── next.config.mjs
├── tailwind.config.ts
└── tsconfig.json
```

---

## Brand Colours

| Token | Hex | Usage |
|---|---|---|
| Primary Dark | `#0E4D25` | Navbar, icon backgrounds, hover states |
| Primary | `#146C36` | Buttons, accents, borders |
| Primary Light | `#22C55E` | Highlights, badges, tickers |
| Background Tint | `#FAFDFB` | Section backgrounds |
| Light Green | `#EAF7EE` | Icon wells, card backgrounds |

---

## SEO Route Pages (Programmatic)

The site generates a static landing page for every popular shuttle route at
`/shuttle/<origin>-to-<destination>` (e.g. `/shuttle/centurion-to-or-tambo-airport`),
plus a hub index at `/shuttle`. Each page has unique metadata, canonical URL,
pricing, and `Service` / `FAQPage` / `BreadcrumbList` structured data.

Route data (locations, distances, fares) lives in **`src/lib/routes.ts`**. Add a
location to `LOCATIONS` (or a hub to `HUB_IDS`) and the pages, fares, related
links and sitemap regenerate automatically on the next build.

**AI route copy (optional):** prose for each route can be generated once with
Google Gemini's free tier and cached to `src/data/route-content.json`:

```bash
# 1. Add your free key to .env.local (copy from .env.example)
#    GEMINI_API_KEY=...      (https://aistudio.google.com/app/apikey)

# 2. Generate copy for all routes (skips ones already cached, rate-limited)
npm run generate:routes

# Other options:
npm run generate:routes -- --force                     # regenerate everything
npm run generate:routes -- --only=centurion-to-sandton # single route
npm run generate:routes -- --dry-run                   # print the prompt only
```

When a route is missing from the cache, the page falls back to template copy —
so generation is optional and the site always builds.

## Deployment

The site is ready for deployment on **Vercel** (recommended) or any Node.js host.

```bash
# Deploy with Vercel CLI
vercel --prod
```

---

© 2026 Nyokolodi Transit (Pty) Ltd. All rights reserved.
