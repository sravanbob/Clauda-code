import React, { useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, Modal, TouchableOpacity, Animated } from 'react-native';
import * as Notifications from 'expo-notifications';
import { LinearGradient } from 'expo-linear-gradient';

// Configure notifications
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

/**
 * Notification Types
 */
export const NOTIFICATION_TYPES = {
  // Rider Notifications
  RIDE_ACCEPTED: 'ride_accepted',
  DRIVER_ARRIVED: 'driver_arrived',
  DRIVER_EN_ROUTE: 'driver_en_route',
  OTP_READY: 'otp_ready',
  RIDE_STARTED: 'ride_started',
  RIDE_COMPLETED: 'ride_completed',
  TRIP_CANCELLED: 'trip_cancelled',
  DRIVER_CALLED: 'driver_called',
  RATING_REQUEST: 'rating_request',

  // Driver Notifications
  NEW_RIDE_REQUEST: 'new_ride_request',
  RIDE_REQUEST_EXPIRED: 'ride_request_expired',
  RIDER_LOCATION_UPDATED: 'rider_location_updated',
  RIDER_CALLED: 'rider_called',
  OTP_VERIFICATION_PENDING: 'otp_verification_pending',
  PAYMENT_RECEIVED: 'payment_received',
  EARNINGS_ADDED: 'earnings_added',

  // Admin Notifications
  ADMIN_ALERT: 'admin_alert',
  SUSPICIOUS_ACTIVITY: 'suspicious_activity',
};

/**
 * Push Notification Service
 */
export class PushNotificationService {
  static async registerForPushNotifications(userId: string, userType: 'rider' | 'driver') {
    try {
      const { status: existingStatus } =
        await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;

      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }

      if (finalStatus !== 'granted') {
        console.log('Failed to get push token for push notification!');
        return null;
      }

      const token = (
        await Notifications.getExpoPushTokenAsync()
      ).data;

      console.log(`[PUSH] ${userType} token: ${token}`);

      // Send token to backend for saving
      await this.savePushToken(userId, userType, token);

      return token;
    } catch (error) {
      console.error('Error registering for push notifications:', error);
      return null;
    }
  }

  static async savePushToken(
    userId: string,
    userType: string,
    token: string
  ) {
    try {
      const response = await fetch('http://localhost:3000/user/push-token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          userId,
          userType,
          pushToken: token,
        }),
      });

      if (!response.ok) throw new Error('Failed to save push token');
      console.log('[PUSH] Token saved to backend');
    } catch (error) {
      console.error('Error saving push token:', error);
    }
  }

  /**
   * Send Notification to Rider
   */
  static async notifyRider(
    userId: string,
    notificationType: string,
    data: any
  ) {
    const messages = {
      [NOTIFICATION_TYPES.RIDE_ACCEPTED]: {
        title: '✅ Ride Accepted!',
        body: `${data.driverName} accepted your ride request`,
        icon: '🚙',
      },
      [NOTIFICATION_TYPES.DRIVER_ARRIVED]: {
        title: '🎉 Driver Arrived!',
        body: `${data.driverName} has arrived at pickup location`,
        icon: '📍',
      },
      [NOTIFICATION_TYPES.DRIVER_EN_ROUTE]: {
        title: '🚗 Driver En Route',
        body: `${data.driverName} is ${data.eta} away`,
        icon: '⏱️',
      },
      [NOTIFICATION_TYPES.OTP_READY]: {
        title: '🔐 OTP Ready',
        body: `Your OTP is ${data.otp}. Share with driver.`,
        icon: '✓',
      },
      [NOTIFICATION_TYPES.RIDE_STARTED]: {
        title: '🎬 Ride Started',
        body: 'Your ride is now in progress',
        icon: '🗺️',
      },
      [NOTIFICATION_TYPES.RIDE_COMPLETED]: {
        title: '✅ Ride Completed',
        body: `Total fare: ₹${data.fare}. Rate your driver.`,
        icon: '⭐',
      },
      [NOTIFICATION_TYPES.TRIP_CANCELLED]: {
        title: '❌ Ride Cancelled',
        body: data.reason || 'Your ride request was cancelled',
        icon: '❌',
      },
      [NOTIFICATION_TYPES.DRIVER_CALLED]: {
        title: '📞 Incoming Call',
        body: `${data.driverName} is calling you`,
        icon: '☎️',
      },
      [NOTIFICATION_TYPES.RATING_REQUEST]: {
        title: '⭐ Rate Your Ride',
        body: 'How was your ride with ' + data.driverName + '?',
        icon: '⭐',
      },
    };

    const message = messages[notificationType];
    if (message) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: message.title,
          body: message.body,
          data: data,
          badge: 1,
          sound: 'default',
        },
        trigger: null,
      });

      console.log(`[PUSH] Rider notification sent: ${notificationType}`);
    }
  }

  /**
   * Send Notification to Driver
   */
  static async notifyDriver(
    driverId: string,
    notificationType: string,
    data: any
  ) {
    const messages = {
      [NOTIFICATION_TYPES.NEW_RIDE_REQUEST]: {
        title: '🚨 New Ride Request!',
        body: `${data.pickupDistance} km away • ${data.estimatedFare}`,
        icon: '🎯',
      },
      [NOTIFICATION_TYPES.RIDE_REQUEST_EXPIRED]: {
        title: '⏰ Request Expired',
        body: 'Ride request timed out. No commission earned.',
        icon: '⏱️',
      },
      [NOTIFICATION_TYPES.RIDER_LOCATION_UPDATED]: {
        title: '📍 Rider Location Updated',
        body: `Rider is now ${data.distance} km away`,
        icon: '📍',
      },
      [NOTIFICATION_TYPES.RIDER_CALLED]: {
        title: '📞 Incoming Call',
        body: `${data.riderName} is calling you`,
        icon: '☎️',
      },
      [NOTIFICATION_TYPES.OTP_VERIFICATION_PENDING]: {
        title: '🔐 Verify OTP',
        body: `Enter OTP to start ride with ${data.riderName}`,
        icon: '✓',
      },
      [NOTIFICATION_TYPES.PAYMENT_RECEIVED]: {
        title: '💰 Payment Received',
        body: `₹${data.amount} credited to your wallet`,
        icon: '💵',
      },
      [NOTIFICATION_TYPES.EARNINGS_ADDED]: {
        title: '💸 Earnings Updated',
        body: `You earned ₹${data.earnings} from last ride`,
        icon: '💰',
      },
    };

    const message = messages[notificationType];
    if (message) {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: message.title,
          body: message.body,
          data: data,
          badge: 1,
          sound: 'default',
        },
        trigger: null,
      });

      console.log(`[PUSH] Driver notification sent: ${notificationType}`);
    }
  }

  /**
   * Send to Backend to Forward to All Relevant Users
   */
  static async sendNotificationViaBackend(
    recipientId: string,
    notificationType: string,
    data: any
  ) {
    try {
      const response = await fetch('http://localhost:3000/notifications/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${localStorage.getItem('token')}`
        },
        body: JSON.stringify({
          recipientId,
          notificationType,
          data,
          timestamp: new Date(),
        }),
      });

      if (!response.ok) throw new Error('Failed to send notification');
      console.log(`[PUSH] Notification sent via backend: ${notificationType}`);
    } catch (error) {
      console.error('Error sending notification via backend:', error);
    }
  }
}

