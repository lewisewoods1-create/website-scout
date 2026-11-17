-- End-to-end checks of pricing, ordering, points and permissions.
-- Run with: npm run test:db   (needs a local Postgres; see README)
\set ON_ERROR_STOP on
\set QUIET on
\o /dev/null

create or replace function pg_temp.as_user(p_id uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_id)::text, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.as_admin() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claims', '', false);
end $$;
create or replace function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin
  if not coalesce(ok, false) then raise exception 'FAIL: %', label; end if;
  raise notice 'ok - %', label;
end $$;
create or replace function pg_temp.raises(sql text, label text) returns void language plpgsql as $$
begin
  begin
    execute sql;
  exception when others then
    raise notice 'ok - % (%)', label, sqlerrm;
    return;
  end;
  raise exception 'FAIL: expected error: %', label;
end $$;

-- Users
insert into auth.users (id, email, raw_user_meta_data) values
  ('11111111-1111-1111-1111-111111111111', 'cust@example.com',   '{"full_name":"Casey Customer","phone":"07700900001"}'),
  ('22222222-2222-2222-2222-222222222222', 'owner@example.com',  '{"full_name":"Olive Owner"}'),
  ('33333333-3333-3333-3333-333333333333', 'driver@example.com', '{"full_name":"Dev Driver"}'),
  ('44444444-4444-4444-4444-444444444444', 'other@example.com',  '{"full_name":"Other Customer"}'),
  ('55555555-5555-5555-5555-555555555555', 'platform@example.com', '{"full_name":"Platform Admin"}');
update public.profiles set role = 'owner'    where id = '22222222-2222-2222-2222-222222222222';
update public.profiles set role = 'driver'   where id = '33333333-3333-3333-3333-333333333333';
update public.profiles set role = 'platform' where id = '55555555-5555-5555-5555-555555555555';

