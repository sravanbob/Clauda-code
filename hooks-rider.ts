import { useEffect, useState, useCallback, useRef } from 'react';
import { io, Socket } from 'socket.io-client';
import * as Location from 'expo-location';

interface LocationCoords {
  latitude: number;
  longitude: number;
}

interface RideState {
  ride_id: string;
  status: 'requested' | 'accepted' | 'arrived' | 'in_progress' | 'completed' | 'cancelled';
  driver_id?: string;
  driver_name?: string;
  vehicle_type?: string;
  vehicle_number?: string;
  base_fare?: number;
  total_fare?: number;
  distance_km?: number;
  pickup_address?: string;
  drop_address?: string;
  driver_location?: LocationCoords;
  arrival_time?: string;
}

interface DriverLocation {
  driver_id: string;
  latitude: number;
  longitude: number;
  timestamp: number;
}

// ============ RIDER HOOKS ============

/**
 * Main hook for rider ride lifecycle management
 */
export function useRideLogic(authToken: string, userId: string) {
  const socketRef = useRef<Socket | null>(null);
  const [currentRide, setCurrentRide] = useState<RideState | null>(null);
  const [rideHistory, setRideHistory] = useState<any[]>([]);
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
      console.log('✅ Socket connected');
      setSocketConnected(true);
      socketRef.current?.emit('rider:ready', { user_id: userId });
    });

    socketRef.current.on('disconnect', () => {
      console.log('❌ Socket disconnected');
      setSocketConnected(false);
    });

    socketRef.current.on('error', (error) => {
      console.error('Socket error:', error);
      setError(error.message);
    });

    // Listen for ride acceptance
    socketRef.current.on('rider:ride_accepted', (data) => {
      setCurrentRide(prev => prev ? {
        ...prev,
        status: 'accepted',
        driver_id: data.driver.id,
        driver_name: data.driver_name,
        vehicle_type: data.vehicle_type,
        vehicle_number: data.vehicle_number,
        arrival_time: data.arrival_time
      } : null);
    });

    // Listen for ride start
    socketRef.current.on('rider:ride_started', (data) => {
      setCurrentRide(prev => prev ? { ...prev, status: 'in_progress' } : null);
    });

    // Listen for ride completion
    socketRef.current.on('rider:ride_completed', (data) => {
      setCurrentRide(prev => prev ? {
        ...prev,
        status: 'completed',
        total_fare: data.total_fare
      } : null);
    });

    // Listen for ride cancellation
    socketRef.current.on('rider:ride_cancelled', () => {
      setCurrentRide(prev => prev ? { ...prev, status: 'cancelled' } : null);
    });

    // Listen for no drivers available
    socketRef.current.on('rider:no_drivers_available', () => {
      setError('No drivers available in your area');
      setCurrentRide(null);
    });

    // Listen for ride timeout
    socketRef.current.on('rider:ride_timeout', () => {
      setError('No driver accepted your ride. Please try again.');
      setCurrentRide(null);
    });

    return () => {
      socketRef.current?.disconnect();
    };
  }, [authToken, userId]);

  // Request a ride
  const requestRide = useCallback(async (
    pickupLocation: LocationCoords,
    dropLocation: LocationCoords,
    pickupAddress: string,
    dropAddress: string
  ) => {
    if (!socketConnected) {
      setError('Not connected to server');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      socketRef.current?.emit('rider:request_ride', {
        pickup_lat: pickupLocation.latitude,
        pickup_lng: pickupLocation.longitude,
        drop_lat: dropLocation.latitude,
        drop_lng: dropLocation.longitude,
        pickup_address: pickupAddress,
        drop_address: dropAddress
      }, (response: any) => {
        if (response.success) {
          setCurrentRide({
            ride_id: response.ride_id,
            status: 'requested',
            base_fare: response.fare,
            total_fare: response.fare,
            distance_km: response.distance_km,
            pickup_address: pickupAddress,
            drop_address: dropAddress
          });
        }
        setLoading(false);
      });

      // Fallback listener if callback doesn't work
      socketRef.current?.on('rider:ride_requested', (data) => {
        setCurrentRide({
          ride_id: data.ride_id,
          status: 'requested',
          base_fare: data.fare,
          total_fare: data.fare,
          distance_km: data.distance_km,
          pickup_address: pickupAddress,
          drop_address: dropAddress
        });
        setLoading(false);
      });
    } catch (err: any) {
      setError(err.message);
      setLoading(false);
    }
  }, [socketConnected]);

  // Cancel a ride
  const cancelRide = useCallback((reason?: string) => {
    if (!currentRide) return;

    socketRef.current?.emit('rider:cancel_ride', {
      ride_id: currentRide.ride_id,
      reason: reason || 'Rider cancelled'
    });
  }, [currentRide]);

  // Rate driver after ride completion
  const rateDriver = useCallback((rating: number, review?: string) => {
    if (!currentRide) return;

    socketRef.current?.emit('rider:rate_driver', {
      ride_id: currentRide.ride_id,
      rating,
      review: review || ''
    });
  }, [currentRide]);

  return {
    currentRide,
    rideHistory,
    loading,
    error,
    socketConnected,
    requestRide,
    cancelRide,
    rateDriver
  };
}

