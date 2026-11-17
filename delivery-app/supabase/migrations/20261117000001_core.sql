-- =============================================================================
-- Local delivery app: core schema
-- One Supabase project per store (single-tenant). See README for the
-- multi-tenant upgrade path.
--
-- Money is stored as integer pence everywhere. Never floats.
-- All prices, fees and points are computed server-side in SQL functions;
-- the client only ever sends product ids + quantities.
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
create type public.app_role as enum ('customer', 'driver', 'staff', 'owner', 'platform');
create type public.order_status as enum (
  'pending_payment',  -- card order created, waiting on Stripe
  'placed',           -- paid (card) or cash order submitted
  'accepted',
  'preparing',
  'out_for_delivery',
  'completed',        -- delivered or collected
  'cancelled'
);
create type public.fulfilment_type as enum ('delivery', 'collection');
create type public.payment_method as enum ('card', 'cash');
create type public.payment_status as enum ('unpaid', 'paid', 'refunded');

-- -----------------------------------------------------------------------------
-- Profiles (1:1 with auth.users)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id               uuid primary key references auth.users (id) on delete cascade,
  email            text,
  full_name        text,
  phone            text,
  role             public.app_role not null default 'customer',
  points_balance   integer not null default 0 check (points_balance >= 0),
  lifetime_points  integer not null default 0,
  marketing_opt_in boolean not null default false,
  created_at       timestamptz not null default now()
);
create index profiles_role_idx on public.profiles (role);

create table public.addresses (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  label      text,
  line1      text not null,
  line2      text,
  city       text,
  postcode   text,
  lat        double precision not null,
  lng        double precision not null,
  notes      text,
  created_at timestamptz not null default now()
);
create index addresses_user_idx on public.addresses (user_id);

-- -----------------------------------------------------------------------------
-- Store settings (singleton row, editable by owner)
-- -----------------------------------------------------------------------------
create table public.store_settings (
  id                            integer primary key default 1 check (id = 1),
  name                          text not null default 'My Local Shop',
  tagline                       text default 'Fresh, local, delivered by our own drivers.',
  logo_url                      text,
  hero_image_url                text,
  primary_color                 text not null default '#0f766e',
  phone                         text,
  email                         text,
  address_line                  text,
  postcode                      text,
  lat                           double precision not null default 51.5074,
  lng                           double precision not null default -0.1278,
  timezone                      text not null default 'Europe/London',
  accepting_orders              boolean not null default true,
  -- {"mon":[{"open":"11:00","close":"22:00"}], ...}; empty object = always open
  opening_hours                 jsonb not null default '{}'::jsonb,
  prep_time_minutes             integer not null default 30,
  delivery_enabled              boolean not null default true,
  collection_enabled            boolean not null default true,
  card_enabled                  boolean not null default true,
  cash_enabled                  boolean not null default true,
  min_order_pence               integer not null default 1000 check (min_order_pence >= 0),
  delivery_base_fee_pence       integer not null default 250 check (delivery_base_fee_pence >= 0),
  delivery_per_mile_pence       integer not null default 50 check (delivery_per_mile_pence >= 0),
  delivery_included_miles       numeric(5,2) not null default 1 check (delivery_included_miles >= 0),
  free_delivery_threshold_pence integer check (free_delivery_threshold_pence is null or free_delivery_threshold_pence >= 0),
  max_delivery_miles            numeric(5,2) not null default 5 check (max_delivery_miles > 0),
  points_enabled                boolean not null default true,
  points_per_pound              integer not null default 1 check (points_per_pound >= 0),
  updated_at                    timestamptz not null default now()
);
insert into public.store_settings (id) values (1);

-- -----------------------------------------------------------------------------
-- Platform settings (your cut). Only the 'platform' role can change these.
-- The store owner can read them (transparency) but not edit.
-- -----------------------------------------------------------------------------
create table public.platform_settings (
  id                          integer primary key default 1 check (id = 1),
  fee_percent_of_delivery     numeric(5,2) not null default 10 check (fee_percent_of_delivery between 0 and 100),
  fee_fixed_pence             integer not null default 0 check (fee_fixed_pence >= 0),
  fee_percent_of_subtotal     numeric(5,2) not null default 0 check (fee_percent_of_subtotal between 0 and 100),
  stripe_connected_account_id text,
  updated_at                  timestamptz not null default now()
);
insert into public.platform_settings (id) values (1);