/**
 * Notification Listener Hook
 */
export function useNotificationListener(onNotification?: (notification: any) => void) {
  const notificationListener = useRef();
  const responseListener = useRef();

  useEffect(() => {
    // Listen to incoming notifications
    notificationListener.current =
      Notifications.addNotificationReceivedListener((notification) => {
        console.log('[PUSH] Notification received:', notification);
        onNotification?.(notification);
      });

    // Listen to notification responses (user tapped notification)
    responseListener.current =
      Notifications.addNotificationResponseReceivedListener((response) => {
        console.log('[PUSH] Notification response:', response);
        const { notificationType, data } = response.notification.request.content.data;
        handleNotificationResponse(notificationType, data);
      });

    return () => {
      Notifications.removeNotificationSubscription(notificationListener.current);
      Notifications.removeNotificationSubscription(responseListener.current);
    };
  }, []);
}

/**
 * Handle Notification Response (when user taps notification)
 */
function handleNotificationResponse(notificationType: string, data: any) {
  switch (notificationType) {
    case NOTIFICATION_TYPES.RIDE_ACCEPTED:
      // Navigate to chat screen
      console.log('Opening chat with driver');
      break;
    case NOTIFICATION_TYPES.DRIVER_ARRIVED:
      // Show arrival notification
      console.log('Driver arrived notification');
      break;
    case NOTIFICATION_TYPES.PAYMENT_RECEIVED:
      // Show wallet
      console.log('Opening wallet');
      break;
    default:
      console.log('Handling notification:', notificationType);
  }
}

/**
 * Notification Toast Display
 */
export function NotificationToast({
  visible,
  title,
  message,
  icon,
  onDismiss,
}: {
  visible: boolean;
  title: string;
  message: string;
  icon: string;
  onDismiss: () => void;
}) {
  const slideAnim = useRef(new Animated.Value(-100)).current;

  useEffect(() => {
    if (visible) {
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start();

      // Auto-dismiss after 5 seconds
      const timer = setTimeout(onDismiss, 5000);
      return () => clearTimeout(timer);
    }
  }, [visible]);

  return (
    <Animated.View
      style={[
        styles.toastContainer,
        { transform: [{ translateY: slideAnim }] },
      ]}
    >
      <LinearGradient
        colors={['#0066CC', '#0052A3']}
        style={styles.toastGradient}
      >
        <View style={styles.toastContent}>
          <Text style={styles.toastIcon}>{icon}</Text>
          <View style={styles.toastTextContainer}>
            <Text style={styles.toastTitle}>{title}</Text>
            <Text style={styles.toastMessage} numberOfLines={2}>
              {message}
            </Text>
          </View>
          <TouchableOpacity
            style={styles.toastClose}
            onPress={onDismiss}
          >
            <Text style={styles.toastCloseIcon}>✕</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  toastContainer: {
    position: 'absolute',
    top: 50,
    left: 16,
    right: 16,
    zIndex: 9999,
    borderRadius: 12,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  toastGradient: {
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  toastContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  toastIcon: {
    fontSize: 24,
  },
  toastTextContainer: {
    flex: 1,
  },
  toastTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 2,
  },
  toastMessage: {
    fontSize: 11,
    color: '#E0E7FF',
  },
  toastClose: {
    padding: 8,
  },
  toastCloseIcon: {
    fontSize: 16,
    color: '#fff',
    fontWeight: '700',
  },
});

export default PushNotificationService;
