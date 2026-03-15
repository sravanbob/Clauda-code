import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  SafeAreaView,
  Modal,
  Linking,
  Dimensions,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';

const { width, height } = Dimensions.get('window');

interface ChatMessage {
  id: string;
  type: 'rider' | 'driver';
  message: string;
  timestamp: Date;
  isSystemMessage?: boolean;
  isPredefined?: boolean;
}

interface RideChat {
  rideId: string;
  riderId: string;
  driverId: string;
  riderName: string;
  driverName: string;
  riderPhone: string;
  driverPhone: string;
  rideStatus: 'accepted' | 'arrived' | 'otp_verification' | 'started' | 'completed';
  messages: ChatMessage[];
}

/**
 * Predefined Messages - Like Zap Ride
 */
const RIDER_PREDEFINED_MESSAGES = [
  "I'm waiting at the pickup location",
  "I'm running 5 minutes late",
  "Please call me when you arrive",
  "I'm inside the building",
  "Cancel the ride please",
];

const DRIVER_PREDEFINED_MESSAGES = [
  "I'm on the way, 5 min away",
  "I'm on the way, 3 min away",
  "I've arrived at the pickup location",
  "Please come out, I'm here",
  "I'm calling you now",
  "Don't cancel, I'm on the way",
];

/**
 * Rider-Driver Chat Screen
 * Shows chat bubble messages with OTP verification flow
 */
