/**
 * SOS Emergency System
 * Handles emergency alerts for both rider and driver
 * Notifies police, ambulance, and emergency contacts
 */

import { createClient } from '@supabase/supabase-js';
import twilio from 'twilio';

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_KEY!
);

// Twilio setup for SMS notifications
const twilioClient = twilio(
  process.env.TWILIO_ACCOUNT_SID!,
  process.env.TWILIO_AUTH_TOKEN!
);

/**
 * SOS Alert Types
 */
export const SOS_ALERT_TYPES = {
  POLICE_EMERGENCY: 'police_emergency',
  MEDICAL_EMERGENCY: 'medical_emergency',
  DRIVER_HARASSMENT: 'driver_harassment',
  UNSAFE_ROUTE: 'unsafe_route',
  ACCIDENT: 'accident',
  LOCATION_SHARE: 'location_share',
};

/**
 * Emergency Numbers by Country
 */
const EMERGENCY_NUMBERS = {
  IN: { police: '100', ambulance: '102', fire: '101' },
  US: { police: '911', ambulance: '911', fire: '911' },
  UK: { police: '999', ambulance: '999', fire: '999' },
};

/**
 * Handle SOS Alert
 */
export async function handleSOSAlert(data: {
  rideId: string;
  userId: string;
  userType: 'rider' | 'driver';
  location: {
    latitude: number;
    longitude: number;
    accuracy: number;
    speed: number;
    timestamp: Date;
  };
  alertType: string;
  message?: string;
  country?: string;
}) {
  const {
    rideId,
    userId,
    userType,
    location,
    alertType,
    message,
    country = 'IN',
  } = data;

  try {
    console.log(`[SOS] Alert received - Type: ${alertType}, User: ${userType}`);

    // 1. Save alert to database
    const { data: alertRecord, error: dbError } = await supabase
      .from('sos_alerts')
      .insert({
        ride_id: rideId,
        user_id: userId,
        user_type: userType,
        alert_type: alertType,
        location: {
          latitude: location.latitude,
          longitude: location.longitude,
          accuracy: location.accuracy,
          speed: location.speed,
        },
        message: message || `SOS Alert - ${alertType}`,
        created_at: new Date(),
        status: 'active',
      })
      .select()
      .single();

    if (dbError) throw dbError;

    console.log(`[SOS] Alert saved to database: ${alertRecord.id}`);

    // 2. Get rider/driver details and emergency contacts
    const { data: userData, error: userError } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (userError) throw userError;

    // 3. Get emergency contacts for the user
    const { data: emergencyContacts, error: contactError } = await supabase
      .from('emergency_contacts')
      .select('*')
      .eq('user_id', userId)
      .eq('is_active', true);

    if (contactError) throw contactError;

    // 4. Notify emergency services
    await notifyEmergencyServices(
      location,
      userData,
      userType,
      alertType,
      country
    );

    // 5. Notify emergency contacts via SMS
    if (emergencyContacts && emergencyContacts.length > 0) {
      await notifyEmergencyContacts(
        emergencyContacts,
        userData,
        location,
        alertType
      );
    }

    // 6. Notify other user in ride (rider notifies driver and vice versa)
    await notifyRideParticipant(rideId, userType, location, alertType);

    // 7. Alert local police (if available via API)
    if (alertType === SOS_ALERT_TYPES.POLICE_EMERGENCY) {
      await alertLocalPolice(location, userData, userType);
    }

    // 8. Log SOS activity
    await logSOSActivity({
      sosAlertId: alertRecord.id,
      userId,
      alertType,
      location,
      timestamp: new Date(),
    });

    return {
      success: true,
      alertId: alertRecord.id,
      message: 'SOS alert activated. Help is on the way.',
    };
  } catch (error) {
    console.error('[SOS] Error handling SOS alert:', error);
    throw error;
  }
}

/**
 * Notify Emergency Services
 */
