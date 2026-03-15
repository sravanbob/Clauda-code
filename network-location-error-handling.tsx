import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Linking,
  SafeAreaView,
  Animated,
  ActivityIndicator,
} from 'react-native';
import { useNetInfo } from '@react-native-community/netinfo';
import * as Location from 'expo-location';
import { LinearGradient } from 'expo-linear-gradient';

/**
 * Network Status Monitor
 * Detects and handles internet connectivity issues
 */
export function NetworkStatusMonitor({
  onStatusChange,
  children,
}: {
  onStatusChange?: (isOnline: boolean) => void;
  children: React.ReactNode;
}) {
  const netInfo = useNetInfo();
  const [showNetworkAlert, setShowNetworkAlert] = useState(false);
  const slideAnim = useRef(new Animated.Value(100)).current;

  useEffect(() => {
    const isOnline = netInfo.isConnected && netInfo.isInternetReachable;
    onStatusChange?.(isOnline ?? false);

    if (!isOnline && netInfo.isConnected !== null) {
      setShowNetworkAlert(true);
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();
    } else if (isOnline && showNetworkAlert) {
      setShowNetworkAlert(false);
      Animated.timing(slideAnim, {
        toValue: 100,
        duration: 300,
        useNativeDriver: true,
      }).start();
    }
  }, [netInfo.isConnected, netInfo.isInternetReachable]);

  return (
    <>
      {children}

      {/* Network Status Bar */}
      {showNetworkAlert && (
        <Animated.View
          style={[
            styles.networkBar,
            { transform: [{ translateY: slideAnim }] },
          ]}
        >
          <LinearGradient
            colors={['#FF6B35', '#FF5722']}
            style={styles.networkBarGradient}
          >
            <View style={styles.networkBarContent}>
              <View style={styles.networkIconContainer}>
                <Text style={styles.networkIcon}>📡</Text>
                <Text style={styles.networkDot}>●</Text>
              </View>

              <View style={styles.networkTextContainer}>
                <Text style={styles.networkTitle}>No Internet Connection</Text>
                <Text style={styles.networkSubtitle}>
                  {netInfo.type === 'none'
                    ? 'Enable WiFi or mobile data'
                    : 'Checking connection...'}
                </Text>
              </View>

              <TouchableOpacity
                style={styles.networkButton}
                onPress={() => {
                  Linking.openSettings();
                }}
              >
                <Text style={styles.networkButtonText}>Settings</Text>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </Animated.View>
      )}

      {/* Offline Mode Modal */}
      {showNetworkAlert && (
        <Modal visible={true} transparent={true} animationType="fade">
          <View style={styles.offlineOverlay}>
            <View style={styles.offlineContainer}>
              <Text style={styles.offlineIcon}>📵</Text>
              <Text style={styles.offlineTitle}>Offline Mode</Text>
              <Text style={styles.offlineMessage}>
                You appear to be offline. Please check your internet connection.
              </Text>

              <View style={styles.offlineSteps}>
                <OfflineStep number={1} text="Check WiFi or mobile data" />
                <OfflineStep number={2} text="Try turning off airplane mode" />
                <OfflineStep number={3} text="Restart your app" />
              </View>

              <LinearGradient
                colors={['#0066CC', '#0052A3']}
                style={styles.retryButtonGradient}
              >
                <TouchableOpacity
                  style={styles.retryButton}
                  onPress={() => setShowNetworkAlert(false)}
                >
                  <Text style={styles.retryButtonText}>Try Again</Text>
                </TouchableOpacity>
              </LinearGradient>

              <TouchableOpacity
                style={styles.settingsButton}
                onPress={() => Linking.openSettings()}
              >
                <Text style={styles.settingsButtonText}>
                  Open Settings ⚙️
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      )}
    </>
  );
}

/**
 * Location Services Monitor
 * Checks if location is enabled and permissions granted
 */