export function RiderDriverChat({
  rideId,
  userId,
  userType,
  riderName,
  driverName,
  riderPhone,
  driverPhone,
  rideStatus,
  onOTPVerified,
  onStartRide,
  socket,
  apiUrl = 'http://localhost:3000'
}: {
  rideId: string;
  userId: string;
  userType: 'rider' | 'driver';
  riderName: string;
  driverName: string;
  riderPhone: string;
  driverPhone: string;
  rideStatus: string;
  onOTPVerified: () => void;
  onStartRide: () => void;
  socket: any;
  apiUrl?: string;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputMessage, setInputMessage] = useState('');
  const [showPredefinedMessages, setShowPredefinedMessages] = useState(false);
  const [showOTPModal, setShowOTPModal] = useState(rideStatus === 'otp_verification');
  const [otpInput, setOtpInput] = useState('');
  const [correctOTP, setCorrectOTP] = useState('');
  const [driverOTP, setDriverOTP] = useState<string | null>(null);
  const flatListRef = useRef<FlatList>(null);

  // Generate OTP when ride arrives at pickup
  useEffect(() => {
    if (rideStatus === 'otp_verification' && userType === 'driver') {
      generateOTP();
    }
  }, [rideStatus, userType]);

  // Listen for incoming messages
  useEffect(() => {
    socket.on('chat:new_message', (data: any) => {
      const newMessage: ChatMessage = {
        id: Math.random().toString(),
        type: data.type,
        message: data.message,
        timestamp: new Date(),
        isPredefined: data.isPredefined
      };
      setMessages((prev) => [...prev, newMessage]);
      flatListRef.current?.scrollToEnd({ animated: true });
    });

    socket.on('chat:system_message', (data: any) => {
      const systemMessage: ChatMessage = {
        id: Math.random().toString(),
        type: data.type,
        message: data.message,
        timestamp: new Date(),
        isSystemMessage: true
      };
      setMessages((prev) => [...prev, systemMessage]);
      flatListRef.current?.scrollToEnd({ animated: true });
    });

    socket.on('driver:arrived', () => {
      const arrivedMessage: ChatMessage = {
        id: Math.random().toString(),
        type: 'driver',
        message: `${driverName} has arrived at the pickup location`,
        timestamp: new Date(),
        isSystemMessage: true
      };
      setMessages((prev) => [...prev, arrivedMessage]);
      flatListRef.current?.scrollToEnd({ animated: true });
    });

    return () => {
      socket.off('chat:new_message');
      socket.off('chat:system_message');
      socket.off('driver:arrived');
    };
  }, [socket, driverName]);

  const generateOTP = () => {
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    setCorrectOTP(otp);
    setDriverOTP(otp);

    // Send OTP to rider
    socket.emit('chat:send_otp', {
      ride_id: rideId,
      otp: otp,
      recipient: 'rider'
    });

    // Show OTP to driver
    const otpMessage: ChatMessage = {
      id: Math.random().toString(),
      type: 'driver',
      message: `OTP for verification: ${otp}`,
      timestamp: new Date(),
      isSystemMessage: true
    };
    setMessages((prev) => [...prev, otpMessage]);
  };

  const handleSendMessage = (predefinedMessage?: string) => {
    const messageToSend = predefinedMessage || inputMessage;

    if (!messageToSend.trim()) return;

    const newMessage: ChatMessage = {
      id: Math.random().toString(),
      type: userType,
      message: messageToSend,
      timestamp: new Date(),
      isPredefined: !!predefinedMessage
    };

    setMessages((prev) => [...prev, newMessage]);
    flatListRef.current?.scrollToEnd({ animated: true });

    // Emit to socket
    socket.emit('chat:send_message', {
      ride_id: rideId,
      type: userType,
      message: messageToSend,
      isPredefined: !!predefinedMessage,
      recipientId: userType === 'rider' ? driverId : riderId
    });

    setInputMessage('');
    setShowPredefinedMessages(false);
  };

  const handleCallUser = (phone: string, name: string) => {
    const phoneUrl = `tel:${phone}`;
    Linking.openURL(phoneUrl);

    // Log call in chat
    const callMessage: ChatMessage = {
      id: Math.random().toString(),
      type: userType,
      message: `Called ${name}`,
      timestamp: new Date(),
      isSystemMessage: true
    };
    setMessages((prev) => [...prev, callMessage]);
  };

  const handleVerifyOTP = () => {
    if (otpInput === correctOTP) {
      setShowOTPModal(false);
      onOTPVerified();

      // Add success message
      const verifyMessage: ChatMessage = {
        id: Math.random().toString(),
        type: 'driver',
        message: 'OTP verified! Ride started.',
        timestamp: new Date(),
        isSystemMessage: true
      };
      setMessages((prev) => [...prev, verifyMessage]);

      // Start ride
      onStartRide();
    }
  };

  const recipientPhone = userType === 'rider' ? driverPhone : riderPhone;
  const recipientName = userType === 'rider' ? driverName : riderName;

  return (
    <SafeAreaView style={styles.container}>
      {/* Header with Phone & Name */}
      <LinearGradient colors={['#0066CC', '#0052A3']} style={styles.header}>
        <View style={styles.headerContent}>
          <View style={styles.nameContainer}>
            <Text style={styles.nameText}>
              {userType === 'rider' ? `🚙 ${driverName}` : `👤 ${riderName}`}
            </Text>
            <Text style={styles.statusText}>
              {rideStatus === 'arrived' && 'Driver has arrived'}
              {rideStatus === 'otp_verification' && 'Verify OTP to start ride'}
              {rideStatus === 'started' && 'Ride in progress'}
            </Text>
          </View>

          {/* Call Button */}
          <TouchableOpacity
            style={styles.callButton}
            onPress={() => handleCallUser(recipientPhone, recipientName)}
          >
            <Text style={styles.callIcon}>📞</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>

      {/* Messages */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.messagesContainer}
      >
        <FlatList
          ref={flatListRef}
          data={messages}
          keyExtractor={(item) => item.id}
          renderItem={({ item }) => (
            <ChatBubble
              message={item}
              isOwnMessage={item.type === userType}
              isSystemMessage={item.isSystemMessage}
            />
          )}
          onContentSizeChange={() =>
            flatListRef.current?.scrollToEnd({ animated: true })
          }
          scrollEnabled={true}
          contentContainerStyle={styles.messagesList}
        />
      </KeyboardAvoidingView>

      {/* Input Area */}
      {!showOTPModal && (
        <View style={styles.inputArea}>
          {/* Predefined Messages */}
          {showPredefinedMessages && (
            <View style={styles.predefinedMessagesContainer}>
              <FlatList
                data={
                  userType === 'rider'
                    ? RIDER_PREDEFINED_MESSAGES
                    : DRIVER_PREDEFINED_MESSAGES
                }
                keyExtractor={(item, index) => index.toString()}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={styles.predefinedMessageButton}
                    onPress={() => handleSendMessage(item)}
                  >
                    <Text style={styles.predefinedMessageText}>{item}</Text>
                  </TouchableOpacity>
                )}
                scrollEnabled={false}
              />
            </View>
          )}

          {/* Message Input */}
          <View style={styles.inputRow}>
            <TouchableOpacity
              style={styles.predefiedButton}
              onPress={() => setShowPredefinedMessages(!showPredefinedMessages)}
            >
              <Text style={styles.predefinedButtonIcon}>💬</Text>
            </TouchableOpacity>

            <TextInput
              style={styles.input}
              placeholder="Type a message..."
              value={inputMessage}
              onChangeText={setInputMessage}
              placeholderTextColor="#999"
              multiline={true}
              maxHeight={80}
            />

            <TouchableOpacity
              style={styles.sendButton}
              onPress={() => handleSendMessage()}
            >
              <Text style={styles.sendIcon}>➤</Text>
            </TouchableOpacity>
          </View>

          {/* Phone Display */}
          <View style={styles.phoneDisplay}>
            <Text style={styles.phoneLabel}>
              {userType === 'rider' ? '🚙 Driver' : '👤 Rider'}
            </Text>
            <TouchableOpacity onPress={() => handleCallUser(recipientPhone, recipientName)}>
              <Text style={styles.phoneNumber}>{recipientPhone}</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* OTP Verification Modal */}
      <OTPVerificationModal
        visible={showOTPModal}
        userType={userType}
        onVerify={handleVerifyOTP}
        otpInput={otpInput}
        setOtpInput={setOtpInput}
        riderPhone={riderPhone}
        driverPhone={driverPhone}
        driverOTP={driverOTP}
      />
    </SafeAreaView>
  );
}

