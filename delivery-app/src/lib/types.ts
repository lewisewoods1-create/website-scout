export type Role = 'customer' | 'driver' | 'staff' | 'owner' | 'platform';
export type OrderStatus =
  | 'pending_payment'
  | 'placed'
  | 'accepted'
  | 'preparing'
  | 'out_for_delivery'
  | 'completed'
  | 'cancelled';
export type Fulfilment = 'delivery' | 'collection';
export type PaymentMethod = 'card' | 'cash';

export interface Profile {
  id: string;
  email: string | null;
  full_name: string | null;
  phone: string | null;
  role: Role;
  points_balance: number;
  lifetime_points: number;
  marketing_opt_in: boolean;
  created_at: string;
}

export type OpeningHours = Partial<Record<DayKey, { open: string; close: string }[]>>;
export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface StoreSettings {
  id: 1;
  name: string;
  tagline: string | null;
  logo_url: string | null;
  hero_image_url: string | null;
  primary_color: string;
  phone: string | null;
  email: string | null;
  address_line: string | null;
  postcode: string | null;
  lat: number;
  lng: number;
  timezone: string;
  accepting_orders: boolean;
  opening_hours: OpeningHours;
  prep_time_minutes: number;
  delivery_enabled: boolean;
  collection_enabled: boolean;
  card_enabled: boolean;
  cash_enabled: boolean;
  min_order_pence: number;
  delivery_base_fee_pence: number;
  delivery_per_mile_pence: number;
  delivery_included_miles: number;
  free_delivery_threshold_pence: number | null;
  max_delivery_miles: number;
  points_enabled: boolean;
  points_per_pound: number;
}

export interface PlatformSettings {
  fee_percent_of_delivery: number;
  fee_fixed_pence: number;
  fee_percent_of_subtotal: number;
  stripe_connected_account_id: string | null;
}

export interface Category {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
}

export interface Product {
  id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price_pence: number;
  image_url: string | null;
  is_available: boolean;
  is_active: boolean;
  is_featured: boolean;
  sort_order: number;
}

export interface Reward {
  id: string;
  name: string;
  description: string | null;
  points_cost: number;
  discount_pence: number;
  is_active: boolean;
}

export interface OrderItem {
  id: string;
  product_id: string | null;
  name: string;
  unit_price_pence: number;
  quantity: number;
  line_total_pence: number;
}

export interface Order {
  id: string;
  order_number: number;
  customer_id: string;
  status: OrderStatus;
  fulfilment: Fulfilment;
  payment_method: PaymentMethod;
  payment_status: 'unpaid' | 'paid' | 'refunded';
  customer_name: string | null;
  customer_phone: string | null;
  address_line1: string | null;
  address_line2: string | null;
  city: string | null;
  postcode: string | null;
  lat: number | null;
  lng: number | null;
  distance_miles: number | null;
  notes: string | null;
  subtotal_pence: number;
  discount_pence: number;
  delivery_fee_pence: number;
  total_pence: number;
  platform_fee_pence: number;
  points_redeemed: number;
  points_earned: number;
  driver_id: string | null;
  created_at: string;
  placed_at: string | null;
  accepted_at: string | null;
  out_at: string | null;
  completed_at: string | null;
  order_items?: OrderItem[];
}

export interface Quote {
  ok: boolean;
  errors: string[];
  subtotal_pence: number;
  discount_pence: number;
  delivery_fee_pence: number;
  total_pence: number;
  platform_fee_pence: number;
  distance_miles: number | null;
  points_to_earn: number;
  points_cost: number;
}

export interface Address {
  id?: string;
  label?: string | null;
  line1: string;
  line2?: string | null;
  city?: string | null;
  postcode?: string | null;
  lat: number;
  lng: number;
}

export interface LedgerEntry {
  id: number;
  delta: number;
  reason: 'order' | 'redeem' | 'refund' | 'reset' | 'adjust';
  note: string | null;
  order_id: string | null;
  created_at: string;
}
