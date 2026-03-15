import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  Image,
  ScrollView,
  SafeAreaView,
  ActivityIndicator,
  Switch,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Biometrics from 'react-native-biometrics';

const { width, height } = Dimensions.get('window');

/**
 * Complete Login Flow - Zap Ride Style
 * Supports:
 * - Phone login
 * - Password login
 * - Biometric login
 * - Rider/Driver toggle
 * - Sign up flow
 */
export function LoginScreen({
  onLoginSuccess,
  apiUrl = 'http://localhost:3000'
}: {
  onLoginSuccess: (token: string, user: any) => void;
  apiUrl?: string;
}) {
  const [tab, setTab] = useState<'login' | 'signup'>('login');
  const [userType, setUserType] = useState<'rider' | 'driver'>('rider');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  const handleLogin = async () => {
    if (!phone || !password) {
      Alert.alert('Error', 'Please fill all fields');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${apiUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: phone.startsWith('+') ? phone : `+91${phone}`,
          password
        })
      });

      const data = await response.json();

      if (!response.ok) throw new Error(data.error);

      // Store token
      localStorage.setItem('token', data.token);
      localStorage.setItem('userId', data.user.id);
      localStorage.setItem('userRole', data.user.role);

      if (rememberMe) {
        localStorage.setItem('phone', phone);
      }

      onLoginSuccess(data.token, data.user);
    } catch (error: any) {
      Alert.alert('Login Failed', error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async () => {
    if (!phone || !password || !name) {
      Alert.alert('Error', 'Please fill all fields');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${apiUrl}/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone: phone.startsWith('+') ? phone : `+91${phone}`,
          password,
          name,
          role: userType
        })
      });

      const data = await response.json();

      if (!response.ok) throw new Error(data.error);

      localStorage.setItem('token', data.token);
      localStorage.setItem('userId', data.user.id);
      localStorage.setItem('userRole', data.user.role);

      onLoginSuccess(data.token, data.user);
    } catch (error: any) {
      Alert.alert('Signup Failed', error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleBiometricLogin = async () => {
    try {
      const biometricAvailable = await Biometrics.isSensorAvailable();
      
      if (!biometricAvailable) {
        Alert.alert('Biometric not available');
        return;
      }

      const result = await Biometrics.simplePrompt({
        promptMessage: 'Authenticate to login'
      });

      if (result.success) {
        // Retrieve saved credentials and login
        const savedPhone = localStorage.getItem('phone');
        const savedPassword = localStorage.getItem('password');

        if (savedPhone && savedPassword) {
          setPhone(savedPhone);
          setPassword(savedPassword);
          // Trigger login with saved credentials
          handleLogin();
        }
      }
    } catch (error) {
      console.error('Biometric error:', error);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1 }}
      >
        <ScrollView showsVerticalScrollIndicator={false}>
          <LinearGradient colors={['#0066CC', '#0052A3']} style={styles.header}>
            {/* Logo */}
            <View style={styles.logoContainer}>
              <Text style={styles.logo}>🚗</Text>
              <Text style={styles.appName}>ZapRide</Text>
              <Text style={styles.tagline}>Quick. Safe. Reliable.</Text>
            </View>
          </LinearGradient>

          <View style={styles.content}>
            {/* User Type Toggle */}
            <View style={styles.userTypeContainer}>
              <TouchableOpacity
                style={[styles.userTypeButton, userType === 'rider' && styles.userTypeButtonActive]}
                onPress={() => setUserType('rider')}
              >
                <Text style={[styles.userTypeText, userType === 'rider' && styles.userTypeTextActive]}>
                  🧑 Rider
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.userTypeButton, userType === 'driver' && styles.userTypeButtonActive]}
                onPress={() => setUserType('driver')}
              >
                <Text style={[styles.userTypeText, userType === 'driver' && styles.userTypeTextActive]}>
                  🚙 Driver
                </Text>
              </TouchableOpacity>
            </View>

            {/* Tab Toggle */}
            <View style={styles.tabContainer}>
              <TouchableOpacity
                style={[styles.tab, tab === 'login' && styles.tabActive]}
                onPress={() => setTab('login')}
              >
                <Text style={[styles.tabText, tab === 'login' && styles.tabTextActive]}>
                  Login
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.tab, tab === 'signup' && styles.tabActive]}
                onPress={() => setTab('signup')}
              >
                <Text style={[styles.tabText, tab === 'signup' && styles.tabTextActive]}>
                  Sign Up
                </Text>
              </TouchableOpacity>
            </View>

            {/* Login Form */}
            {tab === 'login' && (
              <View style={styles.formContainer}>
                {/* Phone Input */}
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Phone Number</Text>
                  <View style={styles.phoneInputContainer}>
                    <Text style={styles.countryCode}>+91</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Enter phone number"
                      keyboardType="phone-pad"
                      value={phone}
                      onChangeText={setPhone}
                      editable={!loading}
                      maxLength={10}
                      placeholderTextColor="#999"
                    />
                  </View>
                </View>

                {/* Password Input */}
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Password</Text>
                  <View style={styles.passwordInputContainer}>
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      placeholder="Enter password"
                      secureTextEntry={!showPassword}
                      value={password}
                      onChangeText={setPassword}
                      editable={!loading}
                      placeholderTextColor="#999"
                    />
                    <TouchableOpacity
                      onPress={() => setShowPassword(!showPassword)}
                      style={styles.eyeIcon}
                    >
                      <Text>{showPassword ? '👁️' : '👁️‍🗨️'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Remember Me */}
                <View style={styles.rememberContainer}>
                  <Switch
                    value={rememberMe}
                    onValueChange={setRememberMe}
                    trackColor={{ false: '#e0e0e0', true: '#0066CC' }}
                  />
                  <Text style={styles.rememberText}>Remember me</Text>
                </View>

                {/* Login Button */}
                <LinearGradient
                  colors={['#0066CC', '#0052A3']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.loginButtonGradient}
                >
                  <TouchableOpacity
                    style={styles.loginButton}
                    onPress={handleLogin}
                    disabled={loading}
                  >
                    {loading ? (
                      <ActivityIndicator color="white" />
                    ) : (
                      <Text style={styles.loginButtonText}>Login</Text>
                    )}
                  </TouchableOpacity>
                </LinearGradient>

                {/* Biometric Login */}
                <TouchableOpacity
                  style={styles.biometricButton}
                  onPress={handleBiometricLogin}
                >
                  <Text style={styles.biometricIcon}>👆</Text>
                  <Text style={styles.biometricText}>Use Biometric</Text>
                </TouchableOpacity>

                {/* Forgot Password */}
                <TouchableOpacity style={styles.forgotContainer}>
                  <Text style={styles.forgotText}>Forgot Password?</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* Signup Form */}
            {tab === 'signup' && (
              <View style={styles.formContainer}>
                {/* Name Input */}
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Full Name</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Enter your name"
                    value={name}
                    onChangeText={setName}
                    editable={!loading}
                    placeholderTextColor="#999"
                  />
                </View>

                {/* Phone Input */}
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Phone Number</Text>
                  <View style={styles.phoneInputContainer}>
                    <Text style={styles.countryCode}>+91</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Enter phone number"
                      keyboardType="phone-pad"
                      value={phone}
                      onChangeText={setPhone}
                      editable={!loading}
                      maxLength={10}
                      placeholderTextColor="#999"
                    />
                  </View>
                </View>

                {/* Password Input */}
                <View style={styles.inputGroup}>
                  <Text style={styles.label}>Password</Text>
                  <View style={styles.passwordInputContainer}>
                    <TextInput
                      style={[styles.input, { flex: 1 }]}
                      placeholder="Enter password"
                      secureTextEntry={!showPassword}
                      value={password}
                      onChangeText={setPassword}
                      editable={!loading}
                      placeholderTextColor="#999"
                    />
                    <TouchableOpacity
                      onPress={() => setShowPassword(!showPassword)}
                      style={styles.eyeIcon}
                    >
                      <Text>{showPassword ? '👁️' : '👁️‍🗨️'}</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* T&C */}
                <Text style={styles.tncText}>
                  By signing up, you agree to our{' '}
                  <Text style={styles.tncLink}>Terms & Conditions</Text>
                </Text>

                {/* Signup Button */}
                <LinearGradient
                  colors={['#0066CC', '#0052A3']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.loginButtonGradient}
                >
                  <TouchableOpacity
                    style={styles.loginButton}
                    onPress={handleSignup}
                    disabled={loading}
                  >
                    {loading ? (
                      <ActivityIndicator color="white" />
                    ) : (
                      <Text style={styles.loginButtonText}>Sign Up</Text>
                    )}
                  </TouchableOpacity>
                </LinearGradient>
              </View>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff'
  },
  header: {
    paddingTop: 20,
    paddingBottom: 40,
    alignItems: 'center',
    borderBottomLeftRadius: 30,
    borderBottomRightRadius: 30
  },
  logoContainer: {
    alignItems: 'center'
  },
  logo: {
    fontSize: 60,
    marginBottom: 10
  },
  appName: {
    fontSize: 32,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 5
  },
  tagline: {
    fontSize: 14,
    color: '#E0E7FF',
    fontWeight: '500'
  },
  content: {
    padding: 20
  },
  userTypeContainer: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 30,
    backgroundColor: '#f5f5f5',
    borderRadius: 12,
    padding: 4
  },
  userTypeButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: 'transparent'
  },
  userTypeButtonActive: {
    backgroundColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 3,
    elevation: 3
  },
  userTypeText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666'
  },
  userTypeTextActive: {
    color: '#0066CC'
  },
  tabContainer: {
    flexDirection: 'row',
    gap: 0,
    marginBottom: 30,
    borderBottomWidth: 2,
    borderBottomColor: '#f0f0f0'
  },
  tab: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderBottomWidth: 3,
    borderBottomColor: 'transparent'
  },
  tabActive: {
    borderBottomColor: '#0066CC'
  },
  tabText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#999'
  },
  tabTextActive: {
    color: '#0066CC'
  },
  formContainer: {
    gap: 20
  },
  inputGroup: {
    marginBottom: 10
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8
  },
  input: {
    borderWidth: 1.5,
    borderColor: '#ddd',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#333',
    backgroundColor: '#f9f9f9'
  },
  phoneInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#ddd',
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: '#f9f9f9'
  },
  countryCode: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginRight: 8
  },
  passwordInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#ddd',
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: '#f9f9f9'
  },
  eyeIcon: {
    padding: 8
  },
  rememberContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginVertical: 10
  },
  rememberText: {
    fontSize: 14,
    color: '#666'
  },
  loginButtonGradient: {
    borderRadius: 12,
    overflow: 'hidden',
    marginTop: 10
  },
  loginButton: {
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center'
  },
  loginButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700'
  },
  biometricButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderWidth: 2,
    borderColor: '#0066CC',
    borderRadius: 12,
    marginTop: 10
  },
  biometricIcon: {
    fontSize: 20
  },
  biometricText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0066CC'
  },
  forgotContainer: {
    alignItems: 'center',
    marginTop: 10
  },
  forgotText: {
    fontSize: 14,
    color: '#0066CC',
    fontWeight: '600'
  },
  tncText: {
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
    lineHeight: 18
  },
  tncLink: {
    color: '#0066CC',
    fontWeight: '600',
    textDecorationLine: 'underline'
  }
});

export default LoginScreen;