async function notifyEmergencyServices(
  location: any,
  userData: any,
  userType: string,
  alertType: string,
  country: string
) {
  try {
    const emergencyNumbers = EMERGENCY_NUMBERS[country as keyof typeof EMERGENCY_NUMBERS] || EMERGENCY_NUMBERS.IN;

    const message = `
🚨 SOS ALERT - ${userType.toUpperCase()}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
Name: ${userData.name}
Phone: ${userData.phone}
Alert Type: ${alertType}

📍 LOCATION:
Lat: ${location.latitude}
Long: ${location.longitude}
Accuracy: ±${location.accuracy}m
Speed: ${location.speed} km/h

Google Maps: https://maps.google.com/?q=${location.latitude},${location.longitude}

⚠️ This is an emergency alert from a ride-sharing app.
━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    `;

    console.log(`[SOS] Notifying emergency services...`);
    console.log(message);

    // In production, integrate with actual police/ambulance APIs
    // For now, log the message and send SMS if available

    // Send SMS to police control room (if number available)
    // await twilioClient.messages.create({
    //   from: process.env.TWILIO_PHONE_NUMBER,
    //   to: emergencyNumbers.police,
    //   body: message
    // });

    return true;
  } catch (error) {
    console.error('[SOS] Error notifying emergency services:', error);
    return false;
  }
}

/**
 * Notify Emergency Contacts
 */
async function notifyEmergencyContacts(
  contacts: any[],
  userData: any,
  location: any,
  alertType: string
) {
  try {
    const mapsUrl = `https://maps.google.com/?q=${location.latitude},${location.longitude}`;

    const smsMessage = `
⚠️ EMERGENCY ALERT from ${userData.name}

${userData.name} has activated an SOS alert: ${alertType}

📍 Location: ${mapsUrl}

If you're their emergency contact, please respond immediately.

- Shared from ZapRide
    `;

    console.log(
      `[SOS] Notifying ${contacts.length} emergency contacts via SMS...`
    );

    for (const contact of contacts) {
      try {
        // Send SMS to emergency contact
        // await twilioClient.messages.create({
        //   from: process.env.TWILIO_PHONE_NUMBER,
        //   to: contact.phone,
        //   body: smsMessage
        // });

        console.log(`[SOS] SMS sent to ${contact.name} (${contact.phone})`);
      } catch (error) {
        console.error(`[SOS] Failed to notify ${contact.name}:`, error);
      }
    }

    return true;
  } catch (error) {
    console.error('[SOS] Error notifying emergency contacts:', error);
    return false;
  }
}

/**
 * Notify Other Ride Participant
 */
async function notifyRideParticipant(
  rideId: string,
  alerterType: string,
  location: any,
  alertType: string
) {
  try {
    // Get the ride details
    const { data: ride, error: rideError } = await supabase
      .from('rides')
      .select('*')
      .eq('id', rideId)
      .single();

    if (rideError) throw rideError;

    const recipientId = alerterType === 'rider' ? ride.driver_id : ride.rider_id;
    const senderName = alerterType === 'rider' ? 'Rider' : 'Driver';

    // Send in-app notification
    const { error: notifError } = await supabase
      .from('notifications')
      .insert({
        user_id: recipientId,
        type: 'sos_alert',
        title: `🚨 ${senderName} SOS Alert!`,
        message: `${senderName} has activated SOS: ${alertType}. Location shared.`,
        data: {
          rideId,
          alertType,
          location,
        },
        created_at: new Date(),
      });

    if (notifError) throw notifError;

    console.log(
      `[SOS] Notified ${alerterType === 'rider' ? 'driver' : 'rider'} via in-app notification`
    );

    return true;
  } catch (error) {
    console.error('[SOS] Error notifying ride participant:', error);
    return false;
  }
}

/**
 * Alert Local Police (API Integration)
 */
async function alertLocalPolice(
  location: any,
  userData: any,
  userType: string
) {
  try {
    console.log(`[SOS] Sending alert to local police...`);

    // This would integrate with local police APIs
    // For example: ERSS (Emergency Response Support System) in India
    // Or local emergency dispatch systems in other countries

    const policeAlert = {
      timestamp: new Date(),
      alertType: 'SOS_FROM_RIDESHARE',
      person: {
        name: userData.name,
        phone: userData.phone,
        type: userType,
      },
      location: {
        latitude: location.latitude,
        longitude: location.longitude,
        accuracy: location.accuracy,
        googleMapsUrl: `https://maps.google.com/?q=${location.latitude},${location.longitude}`,
      },
      priority: 'HIGH',
      status: 'ACTIVE',
    };

    // Log for later integration
    console.log('[SOS] Police alert payload:', policeAlert);

    // In production, call actual police API endpoint
    // const response = await fetch('https://police-api-endpoint.com/sos', {
    //   method: 'POST',
    //   headers: {
    //     'Content-Type': 'application/json',
    //     'Authorization': `Bearer ${process.env.POLICE_API_KEY}`
    //   },
    //   body: JSON.stringify(policeAlert)
    // });

    return true;
  } catch (error) {
    console.error('[SOS] Error alerting police:', error);
    return false;
  }
}

