import React, { useEffect, useState, useRef } from 'react';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE, PROVIDER_DEFAULT } from 'react-native-maps';
import { View, Text, StyleSheet, Switch, TouchableOpacity, ActivityIndicator } from 'react-native';
import MapViewDirections from 'react-native-maps-directions';
import haversine from 'haversine-distance';

interface LocationCoords {
  latitude: number;
  longitude: number;
}

interface RouteInfo {
  distance: number;
  duration: number;
  points: LocationCoords[];
}

interface MapProps {
  riderLocation: LocationCoords;
  driverLocation: LocationCoords;
  pickupLocation: LocationCoords;
  dropLocation: LocationCoords;
  mapProvider: 'google' | 'osm'; // OSM = OpenStreetMap
  onMapProviderChange: (provider: 'google' | 'osm') => void;
  routeInfo?: RouteInfo;
  phase: 'pre-ride' | 'in-ride';
  onRouteCalculated?: (route: RouteInfo) => void;
}

const GOOGLE_MAPS_API_KEY = process.env.REACT_APP_GOOGLE_MAPS_KEY!;

/**
 * Interactive Map Component with:
 * - Real-time driver location
 * - Polyline routes
 * - Distance & ETA calculation
 * - Switchable between Google Maps and OpenStreetMap
 * - Pre-ride and in-ride phases
 */
