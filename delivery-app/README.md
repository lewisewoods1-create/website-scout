# Local Delivery

An ordering app for a single local business that runs its own delivery drivers. Customers order from a branded storefront and earn points. The owner runs everything from an admin dashboard. Drivers get a phone view. You take a platform fee on each order, and Stripe Connect deducts it automatically.

**Stack:** React 19 + Vite + Tailwind · Supabase (Postgres, Auth, RLS, Realtime, Storage, Edge Functions) · Stripe Connect · Leaflet/OpenStreetMap

## What's in it

| Area | Features |
|---|---|
| **Storefront** (`/`) | Branded menu with categories, sold-out states and a featured badge · basket · mobile sticky checkout bar |
| **Checkout** (`/checkout`) | Delivery or collection · address search (postcode / free text / GPS) with a draggable map pin and the delivery-radius ring · live server-side quote · reward redemption · card (Stripe) or cash |
| **Tracking** (`/orders/:id`) | Live status updates over Realtime · retry payment · call-the-shop button |
| **Account** (`/account`) | Points balance, progress to next reward, points history, past orders, marketing opt-in |
| **Admin** (`/admin`) | Overview stats · **live order board** with a chime and browser notification on new orders · driver assignment · menu/product manager with image upload · points & rewards (earn rate, reward catalogue, **reset one or all customers**) · customer list with points adjustments and opt-in CSV export · team & roles · settings (branding colour/logo/banner, location, distance-based delivery pricing, opening hours, payment methods, Stripe connect) |
| **Driver** (`/driver`) | Assigned drops · one-tap navigation · call customer · cash-to-collect warning · "picked up" / "delivered" buttons |
| **Platform** (`/admin/platform`) | Visible only to you: set the fee and see the monthly fee statement (card fees auto-collected; cash fees listed separately so you can invoice them) |

### Roles

`customer` → `driver` → `staff` → `owner` → `platform` (you). Everyone signs up as a customer. The owner promotes staff and drivers in **Team**. Only `platform` can create owners or change fees.

## How the money works

Every price is calculated in Postgres (`quote_order` / `place_order`). The client sends only product IDs and quantities. It can't set its own price, fee, discount or points.

```
platform_fee = delivery_fee × fee_percent_of_delivery
             + subtotal     × fee_percent_of_subtotal
             + fee_fixed_pence
             (never more than the order total)
```

* **Card orders** use a Stripe Checkout *direct charge* on the store's connected account, with `application_fee_amount = platform_fee`. The store is merchant of record and pays Stripe's processing fee. Your cut goes into your Stripe balance automatically.
* **Cash orders** record the fee on the order. **Platform fees → Monthly statement** shows how much to invoice.
* The fee stored on each order is the fee at the time it was placed. Changing the rate only affects new orders.

## Setup

### 1. Supabase

```bash
npm install
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push                              # applies supabase/migrations
psql "$(npx supabase status -o env | grep DB_URL | cut -d= -f2)" -f supabase/seed.sql   # optional demo menu
```

Or paste the two migration files, then `seed.sql`, into the SQL editor in that order.

Make yourself platform admin, and give the shop owner their role. Do this after you've both signed up on the site:

```sql
update profiles set role = 'platform' where email = 'you@example.com';
update profiles set role = 'owner'    where email = 'owner@theirshop.co.uk';
```

Under **Auth → URL configuration**, set the Site URL to your deployed domain.

### 2. Frontend

```bash
cp .env.example .env   # add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev
```

Deploy `dist/` to Netlify or Vercel. SPA rewrites are already in `public/_redirects` and `vercel.json`.

### 3. Stripe Connect (card payments)

1. In **your** Stripe account (the platform), enable Connect.
2. Set the edge-function secrets and deploy:
   ```bash
   npx supabase secrets set STRIPE_SECRET_KEY=sk_live_... STRIPE_WEBHOOK_SECRET=whsec_...
   npx supabase functions deploy create-checkout
   npx supabase functions deploy stripe-connect
   npx supabase functions deploy stripe-webhook --no-verify-jwt
   ```
3. In Stripe → Developers → Webhooks, add an endpoint that **listens to events on Connected accounts**:
   `https://<project-ref>.supabase.co/functions/v1/stripe-webhook`. Event: `checkout.session.completed`.
4. The owner opens **Admin → Settings → Stripe → Connect** and completes Stripe's onboarding. Card payments go live after that.

Until Stripe is connected, turn **Card payments** off in Settings and run cash-only.

### 4. Address search

Out of the box it uses free services: postcodes.io for UK postcodes and OpenStreetMap Nominatim for free text (search on submit only, per their usage policy). For proper as-you-type address autocomplete, set `VITE_MAPBOX_TOKEN`. If you want Google Places, it slots into `src/lib/geo.ts` behind the same interface.

## Tests

```bash
npm run test:db      # needs local Postgres (psql on PATH, able to create databases)
npm run typecheck
npm run build
```

`supabase/tests/core_test.sql` runs 50+ checks against the real migration: pricing, distance fees, platform fee, radius and minimum-order rules, opening hours, every order status transition, points earn/redeem/refund/reset, ledger reconciliation, and the RLS and permission boundaries (customers can't edit their own points, read the platform fee, insert orders, or mark orders paid; drivers only see their own drops; staff can't reset everyone; owners can't change your fee).

The Stripe edge functions are written against the Stripe API but haven't been run against a live Stripe account yet. Test them with Stripe test keys before going live.

## Known gaps / next steps

Roughly in order of commercial value:

1. **Product options/modifiers** (sizes, extras, "no onions"). Takeaways need these. Plan: an `option_groups` table, then price them inside `quote_order`.
2. **SMS/WhatsApp updates** ("your driver is 5 minutes away") via Twilio, triggered on status change. This cuts "where's my order" calls.
3. **Auto-expire abandoned card orders.** Unpaid `pending_payment` orders currently hold any redeemed points until staff cancel them. A pg_cron job could cancel them after 30 minutes.
4. **Refunds from the dashboard.** Cancelling a paid card order currently reminds staff to refund in Stripe.
5. **Guest checkout** (Supabase anonymous sign-in). Better conversion, but you lose the customer record.
6. **Driver live location** on the customer tracking page.
7. **Multi-tenant.** This is one Supabase project per shop. Once you have 3–5 shops, move to a `store_id` on every table plus per-store RLS, and run one deployment with subdomains.
