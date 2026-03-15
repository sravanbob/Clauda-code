import { useEffect, useState, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import * as Location from 'expo-location';

interface LocationCoords {
  latitude: number;
  longitude: number;
}

interface RideRequest {
  ride_id: string;
  pickup_lat: number;
  pickup_lng: number;
  drop_lat: number;
  drop_lng: number;
  pickup_address: string;
  drop_address: string;
  distance_km: number;
  fare: number;
  riders_count?: number;
}

interface ActiveRide {
  ride_id: string;
  rider_id: string;
  status: 'accepted' | 'arrived' | 'in_progress' | 'completed';
  pickup_lat: number;
  pickup_lng: number;
  drop_lat: number;
  drop_lng: number;
  pickup_address: string;
  drop_address: string;
  distance_km: number;
  total_fare: number;
  rider_location?: LocationCoords;
  rider_name?: string;
  rider_phone?: string;
}

interface DriverStats {
  total_rides: number;
  total_earnings: number;
  rating: number;
  is_online: boolean;
}

// ============ DRIVER HOOKS ============

/**
 * Main hook for driver functionality
 */
export function useDriverLogic(authToken: string, driverId: string) {
  const socketRef = useRef<Socket | null>(null);
  const [incomingRideRequests, setIncomingRideRequests] = useState<RideRequest[]>([]);
  const [activeRide, setActiveRide] = useState<ActiveRide | null>(null);
  const [driverStats, setDriverStats] = useState<DriverStats>({
    total_rides: 0,
    total_earnings: 0,
    rating: 5.0,
    is_online: false
  });
  const [isOnline, setIsOnline] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  // Initialize socket connection
  useEffect(() => {
    socketRef.current = io(process.env.REACT_APP_SOCKET_URL || 'http://localhost:3000', {
      auth: { token: authToken },
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionAttempts: 10
    });

    socketRef.current.on('connect', () => {
      console.log('✅ Driver socket connected');
      setSocketConnected(true);
      socketRef.current?.emit('driver:ready', { driver_id: driverId });
      fetchDriverStats();
    });

    socketRef.current.on('disconnect', () => {
      console.log('❌ Driver socket disconnected');
      setSocketConnected(false);
    });

    // Listen for incoming ride requests
    socketRef.current.on('driver:new_ride_request', (data: RideRequest) => {
      console.log('📍 New ride request:', data.ride_id);
      setIncomingRideRequests(prev => [...prev, data]);
    });

    // Listen for ride acceptance confirmation
    socketRef.current.on('driver:ride_accepted', (data) => {
      console.log('✅ Ride accepted:', data.ride_id);
      setIncomingRideRequests(prev => prev.filter(r => r.ride_id !== data.ride_id));
      setActiveRide({
        ride_id: data.ride_id,
        rider_id: data.rider_id,
        status: 'accepted',
        pickup_lat: data.pickup_lat,
        pickup_lng: data.pickup_lng,
        drop_lat: data.drop_lat,
        drop_lng: data.drop_lng,
        pickup_address: data.pickup_address,
        drop_address: data.drop_address,
        distance_km: data.distance_km,
        total_fare: data.total_fare
      });
    });

    // Listen for ride start
    socketRef.current.on('driver:ride_started', (data) => {
      setActiveRide(prev => prev ? { ...prev, status: 'in_progress' } : null);
    });

    // Listen for ride completion
    socketRef.current.on('driver:ride_completed', (data) => {
      setActiveRide(null);
      // Refresh stats
      fetchDriverStats();
    });

    // Listen for ride cancellations
    socketRef.current.on('ride:cancelled', (data) => {
      setIncomingRideRequests(prev => 
        prev.filter(r => r.ride_id !== data.ride_id)
      );
      if (activeRide?.ride_id === data.ride_id) {
        setActiveRide(null);
      }
    });

    // Listen for already accepted rides
    socketRef.current.on('ride:already_accepted', (data) => {
      setIncomingRideRequests(prev => 
        prev.filter(r => r.ride_id !== data.ride_id)
      );
    });

    socketRef.current.on('error', (error) => {
      console.error('Socket error:', error);
      setError(error.message);
    });

    return () => {
      socketRef.current?.disconnect();
    };
  }, [authToken, driverId]);

  // Fetch driver stats
  const fetchDriverStats = useCallback(async () => {
    try {
      const response = await fetch(`/drivers/${driverId}/stats`, {
        headers: {
          'Authorization': `Bearer ${authToken}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        setDriverStats({
          total_rides: data.total_rides,
          total_earnings: data.total_earnings,
          rating: data.rating,
          is_online: data.is_online
        });
        setIsOnline(data.is_online);
      }
    } catch (err: any) {
      console.error('Failed to fetch driver stats:', err);
    }
  }, [driverId, authToken]);

  // Toggle online status
  const toggleOnlineStatus = useCallback(async (online: boolean) => {
    try {
      const response = await fetch(`/drivers/${driverId}/toggle-online`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${authToken}`
        },
        body: JSON.stringify({ is_online: online })
      });

      if (response.ok) {
        socketRef.current?.emit('driver:toggle_online', { is_online: online });
        setIsOnline(online);
        setError(null);
      }
    } catch (err: any) {
      setError(err.message);
    }
  }, [driverId, authToken]);

  // Accept a ride request
  const acceptRide = useCallback((rideRequest: RideRequest) => {
    if (!socketConnected) {
      setError('Not connected to server');
      return;
    }

    socketRef.current?.emit('driver:accept_ride', {
      ride_id: rideRequest.ride_id
    });
  }, [socketConnected]);

  // Reject a ride request
  const rejectRide = useCallback((rideId: string, reason?: string) => {
    socketRef.current?.emit('driver:reject_ride', {
      ride_id: rideId,
      reason: reason || 'Driver rejected'
    });

    setIncomingRideRequests(prev => prev.filter(r => r.ride_id !== rideId));
  }, []);

  // Start the ride
  const startRide = useCallback((rideId: string) => {
    if (!activeRide || activeRide.ride_id !== rideId) return;

    socketRef.current?.emit('driver:start_ride', { ride_id: rideId });
  }, [activeRide]);

  // Complete the ride
  const completeRide = useCallback((rideId: string) => {
    if (!activeRide || activeRide.ride_id !== rideId) return;

    socketRef.current?.emit('driver:complete_ride', { ride_id: rideId });
  }, [activeRide]);

  // Rate rider after ride completion
  const rateRider = useCallback((rideId: string, rating: number, review?: string) => {
    socketRef.current?.emit('driver:rate_rider', {
      ride_id: rideId,
      rating,
      review: review || ''
    });
  }, []);

  // Clear a ride request from the list
  const clearRideRequest = useCallback((rideId: string) => {
    setIncomingRideRequests(prev => prev.filter(r => r.ride_id !== rideId));
  }, []);

  return {
    incomingRideRequests,
    activeRide,
    driverStats,
    isOnline,
    loading,
    error,
    socketConnected,
    toggleOnlineStatus,
    acceptRide,
    rejectRide,
    startRide,
    completeRide,
    rateRider,
    clearRideRequest,
    fetchDriverStats
  };
}

// ============ DRIVER LOCATION HOOKS ============

/**
 * Hook for tracking driver's location and emitting to server
 */
export function useDriverTracking(authToken: string, driverId: string, isOnline: boolean) {
  const socketRef = useRef<Socket | null>(null);
  const [location, setLocation] = useState<LocationCoords | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [tracking, setTracking] = useState(false);
  const locationSubscriptionRef = useRef<any>(null);

  useEffect(() => {
    socketRef.current = io(process.env.REACT_APP_SOCKET_URL || 'http://localhost:3000', {
      auth: { token: authToken }
    });

    return () => {
      socketRef.current?.disconnect();
    };
  }, [authToken]);

  const startLocationTracking = useCallback(async () => {
    try {
      // Request location permission
      const { status } = await Location.requestForegroundPermissionsAsync();
      
      if (status !== 'granted') {
        setLocationError('Location permission denied');
        return;
      }

      setTracking(true);

      // Watch position and emit updates every 5 seconds or 10 meters
      locationSubscriptionRef.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 5000,
          distanceInterval: 10
        },
        (newLocation) => {
          const coords = {
            latitude: newLocation.coords.latitude,
            longitude: newLocation.coords.longitude
          };

          setLocation(coords);

          // Emit to server if online
          if (isOnline) {
            socketRef.current?.emit('driver:update_location', {
              latitude: coords.latitude,
              longitude: coords.longitude
            });
          }
        },
        (error) => {
          console.error('Location error:', error);
          setLocationError(error.message);
        }
      );

    } catch (error: any) {
      setLocationError(error.message);
      setTracking(false);
    }
  }, [isOnline]);

  const stopLocationTracking = useCallback(() => {
    if (locationSubscriptionRef.current) {
      locationSubscriptionRef.current.remove();
      locationSubscriptionRef.current = null;
    }
    setTracking(false);
  }, []);

  // Start tracking when component mounts and online status changes
  useEffect(() => {
    if (isOnline) {
      startLocationTracking();
    } else {
      stopLocationTracking();
    }

    return () => {
      stopLocationTracking();
    };
  }, [isOnline, startLocationTracking, stopLocationTracking]);

  return {
    location,
    locationError,
    tracking
  };
}

