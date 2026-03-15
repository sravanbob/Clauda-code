import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  FlatList,
  Dimensions,
  ActivityIndicator,
  Animated,
  Image,
  Alert,
  SafeAreaView,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import LottieView from 'lottie-react-native';
import { BlurView } from 'expo-blur';

const { width, height } = Dimensions.get('window');

interface Driver {
  id: string;
  name: string;
  phone: string;
  vehicle: string;
  rating: number;
  photo?: string;
  distance?: number;
  eta?: string;
}

/**
 * Ride Request Modal - Zap Ride Style
 * Features:
 * - 60-second countdown timer with expiry
 * - Auto-dispatch to closest drivers
 * - Driver cards showing distance & ETA
 * - Animated search state
 * - Cancel ride with reason
 */
export function RideRequestModal({
  visible,
  pickupAddress,
  dropAddress,
  estimatedFare,
  onRideAccepted,
  onRideCancelled,
  apiUrl = 'http://localhost:3000'
}: {
  visible: boolean;
  pickupAddress: string;
  dropAddress: string;
  estimatedFare: number;
  onRideAccepted: (driver: Driver) => void;
  onRideCancelled: () => void;
  apiUrl?: string;
}) {
  const [timeLeft, setTimeLeft] = useState(60);
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [selectedDriver, setSelectedDriver] = useState<Driver | null>(null);
  const [state, setState] = useState<'searching' | 'found' | 'expired' | 'cancelled'>('searching');
  const [loading, setLoading] = useState(false);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const rotateAnim = useRef(new Animated.Value(0)).current;

  // 60-second countdown timer
  useEffect(() => {
    if (!visible || state !== 'searching') return;

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          setState('expired');
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [visible, state]);

  // Animate pulse effect for searching state
  useEffect(() => {
    if (state === 'searching') {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, {
            toValue: 1.2,
            duration: 600,
            useNativeDriver: true
          }),
          Animated.timing(pulseAnim, {
            toValue: 1,
            duration: 600,
            useNativeDriver: true
          })
        ])
      ).start();
    }
  }, [state]);

  // Rotate animation for loading spinner
  useEffect(() => {
    Animated.loop(
      Animated.timing(rotateAnim, {
        toValue: 1,
        duration: 2000,
        useNativeDriver: true
      })
    ).start();
  }, []);

  // Auto-dispatch: fetch nearby drivers
  useEffect(() => {
    if (visible && state === 'searching') {
      fetchNearbyDrivers();
    }
  }, [visible, state]);

  const fetchNearbyDrivers = async () => {
    try {
      const response = await fetch(`${apiUrl}/ride/nearby-drivers`, {
        method: 'GET',
        headers: { 'Authorization': `Bearer ${localStorage.getItem('token')}` }
      });

      const data = await response.json();
      setDrivers(data.drivers || []);

      if (data.drivers && data.drivers.length > 0) {
        setState('found');
      }
    } catch (error) {
      console.error('Error fetching drivers:', error);
    }
  };

  const handleAcceptDriver = async (driver: Driver) => {
    setSelectedDriver(driver);
    setLoading(true);

    try {
      const response = await fetch(`${apiUrl}/ride/accept`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({ driver_id: driver.id })
      });

      if (response.ok) {
        onRideAccepted(driver);
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to accept driver');
    } finally {
      setLoading(false);
    }
  };

  const handleCancel = (reason?: string) => {
    setState('cancelled');
    onRideCancelled();
  };

  const rotateInterpolate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg']
  });

  return (
    <Modal visible={visible} transparent={true} animationType="fade">
      <BlurView intensity={90} style={styles.blurContainer}>
        <SafeAreaView style={styles.container}>
          {/* Searching State */}
          {state === 'searching' && (
            <Animated.View
              style={[styles.searchingContainer, { transform: [{ scale: pulseAnim }] }]}
            >
              <View style={styles.searchingContent}>
                <Text style={styles.searchingTitle}>Finding Drivers...</Text>

                {/* Animated Search Icon */}
                <View style={styles.animationContainer}>
                  <View style={styles.searchingCircle}>
                    <Animated.Text
                      style={[
                        styles.searchingDot,
                        { transform: [{ rotate: rotateInterpolate }] }
                      ]}
                    >
                      🔍
                    </Animated.Text>
                  </View>
                </View>

                {/* Countdown Timer */}
                <View style={styles.timerContainer}>
                  <Text style={styles.timerText}>{timeLeft}s</Text>
                  <View style={styles.timerBar}>
                    <View
                      style={[
                        styles.timerProgress,
                        { width: `${(timeLeft / 60) * 100}%` }
                      ]}
                    />
                  </View>
                </View>

                {/* Ride Details */}
                <View style={styles.rideDetails}>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>📍 Pickup</Text>
                    <Text style={styles.detailValue}>{pickupAddress}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>📍 Drop</Text>
                    <Text style={styles.detailValue}>{dropAddress}</Text>
                  </View>
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>💰 Estimated Fare</Text>
                    <Text style={styles.detailPrice}>₹{estimatedFare}</Text>
                  </View>
                </View>

                {/* Cancel Button */}
                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={() => handleCancel('User cancelled')}
                >
                  <Text style={styles.cancelButtonText}>Cancel Request</Text>
                </TouchableOpacity>
              </View>
            </Animated.View>
          )}

          {/* Drivers Found State */}
          {state === 'found' && (
            <View style={styles.foundContainer}>
              <View style={styles.foundHeader}>
                <Text style={styles.foundTitle}>Drivers Available</Text>
                <Text style={styles.foundSubtitle}>{drivers.length} drivers nearby</Text>
              </View>

              {/* Drivers List */}
              <FlatList
                data={drivers}
                keyExtractor={(item) => item.id}
                renderItem={({ item: driver }) => (
                  <TouchableOpacity
                    style={styles.driverCard}
                    onPress={() => handleAcceptDriver(driver)}
                    disabled={loading}
                  >
                    {/* Driver Photo */}
                    <View style={styles.driverPhotoContainer}>
                      <Image
                        source={{
                          uri: driver.photo || 'https://via.placeholder.com/60'
                        }}
                        style={styles.driverPhoto}
                      />
                      <View style={styles.ratingBadge}>
                        <Text style={styles.ratingText}>⭐ {driver.rating.toFixed(1)}</Text>
                      </View>
                    </View>

                    {/* Driver Info */}
                    <View style={styles.driverInfo}>
                      <Text style={styles.driverName}>{driver.name}</Text>
                      <Text style={styles.driverVehicle}>{driver.vehicle}</Text>
                      <View style={styles.driverMeta}>
                        <Text style={styles.driverDistance}>📍 {driver.distance} km away</Text>
                        <Text style={styles.driverEta}>⏱️ {driver.eta}</Text>
                      </View>
                    </View>

                    {/* Accept Button */}
                    {loading && selectedDriver?.id === driver.id ? (
                      <ActivityIndicator size="small" color="#0066CC" />
                    ) : (
                      <LinearGradient
                        colors={['#0066CC', '#0052A3']}
                        style={styles.acceptButtonGradient}
                      >
                        <View style={styles.acceptButton}>
                          <Text style={styles.acceptButtonText}>Accept</Text>
                        </View>
                      </LinearGradient>
                    )}
                  </TouchableOpacity>
                )}
                scrollEnabled={true}
                style={styles.driversList}
              />

              {/* Cancel Option at Bottom */}
              <TouchableOpacity
                style={styles.bottomCancelButton}
                onPress={() => handleCancel('Requesting different driver')}
              >
                <Text style={styles.bottomCancelButtonText}>Request Different Driver</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Expired State */}
          {state === 'expired' && (
            <View style={styles.expiredContainer}>
              <Text style={styles.expiredIcon}>⏰</Text>
              <Text style={styles.expiredTitle}>Request Expired</Text>
              <Text style={styles.expiredSubtitle}>
                No drivers were available in your area
              </Text>

              <View style={styles.expiredDetails}>
                <Text style={styles.expiredDetailItem}>📍 {pickupAddress}</Text>
                <Text style={styles.expiredDetailItem}>📍 {dropAddress}</Text>
              </View>

              {/* Retry Button */}
              <LinearGradient
                colors={['#0066CC', '#0052A3']}
                style={styles.requestButtonGradient}
              >
                <TouchableOpacity
                  style={styles.retryButton}
                  onPress={() => {
                    setState('searching');
                    setTimeLeft(60);
                  }}
                >
                  <Text style={styles.retryButtonText}>Request Again</Text>
                </TouchableOpacity>
              </LinearGradient>

              {/* Cancel Ride */}
              <TouchableOpacity
                style={styles.cancelLink}
                onPress={() => handleCancel('Expired')}
              >
                <Text style={styles.cancelLinkText}>Go Home</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Cancelled State */}
          {state === 'cancelled' && (
            <View style={styles.cancelledContainer}>
              <Text style={styles.cancelledIcon}>✓</Text>
              <Text style={styles.cancelledTitle}>Request Cancelled</Text>
              <Text style={styles.cancelledSubtitle}>
                Your ride request has been cancelled
              </Text>

              {/* Close Button */}
              <LinearGradient
                colors={['#0066CC', '#0052A3']}
                style={styles.requestButtonGradient}
              >
                <TouchableOpacity
                  style={styles.closeButton}
                  onPress={onRideCancelled}
                >
                  <Text style={styles.closeButtonText}>Done</Text>
                </TouchableOpacity>
              </LinearGradient>
            </View>
          )}
        </SafeAreaView>
      </BlurView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  blurContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  container: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center'
  },
  searchingContainer: {
    width: '90%',
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 10
  },
  searchingContent: {
    width: '100%',
    alignItems: 'center'
  },
  searchingTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#333',
    marginBottom: 24
  },
  animationContainer: {
    height: 120,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20
  },
  searchingCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#f0f4ff',
    justifyContent: 'center',
    alignItems: 'center'
  },
  searchingDot: {
    fontSize: 40
  },
  timerContainer: {
    width: '100%',
    marginBottom: 24
  },
  timerText: {
    fontSize: 32,
    fontWeight: '700',
    color: '#0066CC',
    textAlign: 'center',
    marginBottom: 12
  },
  timerBar: {
    height: 6,
    backgroundColor: '#f0f0f0',
    borderRadius: 3,
    overflow: 'hidden'
  },
  timerProgress: {
    height: '100%',
    backgroundColor: '#0066CC',
    borderRadius: 3
  },
  rideDetails: {
    width: '100%',
    backgroundColor: '#f9f9f9',
    borderRadius: 12,
    padding: 16,
    marginBottom: 24,
    gap: 12
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  detailLabel: {
    fontSize: 12,
    color: '#666',
    fontWeight: '600'
  },
  detailValue: {
    fontSize: 14,
    color: '#333',
    fontWeight: '600',
    flex: 1,
    textAlign: 'right'
  },
  detailPrice: {
    fontSize: 18,
    color: '#0066CC',
    fontWeight: '700'
  },
  cancelButton: {
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderWidth: 2,
    borderColor: '#f0f0f0',
    borderRadius: 10,
    alignItems: 'center'
  },
  cancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666'
  },
  foundContainer: {
    width: '100%',
    height: '90%',
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: 20,
    paddingHorizontal: 16,
    paddingBottom: 20
  },
  foundHeader: {
    marginBottom: 16,
    alignItems: 'center'
  },
  foundTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#333'
  },
  foundSubtitle: {
    fontSize: 12,
    color: '#999',
    marginTop: 4
  },
  driversList: {
    marginBottom: 16
  },
  driverCard: {
    flexDirection: 'row',
    backgroundColor: '#f9f9f9',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    alignItems: 'center',
    gap: 12
  },
  driverPhotoContainer: {
    position: 'relative'
  },
  driverPhoto: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#e0e0e0'
  },
  ratingBadge: {
    position: 'absolute',
    top: -8,
    right: -8,
    backgroundColor: '#FF9800',
    borderRadius: 12,
    paddingHorizontal: 6,
    paddingVertical: 2
  },
  ratingText: {
    fontSize: 10,
    color: '#fff',
    fontWeight: '700'
  },
  driverInfo: {
    flex: 1
  },
  driverName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#333'
  },
  driverVehicle: {
    fontSize: 12,
    color: '#666',
    marginTop: 2
  },
  driverMeta: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4
  },
  driverDistance: {
    fontSize: 11,
    color: '#0066CC',
    fontWeight: '600'
  },
  driverEta: {
    fontSize: 11,
    color: '#666'
  },
  acceptButtonGradient: {
    borderRadius: 10,
    overflow: 'hidden'
  },
  acceptButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center'
  },
  acceptButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700'
  },
  bottomCancelButton: {
    paddingVertical: 14,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
    marginTop: 16
  },
  bottomCancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0066CC'
  },
  expiredContainer: {
    width: '90%',
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center'
  },
  expiredIcon: {
    fontSize: 60,
    marginBottom: 16
  },
  expiredTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#333',
    marginBottom: 8
  },
  expiredSubtitle: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 24
  },
  expiredDetails: {
    width: '100%',
    backgroundColor: '#f9f9f9',
    borderRadius: 12,
    padding: 16,
    marginBottom: 24,
    gap: 8
  },
  expiredDetailItem: {
    fontSize: 13,
    color: '#333',
    fontWeight: '500'
  },
  requestButtonGradient: {
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 12
  },
  retryButton: {
    paddingVertical: 16,
    alignItems: 'center'
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700'
  },
  cancelLink: {
    paddingVertical: 12
  },
  cancelLinkText: {
    fontSize: 14,
    color: '#0066CC',
    fontWeight: '600'
  },
  cancelledContainer: {
    width: '90%',
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center'
  },
  cancelledIcon: {
    fontSize: 60,
    marginBottom: 16
  },
  cancelledTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#333',
    marginBottom: 8
  },
  cancelledSubtitle: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 32
  },
  closeButton: {
    paddingVertical: 16,
    alignItems: 'center',
    width: '100%'
  },
  closeButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700'
  }
});

export default RideRequestModal;