/**
 * Chat Bubble Component
 */
function ChatBubble({
  message,
  isOwnMessage,
  isSystemMessage,
}: {
  message: ChatMessage;
  isOwnMessage: boolean;
  isSystemMessage?: boolean;
}) {
  if (isSystemMessage) {
    return (
      <View style={styles.systemMessageContainer}>
        <Text style={styles.systemMessageText}>{message.message}</Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.chatBubbleContainer,
        isOwnMessage ? styles.ownMessage : styles.otherMessage,
      ]}
    >
      <View
        style={[
          styles.chatBubble,
          isOwnMessage ? styles.ownBubble : styles.otherBubble,
        ]}
      >
        <Text
          style={[
            styles.chatText,
            isOwnMessage ? styles.ownText : styles.otherText,
          ]}
        >
          {message.message}
        </Text>
        {message.isPredefined && (
          <Text style={styles.predefinedBadge}>Suggested</Text>
        )}
      </View>
      <Text style={styles.timestamp}>
        {message.timestamp.toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })}
      </Text>
    </View>
  );
}

/**
 * OTP Verification Modal
 */
function OTPVerificationModal({
  visible,
  userType,
  onVerify,
  otpInput,
  setOtpInput,
  riderPhone,
  driverPhone,
  driverOTP,
}: {
  visible: boolean;
  userType: 'rider' | 'driver';
  onVerify: () => void;
  otpInput: string;
  setOtpInput: (value: string) => void;
  riderPhone: string;
  driverPhone: string;
  driverOTP: string | null;
}) {
  return (
    <Modal visible={visible} transparent={true} animationType="fade">
      <BlurView intensity={90} style={styles.otpModalBlur}>
        <View style={styles.otpModalContainer}>
          <LinearGradient
            colors={['#0066CC', '#0052A3']}
            style={styles.otpModalGradient}
          >
            {userType === 'rider' ? (
              // Rider sees OTP from driver
              <View style={styles.otpContent}>
                <Text style={styles.otpTitle}>Verify to Start Ride</Text>
                <Text style={styles.otpSubtitle}>
                  Driver will share a 6-digit OTP
                </Text>

                <View style={styles.otpInputContainer}>
                  <TextInput
                    style={styles.otpInput}
                    placeholder="Enter OTP"
                    value={otpInput}
                    onChangeText={setOtpInput}
                    keyboardType="numeric"
                    maxLength={6}
                    placeholderTextColor="#fff"
                  />
                </View>

                <Text style={styles.otpHint}>
                  Ask driver for the 6-digit code
                </Text>

                <LinearGradient
                  colors={['#4CAF50', '#45a049']}
                  style={styles.verifyButtonGradient}
                >
                  <TouchableOpacity
                    style={styles.verifyButton}
                    onPress={onVerify}
                    disabled={otpInput.length !== 6}
                  >
                    <Text style={styles.verifyButtonText}>Verify OTP</Text>
                  </TouchableOpacity>
                </LinearGradient>
              </View>
            ) : (
              // Driver sees OTP to share
              <View style={styles.otpContent}>
                <Text style={styles.otpTitle}>Share This OTP</Text>
                <Text style={styles.otpSubtitle}>
                  Share this code with the rider
                </Text>

                <View style={styles.otpDisplayContainer}>
                  <Text style={styles.otpDisplay}>{driverOTP}</Text>
                </View>

                <Text style={styles.otpHint}>
                  Rider will enter this to verify
                </Text>

                <View style={styles.otpInstructions}>
                  <Text style={styles.instructionItem}>
                    ✓ Call the rider first
                  </Text>
                  <Text style={styles.instructionItem}>
                    ✓ Share this OTP over call
                  </Text>
                  <Text style={styles.instructionItem}>
                    ✓ Once verified, start the ride
                  </Text>
                </View>

                <View style={styles.phonesDisplay}>
                  <View style={styles.phoneItem}>
                    <Text style={styles.phoneItemLabel}>Rider</Text>
                    <Text style={styles.phoneItemNumber}>{riderPhone}</Text>
                  </View>
                  <View style={styles.phoneItem}>
                    <Text style={styles.phoneItemLabel}>Your Number</Text>
                    <Text style={styles.phoneItemNumber}>{driverPhone}</Text>
                  </View>
                </View>
              </View>
            )}
          </LinearGradient>
        </View>
      </BlurView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff'
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  headerContent: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  nameContainer: {
    flex: 1
  },
  nameText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 4
  },
  statusText: {
    fontSize: 12,
    color: '#E0E7FF'
  },
  callButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 12
  },
  callIcon: {
    fontSize: 24
  },
  messagesContainer: {
    flex: 1
  },
  messagesList: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 12
  },
  chatBubbleContainer: {
    marginVertical: 4,
    alignItems: 'flex-start'
  },
  ownMessage: {
    alignItems: 'flex-end'
  },
  otherMessage: {
    alignItems: 'flex-start'
  },
  chatBubble: {
    maxWidth: '80%',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
    marginVertical: 2
  },
  ownBubble: {
    backgroundColor: '#0066CC',
    borderBottomRightRadius: 4
  },
  otherBubble: {
    backgroundColor: '#f0f0f0',
    borderBottomLeftRadius: 4
  },
  chatText: {
    fontSize: 14,
    lineHeight: 18
  },
  ownText: {
    color: '#fff'
  },
  otherText: {
    color: '#333'
  },
  predefinedBadge: {
    fontSize: 10,
    color: '#ccc',
    marginTop: 4,
    fontStyle: 'italic'
  },
  timestamp: {
    fontSize: 10,
    color: '#999',
    marginTop: 4
  },
  systemMessageContainer: {
    alignItems: 'center',
    marginVertical: 8,
    paddingHorizontal: 12
  },
  systemMessageText: {
    fontSize: 12,
    color: '#666',
    fontStyle: 'italic',
    textAlign: 'center',
    backgroundColor: '#f5f5f5',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8
  },
  inputArea: {
    borderTopWidth: 1,
    borderTopColor: '#f0f0f0',
    paddingHorizontal: 12,
    paddingVertical: 12
  },
  predefinedMessagesContainer: {
    marginBottom: 12,
    backgroundColor: '#f9f9f9',
    borderRadius: 12,
    padding: 8,
    maxHeight: 200
  },
  predefinedMessageButton: {
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    marginBottom: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#0066CC'
  },
  predefinedMessageText: {
    fontSize: 13,
    color: '#333',
    fontWeight: '500'
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    marginBottom: 12
  },
  predefiedButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#f0f0f0',
    justifyContent: 'center',
    alignItems: 'center'
  },
  predefinedButtonIcon: {
    fontSize: 20
  },
  input: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: '#ddd',
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14,
    maxHeight: 80,
    backgroundColor: '#f9f9f9'
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#0066CC',
    justifyContent: 'center',
    alignItems: 'center'
  },
  sendIcon: {
    fontSize: 20,
    color: '#fff'
  },
  phoneDisplay: {
    backgroundColor: '#f5f5f5',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center'
  },
  phoneLabel: {
    fontSize: 12,
    color: '#666',
    fontWeight: '600'
  },
  phoneNumber: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0066CC',
    textDecorationLine: 'underline'
  },
  otpModalBlur: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  otpModalContainer: {
    width: '90%',
    borderRadius: 24,
    overflow: 'hidden'
  },
  otpModalGradient: {
    paddingVertical: 40,
    paddingHorizontal: 24,
    alignItems: 'center'
  },
  otpContent: {
    width: '100%',
    alignItems: 'center'
  },
  otpTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 8
  },
  otpSubtitle: {
    fontSize: 14,
    color: '#E0E7FF',
    marginBottom: 24,
    textAlign: 'center'
  },
  otpInputContainer: {
    width: '100%',
    marginBottom: 20
  },
  otpInput: {
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.3)',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 28,
    fontWeight: '700',
    color: '#fff',
    textAlign: 'center',
    letterSpacing: 8,
    backgroundColor: 'rgba(255,255,255,0.1)'
  },
  otpDisplayContainer: {
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderRadius: 16,
    paddingHorizontal: 32,
    paddingVertical: 24,
    marginBottom: 24
  },
  otpDisplay: {
    fontSize: 48,
    fontWeight: '700',
    color: '#fff',
    letterSpacing: 8,
    textAlign: 'center'
  },
  otpHint: {
    fontSize: 12,
    color: '#E0E7FF',
    marginBottom: 24,
    textAlign: 'center'
  },
  verifyButtonGradient: {
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden'
  },
  verifyButton: {
    paddingVertical: 16,
    alignItems: 'center'
  },
  verifyButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700'
  },
  otpInstructions: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
    marginBottom: 24,
    width: '100%'
  },
  instructionItem: {
    fontSize: 13,
    color: '#E0E7FF',
    marginBottom: 8,
    fontWeight: '500'
  },
  phonesDisplay: {
    width: '100%',
    flexDirection: 'row',
    gap: 12,
    marginTop: 20
  },
  phoneItem: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    alignItems: 'center'
  },
  phoneItemLabel: {
    fontSize: 11,
    color: '#E0E7FF',
    marginBottom: 4,
    fontWeight: '600'
  },
  phoneItemNumber: {
    fontSize: 14,
    color: '#fff',
    fontWeight: '700'
  }
});

export default RiderDriverChat;
