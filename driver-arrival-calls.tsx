import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Linking,
  Dimensions,
  Animated,
  SafeAreaView,
  Alert,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import MapView, { Marker } from 'react-native-maps';

const { width, height } = Dimensions.get('window');

/**
 * Driver Arrival Notification Screen
 * Shows driver details, location on map, call option
 */
export function DriverArrivalNotification({
  visible,
  driverName,
  driverPhone,
  driverPhoto,
  driverRating,
  vehicleType,
  vehicleNumber,
  driverLocation,
  pickupLocation,
  onDismiss,
  onCall,
  socket,
}: {
  visible: boolean;
  driverName: string;
  driverPhone: string;
  driverPhoto?: string;
  driverRating: number;
  vehicleType: string;
  vehicleNumber: string;
  driverLocation: { latitude: number; longitude: number };
  pickupLocation: { latitude: number; longitude: number };
  onDismiss: () => void;
  onCall: (phone: string) => void;
  socket: any;
}) {
  const slideAnim = new Animated.Value(height);

  useEffect(() => {
    if (visible) {
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();

      // Play notification sound
      playNotificationSound();
    }
  }, [visible]);

  const playNotificationSound = () => {
    // In production, use react-native-sound
    console.log('Playing notification sound');
  };

  const handleCallDriver = () => {
    onCall(driverPhone);
    socket.emit('call:initiated', {
      type: 'rider_to_driver',
      driverId: driverPhone
    });
  };

  return (
    <Modal visible={visible} transparent={true} animationType="none">
      <BlurView intensity={50} style={styles.blurContainer}>
        <Animated.View
          style={[
            styles.container,
            { transform: [{ translateY: slideAnim }] },
          ]}
        >
          <SafeAreaView style={styles.content}>
            {/* Mini Map */}
            <View style={styles.mapContainer}>
              <MapView
                style={styles.map}
                initialRegion={{
                  latitude: pickupLocation.latitude,
                  longitude: pickupLocation.longitude,
                  latitudeDelta: 0.02,
                  longitudeDelta: 0.02,
                }}
              >
                {/* Driver Location */}
                <Marker
                  coordinate={driverLocation}
                  title="Driver Location"
                  pinColor="green"
                />
                {/* Pickup Location */}
                <Marker
                  coordinate={pickupLocation}
                  title="Pickup Location"
                  pinColor="blue"
                />
              </MapView>

              {/* Gradient Overlay */}
              <LinearGradient
                colors={['rgba(0,0,0,0.4)', 'rgba(0,0,0,0)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={styles.mapGradient}
              />
            </View>

            {/* Driver Details Card */}
            <View style={styles.card}>
              {/* Driver Header */}
              <View style={styles.driverHeader}>
                <View style={styles.driverInfo}>
                  <View style={styles.driverPhoto}>
                    <Text style={styles.photoPlaceholder}>👤</Text>
                  </View>
                  <View style={styles.driverDetails}>
                    <Text style={styles.driverName}>{driverName}</Text>
                    <View style={styles.ratingContainer}>
                      <Text style={styles.rating}>⭐ {driverRating.toFixed(1)}</Text>
                    </View>
                  </View>
                </View>

                {/* Close Button */}
                <TouchableOpacity
                  style={styles.closeButton}
                  onPress={onDismiss}
                >
                  <Text style={styles.closeIcon}>✕</Text>
                </TouchableOpacity>
              </View>

              {/* Status */}
              <View style={styles.statusContainer}>
                <Text style={styles.statusIcon}>🚗 Moving</Text>
                <Text style={styles.statusText}>Driver is approaching pickup location</Text>
              </View>

              {/* Vehicle Info */}
              <View style={styles.vehicleInfo}>
                <View style={styles.vehicleItem}>
                  <Text style={styles.vehicleLabel}>Vehicle</Text>
                  <Text style={styles.vehicleValue}>{vehicleType}</Text>
                </View>
                <View style={styles.vehicleItem}>
                  <Text style={styles.vehicleLabel}>Number</Text>
                  <Text style={styles.vehicleValue}>{vehicleNumber}</Text>
                </View>
              </View>

              {/* Call & Message Buttons */}
              <View style={styles.actionButtons}>
                {/* Call Button */}
                <LinearGradient
                  colors={['#0066CC', '#0052A3']}
                  style={styles.callButtonGradient}
                >
                  <TouchableOpacity
                    style={styles.callButton}
                    onPress={handleCallDriver}
                  >
                    <Text style={styles.callButtonIcon}>📞</Text>
                    <Text style={styles.callButtonText}>Call Driver</Text>
                  </TouchableOpacity>
                </LinearGradient>

                {/* Message Button */}
                <TouchableOpacity
                  style={styles.messageButton}
                  onPress={onDismiss}
                >
                  <Text style={styles.messageButtonIcon}>💬</Text>
                  <Text style={styles.messageButtonText}>Message</Text>
                </TouchableOpacity>
              </View>

              {/* Phone Number Display */}
              <View style={styles.phoneSection}>
                <Text style={styles.phoneSectionTitle}>Driver's Number</Text>
                <TouchableOpacity
                  style={styles.phoneDisplay}
                  onPress={handleCallDriver}
                >
                  <Text style={styles.phoneText}>{driverPhone}</Text>
                  <Text style={styles.phoneIcon}>📞</Text>
                </TouchableOpacity>
              </View>

              {/* Instructions */}
              <View style={styles.instructions}>
                <Text style={styles.instructionText}>
                  ✓ Go to the pickup location
                </Text>
                <Text style={styles.instructionText}>
                  ✓ Have a valid OTP ready
                </Text>
                <Text style={styles.instructionText}>
                  ✓ Driver will share OTP via call/chat
                </Text>
              </View>
            </View>
          </SafeAreaView>
        </Animated.View>
      </BlurView>
    </Modal>
  );
}

/**
 * Incoming Call Screen
 * Shows caller details and call options
 */
export function IncomingCallScreen({
  visible,
  callerName,
  callerPhone,
  callerType,
  onAccept,
  onReject,
}: {
  visible: boolean;
  callerName: string;
  callerPhone: string;
  callerType: 'rider' | 'driver';
  onAccept: () => void;
  onReject: () => void;
}) {
  const scaleAnim = new Animated.Value(0.8);
  const opacityAnim = new Animated.Value(0);

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.timing(scaleAnim, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [visible]);

  return (
    <Modal visible={visible} transparent={true}>
      <BlurView intensity={90} style={styles.callScreenBlur}>
        <SafeAreaView style={styles.callScreenContainer}>
          <Animated.View
            style={[
              styles.callCard,
              {
                transform: [{ scale: scaleAnim }],
                opacity: opacityAnim,
              },
            ]}
          >
            {/* Caller Info */}
            <View style={styles.callerInfo}>
              <View style={styles.callerAvatar}>
                <Text style={styles.callerAvatarText}>
                  {callerType === 'rider' ? '👤' : '🚙'}
                </Text>
              </View>

              <Text style={styles.callerName}>{callerName}</Text>
              <Text style={styles.callerPhone}>{callerPhone}</Text>
              <Text style={styles.incomingText}>Incoming Call...</Text>
            </View>

            {/* Call Actions */}
            <View style={styles.callActions}>
              {/* Reject Button */}
              <TouchableOpacity
                style={styles.rejectButton}
                onPress={onReject}
              >
                <Text style={styles.rejectIcon}>✕</Text>
              </TouchableOpacity>

              {/* Accept Button */}
              <LinearGradient
                colors={['#4CAF50', '#45a049']}
                style={styles.acceptButtonGradient}
              >
                <TouchableOpacity
                  style={styles.acceptButton}
                  onPress={onAccept}
                >
                  <Text style={styles.acceptIcon}>☎️</Text>
                </TouchableOpacity>
              </LinearGradient>
            </View>
          </Animated.View>
        </SafeAreaView>
      </BlurView>
    </Modal>
  );
}

/**
 * Active Call Screen
 * Shows ongoing call with caller info
 */
export function ActiveCallScreen({
  visible,
  callerName,
  callerPhone,
  duration,
  onEnd,
}: {
  visible: boolean;
  callerName: string;
  callerPhone: string;
  duration: number;
  onEnd: () => void;
}) {
  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <Modal visible={visible} transparent={true}>
      <LinearGradient
        colors={['#1a1a2e', '#16213e']}
        style={styles.activeCallContainer}
      >
        <SafeAreaView style={styles.activeCallContent}>
          {/* Caller Info */}
          <View style={styles.activeCallInfo}>
            <View style={styles.largeAvatar}>
              <Text style={styles.largeAvatarText}>👤</Text>
            </View>

            <Text style={styles.activeCallerName}>{callerName}</Text>
            <Text style={styles.durationText}>{formatDuration(duration)}</Text>
          </View>

          {/* Call Controls */}
          <View style={styles.callControls}>
            {/* Mute Button */}
            <TouchableOpacity style={styles.controlButton}>
              <Text style={styles.controlIcon}>🔇</Text>
              <Text style={styles.controlLabel}>Mute</Text>
            </TouchableOpacity>

            {/* Speaker Button */}
            <TouchableOpacity style={styles.controlButton}>
              <Text style={styles.controlIcon}>🔊</Text>
              <Text style={styles.controlLabel}>Speaker</Text>
            </TouchableOpacity>

            {/* Keypad Button */}
            <TouchableOpacity style={styles.controlButton}>
              <Text style={styles.controlIcon}>⌨️</Text>
              <Text style={styles.controlLabel}>Keypad</Text>
            </TouchableOpacity>
          </View>

          {/* End Call Button */}
          <TouchableOpacity
            style={styles.endCallButton}
            onPress={onEnd}
          >
            <Text style={styles.endCallIcon}>☎️</Text>
            <Text style={styles.endCallText}>End Call</Text>
          </TouchableOpacity>
        </SafeAreaView>
      </LinearGradient>
    </Modal>
  );
}

const styles = StyleSheet.create({
  blurContainer: {
    flex: 1,
    justifyContent: 'flex-end'
  },
  container: {
    height: '80%',
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden'
  },
  content: {
    flex: 1,
    justifyContent: 'space-between'
  },
  mapContainer: {
    height: 200,
    position: 'relative',
    overflow: 'hidden'
  },
  map: {
    flex: 1
  },
  mapGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 100
  },
  card: {
    flex: 1,
    paddingHorizontal: 16,
    paddingVertical: 20,
    gap: 16
  },
  driverHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8
  },
  driverInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1
  },
  driverPhoto: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#f0f0f0',
    justifyContent: 'center',
    alignItems: 'center'
  },
  photoPlaceholder: {
    fontSize: 28
  },
  driverDetails: {
    flex: 1
  },
  driverName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#333',
    marginBottom: 4
  },
  ratingContainer: {
    marginTop: 2
  },
  rating: {
    fontSize: 12,
    color: '#FF9800',
    fontWeight: '600'
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f0f0f0',
    justifyContent: 'center',
    alignItems: 'center'
  },
  closeIcon: {
    fontSize: 18,
    fontWeight: '700',
    color: '#666'
  },
  statusContainer: {
    backgroundColor: '#f9f9f9',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderLeftWidth: 4,
    borderLeftColor: '#4CAF50'
  },
  statusIcon: {
    fontSize: 14,
    fontWeight: '700',
    color: '#333',
    marginBottom: 2
  },
  statusText: {
    fontSize: 12,
    color: '#666'
  },
  vehicleInfo: {
    flexDirection: 'row',
    gap: 12
  },
  vehicleItem: {
    flex: 1,
    backgroundColor: '#f5f5f5',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  vehicleLabel: {
    fontSize: 11,
    color: '#999',
    fontWeight: '600',
    marginBottom: 4
  },
  vehicleValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#333'
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 12,
    marginVertical: 8
  },
  callButtonGradient: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden'
  },
  callButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14
  },
  callButtonIcon: {
    fontSize: 20
  },
  callButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700'
  },
  messageButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 2,
    borderColor: '#0066CC',
    borderRadius: 12,
    paddingVertical: 14
  },
  messageButtonIcon: {
    fontSize: 20
  },
  messageButtonText: {
    color: '#0066CC',
    fontSize: 14,
    fontWeight: '700'
  },
  phoneSection: {
    backgroundColor: '#f5f5f5',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10
  },
  phoneSectionTitle: {
    fontSize: 11,
    color: '#999',
    fontWeight: '600',
    marginBottom: 6
  },
  phoneDisplay: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  phoneText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0066CC'
  },
  phoneIcon: {
    fontSize: 18
  },
  instructions: {
    backgroundColor: '#E8F0FF',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6
  },
  instructionText: {
    fontSize: 12,
    color: '#0066CC',
    fontWeight: '500'
  },
  callScreenBlur: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  callScreenContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  callCard: {
    width: '85%',
    backgroundColor: '#fff',
    borderRadius: 24,
    paddingVertical: 40,
    paddingHorizontal: 24,
    alignItems: 'center'
  },
  callerInfo: {
    alignItems: 'center',
    marginBottom: 40
  },
  callerAvatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#f0f0f0',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16
  },
  callerAvatarText: {
    fontSize: 40
  },
  callerName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#333',
    marginBottom: 4
  },
  callerPhone: {
    fontSize: 14,
    color: '#666',
    marginBottom: 12
  },
  incomingText: {
    fontSize: 12,
    color: '#999',
    fontStyle: 'italic'
  },
  callActions: {
    flexDirection: 'row',
    gap: 20,
    width: '100%'
  },
  rejectButton: {
    flex: 1,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#f5f5f5',
    justifyContent: 'center',
    alignItems: 'center'
  },
  rejectIcon: {
    fontSize: 28,
    fontWeight: '700'
  },
  acceptButtonGradient: {
    flex: 1,
    borderRadius: 30,
    overflow: 'hidden'
  },
  acceptButton: {
    height: 60,
    justifyContent: 'center',
    alignItems: 'center'
  },
  acceptIcon: {
    fontSize: 28
  },
  activeCallContainer: {
    flex: 1
  },
  activeCallContent: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 40
  },
  activeCallInfo: {
    alignItems: 'center'
  },
  largeAvatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20
  },
  largeAvatarText: {
    fontSize: 50
  },
  activeCallerName: {
    fontSize: 22,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 8
  },
  durationText: {
    fontSize: 16,
    color: '#aaa'
  },
  callControls: {
    flexDirection: 'row',
    gap: 20,
    justifyContent: 'center',
    marginVertical: 40
  },
  controlButton: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'center',
    alignItems: 'center'
  },
  controlIcon: {
    fontSize: 24,
    marginBottom: 2
  },
  controlLabel: {
    fontSize: 10,
    color: '#aaa',
    marginTop: 2
  },
  endCallButton: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#FF4444',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8
  },
  endCallIcon: {
    fontSize: 32,
    color: '#fff'
  },
  endCallText: {
    fontSize: 12,
    color: '#fff',
    fontWeight: '600'
  }
});

export default {
  DriverArrivalNotification,
  IncomingCallScreen,
  ActiveCallScreen
};