// ============ DRIVER EARNINGS HOOK ============

/**
 * Hook for tracking driver earnings and statistics
 */
export function useDriverEarnings(authToken: string, driverId: string) {
  const [earnings, setEarnings] = useState({
    today: 0,
    week: 0,
    month: 0,
    total: 0
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchEarnings = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/drivers/${driverId}/earnings`, {
        headers: {
          'Authorization': `Bearer ${authToken}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        setEarnings(data);
      } else {
        throw new Error('Failed to fetch earnings');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [driverId, authToken]);

  useEffect(() => {
    fetchEarnings();
    // Refresh earnings every minute
    const interval = setInterval(fetchEarnings, 60000);
    return () => clearInterval(interval);
  }, [fetchEarnings]);

  return {
    earnings,
    loading,
    error,
    refetch: fetchEarnings
  };
}

// ============ DRIVER DOCUMENTS HOOK ============

/**
 * Hook for managing driver documents and verification
 */
export function useDriverDocuments(authToken: string, driverId: string) {
  const [documents, setDocuments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);

  const fetchDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/drivers/${driverId}/documents`, {
        headers: {
          'Authorization': `Bearer ${authToken}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        setDocuments(data);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [driverId, authToken]);

  const uploadDocument = useCallback(async (
    docType: string,
    file: File
  ) => {
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('document_type', docType);

      const response = await fetch(`/drivers/${driverId}/documents`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${authToken}`
        },
        body: formData
      });

      if (response.ok) {
        const data = await response.json();
        setDocuments(prev => [...prev, data]);
        return data;
      } else {
        throw new Error('Failed to upload document');
      }
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  }, [driverId, authToken]);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  return {
    documents,
    loading,
    error,
    uploadProgress,
    fetchDocuments,
    uploadDocument
  };
}

// ============ DRIVER RIDE HISTORY HOOK ============

/**
 * Hook for fetching driver's completed rides
 */
export function useDriverRideHistory(authToken: string, driverId: string) {
  const [rides, setRides] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchRideHistory = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/drivers/${driverId}/rides`, {
        headers: {
          'Authorization': `Bearer ${authToken}`
        }
      });

      if (response.ok) {
        const data = await response.json();
        setRides(data);
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [driverId, authToken]);

  useEffect(() => {
    fetchRideHistory();
  }, [fetchRideHistory]);

  return {
    rides,
    loading,
    error,
    refetch: fetchRideHistory
  };
}
