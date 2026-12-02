-- REVLINE VEHICLE — Supabase PostgreSQL Schema
-- Matches the live Supabase tables: customers, garage_bookings, cafe_orders

-- 1. Customers Table (One-Time OTP Verification)
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  mobile_number text not null unique,
  otp_verified boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_customers_mobile_number
  on public.customers (mobile_number);

-- 2. Garage Bookings Table
create table if not exists public.garage_bookings (
  id uuid primary key default gen_random_uuid(),
  invoice_id text not null unique,
  customer_name text not null,
  mobile_number text not null,
  vehicle_type text not null,
  vehicle_model text not null,
  vehicle_reg_number text not null,
  service_type text not null,
  time_slot text not null,
  visit_number integer not null check (visit_number >= 1),
  amount integer not null check (amount >= 0),
  payment_mode text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_garage_bookings_vehicle_reg
  on public.garage_bookings (vehicle_reg_number);

create index if not exists idx_garage_bookings_created_at
  on public.garage_bookings (created_at desc);

-- 3. Mini-Cafe Orders Table
create table if not exists public.cafe_orders (
  id uuid primary key default gen_random_uuid(),
  order_id text not null unique,
  customer_name text not null,
  mobile_number text not null,
  items jsonb not null default '[]'::jsonb,
  total_amount integer not null check (total_amount >= 0),
  payment_mode text not null,
  status text not null default 'Pending',
  notified boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_cafe_orders_created_at
  on public.cafe_orders (created_at desc);

-- 4. Enable Row Level Security (RLS)
alter table public.customers enable row level security;
alter table public.garage_bookings enable row level security;
alter table public.cafe_orders enable row level security;

-- 5. Serverless Frontend Policies
create policy "Allow public read customers"
  on public.customers for select using (true);

create policy "Allow public insert customers"
  on public.customers for insert with check (true);

create policy "Allow public update customers"
  on public.customers for update using (true) with check (true);

create policy "Allow public read garage_bookings"
  on public.garage_bookings for select using (true);

create policy "Allow public insert garage_bookings"
  on public.garage_bookings for insert with check (true);

create policy "Allow public read cafe_orders"
  on public.cafe_orders for select using (true);

create policy "Allow public insert cafe_orders"
  on public.cafe_orders for insert with check (true);

create policy "Allow public update cafe_orders"
  on public.cafe_orders for update using (true) with check (true);