export function InteractiveRideMap({
  riderLocation,
  driverLocation,
  pickupLocation,
  dropLocation,
  mapProvider,
  onMapProviderChange,
  routeInfo,
  phase,
  onRouteCalculated
}: MapProps) {
  const mapViewRef = useRef<any>(null);
  const [loading, setLoading] = useState(false);
  const [routeCalculated, setRouteCalculated] = useState(false);
  const [eta, setEta] = useState<string>('Calculating...');
  const [totalDistance, setTotalDistance] = useState<number>(0);

  // Calculate route on component mount and when locations change
  useEffect(() => {
    if (phase === 'pre-ride') {
      // Pre-ride: show route from driver to pickup
      calculateRoute(driverLocation, pickupLocation);
    } else {
      // In-ride: show route from pickup to drop
      calculateRoute(pickupLocation, dropLocation);
    }
  }, [phase, driverLocation, pickupLocation, dropLocation]);

  // Animate map to fit all markers
  useEffect(() => {
    if (mapViewRef.current) {
      const markers = phase === 'pre-ride'
        ? [driverLocation, pickupLocation]
        : [riderLocation, driverLocation, pickupLocation, dropLocation];

      mapViewRef.current.fitToCoordinates(markers, {
        edgePadding: { top: 100, right: 100, left: 100, bottom: 100 },
        animated: true
      });
    }
  }, [phase]);

  const calculateRoute = (from: LocationCoords, to: LocationCoords) => {
    setLoading(true);
    // This is handled by MapViewDirections component
    // which calls Google Directions API automatically
  };

  const onDirectionsReady = (result: any) => {
    setLoading(false);
    setRouteCalculated(true);

    const distance = result.distance; // in km
    const duration = result.duration; // in minutes

    setTotalDistance(distance);
    setEta(`${Math.ceil(duration)} min`);

    // Extract polyline points
    const points = result.legs[0].steps.map((step: any) => ({
      latitude: step.start_location.lat,
      longitude: step.start_location.lng
    }));

    onRouteCalculated?.({
      distance,
      duration,
      points
    });

    // Fit to coordinates
    if (mapViewRef.current) {
      mapViewRef.current.fitToCoordinates(
        [
          { latitude: result.legs[0].start_location.lat, longitude: result.legs[0].start_location.lng },
          { latitude: result.legs[0].end_location.lat, longitude: result.legs[0].end_location.lng }
        ],
        {
          edgePadding: { top: 100, right: 100, left: 100, bottom: 100 },
          animated: true
        }
      );
    }
  };

  const calculateDistanceToDriver = () => {
    const distance = haversine(riderLocation, driverLocation);
    return (distance / 1000).toFixed(1); // convert to km
  };

  return (
    <View style={styles.container}>
      {/* Map Provider Toggle */}
      <View style={styles.providerToggle}>
        <Text style={styles.toggleLabel}>
          {mapProvider === 'google' ? '🗺️ Google Maps' : '🗺️ OpenStreetMap'}
        </Text>
        <TouchableOpacity
          style={styles.toggleButton}
          onPress={() => onMapProviderChange(mapProvider === 'google' ? 'osm' : 'google')}
        >
          <Text style={styles.toggleButtonText}>Switch</Text>
        </TouchableOpacity>
      </View>

      {/* Map View */}
      <MapView
        ref={mapViewRef}
        provider={mapProvider === 'google' ? PROVIDER_GOOGLE : PROVIDER_DEFAULT}
        style={styles.map}
        initialRegion={{
          latitude: riderLocation.latitude,
          longitude: riderLocation.longitude,
          latitudeDelta: 0.05,
          longitudeDelta: 0.05
        }}
        showsUserLocation={true}
        showsMyLocationButton={true}
        showsCompass={true}
        zoomEnabled={true}
        scrollEnabled={true}
        pitchEnabled={true}
      >
        {/* Rider Marker (Pre-ride: static, In-ride: dynamic) */}
        <Marker
          coordinate={riderLocation}
          title="Your Location"
          description="Your current position"
          pinColor="blue"
          image={require('./assets/rider-marker.png')} // Use custom icon
        />

        {/* Driver Marker (Real-time location) */}
        <Marker
          coordinate={driverLocation}
          title="Driver Location"
          description={`${calculateDistanceToDriver()} km away`}
          pinColor="green"
          image={require('./assets/driver-marker.png')} // Use custom icon
        >
          {/* Custom info window */}
          <View style={styles.markerInfo}>
            <Text style={styles.markerText}>🚗 Driver</Text>
            <Text style={styles.markerSubText}>{calculateDistanceToDriver()} km</Text>
          </View>
        </Marker>

        {/* Pickup Location Marker */}
        <Marker
          coordinate={pickupLocation}
          title="Pickup Location"
          pinColor="orange"
          image={require('./assets/pickup-marker.png')}
        />

        {/* Drop Location Marker (only in ride phase) */}
        {phase === 'in-ride' && (
          <Marker
            coordinate={dropLocation}
            title="Drop Location"
            pinColor="red"
            image={require('./assets/drop-marker.png')}
          />
        )}

        {/* Route Polyline with Directions API */}
        {mapProvider === 'google' && (
          <MapViewDirections
            origin={phase === 'pre-ride' ? driverLocation : pickupLocation}
            destination={phase === 'pre-ride' ? pickupLocation : dropLocation}
            apikey={GOOGLE_MAPS_API_KEY}
            strokeWidth={4}
            strokeColor="#4285F4"
            onReady={onDirectionsReady}
            onError={(errorMessage) => {
              console.error('Directions error:', errorMessage);
              setLoading(false);
            }}
            resetOnChange={true}
            lineDashphase={0}
          />
        )}

        {/* OpenStreetMap Polyline (manual route if using OSM) */}
        {mapProvider === 'osm' && routeInfo && (
          <Polyline
            coordinates={routeInfo.points}
            strokeColor="#FF6B35"
            strokeWidth={4}
            lineDashphase={0}
            geodesic={true}
          />
        )}

        {/* Rider to Driver Polyline (pre-ride: showing driver approaching) */}
        {phase === 'pre-ride' && (
          <Polyline
            coordinates={[driverLocation, riderLocation]}
            strokeColor="#4CAF50"
            strokeWidth={2}
            lineDashphase={5}
            geodesic={true}
            tappable={true}
          />
        )}
      </MapView>

      {/* Loading Indicator */}
      {loading && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#4285F4" />
          <Text style={styles.loadingText}>Calculating route...</Text>
        </View>
      )}

      {/* Route Info Card */}
      <View style={styles.routeInfoCard}>
        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Distance:</Text>
          <Text style={styles.infoValue}>{totalDistance.toFixed(1)} km</Text>
        </View>

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>ETA:</Text>
          <Text style={styles.infoValue}>{eta}</Text>
        </View>

        {phase === 'pre-ride' && (
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Driver arriving in:</Text>
            <Text style={styles.infoValue}>{eta}</Text>
          </View>
        )}

        <View style={styles.infoRow}>
          <Text style={styles.infoLabel}>Phase:</Text>
          <Text style={styles.infoValue}>{phase === 'pre-ride' ? '🔵 Waiting' : '🟢 In Progress'}</Text>
        </View>
      </View>
    </View>
  );
}

/**
 * Real-time Live Navigation Component
 * Shows turn-by-turn directions and live driver movement
 */
export function LiveNavigation({
  currentLocation,
  destination,
  routeSteps,
  currentStepIndex,
  mapProvider
}: {
  currentLocation: LocationCoords;
  destination: LocationCoords;
  routeSteps: any[];
  currentStepIndex: number;
  mapProvider: 'google' | 'osm';
}) {
  const [nextTurn, setNextTurn] = useState<string>('');
  const [distanceToNextTurn, setDistanceToNextTurn] = useState<number>(0);

  useEffect(() => {
    if (routeSteps[currentStepIndex]) {
      const step = routeSteps[currentStepIndex];
      setNextTurn(step.html_instructions || 'Continue ahead');
      setDistanceToNextTurn(step.distance?.value || 0);
    }
  }, [currentStepIndex, routeSteps]);

  return (
    <View style={styles.navigationContainer}>
      <View style={styles.nextTurnCard}>
        <Text style={styles.nextTurnDistance}>
          {(distanceToNextTurn / 1000).toFixed(1)} km
        </Text>
        <Text style={styles.nextTurnInstruction}>{nextTurn}</Text>
        <Text style={styles.progressText}>
          Step {currentStepIndex + 1} of {routeSteps.length}
        </Text>
      </View>
    </View>
  );
}