export function LocationServiceMonitor({
  onLocationStatusChange,
  onLocationUpdate,
}: {
  onLocationStatusChange?: (
    status: 'enabled' | 'disabled' | 'pending'
  ) => void;
  onLocationUpdate?: (location: {
    latitude: number;
    longitude: number;
  }) => void;
}) {
  const [locationStatus, setLocationStatus] = useState<
    'enabled' | 'disabled' | 'pending'
  >('pending');
  const [showLocationAlert, setShowLocationAlert] = useState(false);

  useEffect(() => {
    checkLocationServices();
  }, []);

  const checkLocationServices = async () => {
    try {
      const { status: foregroundStatus } =
        await Location.requestForegroundPermissionsAsync();

      if (foregroundStatus !== 'granted') {
        setLocationStatus('disabled');
        setShowLocationAlert(true);
        onLocationStatusChange?.('disabled');
        return;
      }

      // Check if location services are enabled
      const isLocationServiceEnabled =
        await Location.hasServicesEnabledAsync();

      if (!isLocationServiceEnabled) {
        setLocationStatus('disabled');
        setShowLocationAlert(true);
        onLocationStatusChange?.('disabled');
        return;
      }

      setLocationStatus('enabled');
      onLocationStatusChange?.('enabled');

      // Start tracking location
      startLocationTracking();
    } catch (error) {
      console.error('Location permission error:', error);
      setLocationStatus('disabled');
    }
  };

  const startLocationTracking = async () => {
    try {
      const location = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 5000, // Update every 5 seconds
          distanceInterval: 10, // Update every 10 meters
        },
        (newLocation) => {
          onLocationUpdate?.({
            latitude: newLocation.coords.latitude,
            longitude: newLocation.coords.longitude,
          });
        }
      );

      return location;
    } catch (error) {
      console.error('Location tracking error:', error);
    }
  };

  return (
    <>
      <LocationAlert
        visible={showLocationAlert}
        status={locationStatus}
        onEnable={checkLocationServices}
      />
    </>
  );
}

/**
 * Location Alert Modal
 */
function LocationAlert({
  visible,
  status,
  onEnable,
}: {
  visible: boolean;
  status: string;
  onEnable: () => void;
}) {
  return (
    <Modal visible={visible} transparent={true} animationType="fade">
      <View style={styles.alertOverlay}>
        <View style={styles.alertContainer}>
          <Text style={styles.alertIcon}>📍</Text>
          <Text style={styles.alertTitle}>Location Services Disabled</Text>

          <Text style={styles.alertMessage}>
            To use this app, we need access to your location for pickup and
            navigation.
          </Text>

          <View style={styles.alertSteps}>
            <AlertStep number={1} text="Go to Settings" />
            <AlertStep number={2} text="Select Privacy" />
            <AlertStep number={3} text="Enable Location Services" />
            <AlertStep number={4} text="Allow app to access location" />
          </View>

          <LinearGradient
            colors={['#4CAF50', '#45a049']}
            style={styles.enableButtonGradient}
          >
            <TouchableOpacity
              style={styles.enableButton}
              onPress={() => {
                Linking.openSettings();
                onEnable();
              }}
            >
              <Text style={styles.enableButtonText}>Enable Location</Text>
            </TouchableOpacity>
          </LinearGradient>

          <Text style={styles.alertWarning}>
            ⚠️ Location access is required for this app to work properly.
          </Text>
        </View>
      </View>
    </Modal>
  );
}

/**
 * Connection Quality Indicator
 */
export function ConnectionQualityIndicator({
  isOnline,
  connectionType,
}: {
  isOnline: boolean;
  connectionType?: string;
}) {
  return (
    <View style={styles.qualityIndicator}>
      <View
        style={[
          styles.qualityDot,
          isOnline ? styles.qualityDotOnline : styles.qualityDotOffline,
        ]}
      />
      <Text style={styles.qualityText}>
        {isOnline ? '● Online' : '● Offline'}
        {connectionType && ` (${connectionType})`}
      </Text>
    </View>
  );
}

/**
 * Offline Data Sync Manager
 * Queues requests when offline and syncs when online
 */
export class OfflineDataSyncManager {
  private queue: Array<{
    id: string;
    action: string;
    data: any;
    timestamp: number;
    retries: number;
  }> = [];

  private maxRetries = 3;
  private retryDelay = 5000; // 5 seconds

  addToQueue(action: string, data: any) {
    const item = {
      id: `${action}_${Date.now()}`,
      action,
      data,
      timestamp: Date.now(),
      retries: 0,
    };
    this.queue.push(item);
    console.log(`[OFFLINE] Added to queue: ${action}`, data);
  }

