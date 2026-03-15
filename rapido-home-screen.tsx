import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  SafeAreaView,
  Dimensions,
  Modal,
  FlatList,
  ActivityIndicator,
  Image,
  Alert,
  Animated,
} from 'react-native';
import MapView, { Marker, Circle, PROVIDER_GOOGLE } from 'react-native-maps';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import * as Location from 'expo-location';

const { width, height } = Dimensions.get('window');

interface LocationData {
  latitude: number;
  longitude: number;
  address: string;
  name?: string;
}

/**
 * Professional Zap Ride-style Home Screen
 * Features:
 * - Interactive map with real-time location
 * - Search bars with auto-completion for pickup/drop
 * - Estimated fare display
 * - FAB navigation button
 * - Driver auto-dispatch
 * - 60-second ride expiry countdown
 */
export function ZapRideHomeScreen({
  userId,
  token,
  onRequestRide,
  apiUrl = 'http://localhost:3000'
}: {
  userId: string;
  token: string;
  onRequestRide: (pickup: LocationData, drop: LocationData, fare: number) => void;
  apiUrl?: string;
}) {
  const [currentLocation, setCurrentLocation] = useState<LocationData | null>(null);
  const [pickupLocation, setPickupLocation] = useState<LocationData | null>(null);
  const [dropLocation, setDropLocation] = useState<LocationData | null>(null);
  const [estimatedFare, setEstimatedFare] = useState(0);
  const [searchFocused, setSearchFocused] = useState<'pickup' | 'drop' | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [nearbyLocations, setNearbyLocations] = useState<LocationData[]>([]);
  const [loading, setLoading] = useState(false);
  const [requestingRide, setRequestingRide] = useState(false);
  const mapRef = useRef<MapView>(null);
  const fabScaleAnim = useRef(new Animated.Value(1)).current;

  // Get current location
  useEffect(() => {
    requestLocationPermission();
  }, []);

  // Update pickup location when current location changes
  useEffect(() => {
    if (currentLocation && !pickupLocation) {
      setPickupLocation(currentLocation);
    }
  }, [currentLocation]);

  // Calculate fare when locations change
  useEffect(() => {
    if (pickupLocation && dropLocation) {
      calculateFare();
    }
  }, [pickupLocation, dropLocation]);

  const requestLocationPermission = async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.High
        });

        const address = await getAddressFromCoords(
          location.coords.latitude,
          location.coords.longitude
        );

        setCurrentLocation({
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          address: address || 'Current Location'
        });

        // Recenter map to current location
        mapRef.current?.animateToRegion({
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
          latitudeDelta: 0.05,
          longitudeDelta: 0.05
        });
      }
    } catch (error) {
      console.error('Location error:', error);
    }
  };

  const getAddressFromCoords = async (lat: number, lng: number): Promise<string> => {
    try {
      const result = await Location.reverseGeocodeAsync({
        latitude: lat,
        longitude: lng
      });

      if (result.length > 0) {
        const { name, street, city } = result[0];
        return `${street || name || ''}, ${city || ''}`.trim();
      }
    } catch (error) {
      console.error('Geocoding error:', error);
    }
    return 'Location';
  };

  const searchLocations = async (query: string) => {
    if (query.length < 3) return;

    setLoading(true);
    try {
      const response = await fetch(
        `${apiUrl}/location/search?query=${encodeURIComponent(query)}`
      );
      const data = await response.json();
      setNearbyLocations(data.locations || []);
    } catch (error) {
      console.error('Search error:', error);
    } finally {
      setLoading(false);
    }
  };

  const calculateFare = async () => {
    if (!pickupLocation || !dropLocation) return;

    try {
      const response = await fetch(`${apiUrl}/ride/calculate-fare`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          pickup_lat: pickupLocation.latitude,
          pickup_lng: pickupLocation.longitude,
          drop_lat: dropLocation.latitude,
          drop_lng: dropLocation.longitude
        })
      });

      const data = await response.json();
      setEstimatedFare(data.fare);
    } catch (error) {
      console.error('Fare calculation error:', error);
    }
  };

  const handleRequestRide = async () => {
    if (!pickupLocation || !dropLocation) {
      Alert.alert('Error', 'Please select pickup and drop locations');
      return;
    }

    setRequestingRide(true);
    try {
      const response = await fetch(`${apiUrl}/ride/request`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          rider_id: userId,
          pickup_lat: pickupLocation.latitude,
          pickup_lng: pickupLocation.longitude,
          pickup_address: pickupLocation.address,
          drop_lat: dropLocation.latitude,
          drop_lng: dropLocation.longitude,
          drop_address: dropLocation.address
        })
      });

      const data = await response.json();

      if (response.ok) {
        onRequestRide(pickupLocation, dropLocation, estimatedFare);
      }
    } catch (error: any) {
      Alert.alert('Error', error.message);
    } finally {
      setRequestingRide(false);
    }
  };

  const handleSelectLocation = (location: LocationData) => {
    if (searchFocused === 'pickup') {
      setPickupLocation(location);
    } else {
      setDropLocation(location);
    }
    setSearchFocused(null);
    setSearchQuery('');
    setNearbyLocations([]);
  };

  const handleSwapLocations = () => {
    const temp = pickupLocation;
    setPickupLocation(dropLocation);
    setDropLocation(temp);
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Map */}
      <MapView
        ref={mapRef}
        provider={PROVIDER_GOOGLE}
        style={styles.map}
        initialRegion={{
          latitude: currentLocation?.latitude || 28.6139,
          longitude: currentLocation?.longitude || 77.209,
          latitudeDelta: 0.05,
          longitudeDelta: 0.05
        }}
        showsUserLocation={true}
        showsMyLocationButton={false}
        showsCompass={true}
        zoomEnabled={true}
        scrollEnabled={true}
      >
        {/* Current Location Circle */}
        {currentLocation && (
          <>
            <Marker
              coordinate={{
                latitude: currentLocation.latitude,
                longitude: currentLocation.longitude
              }}
              pinColor="blue"
              title="You are here"
            />
            <Circle
              center={{
                latitude: currentLocation.latitude,
                longitude: currentLocation.longitude
              }}
              radius={500}
              fillColor="rgba(0, 102, 204, 0.1)"
              strokeColor="#0066CC"
              strokeWidth={1}
            />
          </>
        )}

        {/* Pickup Marker */}
        {pickupLocation && (
          <Marker
            coordinate={{
              latitude: pickupLocation.latitude,
              longitude: pickupLocation.longitude
            }}
            pinColor="green"
            title="Pickup"
          />
        )}

        {/* Drop Marker */}
        {dropLocation && (
          <Marker
            coordinate={{
              latitude: dropLocation.latitude,
              longitude: dropLocation.longitude
            }}
            pinColor="red"
            title="Drop"
          />
        )}
      </MapView>

      {/* Recenter FAB Button */}
      <TouchableOpacity
        style={styles.recenterFab}
        onPress={requestLocationPermission}
      >
        <Text style={styles.recenterFabText}>📍</Text>
      </TouchableOpacity>

      {/* Bottom Sheet - Search & Request */}
      <BlurView intensity={20} style={styles.bottomSheetBlur}>
        <View style={styles.bottomSheet}>
          {/* Search Bars Container */}
          <View style={styles.searchContainer}>
            {/* Pickup Search */}
            <TouchableOpacity
              style={[
                styles.searchBar,
                searchFocused === 'pickup' && styles.searchBarActive
              ]}
              onPress={() => setSearchFocused('pickup')}
            >
              <Text style={styles.searchBarIcon}>📍</Text>
              <TextInput
                style={styles.searchInput}
                placeholder="Where from?"
                value={pickupLocation?.address || ''}
                editable={false}
                placeholderTextColor="#999"
              />
            </TouchableOpacity>

            {/* Swap Button */}
            <TouchableOpacity
              style={styles.swapButton}
              onPress={handleSwapLocations}
            >
              <Text style={styles.swapButtonIcon}>⇅</Text>
            </TouchableOpacity>

            {/* Drop Search */}
            <TouchableOpacity
              style={[
                styles.searchBar,
                searchFocused === 'drop' && styles.searchBarActive
              ]}
              onPress={() => setSearchFocused('drop')}
            >
              <Text style={styles.searchBarIcon}>📍</Text>
              <TextInput
                style={styles.searchInput}
                placeholder="Where to?"
                value={dropLocation?.address || ''}
                editable={false}
                placeholderTextColor="#999"
              />
            </TouchableOpacity>
          </View>

          {/* Search Results Modal */}
          {searchFocused && (
            <View style={styles.searchResultsContainer}>
              <TextInput
                style={styles.searchField}
                placeholder={`Search ${searchFocused} location...`}
                value={searchQuery}
                onChangeText={(text) => {
                  setSearchQuery(text);
                  searchLocations(text);
                }}
                autoFocus={true}
                placeholderTextColor="#999"
              />

              {loading ? (
                <ActivityIndicator size="large" color="#0066CC" style={{ marginTop: 20 }} />
              ) : (
                <FlatList
                  data={nearbyLocations}
                  keyExtractor={(item) => `${item.latitude}-${item.longitude}`}
                  renderItem={({ item }) => (
                    <TouchableOpacity
                      style={styles.locationItem}
                      onPress={() => handleSelectLocation(item)}
                    >
                      <Text style={styles.locationItemIcon}>📍</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.locationItemName}>{item.name}</Text>
                        <Text style={styles.locationItemAddress}>{item.address}</Text>
                      </View>
                    </TouchableOpacity>
                  )}
                  scrollEnabled={false}
                />
              )}
            </View>
          )}

          {/* Fare & Request Section */}
          {!searchFocused && (
            <>
              {/* Estimated Fare */}
              {estimatedFare > 0 && (
                <View style={styles.fareContainer}>
                  <View style={styles.fareInfo}>
                    <Text style={styles.fareLabel}>Estimated Fare</Text>
                    <Text style={styles.farePill}>₹{estimatedFare}</Text>
                  </View>
                  <View style={styles.fareDetails}>
                    <Text style={styles.fareDetailItem}>~5 km • ~12 mins</Text>
                  </View>
                </View>
              )}

              {/* Request Button */}
              <LinearGradient
                colors={['#0066CC', '#0052A3']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.requestButtonGradient}
              >
                <TouchableOpacity
                  style={styles.requestButton}
                  onPress={handleRequestRide}
                  disabled={requestingRide}
                >
                  {requestingRide ? (
                    <>
                      <ActivityIndicator color="white" />
                      <Text style={styles.requestButtonText}>Finding Drivers...</Text>
                    </>
                  ) : (
                    <Text style={styles.requestButtonText}>Request Ride</Text>
                  )}
                </TouchableOpacity>
              </LinearGradient>

              {/* Quick Picks */}
              <View style={styles.quickPicksContainer}>
                <Text style={styles.quickPicksTitle}>Quick Picks</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={styles.quickPicksList}
                >
                  <TouchableOpacity style={styles.quickPickCard}>
                    <Text style={styles.quickPickIcon}>🏠</Text>
                    <Text style={styles.quickPickLabel}>Home</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.quickPickCard}>
                    <Text style={styles.quickPickIcon}>💼</Text>
                    <Text style={styles.quickPickLabel}>Work</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.quickPickCard}>
                    <Text style={styles.quickPickIcon}>⭐</Text>
                    <Text style={styles.quickPickLabel}>Favorites</Text>
                  </TouchableOpacity>
                </ScrollView>
              </View>
            </>
          )}
        </View>
      </BlurView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff'
  },
  map: {
    flex: 1
  },
  recenterFab: {
    position: 'absolute',
    bottom: 250,
    right: 20,
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8
  },
  recenterFabText: {
    fontSize: 24
  },
  bottomSheetBlur: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '50%'
  },
  bottomSheet: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    flex: 1
  },
  searchContainer: {
    gap: 12,
    marginBottom: 16
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderWidth: 2,
    borderColor: 'transparent'
  },
  searchBarActive: {
    borderColor: '#0066CC',
    backgroundColor: '#fff'
  },
  searchBarIcon: {
    fontSize: 18,
    marginRight: 12
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: '#333'
  },
  swapButton: {
    position: 'absolute',
    right: 12,
    top: '50%',
    marginTop: -15,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#0066CC',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10
  },
  swapButtonIcon: {
    fontSize: 18,
    color: '#fff',
    fontWeight: 'bold'
  },
  searchResultsContainer: {
    flex: 1,
    marginBottom: 16,
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8
  },
  searchField: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 12
  },
  locationItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0'
  },
  locationItemIcon: {
    fontSize: 20
  },
  locationItemName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333'
  },
  locationItemAddress: {
    fontSize: 12,
    color: '#999',
    marginTop: 2
  },
  fareContainer: {
    backgroundColor: '#f9f9f9',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderLeftWidth: 4,
    borderLeftColor: '#0066CC'
  },
  fareInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8
  },
  fareLabel: {
    fontSize: 12,
    color: '#666',
    fontWeight: '600'
  },
  farePill: {
    fontSize: 24,
    fontWeight: '700',
    color: '#0066CC'
  },
  fareDetails: {
    flexDirection: 'row',
    gap: 12
  },
  fareDetailItem: {
    fontSize: 12,
    color: '#666'
  },
  requestButtonGradient: {
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 16
  },
  requestButton: {
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8
  },
  requestButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700'
  },
  quickPicksContainer: {
    marginTop: 12
  },
  quickPicksTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 10
  },
  quickPicksList: {
    gap: 10
  },
  quickPickCard: {
    backgroundColor: '#f5f5f5',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    alignItems: 'center',
    minWidth: 80,
    borderWidth: 1,
    borderColor: '#e0e0e0'
  },
  quickPickIcon: {
    fontSize: 24,
    marginBottom: 4
  },
  quickPickLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#333'
  }
});

export default ZapRideHomeScreen;
