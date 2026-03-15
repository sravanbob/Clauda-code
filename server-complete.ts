import express from 'express';
import { Server } from 'socket.io';
import http from 'http';
import { createClient } from '@supabase/supabase-js';
import jwt from 'jsonwebtoken';
import cors from 'cors';

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.FRONTEND_URL || '*' },
  transports: ['websocket', 'polling']
});

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_KEY!
);

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key';

app.use(cors());
app.use(express.json());

// ============ MIDDLEWARE ============

interface AuthenticatedSocket extends SocketIO.Socket {
  userId?: string;
  userRole?: 'rider' | 'driver';
}

const socketAuthMiddleware = (socket: AuthenticatedSocket, next: any) => {
  const token = socket.handshake.auth.token;
  
  if (!token) {
    return next(new Error('Authentication error'));
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    socket.userId = decoded.sub;
    socket.userRole = decoded.role;
    next();
  } catch (error) {
    next(new Error('Invalid token'));
  }
};

io.use(socketAuthMiddleware);

// ============ REST ENDPOINTS ============

// Authentication
app.post('/auth/signup', async (req, res) => {
  try {
    const { phone, name, password, role } = req.body;

    // Create user in Supabase Auth
    const { data: authData, error: authError } = await supabase.auth.signUpWithPassword({
      email: `${phone}@zapride.local`,
      password
    });

    if (authError) throw authError;

    // Create profile
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .insert({
        auth_id: authData.user?.id,
        phone,
        name,
        role
      })
      .select()
      .single();

    if (profileError) throw profileError;

    // Create wallet for user
    if (role === 'rider') {
      await supabase.from('wallets').insert({
        user_id: profile.id,
        balance: 0
      });
    }

    // Generate JWT token
    const token = jwt.sign(
      { sub: profile.id, role, phone },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      success: true,
      token,
      user: profile
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

app.post('/auth/login', async (req, res) => {
  try {
    const { phone, password } = req.body;

    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email: `${phone}@zapride.local`,
      password
    });

    if (authError) throw authError;

    const { data: profile } = await supabase
      .from('profiles')
      .select()
      .eq('auth_id', authData.user?.id)
      .single();

    const token = jwt.sign(
      { sub: profile.id, role: profile.role, phone },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      success: true,
      token,
      user: profile
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// Driver endpoints
app.post('/drivers/:id/toggle-online', async (req, res) => {
  try {
    const { id } = req.params;
    const { is_online } = req.body;

    const { data, error } = await supabase
      .from('drivers')
      .update({ is_online })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;
    res.json(data);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

app.get('/drivers/:id/stats', async (req, res) => {
  try {
    const { id } = req.params;
    const { data, error } = await supabase
      .from('drivers')
      .select()
      .eq('id', id)
      .single();

    if (error) throw error;
    res.json(data);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// Ride endpoints
app.get('/rides/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { data, error } = await supabase
      .from('rides')
      .select('*, payments(*), ratings(*)')
      .eq('id', id)
      .single();

    if (error) throw error;
    res.json(data);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

app.get('/rides/user/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    const { data, error } = await supabase
      .from('rides')
      .select('*, driver:drivers(*), payment:payments(*), rating:ratings(*)')
      .eq('rider_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    res.json(data);
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// ============ SOCKET.IO EVENTS ============

io.on('connection', (socket: AuthenticatedSocket) => {
  console.log(`✅ User connected: ${socket.userId} (${socket.userRole})`);

  // ---- DRIVER EVENTS ----
  socket.on('driver:update_location', async (data) => {
    try {
      const { latitude, longitude } = data;

      await supabase
        .from('driver_locations')
        .upsert({
          driver_id: socket.userId,
          latitude,
          longitude,
          updated_at: new Date()
        });

      // Broadcast to all riders (they may need nearby drivers)
      io.emit('driver:location_updated', {
        driver_id: socket.userId,
        latitude,
        longitude
      });
    } catch (error) {
      socket.emit('error', { message: 'Failed to update location' });
    }
  });

  socket.on('driver:toggle_online', async (data) => {
    try {
      const { is_online } = data;

      const { data: driver } = await supabase
        .from('drivers')
        .update({ is_online })
        .eq('id', socket.userId)
        .select()
        .single();

      socket.emit('driver:online_status', { is_online });
      console.log(`Driver ${socket.userId} is now ${is_online ? 'online' : 'offline'}`);
    } catch (error) {
      socket.emit('error', { message: 'Failed to toggle online status' });
    }
  });

  // ---- RIDER EVENTS ----
  socket.on('rider:request_ride', async (data) => {
    try {
      const { pickup_lat, pickup_lng, drop_lat, drop_lng, pickup_address, drop_address } = data;

      // Calculate distance
      const distance = await calculateDistance(
        pickup_lat, pickup_lng,
        drop_lat, drop_lng
      );

      // Create ride record
      const { data: ride, error: rideError } = await supabase
        .from('rides')
        .insert({
          rider_id: socket.userId,
          pickup_lat,
          pickup_lng,
          drop_lat,
          drop_lng,
          pickup_address,
          drop_address,
          distance_km: distance,
          status: 'requested'
        })
        .select()
        .single();

      if (rideError) throw rideError;

      // Calculate fare
      const fare = calculateFare(distance, 1.0); // 1.0 = base surge multiplier
      
      await supabase
        .from('rides')
        .update({ base_fare: fare, total_fare: fare })
        .eq('id', ride.id);

      // Find nearby drivers
      const { data: nearbyDrivers } = await supabase.rpc(
        'find_nearby_drivers',
        {
          pickup_lat,
          pickup_lng,
          radius_km: 10
        }
      );

      if (!nearbyDrivers || nearbyDrivers.length === 0) {
        socket.emit('rider:no_drivers_available');
        await supabase
          .from('rides')
          .update({ status: 'cancelled' })
          .eq('id', ride.id);
        return;
      }

      // Notify drivers
      notifyDriversOfRideRequest(
        io,
        nearbyDrivers,
        {
          ride_id: ride.id,
          pickup_lat,
          pickup_lng,
          drop_lat,
          drop_lng,
          distance_km: distance,
          fare: fare,
          pickup_address,
          drop_address
        }
      );

      // Notify rider that request was sent
      socket.emit('rider:ride_requested', {
        ride_id: ride.id,
        status: 'requested',
        fare,
        distance_km: distance,
        drivers_notified: nearbyDrivers.length
      });

      // Set acceptance timeout (30 seconds)
      setRideAcceptanceTimeout(ride.id, socket.userId, io);

    } catch (error: any) {
      socket.emit('error', { message: error.message });
    }
  });

  socket.on('rider:cancel_ride', async (data) => {
    try {
      const { ride_id } = data;

      const { data: ride, error: fetchError } = await supabase
        .from('rides')
        .select()
        .eq('id', ride_id)
        .single();

      if (fetchError) throw fetchError;

      // Only cancel if not already accepted
      if (ride.status === 'requested') {
        await supabase
          .from('rides')
          .update({
            status: 'cancelled',
            cancelled_by: 'rider',
            cancellation_reason: data.reason || 'Rider cancelled'
          })
          .eq('id', ride_id);

        socket.emit('rider:ride_cancelled', { ride_id });

        // Notify all drivers
        io.emit('ride:cancelled', { ride_id });
      } else {
        socket.emit('error', { message: 'Cannot cancel this ride' });
      }
    } catch (error: any) {
      socket.emit('error', { message: error.message });
    }
  });

  // ---- DRIVER EVENTS (ACCEPTING RIDES) ----
  socket.on('driver:accept_ride', async (data) => {
    try {
      const { ride_id } = data;

      const { data: ride } = await supabase
        .from('rides')
        .select()
        .eq('id', ride_id)
        .single();

      if (ride.status !== 'requested') {
        socket.emit('error', { message: 'Ride is no longer available' });
        return;
      }

      // Update ride with driver
      const { data: updatedRide, error: updateError } = await supabase
        .from('rides')
        .update({
          driver_id: socket.userId,
          status: 'accepted',
          accepted_at: new Date()
        })
        .eq('id', ride_id)
        .select()
        .single();

      if (updateError) throw updateError;

      // Get driver and rider details
      const { data: driver } = await supabase
        .from('drivers')
        .select('*, profile:profiles(*)')
        .eq('id', socket.userId)
        .single();

      // Notify rider
      io.to(`rider:${ride.rider_id}`).emit('rider:ride_accepted', {
        ride_id,
        driver: driver,
        driver_name: driver.profile.name,
        vehicle_type: driver.vehicle_type,
        vehicle_number: driver.vehicle_number,
        arrival_time: '5 mins' // In production, calculate from GPS
      });

      // Notify driver
      socket.emit('driver:ride_accepted', { ride_id });

      // Notify other drivers that ride was taken
      io.emit('ride:already_accepted', { ride_id });

      console.log(`✅ Ride ${ride_id} accepted by driver ${socket.userId}`);

    } catch (error: any) {
      socket.emit('error', { message: error.message });
    }
  });

  socket.on('driver:reject_ride', async (data) => {
    try {
      const { ride_id } = data;

      // This doesn't change ride status, just logs rejection
      // The ride remains available for other drivers
      console.log(`Driver ${socket.userId} rejected ride ${ride_id}`);

      io.emit('ride:driver_rejected', {
        ride_id,
        driver_id: socket.userId
      });
    } catch (error) {
      socket.emit('error', { message: 'Failed to reject ride' });
    }
  });

  // ---- RIDE TRACKING ----
  socket.on('driver:start_ride', async (data) => {
    try {
      const { ride_id } = data;

      const { data: updatedRide } = await supabase
        .from('rides')
        .update({
          status: 'in_progress',
          started_at: new Date()
        })
        .eq('id', ride_id)
        .select()
        .single();

      // Notify rider
      const { data: ride } = await supabase
        .from('rides')
        .select('rider_id')
        .eq('id', ride_id)
        .single();

      io.to(`rider:${ride.rider_id}`).emit('rider:ride_started', {
        ride_id,
        status: 'in_progress'
      });

      socket.emit('driver:ride_started', { ride_id });

    } catch (error: any) {
      socket.emit('error', { message: error.message });
    }
  });

  socket.on('driver:complete_ride', async (data) => {
    try {
      const { ride_id } = data;

      const { data: ride } = await supabase
        .from('rides')
        .select()
        .eq('id', ride_id)
        .single();

      const { data: updatedRide } = await supabase
        .from('rides')
        .update({
          status: 'completed',
          completed_at: new Date()
        })
        .eq('id', ride_id)
        .select()
        .single();

      // Update driver stats
      await supabase
        .from('drivers')
        .update({
          total_rides: supabase.rpc('increment_total_rides', { driver_id: socket.userId }),
          total_earnings: supabase.rpc('add_to_earnings', { 
            driver_id: socket.userId, 
            amount: updatedRide.total_fare 
          })
        })
        .eq('id', socket.userId);

      // Notify rider to rate
      io.to(`rider:${ride.rider_id}`).emit('rider:ride_completed', {
        ride_id,
        total_fare: updatedRide.total_fare,
        distance_km: updatedRide.distance_km,
        status: 'completed'
      });

      socket.emit('driver:ride_completed', { ride_id });

    } catch (error: any) {
      socket.emit('error', { message: error.message });
    }
  });

  // ---- RATINGS ----
  socket.on('rider:rate_driver', async (data) => {
    try {
      const { ride_id, rating, review } = data;

      const { data: ride } = await supabase
        .from('rides')
        .select('driver_id')
        .eq('id', ride_id)
        .single();

      const { data: ratingRecord } = await supabase
        .from('ratings')
        .insert({
          ride_id,
          rater_id: socket.userId,
          ratee_id: ride.driver_id,
          rating,
          review_text: review
        })
        .select()
        .single();

      // Update driver's average rating
      const { data: ratings } = await supabase
        .from('ratings')
        .select('rating')
        .eq('ratee_id', ride.driver_id);

      const avgRating = ratings!.reduce((sum: number, r: any) => sum + r.rating, 0) / ratings!.length;

      await supabase
        .from('drivers')
        .update({ rating: avgRating })
        .eq('id', ride.driver_id);

      socket.emit('rider:rating_submitted', { ride_id });

    } catch (error: any) {
      socket.emit('error', { message: error.message });
    }
  });

  socket.on('driver:rate_rider', async (data) => {
    try {
      const { ride_id, rating, review } = data;

      const { data: ride } = await supabase
        .from('rides')
        .select('rider_id')
        .eq('id', ride_id)
        .single();

      await supabase
        .from('ratings')
        .insert({
          ride_id,
          rater_id: socket.userId,
          ratee_id: ride.rider_id,
          rating,
          review_text: review
        });

      socket.emit('driver:rating_submitted', { ride_id });

    } catch (error: any) {
      socket.emit('error', { message: error.message });
    }
  });

  socket.on('disconnect', () => {
    console.log(`❌ User disconnected: ${socket.userId}`);
  });
});

// ============ HELPER FUNCTIONS ============

function notifyDriversOfRideRequest(
  io: any,
  drivers: any[],
  rideData: any
) {
  drivers.forEach((driver) => {
    io.to(`driver:${driver.driver_id}`).emit('driver:new_ride_request', {
      ...rideData,
      driver_name: driver.driver_name
    });
  });
}

function setRideAcceptanceTimeout(
  rideId: string,
  riderId: string,
  io: any
) {
  const timeout = setTimeout(async () => {
    const { data: ride } = await supabase
      .from('rides')
      .select()
      .eq('id', rideId)
      .single();

    if (ride && ride.status === 'requested') {
      // No driver accepted, cancel ride
      await supabase
        .from('rides')
        .update({
          status: 'cancelled',
          cancelled_by: 'system',
          cancellation_reason: 'No driver accepted within timeout'
        })
        .eq('id', rideId);

      io.to(`rider:${riderId}`).emit('rider:ride_timeout');
    }
  }, 30000); // 30 seconds
}

async function calculateDistance(
  lat1: number, lng1: number,
  lat2: number, lng2: number
): Promise<number> {
  // Using Haversine formula
  const R = 6371; // Earth's radius in km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return parseFloat((R * c).toFixed(2));
}

function toRad(degrees: number): number {
  return degrees * (Math.PI / 180);
}

function calculateFare(distanceKm: number, surgeMultiplier: number): number {
  const basePrice = 50; // ₹50
  const perKmPrice = 15; // ₹15 per km
  const total = basePrice + distanceKm * perKmPrice;
  return parseFloat((total * surgeMultiplier).toFixed(2));
}

// ============ SERVER START ============

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`
  🚀 Zap Ride Backend is running on port ${PORT}
  
  ✅ Features enabled:
  - Socket.io real-time events
  - Supabase integration
  - JWT authentication
  - Ride matching & lifecycle
  - Driver tracking
  - Rating system
  `);
});

export default app;
