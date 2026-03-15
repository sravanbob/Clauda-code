-- ============ OTP & VERIFICATION ============

create table if not exists otp_records (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  otp_code text not null,
  is_verified boolean default false,
  attempts integer default 0,
  created_at timestamp default now(),
  expires_at timestamp default (now() + interval '10 minutes'),
  constraint otp_phone_unique unique(phone, created_at)
);

create index idx_otp_phone_expires on otp_records(phone, expires_at);

-- ============ HANDSHAKE & RIDE VERIFICATION ============

create table if not exists ride_handshakes (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid unique not null references rides(id) on delete cascade,
  driver_id uuid not null references drivers(id) on delete cascade,
  rider_id uuid not null references profiles(id) on delete cascade,
  handshake_token text unique not null,
  driver_verified boolean default false,
  rider_verified boolean default false,
  verification_timestamp timestamp,
  completed_at timestamp,
  created_at timestamp default now()
);

create index idx_handshake_ride on ride_handshakes(ride_id);
create index idx_handshake_token on ride_handshakes(handshake_token);
create index idx_handshake_status on ride_handshakes(driver_verified, rider_verified);

-- ============ ROUTE & POLYLINE DATA ============

create table if not exists ride_routes (
  id uuid primary key default gen_random_uuid(),
  ride_id uuid unique not null references rides(id) on delete cascade,
  polyline_points text, -- GeoJSON encoded
  distance_km numeric(8,2),
  estimated_duration_minutes integer,
  map_provider text, -- 'google' or 'osm'
  route_created_at timestamp default now(),
  created_at timestamp default now()
);

create index idx_route_ride on ride_routes(ride_id);

-- ============ REAL-TIME LOCATION HISTORY ============

create table if not exists location_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  ride_id uuid references rides(id) on delete set null,
  latitude double precision not null,
  longitude double precision not null,
  accuracy numeric(8,2),
  speed numeric(8,2),
  bearing numeric(8,2),
  recorded_at timestamp default now()
);

create index idx_location_user_ride on location_history(user_id, ride_id);
create index idx_location_recorded on location_history(recorded_at);

-- ============ DRIVER KYC REJECTION HISTORY ============

create table if not exists driver_kyc_rejections (
  id uuid primary key default gen_random_uuid(),
  driver_id uuid not null references drivers(id) on delete cascade,
  reason text not null,
  notes text,
  rejected_by uuid references profiles(id),
  rejected_at timestamp default now(),
  can_reapply_at timestamp default (now() + interval '7 days')
);

create index idx_kyc_rejection_driver on driver_kyc_rejections(driver_id);

-- ============ ADMIN ACTIONS LOG ============

create table if not exists admin_action_logs (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid not null references profiles(id) on delete cascade,
  action text not null, -- 'DRIVER_APPROVED', 'DRIVER_REJECTED', 'TRIP_REFUNDED', etc
  entity_id text not null, -- driver_id or trip_id
  entity_type text, -- 'driver', 'trip', 'user'
  details text,
  ip_address text,
  created_at timestamp default now()
);

create index idx_admin_log_action on admin_action_logs(action);
create index idx_admin_log_created on admin_action_logs(created_at);

-- ============ ADMIN USER ACCOUNTS ============

create table if not exists admin_users (
  id uuid primary key references profiles(id) on delete cascade,
  role text check (role in ('super_admin', 'moderator', 'support')) default 'moderator',
  permissions text[], -- jsonb array of permissions
  created_at timestamp default now(),
  updated_at timestamp default now()
);

-- ============ MAP PREFERENCES ============

create table if not exists user_map_preferences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique not null references profiles(id) on delete cascade,
  preferred_map_provider text default 'google', -- 'google' or 'osm'
  theme text default 'light', -- 'light' or 'dark'
  show_traffic boolean default true,
  show_transit boolean default false,
  updated_at timestamp default now()
);

-- ============ NAVIGATION TRACKING ============

create table if not exists navigation_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  ride_id uuid not null references rides(id) on delete cascade,
  start_location jsonb, -- {lat, lng, address}
  end_location jsonb,
  route_used text, -- 'google_directions', 'osm_directions'
  total_distance_km numeric(8,2),
  total_duration_minutes integer,
  waypoints_count integer,
  started_at timestamp,
  completed_at timestamp,
  created_at timestamp default now()
);

create index idx_nav_user_ride on navigation_sessions(user_id, ride_id);

-- ============ FUNCTIONS FOR ADMIN & FEATURES ============

-- Function to verify OTP
create or replace function verify_otp(phone_input text, otp_input text)
returns table (success boolean, message text) as $$
declare
  v_otp_record record;
