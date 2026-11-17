-- Demo menu so the storefront isn't empty on first run. Safe to delete.
insert into public.categories (id, name, sort_order) values
  ('00000000-0000-0000-0000-0000000000c1', 'Popular', 0),
  ('00000000-0000-0000-0000-0000000000c2', 'Mains', 1),
  ('00000000-0000-0000-0000-0000000000c3', 'Sides', 2),
  ('00000000-0000-0000-0000-0000000000c4', 'Drinks', 3);

insert into public.products (category_id, name, description, price_pence, is_featured, sort_order) values
  ('00000000-0000-0000-0000-0000000000c1', 'House Special Box', 'Our best seller. Feeds one very hungry person.', 1095, true, 0),
  ('00000000-0000-0000-0000-0000000000c1', 'Family Bundle', 'Four mains, two sides, four drinks.', 3495, true, 1),
  ('00000000-0000-0000-0000-0000000000c2', 'Classic Burger', 'Beef patty, cheddar, house sauce.', 895, false, 0),
  ('00000000-0000-0000-0000-0000000000c2', 'Chicken Wrap', 'Grilled chicken, slaw, chilli mayo.', 795, false, 1),
  ('00000000-0000-0000-0000-0000000000c3', 'Fries', 'Skin-on, sea salt.', 295, false, 0),
  ('00000000-0000-0000-0000-0000000000c3', 'Onion Rings', 'Beer battered.', 345, false, 1),
  ('00000000-0000-0000-0000-0000000000c4', 'Cola 330ml', null, 150, false, 0),
  ('00000000-0000-0000-0000-0000000000c4', 'Sparkling Water', null, 125, false, 1);

insert into public.rewards (name, description, points_cost, discount_pence) values
  ('£3 off', 'Knock £3 off any order', 50, 300),
  ('£10 off', 'Big spender reward', 150, 1000);