-- -----------------------------------------------------------------------------
-- Catalogue
-- -----------------------------------------------------------------------------
create table public.categories (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  sort_order integer not null default 0,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.products (
  id           uuid primary key default gen_random_uuid(),
  category_id  uuid references public.categories (id) on delete set null,
  name         text not null,
  description  text,
  price_pence  integer not null check (price_pence >= 0),
  image_url    text,
  is_available boolean not null default true,  -- "sold out today" toggle
  is_active    boolean not null default true,  -- hidden from menu entirely
  is_featured  boolean not null default false,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index products_category_idx on public.products (category_id);

-- -----------------------------------------------------------------------------
-- Rewards
-- -----------------------------------------------------------------------------
create table public.rewards (
  id             uuid primary key default gen_random_uuid(),
  name           text not null,
  description    text,
  points_cost    integer not null check (points_cost > 0),
  discount_pence integer not null check (discount_pence > 0),
  is_active      boolean not null default true,
  created_at     timestamptz not null default now()
);

create table public.points_ledger (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  delta      integer not null,
  reason     text not null check (reason in ('order', 'redeem', 'refund', 'reset', 'adjust')),
  note       text,
  order_id   uuid,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
create index points_ledger_user_idx on public.points_ledger (user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- Orders
-- -----------------------------------------------------------------------------
create table public.orders (
  id                 uuid primary key default gen_random_uuid(),
  order_number       integer generated always as identity (start with 1001) unique,
  customer_id        uuid not null references public.profiles (id),
  status             public.order_status not null,
  fulfilment         public.fulfilment_type not null,
  payment_method     public.payment_method not null,
  payment_status     public.payment_status not null default 'unpaid',
  stripe_session_id  text,
  customer_name      text,
  customer_phone     text,
  address_line1      text,
  address_line2      text,
  city               text,
  postcode           text,
  lat                double precision,
  lng                double precision,
  distance_miles     numeric(6,2),
  notes              text,
  subtotal_pence     integer not null,
  discount_pence     integer not null default 0,
  delivery_fee_pence integer not null default 0,
  total_pence        integer not null,
  platform_fee_pence integer not null default 0,
  reward_id          uuid references public.rewards (id),
  points_redeemed    integer not null default 0,
  points_earned      integer not null default 0,
  driver_id          uuid references public.profiles (id),
  created_at         timestamptz not null default now(),
  placed_at          timestamptz,
  accepted_at        timestamptz,
  out_at             timestamptz,
  completed_at       timestamptz,
  cancelled_at       timestamptz,
  updated_at         timestamptz not null default now()
);
create index orders_customer_idx on public.orders (customer_id, created_at desc);
create index orders_status_idx on public.orders (status, created_at desc);
create index orders_driver_idx on public.orders (driver_id) where driver_id is not null;

alter table public.points_ledger
  add constraint points_ledger_order_fk foreign key (order_id) references public.orders (id) on delete set null;

create table public.order_items (
  id               uuid primary key default gen_random_uuid(),
  order_id         uuid not null references public.orders (id) on delete cascade,
  product_id       uuid references public.products (id) on delete set null,
  name             text not null,
  unit_price_pence integer not null,
  quantity         integer not null check (quantity > 0),
  line_total_pence integer not null
);
create index order_items_order_idx on public.order_items (order_id);

-- =============================================================================
-- Helpers
-- =============================================================================
create or replace function public.current_role_name()
returns public.app_role
language sql stable security definer set search_path = public
as $$ select role from public.profiles where id = auth.uid() $$;

create or replace function public.is_staff()
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce((select role in ('staff','owner','platform') from public.profiles where id = auth.uid()), false) $$;

create or replace function public.is_owner()
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce((select role in ('owner','platform') from public.profiles where id = auth.uid()), false) $$;

create or replace function public.is_platform()
returns boolean
language sql stable security definer set search_path = public
as $$ select coalesce((select role = 'platform' from public.profiles where id = auth.uid()), false) $$;

create or replace function public.haversine_miles(lat1 double precision, lng1 double precision,
                                                  lat2 double precision, lng2 double precision)
returns double precision
language sql immutable
as $$
  select 3958.8 * 2 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ))
$$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

create trigger store_settings_touch before update on public.store_settings for each row execute function public.touch_updated_at();
create trigger platform_settings_touch before update on public.platform_settings for each row execute function public.touch_updated_at();
create trigger products_touch before update on public.products for each row execute function public.touch_updated_at();
create trigger orders_touch before update on public.orders for each row execute function public.touch_updated_at();

-- New auth user -> profile row
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, phone, marketing_opt_in)
  values (
    new.id,
    new.email,
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'phone',
    coalesce((new.raw_user_meta_data ->> 'marketing_opt_in')::boolean, false)
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Is the store open right now? Manual switch AND (no hours set OR inside a slot).
create or replace function public.store_is_open()
returns boolean
language plpgsql stable security definer set search_path = public
as $$
declare
  s       public.store_settings;
  local_t timestamp;
  day_key text;
  slot    jsonb;
begin
  select * into s from public.store_settings where id = 1;
  if not s.accepting_orders then return false; end if;
  if s.opening_hours = '{}'::jsonb then return true; end if;

  local_t := now() at time zone s.timezone;
  day_key := lower(to_char(local_t, 'dy'));  -- mon, tue, ...
  for slot in select * from jsonb_array_elements(coalesce(s.opening_hours -> day_key, '[]'::jsonb)) loop
    if local_t::time >= (slot ->> 'open')::time and local_t::time < (slot ->> 'close')::time then
      return true;
    end if;
  end loop;
  return false;
end $$;

-- =============================================================================
-- Pricing: one function used for both the live cart quote and order placement,
-- so the number the customer sees is the number they're charged.
--
-- p_items: [{"product_id": "...", "quantity": 2}, ...]
-- =============================================================================
create or replace function public.quote_order(
  p_items      jsonb,
  p_fulfilment public.fulfilment_type,
  p_lat        double precision default null,
  p_lng        double precision default null,
  p_reward_id  uuid default null
)
returns jsonb
language plpgsql stable security definer set search_path = public
as $$
declare
  s           public.store_settings;
  pf          public.platform_settings;
  r           public.rewards;
  item        jsonb;
  prod        public.products;
  qty         integer;
  lines       jsonb := '[]'::jsonb;
  subtotal    integer := 0;
  discount    integer := 0;
  delivery    integer := 0;
  distance    double precision;
  platform    integer := 0;
  total       integer;
  errors      text[] := '{}';
  balance     integer := 0;
  earn        integer := 0;
begin
  select * into s from public.store_settings where id = 1;
  select * into pf from public.platform_settings where id = 1;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    errors := array_append(errors, 'Your basket is empty'::text);
  end if;

  for item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    qty := coalesce((item ->> 'quantity')::integer, 0);
    if qty < 1 or qty > 99 then
      errors := array_append(errors, 'Invalid quantity'::text);
      continue;
    end if;
    select * into prod from public.products where id = (item ->> 'product_id')::uuid;
    if not found or not prod.is_active then
      errors := array_append(errors, 'An item in your basket is no longer on the menu'::text);
      continue;
    end if;
    if not prod.is_available then
      errors := array_append(errors, (prod.name || ' is sold out')::text);
      continue;
    end if;
    subtotal := subtotal + prod.price_pence * qty;
    lines := lines || jsonb_build_object(
      'product_id', prod.id, 'name', prod.name, 'unit_price_pence', prod.price_pence,
      'quantity', qty, 'line_total_pence', prod.price_pence * qty);
  end loop;

  if subtotal < s.min_order_pence then
    errors := array_append(errors, format('Minimum order is £%s', to_char(s.min_order_pence / 100.0, 'FM999990.00'))::text);
  end if;

  if p_fulfilment = 'delivery' then
    if not s.delivery_enabled then
      errors := array_append(errors, 'Delivery is not available right now'::text);
    elsif p_lat is null or p_lng is null then
      errors := array_append(errors, 'Choose a delivery address'::text);
    else
      distance := public.haversine_miles(s.lat, s.lng, p_lat, p_lng);
      if distance > s.max_delivery_miles then
        errors := errors || format('Sorry, we only deliver within %s miles (you are %s miles away)',
                                   s.max_delivery_miles, round(distance::numeric, 1));
      end if;
      delivery := s.delivery_base_fee_pence
                + ceil(greatest(distance - s.delivery_included_miles, 0) * s.delivery_per_mile_pence)::integer;
      if s.free_delivery_threshold_pence is not null and subtotal >= s.free_delivery_threshold_pence then
        delivery := 0;
      end if;
    end if;
  elsif not s.collection_enabled then
    errors := array_append(errors, 'Collection is not available right now'::text);
  end if;

  if p_reward_id is not null then
    select * into r from public.rewards where id = p_reward_id and is_active;
    if not found then
      errors := array_append(errors, 'That reward is no longer available'::text);
    elsif not s.points_enabled then
      errors := array_append(errors, 'Rewards are paused right now'::text);
    else
      select coalesce(points_balance, 0) into balance from public.profiles where id = auth.uid();
      if coalesce(balance, 0) < r.points_cost then
        errors := array_append(errors, 'Not enough points for that reward'::text);
      else
        discount := least(r.discount_pence, subtotal);
      end if;
    end if;
  end if;

  total := subtotal - discount + delivery;

  -- Platform fee: % of delivery fee + % of subtotal + fixed, never more than the total.
  platform := round(delivery * pf.fee_percent_of_delivery / 100.0)::integer
            + round(subtotal * pf.fee_percent_of_subtotal / 100.0)::integer
            + pf.fee_fixed_pence;
  platform := least(platform, total);

  if s.points_enabled then
    earn := floor((subtotal - discount) / 100.0 * s.points_per_pound)::integer;
  end if;

  if not public.store_is_open() then
    errors := array_append(errors, 'We are closed right now'::text);
  end if;

  return jsonb_build_object(
    'lines', lines,
    'subtotal_pence', subtotal,
    'discount_pence', discount,
    'delivery_fee_pence', delivery,
    'total_pence', total,
    'platform_fee_pence', platform,
    'distance_miles', case when distance is null then null else round(distance::numeric, 2) end,
    'points_to_earn', earn,
    'points_cost', case when discount > 0 then r.points_cost else 0 end,
    'errors', to_jsonb(errors),
    'ok', cardinality(errors) = 0
  );
end $$;

-- =============================================================================
-- Place order
-- p_address: {"line1","line2","city","postcode","lat","lng"}
-- =============================================================================
create or replace function public.place_order(
  p_items          jsonb,
  p_fulfilment     public.fulfilment_type,
  p_payment_method public.payment_method,
  p_address        jsonb default null,
  p_notes          text default null,
  p_reward_id      uuid default null,
  p_customer_name  text default null,
  p_customer_phone text default null
)
returns public.orders
language plpgsql volatile security definer set search_path = public
as $$
declare
  uid   uuid := auth.uid();
  s     public.store_settings;
  q     jsonb;
  o     public.orders;
  me    public.profiles;
  line  jsonb;
  lat   double precision := nullif(p_address ->> 'lat', '')::double precision;
  lng   double precision := nullif(p_address ->> 'lng', '')::double precision;
begin
  if uid is null then raise exception 'Sign in to place an order' using errcode = '28000'; end if;
  select * into s from public.store_settings where id = 1;
  select * into me from public.profiles where id = uid for update;  -- lock balance

  if p_payment_method = 'card' and not s.card_enabled then raise exception 'Card payments are not available'; end if;
  if p_payment_method = 'cash' and not s.cash_enabled then raise exception 'Cash payments are not available'; end if;

  q := public.quote_order(p_items, p_fulfilment, lat, lng, p_reward_id);
  if not (q ->> 'ok')::boolean then
    raise exception '%', array_to_string(array(select jsonb_array_elements_text(q -> 'errors')), '. ');
  end if;

  insert into public.orders (
    customer_id, status, fulfilment, payment_method,
    customer_name, customer_phone,
    address_line1, address_line2, city, postcode, lat, lng, distance_miles,
    notes, subtotal_pence, discount_pence, delivery_fee_pence, total_pence, platform_fee_pence,
    reward_id, points_redeemed, points_earned, placed_at
  ) values (
    uid,
    case when p_payment_method = 'card' then 'pending_payment'::public.order_status else 'placed'::public.order_status end,
    p_fulfilment, p_payment_method,
    coalesce(nullif(p_customer_name, ''), me.full_name), coalesce(nullif(p_customer_phone, ''), me.phone),
    case when p_fulfilment = 'delivery' then p_address ->> 'line1' end,
    case when p_fulfilment = 'delivery' then p_address ->> 'line2' end,
    case when p_fulfilment = 'delivery' then p_address ->> 'city' end,
    case when p_fulfilment = 'delivery' then p_address ->> 'postcode' end,
    case when p_fulfilment = 'delivery' then lat end,
    case when p_fulfilment = 'delivery' then lng end,
    (q ->> 'distance_miles')::numeric,
    nullif(p_notes, ''),
    (q ->> 'subtotal_pence')::integer, (q ->> 'discount_pence')::integer,
    (q ->> 'delivery_fee_pence')::integer, (q ->> 'total_pence')::integer,
    (q ->> 'platform_fee_pence')::integer,
    case when (q ->> 'discount_pence')::integer > 0 then p_reward_id end,
    (q ->> 'points_cost')::integer,
    (q ->> 'points_to_earn')::integer,
    case when p_payment_method = 'cash' then now() end
  ) returning * into o;

  for line in select * from jsonb_array_elements(q -> 'lines') loop
    insert into public.order_items (order_id, product_id, name, unit_price_pence, quantity, line_total_pence)
    values (o.id, (line ->> 'product_id')::uuid, line ->> 'name', (line ->> 'unit_price_pence')::integer,
            (line ->> 'quantity')::integer, (line ->> 'line_total_pence')::integer);
  end loop;

  -- Spend points up-front so they can't be double-spent; refunded on cancel.
  if o.points_redeemed > 0 then
    update public.profiles set points_balance = points_balance - o.points_redeemed where id = uid;
    insert into public.points_ledger (user_id, delta, reason, order_id, created_by)
    values (uid, -o.points_redeemed, 'redeem', o.id, uid);
  end if;

  -- Remember the address for next time.
  if p_fulfilment = 'delivery' and coalesce((p_address ->> 'save')::boolean, false) then
    insert into public.addresses (user_id, label, line1, line2, city, postcode, lat, lng)
    values (uid, p_address ->> 'label', p_address ->> 'line1', p_address ->> 'line2',
            p_address ->> 'city', p_address ->> 'postcode', lat, lng);
  end if;

  return o;
end $$;

-- =============================================================================
-- Order status transitions (staff + drivers)
-- =============================================================================
create or replace function public.update_order_status(p_order_id uuid, p_status public.order_status)
returns public.orders
language plpgsql volatile security definer set search_path = public
as $$
declare
  uid  uuid := auth.uid();
  v_role public.app_role := public.current_role_name();
  o    public.orders;
  allowed public.order_status[];
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;

  if v_role = 'driver' then
    if o.driver_id is distinct from uid then raise exception 'Not your delivery'; end if;
    if p_status not in ('out_for_delivery', 'completed') then raise exception 'Drivers can only mark orders out or delivered'; end if;
  elsif v_role is null or v_role not in ('staff', 'owner', 'platform') then
    raise exception 'Not allowed';
  end if;

  allowed := case o.status
    when 'pending_payment'  then array['cancelled']::public.order_status[]
    when 'placed'           then array['accepted','cancelled']::public.order_status[]
    when 'accepted'         then array['preparing','out_for_delivery','completed','cancelled']::public.order_status[]
    when 'preparing'        then array['out_for_delivery','completed','cancelled']::public.order_status[]
    when 'out_for_delivery' then array['completed','cancelled']::public.order_status[]
    else array[]::public.order_status[]
  end;
  if not (p_status = any (allowed)) then
    raise exception 'Cannot move an order from % to %', o.status, p_status;
  end if;

  update public.orders set
    status       = p_status,
    accepted_at  = case when p_status = 'accepted' then now() else accepted_at end,
    out_at       = case when p_status = 'out_for_delivery' then now() else out_at end,
    completed_at = case when p_status = 'completed' then now() else completed_at end,
    cancelled_at = case when p_status = 'cancelled' then now() else cancelled_at end,
    -- cash is collected on hand-over
    payment_status = case when p_status = 'completed' and payment_method = 'cash' then 'paid' else payment_status end
  where id = p_order_id
  returning * into o;

  -- Award points on completion
  if p_status = 'completed' and o.points_earned > 0 then
    update public.profiles
       set points_balance = points_balance + o.points_earned,
           lifetime_points = lifetime_points + o.points_earned
     where id = o.customer_id;
    insert into public.points_ledger (user_id, delta, reason, order_id, created_by)
    values (o.customer_id, o.points_earned, 'order', o.id, uid);
  end if;

  -- Give back redeemed points on cancellation
  if p_status = 'cancelled' and o.points_redeemed > 0 then
    update public.profiles set points_balance = points_balance + o.points_redeemed where id = o.customer_id;
    insert into public.points_ledger (user_id, delta, reason, order_id, created_by, note)
    values (o.customer_id, o.points_redeemed, 'refund', o.id, uid, 'Order cancelled');
  end if;

  return o;
end $$;

create or replace function public.assign_driver(p_order_id uuid, p_driver_id uuid)
returns public.orders
language plpgsql volatile security definer set search_path = public
as $$
declare o public.orders;
begin
  if not public.is_staff() then raise exception 'Not allowed'; end if;
  if p_driver_id is not null and not exists (select 1 from public.profiles where id = p_driver_id and role = 'driver') then
    raise exception 'That user is not a driver';
  end if;
  update public.orders set driver_id = p_driver_id where id = p_order_id returning * into o;
  if not found then raise exception 'Order not found'; end if;
  return o;
end $$;

-- Called by the Stripe webhook (service role only).
create or replace function public.mark_order_paid(p_order_id uuid, p_session_id text)
returns public.orders
language plpgsql volatile security definer set search_path = public
as $$
declare o public.orders;
begin
  update public.orders
     set payment_status = 'paid',
         status = case when status = 'pending_payment' then 'placed'::public.order_status else status end,
         placed_at = coalesce(placed_at, now()),
         stripe_session_id = p_session_id
   where id = p_order_id
  returning * into o;
  return o;
end $$;

-- Kitchen staff can pause / resume orders without full settings access.
create or replace function public.set_accepting_orders(p_value boolean)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
begin
  if not public.is_staff() then raise exception 'Not allowed'; end if;
  update public.store_settings set accepting_orders = p_value where id = 1;
  return p_value;
end $$;

-- =============================================================================
-- Points admin
-- =============================================================================

-- Reset points. p_user_id null = everyone (e.g. start of a new season).
create or replace function public.reset_points(p_user_id uuid default null, p_note text default null)
returns integer
language plpgsql volatile security definer set search_path = public
as $$
declare n integer;
begin
  if not public.is_staff() then raise exception 'Not allowed'; end if;
  if p_user_id is null and not public.is_owner() then raise exception 'Only the owner can reset everyone''s points'; end if;

  insert into public.points_ledger (user_id, delta, reason, note, created_by)
  select id, -points_balance, 'reset', coalesce(p_note, 'Points reset'), auth.uid()
    from public.profiles
   where points_balance > 0 and (p_user_id is null or id = p_user_id);
  get diagnostics n = row_count;

  update public.profiles set points_balance = 0
   where points_balance > 0 and (p_user_id is null or id = p_user_id);
  return n;
end $$;

create or replace function public.adjust_points(p_user_id uuid, p_delta integer, p_note text default null)
returns integer
language plpgsql volatile security definer set search_path = public
as $$
declare nb integer;
begin
  if not public.is_staff() then raise exception 'Not allowed'; end if;
  update public.profiles
     set points_balance = greatest(points_balance + p_delta, 0),
         lifetime_points = lifetime_points + greatest(p_delta, 0)
   where id = p_user_id
  returning points_balance into nb;
  if not found then raise exception 'Customer not found'; end if;
  insert into public.points_ledger (user_id, delta, reason, note, created_by)
  values (p_user_id, p_delta, 'adjust', p_note, auth.uid());
  return nb;
end $$;

-- =============================================================================
-- Team / roles
-- =============================================================================
create or replace function public.set_user_role(p_user_id uuid, p_role public.app_role)
returns public.profiles
language plpgsql volatile security definer set search_path = public
as $$
declare p public.profiles;
begin
  if not public.is_owner() then raise exception 'Only the owner can change roles'; end if;
  if p_role in ('owner', 'platform') and not public.is_platform() then
    raise exception 'Only the platform admin can grant owner access';
  end if;
  if exists (select 1 from public.profiles where id = p_user_id and role = 'platform') and not public.is_platform() then
    raise exception 'Cannot change the platform admin';
  end if;
  update public.profiles set role = p_role where id = p_user_id returning * into p;
  if not found then raise exception 'User not found'; end if;
  return p;
end $$;

-- =============================================================================
-- Reporting
-- =============================================================================
create or replace function public.sales_summary(p_from timestamptz, p_to timestamptz)
returns jsonb
language sql stable security definer set search_path = public
as $$
  select case when not public.is_staff() then null else jsonb_build_object(
    'orders',            count(*),
    'revenue_pence',     coalesce(sum(total_pence), 0),
    'delivery_fees_pence', coalesce(sum(delivery_fee_pence), 0),
    'platform_fees_pence', coalesce(sum(platform_fee_pence), 0),
    'discounts_pence',   coalesce(sum(discount_pence), 0),
    'avg_order_pence',   coalesce(round(avg(total_pence)), 0),
    'delivery_orders',   count(*) filter (where fulfilment = 'delivery'),
    'collection_orders', count(*) filter (where fulfilment = 'collection')
  ) end
  from public.orders
  where status = 'completed' and completed_at >= p_from and completed_at < p_to
$$;

-- Monthly platform fee statement (what the store owes / has paid you).
create or replace function public.platform_fee_statement(p_months integer default 12)
returns table (month date, orders bigint, delivery_fees_pence bigint, platform_fees_pence bigint,
               card_fees_pence bigint, cash_fees_pence bigint)
language sql stable security definer set search_path = public
as $$
  select date_trunc('month', completed_at)::date,
         count(*),
         sum(delivery_fee_pence),
         sum(platform_fee_pence),
         sum(platform_fee_pence) filter (where payment_method = 'card'),
         sum(platform_fee_pence) filter (where payment_method = 'cash')
    from public.orders
   where public.is_owner()
     and status = 'completed'
     and completed_at >= date_trunc('month', now()) - make_interval(months => p_months - 1)
   group by 1
   order by 1 desc
$$;

-- =============================================================================
-- Row level security
-- =============================================================================
alter table public.profiles          enable row level security;
alter table public.addresses         enable row level security;
alter table public.store_settings    enable row level security;
alter table public.platform_settings enable row level security;
alter table public.categories        enable row level security;
alter table public.products          enable row level security;
alter table public.rewards           enable row level security;
alter table public.points_ledger     enable row level security;
alter table public.orders            enable row level security;
alter table public.order_items       enable row level security;

-- profiles: read own; staff read all; users may only edit their own contact fields
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_staff());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from authenticated, anon;
grant update (full_name, phone, marketing_opt_in) on public.profiles to authenticated;

-- addresses: own only
create policy addresses_all on public.addresses for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- store settings: public read, owner write
create policy store_settings_read on public.store_settings for select to anon, authenticated using (true);
create policy store_settings_write on public.store_settings for update to authenticated
  using (public.is_owner()) with check (public.is_owner());

-- platform settings: owner can read, platform can write
create policy platform_settings_read on public.platform_settings for select to authenticated using (public.is_owner());
create policy platform_settings_write on public.platform_settings for update to authenticated
  using (public.is_platform()) with check (public.is_platform());

-- catalogue: public read active, staff full
create policy categories_read on public.categories for select to anon, authenticated using (is_active or public.is_staff());
create policy categories_write on public.categories for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy products_read on public.products for select to anon, authenticated using (is_active or public.is_staff());
create policy products_write on public.products for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy rewards_read on public.rewards for select to anon, authenticated using (is_active or public.is_staff());
create policy rewards_write on public.rewards for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- points ledger: own or staff; writes only through functions
create policy points_ledger_read on public.points_ledger for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

-- orders: own, assigned driver, or staff. Writes only through functions.
create policy orders_read on public.orders for select to authenticated
  using (customer_id = auth.uid() or driver_id = auth.uid() or public.is_staff());
create policy order_items_read on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.customer_id = auth.uid() or o.driver_id = auth.uid() or public.is_staff())));

-- =============================================================================
-- Function privileges
-- =============================================================================
revoke execute on function public.mark_order_paid(uuid, text) from public, anon, authenticated;
revoke execute on function public.place_order(jsonb, public.fulfilment_type, public.payment_method, jsonb, text, uuid, text, text) from public, anon;
revoke execute on function public.update_order_status(uuid, public.order_status) from public, anon;
revoke execute on function public.assign_driver(uuid, uuid) from public, anon;
revoke execute on function public.reset_points(uuid, text) from public, anon;
revoke execute on function public.adjust_points(uuid, integer, text) from public, anon;
revoke execute on function public.set_user_role(uuid, public.app_role) from public, anon;
revoke execute on function public.set_accepting_orders(boolean) from public, anon;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- =============================================================================
-- Realtime: live order board + customer tracking
-- =============================================================================
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.orders;
  end if;
end $$;