/**
 * GPS Real-time Tracker Component
 * Continuously updates location and emits to backend
 */
export function GPSRealTimeTracker({
  onLocationUpdate,
  emitInterval = 5000 // Every 5 seconds
}: {
  onLocationUpdate: (location: LocationCoords) => void;
  emitInterval?: number;
}) {
  const [location, setLocation] = useState<LocationCoords | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [speed, setSpeed] = useState<number | null>(null);
  const [tracking, setTracking] = useState(false);
  const locationWatchRef = useRef<any>(null);
  const lastEmitTimeRef = useRef<number>(0);

  const startTracking = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      
      if (status !== 'granted') {
        console.error('Location permission denied');
        return;
      }

      setTracking(true);

      // Start watching location
      locationWatchRef.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation, // High accuracy for navigation
          timeInterval: 1000, // Update every 1 second
          distanceInterval: 5 // Update every 5 meters
        },
        (newLocation) => {
          const coords = {
            latitude: newLocation.coords.latitude,
            longitude: newLocation.coords.longitude
          };

          setLocation(coords);
          setAccuracy(newLocation.coords.accuracy);
          setSpeed(newLocation.coords.speed);

          // Throttle emissions to avoid overwhelming server
          const now = Date.now();
          if (now - lastEmitTimeRef.current >= emitInterval) {
            onLocationUpdate(coords);
            lastEmitTimeRef.current = now;
          }
        },
        (error) => {
          console.error('Location tracking error:', error);
          setTracking(false);
        }
      );
    } catch (error) {
      console.error('Failed to start tracking:', error);
      setTracking(false);
    }
  };

  const stopTracking = () => {
    if (locationWatchRef.current) {
      locationWatchRef.current.remove();
      locationWatchRef.current = null;
    }
    setTracking(false);
  };

  useEffect(() => {
    startTracking();
    return () => stopTracking();
  }, []);

  return (
    <View style={styles.trackerContainer}>
      <Text style={styles.trackerTitle}>📍 GPS Tracking</Text>
      <View style={styles.trackerInfo}>
        <Text>Status: {tracking ? '🟢 Active' : '🔴 Inactive'}</Text>
        {location && (
          <>
            <Text>Lat: {location.latitude.toFixed(4)}</Text>
            <Text>Lng: {location.longitude.toFixed(4)}</Text>
            {accuracy && <Text>Accuracy: ±{accuracy.toFixed(0)}m</Text>}
            {speed && <Text>Speed: {(speed * 3.6).toFixed(1)} km/h</Text>}
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    position: 'relative'
  },
  map: {
    flex: 1
  },
  providerToggle: {
    position: 'absolute',
    top: 50,
    right: 20,
    backgroundColor: 'white',
    padding: 10,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 5,
    zIndex: 10
  },
  toggleLabel: {
    marginRight: 10,
    fontWeight: '600',
    fontSize: 12
  },
  toggleButton: {
    backgroundColor: '#4285F4',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 4
  },
  toggleButtonText: {
    color: 'white',
    fontWeight: '600',
    fontSize: 12
  },
  markerInfo: {
    backgroundColor: 'white',
    padding: 5,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#ddd'
  },
  markerText: {
    fontWeight: '600',
    fontSize: 12
  },
  markerSubText: {
    fontSize: 10,
    color: '#666'
  },
  loadingContainer: {
    position: 'absolute',
    top: '40%',
    left: '35%',
    backgroundColor: 'rgba(255,255,255,0.9)',
    padding: 20,
    borderRadius: 8,
    alignItems: 'center',
    zIndex: 20
  },
  loadingText: {
    marginTop: 10,
    fontSize: 12,
    color: '#666'
  },
  routeInfoCard: {
    position: 'absolute',
    bottom: 20,
    left: 20,
    right: 20,
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 5
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: 5,
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: '#eee'
  },
  infoLabel: {
    fontWeight: '600',
    fontSize: 12,
    color: '#666'
  },
  infoValue: {
    fontWeight: '700',
    fontSize: 12,
    color: '#333'
  },
  navigationContainer: {
    position: 'absolute',
    top: 150,
    left: 20,
    right: 20,
    zIndex: 15
  },
  nextTurnCard: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 5
  },
  nextTurnDistance: {
    fontSize: 24,
    fontWeight: '700',
    color: '#4285F4'
  },
  nextTurnInstruction: {
    fontSize: 14,
    fontWeight: '600',
    marginTop: 5,
    color: '#333'
  },
  progressText: {
    fontSize: 11,
    color: '#999',
    marginTop: 8
  },
  trackerContainer: {
    backgroundColor: '#f5f5f5',
    padding: 10,
    borderRadius: 8,
    marginBottom: 10
  },
  trackerTitle: {
    fontWeight: '600',
    marginBottom: 5
  },
  trackerInfo: {
    fontSize: 11,
    color: '#666'
  }
});

export default InteractiveRideMap;