// ============ LOCATION HOOKS ============

/**
 * Hook for tracking rider's current location
 */
export function useRiderLocation() {
  const [location, setLocation] = useState<LocationCoords | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [tracking, setTracking] = useState(false);

  const requestLocationPermission = useCallback(async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      return status === 'granted';
    } catch (error: any) {
      setLocationError(error.message);
      return false;
    }
  }, []);

  const getCurrentLocation = useCallback(async () => {
    try {
      const permission = await requestLocationPermission();
      if (!permission) {
        setLocationError('Location permission denied');
        return null;
      }

      const currentLocation = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High
      });

      const coords = {
        latitude: currentLocation.coords.latitude,
        longitude: currentLocation.coords.longitude
      };

      setLocation(coords);
      return coords;
    } catch (error: any) {
      setLocationError(error.message);
      return null;
    }
  }, [requestLocationPermission]);

  const startLocationTracking = useCallback(async (
    onLocationUpdate?: (location: LocationCoords) => void
  ) => {
    try {
      const permission = await requestLocationPermission();
      if (!permission) {
        setLocationError('Location permission denied');
        return;
      }

      setTracking(true);
      const subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 5000,
          distanceInterval: 10 // Update every 10 meters
        },
        (newLocation) => {
          const coords = {
            latitude: newLocation.coords.latitude,
            longitude: newLocation.coords.longitude
          };
          setLocation(coords);
          onLocationUpdate?.(coords);
        }
      );

      return () => {
        subscription.remove();
        setTracking(false);
      };
    } catch (error: any) {
      setLocationError(error.message);
      setTracking(false);
    }
  }, [requestLocationPermission]);

  return {
    location,
    locationError,
    tracking,
    getCurrentLocation,
    startLocationTracking,
    requestLocationPermission
  };
}

/**
 * Hook for tracking driver location in real-time
 */
export function useDriverTracking(authToken: string, rideId?: string) {
  const socketRef = useRef<Socket | null>(null);
  const [driverLocation, setDriverLocation] = useState<DriverLocation | null>(null);
  const [eta, setEta] = useState<string | null>(null);
  const [tracking, setTracking] = useState(false);

  useEffect(() => {
    if (!rideId) return;

    socketRef.current = io(process.env.REACT_APP_SOCKET_URL || 'http://localhost:3000', {
      auth: { token: authToken }
    });

    socketRef.current.on('connect', () => {
      // Subscribe to driver location updates for this ride
      socketRef.current?.emit('rider:subscribe_to_ride', { ride_id: rideId });
      setTracking(true);
    });

    socketRef.current.on('driver:location_updated', (data) => {
      if (data) {
        setDriverLocation({
          driver_id: data.driver_id,
          latitude: data.latitude,
          longitude: data.longitude,
          timestamp: Date.now()
        });
      }
    });

    socketRef.current.on('driver:eta_updated', (data) => {
      setEta(data.eta);
    });

    return () => {
      socketRef.current?.disconnect();
      setTracking(false);
    };
  }, [rideId, authToken]);

  return {
    driverLocation,
    eta,
    tracking
  };
}

// ============ PAYMENT HOOKS ============

/**
 * Hook for handling ride payments
 */
export function useRidePayment(authToken: string) {
  const socketRef = useRef<Socket | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<'pending' | 'processing' | 'completed' | 'failed'>('pending');
  const [paymentError, setPaymentError] = useState<string | null>(null);

  useEffect(() => {
    socketRef.current = io(process.env.REACT_APP_SOCKET_URL || 'http://localhost:3000', {
      auth: { token: authToken }
    });

    socketRef.current.on('payment:initiated', (data) => {
      setPaymentStatus('processing');
    });

    socketRef.current.on('payment:completed', (data) => {
      setPaymentStatus('completed');
    });

    socketRef.current.on('payment:failed', (data) => {
      setPaymentStatus('failed');
      setPaymentError(data.error);
    });

    return () => {
      socketRef.current?.disconnect();
    };
  }, [authToken]);

  const processPayment = useCallback(async (
    rideId: string,
    amount: number,
    paymentMethod: 'card' | 'wallet' | 'upi' | 'cash'
  ) => {
    setPaymentStatus('processing');
    
    try {
      // Initiate payment (this would call a payment gateway in production)
      socketRef.current?.emit('rider:process_payment', {
        ride_id: rideId,
        amount,
        payment_method: paymentMethod
      });
    } catch (error: any) {
      setPaymentStatus('failed');
      setPaymentError(error.message);
    }
  }, []);

  return {
    paymentStatus,
    paymentError,
    processPayment
  };
}

// ============ RIDE HISTORY HOOK ============

/**
 * Hook for fetching and managing ride history
 */
export function useRideHistory(authToken: string, userId: string) {
  const [rides, setRides] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchRideHistory = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/rides/user/${userId}`, {
        headers: {
          'Authorization': `Bearer ${authToken}`
        }
      });

      if (!response.ok) throw new Error('Failed to fetch rides');

      const data = await response.json();
      setRides(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [authToken, userId]);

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