begin
  select * into v_otp_record from otp_records
  where phone = phone_input
    and otp_code = otp_input
    and expires_at > now()
    and attempts < 3
  order by created_at desc
  limit 1;

  if v_otp_record is null then
    return query select false, 'Invalid or expired OTP'::text;
  else
    update otp_records set is_verified = true where id = v_otp_record.id;
    return query select true, 'OTP verified successfully'::text;
  end if;
end;
$$ language plpgsql;

-- Function to generate handshake token
create or replace function generate_handshake_token(ride_uuid uuid)
returns text as $$
declare
  v_token text;
begin
  v_token := encode(gen_random_bytes(32), 'hex');
  
  insert into ride_handshakes (ride_id, driver_id, rider_id, handshake_token)
  select r.id, r.driver_id, r.rider_id, v_token
  from rides r
  where r.id = ride_uuid;
  
  return v_token;
end;
$$ language plpgsql;

-- Function to calculate route statistics
create or replace function calculate_route_stats(ride_uuid uuid)
returns table (
  distance_km numeric,
  duration_minutes integer,
  polyline_points text
) as $$
begin
  return query
  select 
    rr.distance_km,
    rr.estimated_duration_minutes,
    rr.polyline_points
  from ride_routes rr
  where rr.ride_id = ride_uuid;
end;
$$ language plpgsql;

-- ============ TRIGGERS FOR OTP & HANDSHAKE ============

-- Auto-cleanup expired OTPs
create or replace function cleanup_expired_otps()
returns void as $$
begin
  delete from otp_records where expires_at < now();
end;
$$ language plpgsql;

-- Trigger to log admin actions
create or replace function log_admin_action_on_driver_update()
returns trigger as $$
begin
  if new.is_verified != old.is_verified then
    insert into admin_action_logs (admin_id, action, entity_id, entity_type, details)
    values (
      current_user_id()::uuid,
      case when new.is_verified then 'DRIVER_APPROVED' else 'DRIVER_REJECTED' end,
      new.id::text,
      'driver',
      case when new.is_verified then 'Driver verified' else 'Driver unverified' end
    );
  end if;
  return new;
end;
$$ language plpgsql;

create trigger driver_verification_log_trigger
before update on drivers
for each row
execute function log_admin_action_on_driver_update();

-- ============ VIEWS FOR ANALYTICS ============

create or replace view driver_analytics as
select 
  d.id,
  p.name,
  p.phone,
  d.vehicle_type,
  d.is_verified,
  d.rating,
  count(r.id) as total_rides,
  count(case when r.status = 'completed' then 1 end) as completed_rides,
  sum(r.total_fare) as total_earnings,
  avg(r.distance_km) as avg_distance,
  max(r.completed_at) as last_ride_at
from drivers d
join profiles p on d.id = p.id
left join rides r on d.id = r.driver_id
group by d.id, p.id, p.name, p.phone, d.vehicle_type, d.is_verified, d.rating;

create or replace view platform_analytics as
select 
  count(distinct case when p.role = 'rider' then p.id end) as total_riders,
  count(distinct case when p.role = 'driver' then p.id end) as total_drivers,
  count(distinct case when p.role = 'driver' and d.is_online then p.id end) as active_drivers,
  count(distinct case when r.status = 'completed' then r.id end) as completed_trips,
  count(distinct case when r.status = 'cancelled' then r.id end) as cancelled_trips,
  sum(case when r.status = 'completed' then r.total_fare else 0 end) as total_revenue,
  avg(case when ra.rating is not null then ra.rating else 5 end) as avg_platform_rating
from profiles p
left join drivers d on p.id = d.id
left join rides r on true
left join ratings ra on true;

-- ============ PERMISSIONS FOR ADMIN USERS ============

-- Insert admin role permissions
insert into admin_users (id, role, permissions)
values (
  (select id from profiles where role = 'admin' limit 1),
  'super_admin',
  array['driver_approve', 'driver_reject', 'trip_refund', 'user_suspend', 'analytics_view', 'settings_edit']
)
on conflict do nothing;

-- ============ INDEXES FOR PERFORMANCE ============

create index idx_otp_record_phone_created on otp_records(phone, created_at desc);
create index idx_handshake_verification_status on ride_handshakes(driver_verified, rider_verified);
create index idx_location_coords on location_history using gist(ll_to_earth(latitude, longitude));
create index idx_admin_log_action_entity on admin_action_logs(action, entity_id);
create index idx_navigation_session_ride on navigation_sessions(ride_id);
