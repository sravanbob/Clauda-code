import { Server as SocketIOServer } from 'socket.io';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_KEY!
);

/**
 * Driver Auto-Dispatch System
 * - Finds nearest available drivers
 * - Sends ride requests to them
 * - 60-second expiry with auto-rejection
 * - Fallback to next driver if rejected
 */

interface RideRequest {
  rideId: string;
  riderId: string;
  pickupLat: number;
  pickupLng: number;
  dropLat: number;
  dropLng: number;
  estimatedFare: number;
  createdAt: Date;
  expiresAt: Date;
  status: 'active' | 'accepted' | 'rejected' | 'expired';
  assignedDriverId?: string;
  rejectedDriverIds: string[];
}

// Store ride requests in memory (use Redis in production)
const activeRideRequests = new Map<string, RideRequest>();

/**
 * Initialize auto-dispatch system with Socket.io
 */
export function initializeAutoDispatch(io: SocketIOServer) {
  // Handle ride request
  io.on('connection', (socket) => {
    socket.on('ride:auto_dispatch', async (data) => {
      await handleAutoDispatch(io, data);
    });
  });

  // Check and expire ride requests every 10 seconds
  setInterval(() => {
    expireOldRequests(io);
  }, 10000);
}

/**
 * Main Auto-Dispatch Logic
 */
async function handleAutoDispatch(
  io: SocketIOServer,
  data: {
    rideId: string;
    riderId: string;
    pickupLat: number;
    pickupLng: number;
    dropLat: number;
    dropLng: number;
    estimatedFare: number;
  }
) {
  const {
    rideId,
    riderId,
    pickupLat,
    pickupLng,
    dropLat,
    dropLng,
    estimatedFare
  } = data;

  // Create ride request with 60-second expiry
  const rideRequest: RideRequest = {
    rideId,
    riderId,
    pickupLat,
    pickupLng,
    dropLat,
    dropLng,
    estimatedFare,
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 60 * 1000), // 60 seconds
    status: 'active',
    rejectedDriverIds: []
  };

  activeRideRequests.set(rideId, rideRequest);

  // Find and dispatch to nearby drivers
  await dispatchToNearbyDrivers(io, rideRequest);
}

/**
 * Find nearby drivers and send ride requests
 */
async function dispatchToNearbyDrivers(io: SocketIOServer, rideRequest: RideRequest) {
  try {
    // Find nearby drivers (within 10km radius)
    const { data: nearbyDrivers, error } = await supabase.rpc(
      'find_nearby_drivers',
      {
        pickup_lat: rideRequest.pickupLat,
        pickup_lng: rideRequest.pickupLng,
        radius_km: 10
      }
    );

    if (error) throw error;

    if (!nearbyDrivers || nearbyDrivers.length === 0) {
      // No drivers available - expire request
      io.to(`rider:${rideRequest.riderId}`).emit('ride:no_drivers_available');
      rideRequest.status = 'expired';
      return;
    }

    // Filter out already rejected drivers
    const availableDrivers = nearbyDrivers.filter(
      (driver: any) => !rideRequest.rejectedDriverIds.includes(driver.driver_id)
    );

    // Send request to first available driver
    if (availableDrivers.length > 0) {
      const topDriver = availableDrivers[0];
      rideRequest.assignedDriverId = topDriver.driver_id;

      // Send ride request to driver
      io.to(`driver:${topDriver.driver_id}`).emit('driver:ride_request', {
        ride_id: rideRequest.rideId,
        rider_id: rideRequest.riderId,
        pickup_lat: rideRequest.pickupLat,
        pickup_lng: rideRequest.pickupLng,
        drop_lat: rideRequest.dropLat,
        drop_lng: rideRequest.dropLng,
        distance_km: topDriver.distance_km,
        estimated_fare: rideRequest.estimatedFare,
        expires_in_seconds: 60
      });

      console.log(`✅ Ride ${rideRequest.rideId} dispatched to driver ${topDriver.driver_id}`);

      // Set timeout for driver response (30 seconds)
      setTimeout(() => {
        const currentRequest = activeRideRequests.get(rideRequest.rideId);
        
        if (
          currentRequest &&
          currentRequest.status === 'active' &&
          currentRequest.assignedDriverId === topDriver.driver_id
        ) {
          // Driver didn't accept - try next driver
          handleDriverNoResponse(io, rideRequest, topDriver.driver_id, availableDrivers);
        }
      }, 30000);
    } else {
      io.to(`rider:${rideRequest.riderId}`).emit('ride:no_drivers_available');
      rideRequest.status = 'expired';
    }
  } catch (error) {
    console.error('Auto-dispatch error:', error);
    io.to(`rider:${rideRequest.riderId}`).emit('ride:dispatch_error');
  }
}

/**
 * Handle driver no response - try next driver
 */
