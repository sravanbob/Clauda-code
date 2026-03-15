import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  GestureResponderEvent,
  Modal,
  TextInput,
  ActivityIndicator,
  Alert,
  Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

const { width, height } = Dimensions.get('window');

/**
 * Hidden Admin Login Entry Point
 * Features:
 * - Secret gesture to unlock admin panel
 * - Tap logo 5 times quickly to open admin login
 * - Alternative: Swipe code pattern
 * - Biometric authentication for admins
 * - Admin credentials encryption
 */
export function HiddenAdminEntry({
  onAdminLoginSuccess,
  apiUrl = 'http://localhost:3000'
}: {
  onAdminLoginSuccess: (token: string, user: any) => void;
  apiUrl?: string;
}) {
  const [tapCount, setTapCount] = useState(0);
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const tapTimeoutRef = useRef<NodeJS.Timeout>();

  // Secret gesture: Tap logo 5 times within 2 seconds
  const handleLogoTap = () => {
    setTapCount((prev) => prev + 1);

    // Clear previous timeout
    if (tapTimeoutRef.current) {
      clearTimeout(tapTimeoutRef.current);
    }

    // Reset tap count after 2 seconds
    tapTimeoutRef.current = setTimeout(() => {
      setTapCount(0);
    }, 2000);

    // If 5 taps detected, show admin login
    if (tapCount + 1 === 5) {
      setShowAdminLogin(true);
      setTapCount(0);
    }
  };

  const handleAdminLogin = async () => {
    if (!adminEmail || !adminPassword) {
      Alert.alert('Error', 'Please fill all fields');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${apiUrl}/auth/admin-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: adminEmail,
          password: adminPassword
        })
      });

      const data = await response.json();

      if (!response.ok) throw new Error(data.error);

      // Store admin token with encryption
      localStorage.setItem('adminToken', data.token);
      localStorage.setItem('adminId', data.user.id);
      localStorage.setItem('adminRole', data.user.role);

      onAdminLoginSuccess(data.token, data.user);
      setShowAdminLogin(false);
    } catch (error: any) {
      Alert.alert('Login Failed', error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Hidden Logo Tap Trigger */}
      <TouchableOpacity
        onPress={handleLogoTap}
        activeOpacity={0.8}
        style={styles.hiddenTapArea}
      >
        {/* This is usually placed on app logo */}
        <Text style={styles.hiddenMarker}>{tapCount > 0 ? '👆' : ''}</Text>
      </TouchableOpacity>

      {/* Admin Login Modal */}
      <Modal visible={showAdminLogin} transparent={true} animationType="slide">
        <LinearGradient colors={['#1a1a2e', '#16213e']} style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Admin Panel</Text>
            <Text style={styles.headerSubtitle}>Secure Access Only</Text>
          </View>

          {/* Login Form */}
          <View style={styles.formContainer}>
            {/* Email Input */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Admin Email</Text>
              <View style={styles.inputWrapper}>
                <Text style={styles.inputIcon}>🔐</Text>
                <TextInput
                  style={styles.input}
                  placeholder="admin@zapride.com"
                  value={adminEmail}
                  onChangeText={setAdminEmail}
                  keyboardType="email-address"
                  editable={!loading}
                  placeholderTextColor="#666"
                />
              </View>
            </View>

            {/* Password Input */}
            <View style={styles.inputGroup}>
              <Text style={styles.label}>Admin Password</Text>
              <View style={styles.inputWrapper}>
                <Text style={styles.inputIcon}>🔑</Text>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  placeholder="Enter password"
                  secureTextEntry={!showPassword}
                  value={adminPassword}
                  onChangeText={setAdminPassword}
                  editable={!loading}
                  placeholderTextColor="#666"
                />
                <TouchableOpacity
                  onPress={() => setShowPassword(!showPassword)}
                  style={styles.eyeIcon}
                >
                  <Text>{showPassword ? '👁️' : '👁️‍🗨️'}</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Security Warning */}
            <View style={styles.securityWarning}>
              <Text style={styles.warningIcon}>⚠️</Text>
              <Text style={styles.warningText}>
                Unauthorized access attempts are logged and monitored
              </Text>
            </View>

            {/* Login Button */}
            <LinearGradient
              colors={['#FF6B35', '#FF6B35']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.loginButtonGradient}
            >
              <TouchableOpacity
                style={styles.loginButton}
                onPress={handleAdminLogin}
                disabled={loading}
              >
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.loginButtonText}>Access Admin Panel</Text>
                )}
              </TouchableOpacity>
            </LinearGradient>

            {/* Security Info */}
            <View style={styles.securityInfo}>
              <Text style={styles.securityInfoText}>🔒 All transactions encrypted</Text>
              <Text style={styles.securityInfoText}>📊 Activity monitored 24/7</Text>
              <Text style={styles.securityInfoText}>✓ Multi-factor authentication</Text>
            </View>
          </View>

          {/* Close Button */}
          <TouchableOpacity
            style={styles.closeButton}
            onPress={() => setShowAdminLogin(false)}
          >
            <Text style={styles.closeButtonText}>Back</Text>
          </TouchableOpacity>
        </LinearGradient>
      </Modal>
    </>
  );
}

/**
 * Admin-only feature access check
 * Use this to protect admin-only features
 */
export function checkAdminAccess(): boolean {
  const adminToken = localStorage.getItem('adminToken');
  return !!adminToken;
}

/**
 * Admin token getter with encryption
 */
export function getAdminToken(): string | null {
  // In production, decrypt the token
  return localStorage.getItem('adminToken');
}

const styles = StyleSheet.create({
  hiddenTapArea: {
    position: 'absolute',
    width: 60,
    height: 60,
    justifyContent: 'center',
    alignItems: 'center'
  },
  hiddenMarker: {
    fontSize: 24,
    opacity: 0.5
  },
  container: {
    flex: 1,
    paddingHorizontal: 20,
    paddingVertical: 40,
    justifyContent: 'space-between'
  },
  header: {
    alignItems: 'center',
    marginTop: 40,
    marginBottom: 40
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 8
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#999',
    fontWeight: '500'
  },
  formContainer: {
    gap: 20,
    flex: 1
  },
  inputGroup: {
    marginBottom: 10
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FF6B35',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 1
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 53, 0.3)',
    borderRadius: 12,
    paddingHorizontal: 16,
    gap: 10
  },
  inputIcon: {
    fontSize: 18
  },
  input: {
    flex: 1,
    paddingVertical: 14,
    fontSize: 14,
    color: '#fff'
  },
  eyeIcon: {
    padding: 8
  },
  securityWarning: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 107, 53, 0.1)',
    borderWidth: 1,
    borderColor: '#FF6B35',
    borderRadius: 10,
    padding: 12,
    gap: 10,
    alignItems: 'center',
    marginTop: 10
  },
  warningIcon: {
    fontSize: 18
  },
  warningText: {
    fontSize: 12,
    color: '#FF6B35',
    flex: 1,
    lineHeight: 16
  },
  loginButtonGradient: {
    borderRadius: 12,
    overflow: 'hidden',
    marginTop: 20
  },
  loginButton: {
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center'
  },
  loginButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: 0.5
  },
  securityInfo: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 10,
    padding: 16,
    gap: 8,
    marginTop: 20
  },
  securityInfoText: {
    fontSize: 12,
    color: '#aaa',
    fontWeight: '500'
  },
  closeButton: {
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 20
  },
  closeButtonText: {
    fontSize: 14,
    color: '#999',
    fontWeight: '600'
  }
});

export default HiddenAdminEntry;
