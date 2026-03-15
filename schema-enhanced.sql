-- Zap Ride - Enhanced Supabase Schema

-- ============ AUTHENTICATION & PROFILES ============

create table if not exists profiles (
  id uuid primary key default gen_random_uuid(),
  auth_id uuid unique references auth.users(id) on delete cascade,
  phone text unique not null,
  name text not null,
  role text check (role in ('rider', 'driver')) not null,
  profile_image_url text,
  created_at timestamp default now(),
  updated_at timestamp default now()
);

-- ============ DRIVER SPECIFIC ============

create table if not exists drivers (
  id uuid primary key references profiles(id) on delete cascade,
  vehicle_type text not null, -- sedan, suv, bike
  vehicle_number text unique not null,
  vehicle_color text,
  vehicle_model text,
  is_online boolean default false,
  is_verified boolean default false,
  rating numeric(2,1) default 5.0,
  total_rides integer default 0,
  total_earnings numeric(10,2) default 0,
  created_at timestamp default now(),
  updated_at timestamp default now()
);

create table if not exists driver_documents (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references drivers(id) on delete cascade,
  document_type text, -- license, aadhar, rc
  document_url text,
  verified boolean default false,
  created_at timestamp default now()
);

create table if not exists driver_locations (
  driver_id uuid primary key references drivers(id) on delete cascade,
  latitude double precision not null,
  longitude double precision not null,
  updated_at timestamp default now()
);

-- ============ RIDES ============

create table if not exists rides (
  id uuid primary key default gen_random_uuid(),
  rider_id uuid not null references profiles(id) on delete cascade,
  driver_id uuid references drivers(id) on delete set null,
  pickup_lat double precision not null,
  pickup_lng double precision not null,
  drop_lat double precision not null,
  drop_lng double precision not null,
  pickup_address text,
  drop_address text,
  distance_km numeric(5,2),
  duration_minutes integer,
  base_fare numeric(8,2),
  surge_multiplier numeric(3,2) default 1.0,
  total_fare numeric(8,2),
  status text default 'requested' check (
    status in ('requested', 'accepted', 'arrived', 'in_progress', 'completed', 'cancelled')
  ),
  cancellation_reason text,
  cancelled_by text check (cancelled_by in ('rider', 'driver', 'system')),
  accepted_at timestamp,
  started_at timestamp,
  completed_at timestamp,
  created_at timestamp default now(),
  updated_at timestamp default now()
);

-- ============ PAYMENTS ============

create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid unique not null references rides(id) on delete cascade,
  amount numeric(8,2) not null,
  payment_method text, -- card, wallet, upi, cash
  transaction_id text unique,
  status text default 'pending' check (
    status in ('pending', 'completed', 'failed', 'refunded')
  ),
  paid_at timestamp,
  created_at timestamp default now(),
  updated_at timestamp default now()
);

-- ============ RATINGS & REVIEWS ============

create table if not exists ratings (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid unique not null references rides(id) on delete cascade,
  rater_id uuid not null references profiles(id) on delete cascade,
  ratee_id uuid not null references profiles(id) on delete cascade,
  rating integer check (rating >= 1 and rating <= 5),
  review_text text,
  created_at timestamp default now()
);

-- ============ WALLET & TRANSACTIONS ============

create table if not exists wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references profiles(id) on delete cascade,
  balance numeric(10,2) default 0,
  created_at timestamp default now(),
  updated_at timestamp default now()
);

create table if not exists wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  wallet_id uuid not null references wallets(id) on delete cascade,
  amount numeric(8,2) not null,
  transaction_type text, -- credit, debit
  description text,
  reference_id uuid, -- ride_id or payment_id
  created_at timestamp default now()
);

-- ============ SUPPORT & ISSUES ============

create table if not exists support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  ride_id uuid references rides(id) on delete set null,
  subject text not null,
  description text,
  status text default 'open' check (status in ('open', 'in_progress', 'resolved', 'closed')),
  created_at timestamp default now(),
  updated_at timestamp default now()
);

-- ============ INDEXES FOR PERFORMANCE ============

create index if not exists idx_driver_location_coords on driver_locations using gist (
  ll_to_earth(latitude, longitude)
);

create index if not exists idx_rides_rider on rides(rider_id);
create index if not exists idx_rides_driver on rides(driver_id);
create index if not exists idx_rides_status on rides(status);
create index if not exists idx_rides_created on rides(created_at);

create index if not exists idx_payments_ride on payments(ride_id);
create index if not exists idx_payments_status on payments(status);

create index if not exists idx_ratings_rater on ratings(rater_id);
create index if not exists idx_ratings_ratee on ratings(ratee_id);

create index if not exists idx_driver_verified on drivers(is_verified);
create index if not exists idx_driver_online on drivers(is_online);

create index if not exists idx_profiles_phone on profiles(phone);
create index if not exists idx_profiles_role on profiles(role);

-- ============ FUNCTIONS & TRIGGERS ============

-- Auto-update updated_at timestamp
create or replace function update_updated_at_column()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger update_profiles_updated_at before update on profiles
for each row execute function update_updated_at_column();

create trigger update_drivers_updated_at before update on drivers
for each row execute function update_updated_at_column();

create trigger update_rides_updated_at before update on rides
for each row execute function update_updated_at_column();

create trigger update_payments_updated_at before update on payments
for each row execute function update_updated_at_column();

create trigger update_wallets_updated_at before update on wallets
for each row execute function update_updated_at_column();

-- Calculate ride distance using Haversine formula
create or replace function calculate_distance(
  lat1 float, lon1 float,
  lat2 float, lon2 float
)
returns float as $$
declare
  R float := 6371; -- Earth's radius in km
  dlat float;
  dlon float;
  a float;
  c float;
begin
  dlat := radians(lat2 - lat1);
  dlon := radians(lon2 - lon1);
  a := sin(dlat/2) * sin(dlat/2) +
       cos(radians(lat1)) * cos(radians(lat2)) *
       sin(dlon/2) * sin(dlon/2);
  c := 2 * atan2(sqrt(a), sqrt(1-a));
  return R * c;
end;
$$ language plpgsql;

-- Find nearby drivers using PostGIS
create or replace function find_nearby_drivers(
  pickup_lat float,
  pickup_lng float,
  radius_km float default 5
)
returns table (
  driver_id uuid,
  latitude double precision,
  longitude double precision,
  distance_km float,
  driver_name text,
  vehicle_type text,
  rating numeric
) as $$
begin
  return query
  select
    dl.driver_id,
    dl.latitude,
    dl.longitude,
    calculate_distance(pickup_lat, pickup_lng, dl.latitude, dl.longitude)::float,
    p.name,
    d.vehicle_type,
    d.rating
  from driver_locations dl
  join drivers d on dl.driver_id = d.id
  join profiles p on d.id = p.id
  where d.is_online = true
    and d.is_verified = true
    and d.rating >= 4.0
    and calculate_distance(pickup_lat, pickup_lng, dl.latitude, dl.longitude) <= radius_km
  order by calculate_distance(pickup_lat, pickup_lng, dl.latitude, dl.longitude)
  limit 10;
end;
$$ language plpgsql;