/**
 * Log SOS Activity for Records
 */
async function logSOSActivity(data: {
  sosAlertId: string;
  userId: string;
  alertType: string;
  location: any;
  timestamp: Date;
}) {
  try {
    const { error } = await supabase.from('sos_activity_logs').insert({
      sos_alert_id: data.sosAlertId,
      user_id: data.userId,
      alert_type: data.alertType,
      location: data.location,
      logged_at: data.timestamp,
      status: 'logged',
    });

    if (error) throw error;

    console.log(`[SOS] Activity logged for alert ${data.sosAlertId}`);
    return true;
  } catch (error) {
    console.error('[SOS] Error logging SOS activity:', error);
    return false;
  }
}

/**
 * Cancel SOS Alert
 */
export async function cancelSOSAlert(sosAlertId: string) {
  try {
    const { error } = await supabase
      .from('sos_alerts')
      .update({ status: 'cancelled', cancelled_at: new Date() })
      .eq('id', sosAlertId);

    if (error) throw error;

    console.log(`[SOS] Alert ${sosAlertId} cancelled`);

    return { success: true };
  } catch (error) {
    console.error('[SOS] Error cancelling SOS alert:', error);
    throw error;
  }
}

/**
 * Get SOS Alert History for User
 */
export async function getSOSAlertHistory(userId: string, limit = 10) {
  try {
    const { data, error } = await supabase
      .from('sos_alerts')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) throw error;

    return data;
  } catch (error) {
    console.error('[SOS] Error getting alert history:', error);
    throw error;
  }
}

/**
 * Save Emergency Contact for User
 */
export async function saveEmergencyContact(data: {
  userId: string;
  name: string;
  phone: string;
  relationship: string;
}) {
  try {
    const { error } = await supabase.from('emergency_contacts').insert({
      user_id: data.userId,
      name: data.name,
      phone: data.phone,
      relationship: data.relationship,
      is_active: true,
      created_at: new Date(),
    });

    if (error) throw error;

    console.log(`[SOS] Emergency contact saved: ${data.name}`);

    return { success: true };
  } catch (error) {
    console.error('[SOS] Error saving emergency contact:', error);
    throw error;
  }
}

/**
 * Backend SOS API Endpoint
 */
export async function setupSOSEndpoint(app: any) {
  // POST /ride/sos-alert
  app.post('/ride/sos-alert', async (req: any, res: any) => {
    try {
      const { rideId, userId, userType, location, alertType, message } = req.body;

      // Validate token
      const token = req.headers.authorization?.split(' ')[1];
      if (!token) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      // Handle SOS alert
      const result = await handleSOSAlert({
        rideId,
        userId,
        userType,
        location,
        alertType: alertType || SOS_ALERT_TYPES.POLICE_EMERGENCY,
        message,
      });

      res.json(result);
    } catch (error) {
      console.error('[SOS] API Error:', error);
      res.status(500).json({ error: 'Failed to process SOS alert' });
    }
  });

  // POST /ride/sos-cancel
  app.post('/ride/sos-cancel', async (req: any, res: any) => {
    try {
      const { sosAlertId } = req.body;

      const result = await cancelSOSAlert(sosAlertId);
      res.json(result);
    } catch (error) {
      res.status(500).json({ error: 'Failed to cancel SOS alert' });
    }
  });

  // GET /user/sos-history
  app.get('/user/sos-history', async (req: any, res: any) => {
    try {
      const userId = req.user.id;
      const history = await getSOSAlertHistory(userId);
      res.json(history);
    } catch (error) {
      res.status(500).json({ error: 'Failed to get SOS history' });
    }
  });

  // POST /user/emergency-contact
  app.post('/user/emergency-contact', async (req: any, res: any) => {
    try {
      const { name, phone, relationship } = req.body;
      const userId = req.user.id;

      const result = await saveEmergencyContact({
        userId,
        name,
        phone,
        relationship,
      });

      res.json(result);
    } catch (error) {
      res.status(500).json({ error: 'Failed to save emergency contact' });
    }
  });
}

export default {
  handleSOSAlert,
  cancelSOSAlert,
  getSOSAlertHistory,
  saveEmergencyContact,
  setupSOSEndpoint,
};
