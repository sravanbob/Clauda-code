import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Vibration,
  Modal
} from 'react-native';
import { io, Socket } from 'socket.io-client';

/**
 * OTP Verification Component
 * - Send OTP to phone
 * - Verify with time limit
 * - Auto-fill OTP on SMS receive
 */
export function OTPVerification({
  phone,
  onVerificationSuccess,
  onVerificationFail,
  apiUrl = 'http://localhost:3000'
}: {
  phone: string;
  onVerificationSuccess: (token: string) => void;
  onVerificationFail: (error: string) => void;
  apiUrl?: string;
}) {
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [timeLeft, setTimeLeft] = useState(60);
  const [otpSent, setOtpSent] = useState(false);
  const [attempts, setAttempts] = useState(3);
  const timerRef = useRef<any>(null);

  // Auto-decrement timer
  useEffect(() => {
    if (otpSent && timeLeft > 0) {
      timerRef.current = setInterval(() => {
        setTimeLeft((prev) => prev - 1);
      }, 1000);
    } else if (timeLeft === 0) {
      clearInterval(timerRef.current);
      setOtpSent(false);
      Alert.alert('OTP Expired', 'Please request a new OTP');
    }

    return () => clearInterval(timerRef.current);
  }, [otpSent, timeLeft]);

  // Request OTP
  const requestOTP = async () => {
    setSending(true);
    try {
      const response = await fetch(`${apiUrl}/auth/send-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone })
      });

      if (!response.ok) throw new Error('Failed to send OTP');

      setOtpSent(true);
      setTimeLeft(60);
      setOtp('');
      Vibration.vibrate(100);
      Alert.alert('OTP Sent', `Check your SMS for the 6-digit code`);
    } catch (error: any) {
      onVerificationFail(error.message);
    } finally {
      setSending(false);
    }
  };

  // Verify OTP
  const verifyOTP = async () => {
    if (otp.length !== 6) {
      Alert.alert('Invalid OTP', 'Please enter a 6-digit code');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${apiUrl}/auth/verify-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, otp })
      });

      const data = await response.json();

      if (!response.ok) {
        setAttempts((prev) => prev - 1);
        throw new Error(data.error || 'Invalid OTP');
      }

      Vibration.vibrate([100, 200, 100]);
      onVerificationSuccess(data.token);
    } catch (error: any) {
      if (attempts <= 1) {
        onVerificationFail('Too many failed attempts. Please try again later.');
      } else {
        Alert.alert('Verification Failed', `${error.message}. Attempts left: ${attempts - 1}`);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.otpContainer}>
      <Text style={styles.otpTitle}>Verify Your Phone</Text>
      <Text style={styles.otpSubtitle}>Enter OTP sent to {phone}</Text>

      {!otpSent ? (
        <TouchableOpacity
          style={[styles.button, sending && styles.buttonDisabled]}
          onPress={requestOTP}
          disabled={sending}
        >
          {sending ? (
            <ActivityIndicator color="white" />
          ) : (
            <Text style={styles.buttonText}>📨 Send OTP</Text>
          )}
        </TouchableOpacity>
      ) : (
        <>
          <TextInput
            style={styles.otpInput}
            placeholder="Enter 6-digit OTP"
            value={otp}
            onChangeText={setOtp}
            keyboardType="numeric"
            maxLength={6}
            editable={!loading}
            placeholderTextColor="#999"
          />

          <Text style={styles.timerText}>
            OTP expires in {timeLeft}s
          </Text>

          <TouchableOpacity
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={verifyOTP}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="white" />
            ) : (
              <Text style={styles.buttonText}>✓ Verify OTP</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            onPress={requestOTP}
            disabled={sending}
          >
            <Text style={styles.resendText}>
              {sending ? 'Sending...' : 'Resend OTP'}
            </Text>
          </TouchableOpacity>

          <Text style={styles.attemptsText}>
            Attempts remaining: {attempts}
          </Text>
        </>
      )}
    </View>
  );
}

/**
 * Rider-Driver Handshake Component
 * - Pre-ride verification ritual
 * - Driver confirms rider identity
 * - Rider confirms driver identity
 * - OTP sync before ride starts
 * - Safety check-in
 */
export function RiderDriverHandshake({
  rideId,
  driverId,
  riderId,
  driverName,
  driverPhone,
  driverVehicle,
  driverRating,
  riderName,
  riderPhone,
  driverLocation,
  riderLocation,
  phase,
  onHandshakeComplete,
  onCancel,
  apiUrl = 'http://localhost:3000'
}: {
  rideId: string;
  driverId: string;
  riderId: string;
  driverName: string;
  driverPhone: string;
  driverVehicle: string;
  driverRating: number;
  riderName: string;
  riderPhone: string;
  driverLocation: { latitude: number; longitude: number };
  riderLocation: { latitude: number; longitude: number };
  phase: 'waiting' | 'arrived' | 'confirm' | 'completed';
  onHandshakeComplete: () => void;
  onCancel: () => void;
  apiUrl?: string;
}) {
  const [currentStep, setCurrentStep] = useState<'arrival' | 'identification' | 'sync' | 'complete'>(
    phase === 'waiting' ? 'arrival' : 'identification'
  );
  const [driverOTP, setDriverOTP] = useState('');
  const [riderOTP, setRiderOTP] = useState('');
  const [otpSyncToken, setOtpSyncToken] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [socketRef] = useState<Socket>(
    io(apiUrl, {
      auth: { token: localStorage.getItem('token') || '' }
    })
  );
  const [handshakeProgress, setHandshakeProgress] = useState(0);

  // Generate handshake OTP
  const generateHandshakeOTP = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${apiUrl}/rides/${rideId}/generate-handshake-otp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ driverId, riderId })
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.error);

      setOtpSyncToken(data.handshake_token);
      setCurrentStep('identification');
      setHandshakeProgress(33);
    } catch (error: any) {
      Alert.alert('Error', error.message);
    } finally {
      setLoading(false);
    }
  };

  // Verify driver identification
  const verifyDriverId = async () => {
    if (!driverOTP || driverOTP.length < 4) {
      Alert.alert('Invalid Input', 'Please enter driver verification code');
      return;
    }

    setLoading(true);
    try {
      // Emit socket event for real-time verification
      socketRef.emit('handshake:driver_verify', {
        ride_id: rideId,
        driver_id: driverId,
        verification_code: driverOTP,
        handshake_token: otpSyncToken
      });

      setHandshakeProgress(66);
      await new Promise((resolve) => {
        socketRef.once('handshake:driver_verified', () => {
          resolve(null);
        });
      });

      setCurrentStep('sync');
    } catch (error: any) {
      Alert.alert('Verification Failed', error.message);
    } finally {
      setLoading(false);
    }
  };

  // Verify rider identification
  const verifyRiderId = async () => {
    if (!riderOTP || riderOTP.length < 4) {
      Alert.alert('Invalid Input', 'Please enter rider verification code');
      return;
    }

    setLoading(true);
    try {
      socketRef.emit('handshake:rider_verify', {
        ride_id: rideId,
        rider_id: riderId,
        verification_code: riderOTP,
        handshake_token: otpSyncToken
      });

      setHandshakeProgress(100);
      await new Promise((resolve) => {
        socketRef.once('handshake:rider_verified', () => {
          resolve(null);
        });
      });

      // Complete handshake
      await completeHandshake();
    } catch (error: any) {
      Alert.alert('Verification Failed', error.message);
    } finally {
      setLoading(false);
    }
  };

  const completeHandshake = async () => {
    try {
      const response = await fetch(`${apiUrl}/rides/${rideId}/complete-handshake`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          handshake_token: otpSyncToken,
          driver_id: driverId,
          rider_id: riderId
        })
      });

      if (!response.ok) throw new Error('Handshake completion failed');

      setCurrentStep('complete');
      Vibration.vibrate([200, 100, 200]);
      onHandshakeComplete();
    } catch (error: any) {
      Alert.alert('Error', error.message);
    }
  };

  const distance = calculateDistance(driverLocation, riderLocation);

  return (
    <Modal visible={true} transparent={true} animationType="slide">
      <View style={styles.handshakeContainer}>
        {/* Progress Bar */}
        <View style={styles.progressContainer}>
          <View style={[styles.progressBar, { width: `${handshakeProgress}%` }]} />
        </View>

        {currentStep === 'arrival' && (
          <View style={styles.stepContainer}>
            <Text style={styles.stepTitle}>🚗 Driver Arriving</Text>

            <View style={styles.driverCard}>
              <Text style={styles.driverName}>{driverName}</Text>
              <Text style={styles.driverInfo}>📞 {driverPhone}</Text>
              <Text style={styles.driverInfo}>🚗 {driverVehicle}</Text>
              <View style={styles.ratingContainer}>
                <Text style={styles.rating}>⭐ {driverRating.toFixed(1)}</Text>
              </View>
            </View>

            <View style={styles.distanceContainer}>
              <Text style={styles.distanceText}>
                {distance.toFixed(1)} km away
              </Text>
              <Text style={styles.etaText}>Arriving in ~{Math.ceil(distance * 2)} min</Text>
            </View>

            <TouchableOpacity
              style={styles.confirmButton}
              onPress={generateHandshakeOTP}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="white" />
              ) : (
                <Text style={styles.buttonText}>✓ Ready to Meet</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity style={styles.cancelButton} onPress={onCancel}>
              <Text style={styles.cancelButtonText}>Cancel Ride</Text>
            </TouchableOpacity>
          </View>
        )}

        {currentStep === 'identification' && (
          <View style={styles.stepContainer}>
            <Text style={styles.stepTitle}>🆔 Verify Identities</Text>

            {/* Driver Identification */}
            <View style={styles.identificationCard}>
              <Text style={styles.identificationLabel}>Driver Verification Code</Text>
              <Text style={styles.identificationSubtext}>
                Driver: {driverName} - Confirm with code
              </Text>
              <TextInput
                style={styles.identificationInput}
                placeholder="Enter 4-digit code"
                value={driverOTP}
                onChangeText={setDriverOTP}
                keyboardType="numeric"
                maxLength={4}
                editable={!loading}
              />
            </View>

            {/* Rider Identification */}
            <View style={styles.identificationCard}>
              <Text style={styles.identificationLabel}>Rider Verification Code</Text>
              <Text style={styles.identificationSubtext}>
                You: {riderName} - Confirm with code
              </Text>
              <TextInput
                style={styles.identificationInput}
                placeholder="Enter 4-digit code"
                value={riderOTP}
                onChangeText={setRiderOTP}
                keyboardType="numeric"
                maxLength={4}
                editable={!loading}
              />
            </View>

            <TouchableOpacity
              style={[styles.confirmButton, loading && styles.buttonDisabled]}
              onPress={() => {
                verifyDriverId();
                verifyRiderId();
              }}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="white" />
              ) : (
                <Text style={styles.buttonText}>✓ Verify Both</Text>
              )}
            </TouchableOpacity>
          </View>
        )}

        {currentStep === 'sync' && (
          <View style={styles.stepContainer}>
            <Text style={styles.stepTitle}>🔄 OTP Sync</Text>

            <View style={styles.syncCard}>
              <Text style={styles.syncTitle}>Synchronizing Handshake...</Text>
              <ActivityIndicator size="large" color="#4285F4" style={{ marginVertical: 20 }} />
              <Text style={styles.syncText}>
                Driver and rider identities being verified
              </Text>
              <Text style={styles.syncText}>
                Sync token: {otpSyncToken.substring(0, 8)}...
              </Text>
            </View>
          </View>
        )}

        {currentStep === 'complete' && (
          <View style={styles.stepContainer}>
            <Text style={styles.stepTitle}>✅ Handshake Complete!</Text>

            <View style={styles.completeCard}>
              <Text style={styles.completionText}>✓ Driver Verified</Text>
              <Text style={styles.completionText}>✓ Rider Verified</Text>
              <Text style={styles.completionText}>✓ OTP Synchronized</Text>
              <Text style={styles.completionText}>✓ Ready to Start Ride</Text>
            </View>

            <View style={styles.summaryCard}>
              <Text style={styles.summaryTitle}>Ride Summary</Text>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Driver:</Text>
                <Text style={styles.summaryValue}>{driverName}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Vehicle:</Text>
                <Text style={styles.summaryValue}>{driverVehicle}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Status:</Text>
                <Text style={[styles.summaryValue, { color: 'green' }]}>Ready</Text>
              </View>
            </View>

            <TouchableOpacity
              style={styles.confirmButton}
              onPress={() => {
                socketRef.disconnect();
                onHandshakeComplete();
              }}
            >
              <Text style={styles.buttonText}>Start Ride 🚗</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </Modal>
  );
}

// Helper function to calculate distance
function calculateDistance(
  coord1: { latitude: number; longitude: number },
  coord2: { latitude: number; longitude: number }
): number {
  const R = 6371; // Earth's radius in km
  const dLat = toRad(coord2.latitude - coord1.latitude);
  const dLng = toRad(coord2.longitude - coord1.longitude);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(coord1.latitude)) * Math.cos(toRad(coord2.latitude)) *
    Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function toRad(degrees: number): number {
  return degrees * (Math.PI / 180);
}

const styles = StyleSheet.create({
  otpContainer: {
    padding: 20,
    backgroundColor: '#f5f5f5',
    borderRadius: 12
  },
  otpTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 5,
    color: '#333'
  },
  otpSubtitle: {
    fontSize: 13,
    color: '#666',
    marginBottom: 20
  },
  otpInput: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 15,
    paddingVertical: 12,
    fontSize: 18,
    fontWeight: '600',
    letterSpacing: 10,
    marginBottom: 10,
    backgroundColor: 'white'
  },
  timerText: {
    fontSize: 12,
    color: '#FF6B35',
    fontWeight: '600',
    marginBottom: 10,
    textAlign: 'center'
  },
  resendText: {
    color: '#4285F4',
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 10
  },
  attemptsText: {
    fontSize: 11,
    color: '#999',
    textAlign: 'center',
    marginTop: 10
  },
  button: {
    backgroundColor: '#4285F4',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginVertical: 10
  },
  buttonDisabled: {
    opacity: 0.6
  },
  buttonText: {
    color: 'white',
    fontWeight: '600',
    fontSize: 14
  },
  handshakeContainer: {
    flex: 1,
    backgroundColor: '#f5f5f5'
  },
  progressContainer: {
    height: 4,
    backgroundColor: '#e0e0e0',
    overflow: 'hidden'
  },
  progressBar: {
    height: '100%',
    backgroundColor: '#4CAF50'
  },
  stepContainer: {
    flex: 1,
    padding: 20,
    justifyContent: 'center'
  },
  stepTitle: {
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 30,
    textAlign: 'center',
    color: '#333'
  },
  driverCard: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 20,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 3
  },
  driverName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#333',
    marginBottom: 10
  },
  driverInfo: {
    fontSize: 13,
    color: '#666',
    marginBottom: 5
  },
  ratingContainer: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#eee'
  },
  rating: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FF9800'
  },
  distanceContainer: {
    backgroundColor: '#E3F2FD',
    borderRadius: 8,
    padding: 15,
    marginBottom: 20,
    borderLeftWidth: 4,
    borderLeftColor: '#4285F4'
  },
  distanceText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4285F4'
  },
  etaText: {
    fontSize: 12,
    color: '#666',
    marginTop: 5
  },
  confirmButton: {
    backgroundColor: '#4CAF50',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    marginBottom: 10
  },
  cancelButton: {
    backgroundColor: '#f5f5f5',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ddd'
  },
  cancelButtonText: {
    color: '#FF6B35',
    fontWeight: '600'
  },
  identificationCard: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 15,
    marginBottom: 15,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 3
  },
  identificationLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 5
  },
  identificationSubtext: {
    fontSize: 12,
    color: '#666',
    marginBottom: 10
  },
  identificationInput: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 5,
    backgroundColor: '#f9f9f9'
  },
  syncCard: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 30,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 3
  },
  syncTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333'
  },
  syncText: {
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
    marginTop: 10
  },
  completeCard: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 20,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 3
  },
  completionText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#4CAF50',
    marginVertical: 8
  },
  summaryCard: {
    backgroundColor: 'white',
    borderRadius: 12,
    padding: 15,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 3
  },
  summaryTitle: {
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 12,
    color: '#333'
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#eee'
  },
  summaryLabel: {
    fontSize: 12,
    color: '#666'
  },
  summaryValue: {
    fontSize: 12,
    fontWeight: '600',
    color: '#333'
  }
});

export default OTPVerification;