  async syncQueue(
    onlineHandler: (action: string, data: any) => Promise<boolean>
  ) {
    console.log(`[SYNC] Starting sync with ${this.queue.length} items`);

    for (let item of this.queue) {
      try {
        const success = await onlineHandler(item.action, item.data);
        if (success) {
          this.queue = this.queue.filter((i) => i.id !== item.id);
          console.log(`[SYNC] ✅ Synced: ${item.action}`);
        } else {
          item.retries++;
          if (item.retries >= this.maxRetries) {
            console.error(
              `[SYNC] ❌ Max retries exceeded for ${item.action}`
            );
            this.queue = this.queue.filter((i) => i.id !== item.id);
          }
        }
      } catch (error) {
        item.retries++;
        console.error(`[SYNC] Error syncing ${item.action}:`, error);
      }
    }
  }

  getQueueSize() {
    return this.queue.length;
  }

  getQueue() {
    return [...this.queue];
  }

  clearQueue() {
    this.queue = [];
  }
}

// Helper Components
function OfflineStep({
  number,
  text,
}: {
  number: number;
  text: string;
}) {
  return (
    <View style={styles.step}>
      <View style={styles.stepNumber}>
        <Text style={styles.stepNumberText}>{number}</Text>
      </View>
      <Text style={styles.stepText}>{text}</Text>
    </View>
  );
}

function AlertStep({
  number,
  text,
}: {
  number: number;
  text: string;
}) {
  return (
    <View style={styles.alertStep}>
      <View style={styles.alertStepNumber}>
        <Text style={styles.alertStepNumberText}>{number}</Text>
      </View>
      <Text style={styles.alertStepText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  networkBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 1000,
  },
  networkBarGradient: {
    paddingVertical: 12,
  },
  networkBarContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 12,
  },
  networkIconContainer: {
    position: 'relative',
  },
  networkIcon: {
    fontSize: 20,
  },
  networkDot: {
    position: 'absolute',
    right: -4,
    top: -4,
    fontSize: 8,
    color: '#FF0000',
    animation: 'blink 1s infinite',
  },
  networkTextContainer: {
    flex: 1,
  },
  networkTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 2,
  },
  networkSubtitle: {
    fontSize: 10,
    color: '#FFE0B2',
  },
  networkButton: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  networkButtonText: {
    fontSize: 11,
    color: '#fff',
    fontWeight: '600',
  },
  offlineOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  offlineContainer: {
    width: '85%',
    backgroundColor: '#fff',
    borderRadius: 20,
    paddingVertical: 40,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  offlineIcon: {
    fontSize: 60,
    marginBottom: 16,
  },
  offlineTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#333',
    marginBottom: 12,
  },
  offlineMessage: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  offlineSteps: {
    width: '100%',
    marginBottom: 24,
    gap: 12,
  },
  step: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepNumber: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#E8F0FF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepNumberText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0066CC',
  },
  stepText: {
    fontSize: 13,
    color: '#333',
    flex: 1,
  },
  retryButtonGradient: {
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 12,
  },
  retryButton: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  settingsButton: {
    paddingVertical: 12,
  },
  settingsButtonText: {
    fontSize: 14,
    color: '#0066CC',
    fontWeight: '600',
  },
  alertOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  alertContainer: {
    width: '85%',
    backgroundColor: '#fff',
    borderRadius: 20,
    paddingVertical: 40,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  alertIcon: {
    fontSize: 60,
    marginBottom: 16,
  },
  alertTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#333',
    marginBottom: 12,
  },
  alertMessage: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  alertSteps: {
    width: '100%',
    marginBottom: 24,
    gap: 12,
  },
  alertStep: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  alertStepNumber: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#E8F5E9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  alertStepNumberText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4CAF50',
  },
  alertStepText: {
    fontSize: 12,
    color: '#333',
    flex: 1,
  },
  enableButtonGradient: {
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 12,
  },
  enableButton: {
    paddingVertical: 14,
    alignItems: 'center',
  },
  enableButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
  },
  alertWarning: {
    fontSize: 12,
    color: '#FF6B35',
    fontWeight: '600',
    textAlign: 'center',
  },
  qualityIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
  },
  qualityDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  qualityDotOnline: {
    backgroundColor: '#4CAF50',
  },
  qualityDotOffline: {
    backgroundColor: '#FF6B35',
  },
  qualityText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#333',
  },
});

export default {
  NetworkStatusMonitor,
  LocationServiceMonitor,
  ConnectionQualityIndicator,
  OfflineDataSyncManager,
};
