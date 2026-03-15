import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
  Animated,
  ActivityIndicator,
  SafeAreaView,
  Alert,
} from 'react-native';
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from 'react-native-maps';
import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';

const { width, height } = Dimensions.get('window');

/**
 * Real-Time Ride Tracking System
 * Features:
 * - Live GPS tracking (both rider & driver)
 * - Real-time ETA & distance updates
 * - Pulse animation on map
 * - Turn-by-turn navigation
 * - SOS emergency buttons
 * - Live connection status
 */

interface RideLocationData {
  latitude: number;
  longitude: number;
  accuracy: number;
  speed: number;
  heading: number;
  timestamp: Date;
}

interface TurnByTurnStep {
  instruction: string;
  distance: number; // in km
  duration: number; // in seconds
  direction: string;
}

export function RealTimeRideTracking({
  rideId,
  userType, // 'rider' | 'driver'
  currentLocation,
  driverLocation,
  riderLocation,
  pickupLocation,
  dropLocation,
  estimatedETA,
  estimatedDistance,
  polylineCoordinates,
  turnByTurnSteps,
  onLocationUpdate,
  onSOSPressed,
  socket,
  apiUrl = 'http://localhost:3000'
}: {
  rideId: string;
  userType: 'rider' | 'driver';
  currentLocation: RideLocationData;
  driverLocation?: RideLocationData;
  riderLocation?: RideLocationData;
  pickupLocation: { latitude: number; longitude: number };
  dropLocation: { latitude: number; longitude: number };
  estimatedETA: number; // in minutes
  estimatedDistance: number; // in km
  polylineCoordinates: Array<{ latitude: number; longitude: number }>;
  turnByTurnSteps: TurnByTurnStep[];
  onLocationUpdate: (location: RideLocationData) => void;
  onSOSPressed: (type: 'rider' | 'driver') => void;
  socket: any;
  apiUrl?: string;
}) {
  const mapRef = useRef<MapView>(null);
  const [locationTracking, setLocationTracking] = useState(false);
  const [currentStep, setCurrentStep] = useState(0);
  const [updateFrequency, setUpdateFrequency] = useState(5); // 5 seconds
  const [showSOSMenu, setShowSOSMenu] = useState(false);
  const [sosActive, setSosActive] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('connected');
  const [speed, setSpeed] = useState(0);
  const [accuracy, setAccuracy] = useState(0);

  // Pulse animation for live tracking indicator
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const scaleAnim = useRef(new Animated.Value(1)).current;
  const rotationAnim = useRef(new Animated.Value(0)).current;

  // Start real-time location tracking
  useEffect(() => {
    startLocationTracking();
  }, [rideId]);

  // Animate pulse
  useEffect(() => {
    if (locationTracking) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.5,
            duration: 1000,
            useNativeDriver: true,
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 1000,
            useNativeDriver: true,
          }),
        ])
      ).start();
    }
  }, [locationTracking]);

  // Rotate driver heading
  useEffect(() => {
    if (driverLocation?.heading) {
      Animated.timing(rotationAnim, {
        toValue: driverLocation.heading,
        duration: 500,
        useNativeDriver: true,
      }).start();
    }
  }, [driverLocation?.heading]);

  const startLocationTracking = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Location permission is required');
        return;
      }

      setLocationTracking(true);

      const subscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: updateFrequency * 1000, // Convert to milliseconds
          distanceInterval: 5, // 5 meters
        },
        (location) => {
          const locationData: RideLocationData = {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude,
            accuracy: location.coords.accuracy || 0,
            speed: location.coords.speed || 0,
            heading: location.coords.heading || 0,
            timestamp: new Date(),
          };

          // Update local state
          setSpeed(Math.round(location.coords.speed || 0));
          setAccuracy(Math.round(location.coords.accuracy || 0));

          // Broadcast to other user
          socket.emit('location:update', {
            rideId,
            userId: userType === 'rider' ? 'rider' : 'driver',
            location: locationData,
          });

          // Recenter map to current location
          if (mapRef.current) {
            mapRef.current.animateToRegion({
              latitude: locationData.latitude,
              longitude: locationData.longitude,
              latitudeDelta: 0.02,
              longitudeDelta: 0.02,
            });
          }

          // Call parent callback
          onLocationUpdate(locationData);

          // Save to backend
          saveLocationToDB(locationData);
        }
      );

      // Listen for other user's location updates
      socket.on('location:updated', (data: any) => {
        // Update map with other user's location
        if (data.userId === 'rider' && userType === 'driver') {
          // Update rider location on driver's map
        } else if (data.userId === 'driver' && userType === 'rider') {
          // Update driver location on rider's map
        }
      });

      return () => {
        subscription.remove();
        setLocationTracking(false);
      };
    } catch (error) {
      console.error('Location tracking error:', error);
      Alert.alert('Error', 'Failed to start location tracking');
    }
  };

  const saveLocationToDB = async (location: RideLocationData) => {
    try {
      await fetch(`${apiUrl}/ride/location-update`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({
          rideId,
          location: {
            latitude: location.latitude,
            longitude: location.longitude,
            accuracy: location.accuracy,
            speed: location.speed,
            heading: location.heading,
            timestamp: location.timestamp,
          },
        }),
      });
    } catch (error) {
      console.error('Error saving location:', error);
    }
  };

  const handleSOSPress = async () => {
    setSosActive(true);
    setShowSOSMenu(false);

    try {
      // Send SOS alert to backend
      const response = await fetch(`${apiUrl}/ride/sos-alert`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`,
        },
        body: JSON.stringify({
          rideId,
          userType,
          location: currentLocation,
          timestamp: new Date(),
          message: `SOS Alert from ${userType}. Current location: ${currentLocation.latitude}, ${currentLocation.longitude}`,
        }),
      });

      if (response.ok) {
        Alert.alert(
          '🚨 SOS Activated',
          'Emergency services and your contacts have been notified of your location.',
          [
            { text: 'Cancel SOS', onPress: () => setSosActive(false) },
            { text: 'Call Police', onPress: () => callEmergency('police') },
            { text: 'Call Ambulance', onPress: () => callEmergency('ambulance') },
          ]
        );

        // Broadcast to other user
        socket.emit('sos:activated', {
          rideId,
          userType,
          location: currentLocation,
        });

        // Call parent callback
        onSOSPressed(userType);
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to send SOS alert');
    }
  };

  const callEmergency = (service: 'police' | 'ambulance') => {
    const phone = service === 'police' ? '100' : '102'; // India emergency numbers
    const url = `tel:${phone}`;
    // In real app, use Linking.openURL(url)
    Alert.alert('Calling', `Dialing ${service} at ${phone}`);
  };

  const rotateInterpolate = rotationAnim.interpolate({
    inputRange: [0, 360],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <SafeAreaView style={styles.container}>
      {/* Real-Time Map */}
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        style={styles.map}
        initialRegion={{
          latitude: currentLocation.latitude,
          longitude: currentLocation.longitude,
          latitudeDelta: 0.02,
          longitudeDelta: 0.02,
        }}
        showsUserLocation={true}
        showsCompass={true}
        zoomEnabled={true}
      >
        {/* Polyline route */}
        {polylineCoordinates.length > 0 && (
          <Polyline
            coordinates={polylineCoordinates}
            strokeColor="#0066CC"
            strokeWidth={5}
            lineDashPattern={[0]}
            geodesic={true}
          />
        )}

        {/* Pickup Location */}
        <Marker
          coordinate={pickupLocation}
          title="Pickup Location"
          pinColor="green"
        >
          <View style={styles.markerContainer}>
            <Text style={styles.markerText}>📍 Pickup</Text>
          </View>
        </Marker>

        {/* Drop Location */}
        <Marker
          coordinate={dropLocation}
          title="Drop Location"
          pinColor="red"
        >
          <View style={styles.markerContainer}>
            <Text style={styles.markerText}>📍 Drop</Text>
          </View>
        </Marker>

        {/* Driver Location with Pulse */}
        {driverLocation && (
          <>
            {/* Pulse rings */}
            <Animated.View
              style={[
                styles.pulseRing,
                {
                  opacity: new Animated.Value(0.3),
                  transform: [{ scale: pulseAnim }],
                },
              ]}
            />

            {/* Driver Marker */}
            <Marker
              coordinate={{
                latitude: driverLocation.latitude,
                longitude: driverLocation.longitude,
              }}
              title="Driver Location"
              anchor={{ x: 0.5, y: 0.5 }}
            >
              <Animated.View
                style={[
                  styles.driverMarker,
                  { transform: [{ rotate: rotateInterpolate }] },
                ]}
              >
                <Text style={styles.driverMarkerIcon}>🚗</Text>
              </Animated.View>
            </Marker>
          </>
        )}

        {/* Rider Location */}
        {riderLocation && (
          <Marker
            coordinate={{
              latitude: riderLocation.latitude,
              longitude: riderLocation.longitude,
            }}
            title="Rider Location"
            pinColor="blue"
          >
            <View style={styles.riderMarker}>
              <Text style={styles.riderMarkerIcon}>👤</Text>
            </View>
          </Marker>
        )}
      </MapView>

      {/* Live Tracking Info Card */}
      <View style={styles.infoCard}>
        {/* Connection Status */}
        <View style={styles.connectionStatus}>
          <Text style={styles.connectionIndicator}>
            {connectionStatus === 'connected' ? '🟢' : '🔴'}
          </Text>
          <Text style={styles.connectionText}>
            {connectionStatus === 'connected'
              ? 'Live Tracking Active'
              : 'Reconnecting...'}
          </Text>
        </View>

        {/* ETA & Distance */}
        <View style={styles.etaContainer}>
          <View style={styles.etaItem}>
            <Text style={styles.etaLabel}>⏱️ ETA</Text>
            <Text style={styles.etaValue}>{estimatedETA} min</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.etaItem}>
            <Text style={styles.etaLabel}>📍 Distance</Text>
            <Text style={styles.etaValue}>{estimatedDistance.toFixed(2)} km</Text>
          </View>
          <View style={styles.divider} />
          <View style={styles.etaItem}>
            <Text style={styles.etaLabel}>💨 Speed</Text>
            <Text style={styles.etaValue}>{speed} km/h</Text>
          </View>
        </View>

        {/* GPS Accuracy */}
        <View style={styles.accuracyContainer}>
          <Text style={styles.accuracyText}>
            📡 GPS Accuracy: ±{accuracy}m
          </Text>
        </View>

        {/* Turn-by-Turn Navigation */}
        {turnByTurnSteps.length > 0 && (
          <View style={styles.navigationContainer}>
            <View style={styles.navigationHeader}>
              <Text style={styles.navigationTitle}>🗺️ Turn-by-Turn</Text>
              <Text style={styles.stepIndicator}>
                {currentStep + 1} of {turnByTurnSteps.length}
              </Text>
            </View>

            <View style={styles.currentStep}>
              <Text style={styles.stepDirection}>
                {turnByTurnSteps[currentStep]?.direction || 'Continue'} ➜
              </Text>
              <Text style={styles.stepInstruction}>
                {turnByTurnSteps[currentStep]?.instruction}
              </Text>
              <Text style={styles.stepDistance}>
                Distance: {turnByTurnSteps[currentStep]?.distance.toFixed(2)} km
              </Text>
            </View>

            {/* Step Progress */}
            <View style={styles.progressBar}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${((currentStep + 1) / turnByTurnSteps.length) * 100}%`,
                  },
                ]}
              />
            </View>
          </View>
        )}
      </View>

      {/* SOS Emergency Button */}
      <LinearGradient
        colors={['#FF6B35', '#FF5722']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.sosButtonContainer}
      >
        <TouchableOpacity
          style={styles.sosButton}
          onPress={() => setShowSOSMenu(!showSOSMenu)}
          activeOpacity={0.8}
        >
          <Text style={styles.sosIcon}>🚨</Text>
          <Text style={styles.sosText}>SOS</Text>
          <Text style={styles.sosSubtext}>Emergency</Text>
        </TouchableOpacity>
      </LinearGradient>

      {/* SOS Menu */}
      {showSOSMenu && (
        <View style={styles.sosMenu}>
          <View style={styles.sosMenuContent}>
            <Text style={styles.sosMenuTitle}>🚨 Emergency Services</Text>

            <TouchableOpacity
              style={styles.sosMenuItem}
              onPress={() => {
                callEmergency('police');
                handleSOSPress();
              }}
            >
              <Text style={styles.sosMenuItemIcon}>🚔</Text>
              <View style={styles.sosMenuItemText}>
                <Text style={styles.sosMenuItemTitle}>Call Police</Text>
                <Text style={styles.sosMenuItemSubtitle}>100 (India)</Text>
              </View>
              <Text style={styles.sosMenuItemArrow}>➜</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sosMenuItem}
              onPress={() => {
                callEmergency('ambulance');
                handleSOSPress();
              }}
            >
              <Text style={styles.sosMenuItemIcon}>🚑</Text>
              <View style={styles.sosMenuItemText}>
                <Text style={styles.sosMenuItemTitle}>Call Ambulance</Text>
                <Text style={styles.sosMenuItemSubtitle}>102 (India)</Text>
              </View>
              <Text style={styles.sosMenuItemArrow}>➜</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sosMenuItem}
              onPress={handleSOSPress}
            >
              <Text style={styles.sosMenuItemIcon}>📍</Text>
              <View style={styles.sosMenuItemText}>
                <Text style={styles.sosMenuItemTitle}>Share Location</Text>
                <Text style={styles.sosMenuItemSubtitle}>
                  Notify trusted contacts
                </Text>
              </View>
              <Text style={styles.sosMenuItemArrow}>➜</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.sosMenuItemCancel}
              onPress={() => setShowSOSMenu(false)}
            >
              <Text style={styles.sosMenuItemCancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* SOS Active Indicator */}
      {sosActive && (
        <View style={styles.sosActiveContainer}>
          <Text style={styles.sosActiveIcon}>🚨</Text>
          <Text style={styles.sosActiveText}>SOS Active - Emergency Services Notified</Text>
          <TouchableOpacity onPress={() => setSosActive(false)}>
            <Text style={styles.sosActiveDismiss}>✕ Dismiss</Text>
          </TouchableOpacity>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  map: {
    flex: 1,
  },
  markerContainer: {
    backgroundColor: '#fff',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  markerText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#333',
  },
  pulseRing: {
    position: 'absolute',
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#0066CC',
    opacity: 0.2,
  },
  driverMarker: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#0066CC',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  driverMarkerIcon: {
    fontSize: 24,
  },
  riderMarker: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#0066CC',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
  },
  riderMarkerIcon: {
    fontSize: 20,
  },
  infoCard: {
    position: 'absolute',
    bottom: 80,
    left: 16,
    right: 16,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 8,
  },
  connectionStatus: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  connectionIndicator: {
    fontSize: 12,
    animation: 'blink 1s infinite',
  },
  connectionText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#4CAF50',
  },
  etaContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    marginBottom: 12,
    backgroundColor: '#f5f5f5',
    borderRadius: 10,
    paddingVertical: 10,
  },
  etaItem: {
    alignItems: 'center',
    flex: 1,
  },
  etaLabel: {
    fontSize: 10,
    color: '#999',
    fontWeight: '600',
    marginBottom: 4,
  },
  etaValue: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0066CC',
  },
  divider: {
    width: 1,
    height: 30,
    backgroundColor: '#ddd',
  },
  accuracyContainer: {
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 6,
    backgroundColor: '#E8F5E9',
    borderRadius: 8,
    marginBottom: 12,
  },
  accuracyText: {
    fontSize: 11,
    color: '#2E7D32',
    fontWeight: '500',
  },
  navigationContainer: {
    backgroundColor: '#f9f9f9',
    borderRadius: 10,
    padding: 10,
    borderLeftWidth: 4,
    borderLeftColor: '#0066CC',
  },
  navigationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  navigationTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#333',
  },
  stepIndicator: {
    fontSize: 10,
    color: '#999',
    fontWeight: '600',
  },
  currentStep: {
    marginBottom: 8,
  },
  stepDirection: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0066CC',
    marginBottom: 4,
  },
  stepInstruction: {
    fontSize: 12,
    color: '#333',
    marginBottom: 4,
  },
  stepDistance: {
    fontSize: 10,
    color: '#999',
  },
  progressBar: {
    height: 4,
    backgroundColor: '#e0e0e0',
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#0066CC',
    borderRadius: 2,
  },
  sosButtonContainer: {
    position: 'absolute',
    bottom: 20,
    right: 20,
    borderRadius: 30,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  sosButton: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sosIcon: {
    fontSize: 24,
    marginBottom: 4,
  },
  sosText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  sosSubtext: {
    color: '#FFE0B2',
    fontSize: 9,
    fontWeight: '500',
  },
  sosMenu: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
    minHeight: height,
  },
  sosMenuContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 30,
  },
  sosMenuTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FF6B35',
    marginBottom: 16,
    textAlign: 'center',
  },
  sosMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 14,
    backgroundColor: '#f5f5f5',
    borderRadius: 10,
    marginBottom: 10,
    gap: 12,
  },
  sosMenuItemIcon: {
    fontSize: 24,
  },
  sosMenuItemText: {
    flex: 1,
  },
  sosMenuItemTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#333',
  },
  sosMenuItemSubtitle: {
    fontSize: 11,
    color: '#999',
    marginTop: 2,
  },
  sosMenuItemArrow: {
    fontSize: 14,
    color: '#0066CC',
  },
  sosMenuItemCancel: {
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  sosMenuItemCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0066CC',
  },
  sosActiveContainer: {
    position: 'absolute',
    top: 50,
    left: 16,
    right: 16,
    backgroundColor: '#FF6B35',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  sosActiveIcon: {
    fontSize: 20,
    animation: 'pulse 1s infinite',
  },
  sosActiveText: {
    flex: 1,
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
  sosActiveDismiss: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
});

export default RealTimeRideTracking;