select pg_temp.check((select full_name = 'Casey Customer' from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
                     'signup trigger creates profile from metadata');

-- Store: London centre, 5 mile radius, £2.50 base, 50p/mile after 1 mile, min £10, 1pt per £1.
-- Platform: 10% of delivery fee + 5p fixed.
update public.platform_settings set fee_percent_of_delivery = 10, fee_fixed_pence = 5;

create temp table t (k text primary key, v text);
grant all on t to authenticated;
insert into t values
  ('burger', (select id::text from public.products where name = 'Classic Burger')),
  ('fries',  (select id::text from public.products where name = 'Fries')),
  ('reward3', (select id::text from public.rewards where name = '£3 off'));

-- ---------------------------------------------------------------- pricing
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');

-- 2 burgers + 1 fries = 1790+295 = 2085. Delivery to ~3 miles away.
-- (51.5074,-0.1278) -> (51.5074,-0.0583) is ~3.0 miles east.
create temp table q1 as
select public.quote_order(
  jsonb_build_array(
    jsonb_build_object('product_id', (select v from t where k='burger'), 'quantity', 2),
    jsonb_build_object('product_id', (select v from t where k='fries'),  'quantity', 1)),
  'delivery', 51.5074, -0.0583) as q;
select pg_temp.check((select (q->>'ok')::boolean from q1), 'quote ok');
select pg_temp.check((select (q->>'subtotal_pence')::int = 2085 from q1), 'subtotal computed server-side');
select pg_temp.check((select (q->>'distance_miles')::numeric between 2.9 and 3.1 from q1), 'distance ~3 miles');
-- 250 + ceil((3.0 - 1) * 50) = 250 + 100ish
select pg_temp.check((select (q->>'delivery_fee_pence')::int between 345 and 355 from q1), 'distance-based delivery fee');
select pg_temp.check((select (q->>'platform_fee_pence')::int
                        = round((q->>'delivery_fee_pence')::int * 0.10) + 5 from q1), 'platform fee = 10% of delivery + 5p');
select pg_temp.check((select (q->>'points_to_earn')::int = 20 from q1), 'points to earn = floor(£20.85)');

-- out of range
select pg_temp.check((select not (public.quote_order(
  jsonb_build_array(jsonb_build_object('product_id', (select v from t where k='burger'), 'quantity', 2)),
  'delivery', 51.75, -0.1278)->>'ok')::boolean), 'rejects address outside radius');

-- under minimum
select pg_temp.check((select not (public.quote_order(
  jsonb_build_array(jsonb_build_object('product_id', (select v from t where k='fries'), 'quantity', 1)),
  'collection')->>'ok')::boolean), 'rejects order under minimum');

-- collection has no delivery fee, and with no delivery fee the platform takes only the fixed part
select pg_temp.check((select (q->>'delivery_fee_pence')::int = 0 and (q->>'platform_fee_pence')::int = 5
  from (select public.quote_order(
    jsonb_build_array(jsonb_build_object('product_id', (select v from t where k='burger'), 'quantity', 2)),
    'collection') q) x), 'collection: no delivery fee, fixed platform fee only');

-- reward without points
select pg_temp.check((select not (public.quote_order(
  jsonb_build_array(jsonb_build_object('product_id', (select v from t where k='burger'), 'quantity', 2)),
  'collection', null, null, (select v from t where k='reward3')::uuid)->>'ok')::boolean), 'cannot redeem reward without points');

-- ---------------------------------------------------------------- permissions
select pg_temp.raises($$update public.profiles set points_balance = 9999 where id = auth.uid()$$,
                      'customer cannot edit own points');
select pg_temp.raises($$update public.profiles set role = 'owner' where id = auth.uid()$$,
                      'customer cannot promote self');
select pg_temp.raises($$insert into public.orders (customer_id, status, fulfilment, payment_method, subtotal_pence, total_pence)
                        values (auth.uid(), 'placed', 'collection', 'cash', 1, 1)$$,
                      'customer cannot insert orders directly');
select pg_temp.raises($$select public.mark_order_paid(gen_random_uuid(), 'x')$$,
                      'customer cannot mark orders paid');
select pg_temp.raises($$select public.reset_points()$$, 'customer cannot reset points');
select pg_temp.raises($$select public.set_accepting_orders(false)$$, 'customer cannot pause the shop');
select pg_temp.check((select count(*) = 0 from public.platform_settings), 'customer cannot read platform settings');
update public.profiles set full_name = 'Casey C' where id = auth.uid();
select pg_temp.check((select full_name = 'Casey C' from public.profiles where id = auth.uid()), 'customer can edit own name');
select pg_temp.check((select count(*) = 1 from public.profiles), 'customer sees only own profile');

-- ---------------------------------------------------------------- place cash delivery order
create temp table o1 as
select * from public.place_order(
  jsonb_build_array(
    jsonb_build_object('product_id', (select v from t where k='burger'), 'quantity', 2),
    jsonb_build_object('product_id', (select v from t where k='fries'),  'quantity', 1)),
  'delivery', 'cash',
  '{"line1":"1 Test St","postcode":"E1 1AA","lat":51.5074,"lng":-0.0583,"save":true}'::jsonb,
  'Ring the bell');
select pg_temp.check((select status = 'placed' and total_pence = subtotal_pence + delivery_fee_pence from o1), 'cash order placed');
select pg_temp.check((select count(*) = 2 from public.order_items where order_id = (select id from o1)), 'order items stored');
select pg_temp.check((select count(*) = 1 from public.addresses), 'address saved');
select pg_temp.check((select customer_name = 'Casey C' from o1), 'customer name defaulted from profile');

-- other customer can't see it
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');
select pg_temp.check((select count(*) = 0 from public.orders), 'other customer cannot see the order');

-- driver can't see unassigned, can't advance it
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select pg_temp.check((select count(*) = 0 from public.orders), 'driver cannot see unassigned orders');

-- ---------------------------------------------------------------- owner workflow
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select pg_temp.check((select count(*) = 1 from public.orders), 'owner sees all orders');
select pg_temp.raises(format($$select public.update_order_status(%L, 'completed')$$, (select id from o1)),
                      'cannot skip from placed to completed');
select public.update_order_status((select id from o1), 'accepted');
select public.update_order_status((select id from o1), 'preparing');
select public.assign_driver((select id from o1), '33333333-3333-3333-3333-333333333333');
update public.platform_settings set fee_percent_of_delivery = 0 where id = 1;  -- silently blocked by RLS
select pg_temp.check((select fee_percent_of_delivery = 10 from public.platform_settings), 'owner can read platform fee, unchanged');
select pg_temp.raises($$select public.set_user_role('44444444-4444-4444-4444-444444444444', 'owner')$$,
                      'owner cannot create another owner');
select public.set_user_role('44444444-4444-4444-4444-444444444444', 'staff');

-- ---------------------------------------------------------------- driver delivers
select pg_temp.as_user('33333333-3333-3333-3333-333333333333');
select pg_temp.check((select count(*) = 1 from public.orders), 'driver sees assigned order');
select public.update_order_status((select id from o1), 'out_for_delivery');
select public.update_order_status((select id from o1), 'completed');
select pg_temp.raises(format($$select public.update_order_status(%L, 'cancelled')$$, (select id from o1)),
                      'completed order is final');

select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select pg_temp.check((select points_balance = 20 from public.profiles where id = auth.uid()), 'points awarded on completion');
select pg_temp.check((select payment_status = 'paid' from public.orders where id = (select id from o1)), 'cash marked paid on completion');

-- ---------------------------------------------------------------- earn more, redeem reward, cancel -> refund
select pg_temp.as_admin();
select public.adjust_points('11111111-1111-1111-1111-111111111111', 40, 'test top-up')
  from (select set_config('request.jwt.claims', '{"sub":"22222222-2222-2222-2222-222222222222"}', false)) x;
select pg_temp.as_user('11111111-1111-1111-1111-111111111111');
select pg_temp.check((select points_balance = 60 from public.profiles where id = auth.uid()), 'staff adjustment applied');

create temp table o2 as
select * from public.place_order(
  jsonb_build_array(jsonb_build_object('product_id', (select v from t where k='burger'), 'quantity', 2)),
  'collection', 'card', null, null, (select v from t where k='reward3')::uuid);
select pg_temp.check((select status = 'pending_payment' and discount_pence = 300 and total_pence = 1790 - 300 from o2),
                     'card order w/ reward pending payment, discount applied');
select pg_temp.check((select points_balance = 10 from public.profiles where id = auth.uid()), 'reward points spent up-front');
select pg_temp.raises(format($$select public.place_order(
  jsonb_build_array(jsonb_build_object('product_id', %L, 'quantity', 2)), 'collection', 'cash', null, null, %L::uuid)$$,
  (select v from t where k='burger'), (select v from t where k='reward3')),
  'cannot double-spend points');

-- webhook marks paid (service role / postgres)
select pg_temp.as_admin();
select public.mark_order_paid((select id from o2), 'cs_test_123');
select pg_temp.check((select status = 'placed' and payment_status = 'paid' from public.orders where id = (select id from o2)),
                     'webhook moves order to placed + paid');

select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select public.update_order_status((select id from o2), 'cancelled');
select pg_temp.check((select points_balance = 60 from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
                     'redeemed points refunded on cancel');

-- ---------------------------------------------------------------- reset
select pg_temp.as_user('44444444-4444-4444-4444-444444444444');  -- now staff
select public.set_accepting_orders(false);
select pg_temp.check(not public.store_is_open(), 'staff can pause orders');
select public.set_accepting_orders(true);
select pg_temp.raises($$select public.reset_points()$$, 'staff cannot reset everyone');
select pg_temp.check((select public.reset_points('11111111-1111-1111-1111-111111111111', 'single') = 1), 'staff can reset one customer');
select pg_temp.as_user('22222222-2222-2222-2222-222222222222');
select public.adjust_points('11111111-1111-1111-1111-111111111111', 25, 'again');
select pg_temp.check((select public.reset_points(null, 'New season') >= 1), 'owner resets all points');
select pg_temp.check((select sum(points_balance) = 0 from public.profiles), 'all balances zero');
select pg_temp.check((select sum(delta) = 0 from public.points_ledger where user_id = '11111111-1111-1111-1111-111111111111'),
                     'ledger reconciles to balance');
select pg_temp.check((select lifetime_points > 0 from public.profiles where id = '11111111-1111-1111-1111-111111111111'),
                     'lifetime points survive reset');

-- ---------------------------------------------------------------- reporting
select pg_temp.check((select (public.sales_summary(now() - interval '1 day', now() + interval '1 day')->>'orders')::int = 1),
                     'sales summary counts completed orders');
select pg_temp.check((select count(*) = 1 and sum(platform_fees_pence) > 0 from public.platform_fee_statement()),
                     'platform fee statement');

-- ---------------------------------------------------------------- opening hours / closed
select pg_temp.as_admin();
update public.store_settings set accepting_orders = false;
select pg_temp.check((select not (public.quote_order(
  jsonb_build_array(jsonb_build_object('product_id', (select v from t where k='burger'), 'quantity', 2)),
  'collection')->>'ok')::boolean), 'closed store rejects orders');
update public.store_settings set accepting_orders = true,
  opening_hours = jsonb_build_object(lower(to_char(now() at time zone 'Europe/London', 'dy')),
                                     jsonb_build_array(jsonb_build_object('open','00:00','close','23:59:59')));
select pg_temp.check(public.store_is_open(), 'inside opening hours = open');
update public.store_settings set opening_hours = '{"xyz":[]}';
select pg_temp.check(not public.store_is_open(), 'no slot today = closed');

\o
\echo 'ALL DB TESTS PASSED'