async function handleDriverNoResponse(
  io: SocketIOServer,
  rideRequest: RideRequest,
  rejectedDriverId: string,
  allAvailableDrivers: any[]
) {
  // Add to rejected list
  rideRequest.rejectedDriverIds.push(rejectedDriverId);

  // Find next available driver
  const nextDriver = allAvailableDrivers.find(
    (d: any) => !rideRequest.rejectedDriverIds.includes(d.driver_id)
  );

  if (nextDriver) {
    // Dispatch to next driver
    rideRequest.assignedDriverId = nextDriver.driver_id;

    io.to(`driver:${nextDriver.driver_id}`).emit('driver:ride_request', {
      ride_id: rideRequest.rideId,
      rider_id: rideRequest.riderId,
      pickup_lat: rideRequest.pickupLat,
      pickup_lng: rideRequest.pickupLng,
      drop_lat: rideRequest.dropLat,
      drop_lng: rideRequest.dropLng,
      distance_km: nextDriver.distance_km,
      estimated_fare: rideRequest.estimatedFare,
      expires_in_seconds: 30 // Remaining time
    });

    console.log(`🔄 Ride ${rideRequest.rideId} offered to driver ${nextDriver.driver_id}`);

    // Set timeout for this driver too
    setTimeout(() => {
      const currentRequest = activeRideRequests.get(rideRequest.rideId);
      if (
        currentRequest &&
        currentRequest.status === 'active' &&
        currentRequest.assignedDriverId === nextDriver.driver_id
      ) {
        handleDriverNoResponse(io, rideRequest, nextDriver.driver_id, allAvailableDrivers);
      }
    }, 30000);
  } else {
    // No more drivers available
    rideRequest.status = 'expired';
    io.to(`rider:${rideRequest.riderId}`).emit('ride:no_drivers_available');
    console.log(`❌ Ride ${rideRequest.rideId} expired - no drivers accepted`);
  }
}

/**
 * Check and expire old ride requests
 */
function expireOldRequests(io: SocketIOServer) {
  const now = new Date();

  activeRideRequests.forEach((request, rideId) => {
    if (request.status === 'active' && now > request.expiresAt) {
      request.status = 'expired';

      // Notify rider
      io.to(`rider:${request.riderId}`).emit('ride:expired', {
        ride_id: rideId,
        reason: 'No driver accepted your request'
      });

      console.log(`⏰ Ride ${rideId} expired`);
    }
  });
}

/**
 * Handle driver acceptance
 */
export async function handleDriverAcceptance(
  io: SocketIOServer,
  rideId: string,
  driverId: string
) {
  const rideRequest = activeRideRequests.get(rideId);

  if (!rideRequest) {
    console.error(`Ride ${rideId} not found`);
    return;
  }

  if (rideRequest.status !== 'active') {
    io.to(`driver:${driverId}`).emit('driver:ride_already_taken');
    return;
  }

  rideRequest.status = 'accepted';

  // Update database
  await supabase
    .from('rides')
    .update({
      driver_id: driverId,
      status: 'accepted'
    })
    .eq('id', rideId);

  // Notify rider
  io.to(`rider:${rideRequest.riderId}`).emit('ride:driver_accepted', {
    ride_id: rideId,
    driver_id: driverId
  });

  // Notify other drivers this ride is taken
  io.emit('ride:already_taken', { ride_id: rideId });

  console.log(`✅ Driver ${driverId} accepted ride ${rideId}`);
}

/**
 * Handle driver rejection
 */
export function handleDriverRejection(
  io: SocketIOServer,
  rideId: string,
  driverId: string,
  reason?: string
) {
  const rideRequest = activeRideRequests.get(rideId);

  if (!rideRequest || rideRequest.status !== 'active') {
    return;
  }

  // Add to rejected list
  rideRequest.rejectedDriverIds.push(driverId);

  console.log(`🚫 Driver ${driverId} rejected ride ${rideId}`);
}

/**
 * Get ride request status
 */
export function getRideRequestStatus(rideId: string): RideRequest | undefined {
  return activeRideRequests.get(rideId);
}

/**
 * Cancel ride request
 */
export function cancelRideRequest(rideId: string) {
  const rideRequest = activeRideRequests.get(rideId);

  if (rideRequest) {
    rideRequest.status = 'rejected';
    activeRideRequests.delete(rideId);
    console.log(`❌ Ride ${rideId} cancelled`);
  }
}

/**
 * Statistics
 */
export function getDispatchStats() {
  const stats = {
    active: Array.from(activeRideRequests.values()).filter(r => r.status === 'active').length,
    accepted: Array.from(activeRideRequests.values()).filter(r => r.status === 'accepted').length,
    expired: Array.from(activeRideRequests.values()).filter(r => r.status === 'expired').length,
    total: activeRideRequests.size
  };

  return stats;
}

export default {
  initializeAutoDispatch,
  handleAutoDispatch,
  handleDriverAcceptance,
  handleDriverRejection,
  cancelRideRequest,
  getRideRequestStatus,
  getDispatchStats
};
