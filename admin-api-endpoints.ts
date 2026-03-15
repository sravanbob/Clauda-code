import express from 'express';
import { createClient } from '@supabase/supabase-js';
import jwt from 'jsonwebtoken';

const router = express.Router();
const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_KEY!
);

const JWT_SECRET = process.env.JWT_SECRET || 'secret';

// ============ ADMIN MIDDLEWARE ============

const adminAuthMiddleware = (req: any, res: any, next: any) => {
  const token = req.headers.authorization?.split(' ')[1];
  
  if (!token) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    
    if (decoded.role !== 'admin') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    req.userId = decoded.sub;
    next();
  } catch (error) {
    res.status(401).json({ error: 'Invalid token' });
  }
};

// ============ DRIVER MANAGEMENT ============

/**
 * GET /admin/drivers
 * Fetch all drivers with KYC status
 */
router.get('/drivers', adminAuthMiddleware, async (req, res) => {
  try {
    const { status = 'all', search = '' } = req.query;

    let query = supabase
      .from('drivers')
      .select(`
        *,
        profile:profiles(*),
        documents:driver_documents(*),
        location:driver_locations(*)
      `)
      .order('created_at', { ascending: false });

    // Filter by KYC status
    if (status !== 'all') {
      if (status === 'verified') {
        query = query.eq('is_verified', true);
      } else if (status === 'pending') {
        query = query.eq('is_verified', false);
      } else if (status === 'rejected') {
        query = query.eq('is_verified', false);
      }
    }

    const { data, error } = await query;

    if (error) throw error;

    // Filter by search
    let filtered = data || [];
    if (search) {
      filtered = filtered.filter((driver: any) =>
        driver.profile?.name?.toLowerCase().includes(search.toString().toLowerCase()) ||
        driver.profile?.phone?.includes(search.toString())
      );
    }

    res.json({
      total: filtered.length,
      drivers: filtered
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

/**
 * GET /admin/drivers/:id
 * Get detailed driver profile with documents and stats
 */
router.get('/drivers/:id', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;

    const { data: driver, error } = await supabase
      .from('drivers')
      .select(`
        *,
        profile:profiles(*),
        documents:driver_documents(*),
        location:driver_locations(*),
        rides:rides(count)
      `)
      .eq('id', id)
      .single();

    if (error) throw error;

    // Get ride statistics
    const { data: rideStats } = await supabase
      .from('rides')
      .select('total_fare, status, distance_km')
      .eq('driver_id', id);

    // Get ratings
    const { data: ratings } = await supabase
      .from('ratings')
      .select('rating')
      .eq('ratee_id', id);

    res.json({
      driver: {
        ...driver,
        stats: {
          total_rides: rideStats?.length || 0,
          total_earnings: rideStats?.reduce((sum: number, r: any) => sum + (r.total_fare || 0), 0) || 0,
          avg_rating: ratings?.length ? ratings.reduce((sum: number, r: any) => sum + r.rating, 0) / ratings.length : 5.0,
          total_distance: rideStats?.reduce((sum: number, r: any) => sum + (r.distance_km || 0), 0) || 0
        }
      }
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

/**
 * POST /admin/drivers/:id/approve-kyc
 * Approve driver KYC
 */
router.post('/drivers/:id/approve-kyc', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { notes } = req.body;

    // Update driver verification status
    const { data: driver, error: updateError } = await supabase
      .from('drivers')
      .update({
        is_verified: true,
        updated_at: new Date()
      })
      .eq('id', id)
      .select()
      .single();

    if (updateError) throw updateError;

    // Mark all documents as verified
    await supabase
      .from('driver_documents')
      .update({ verified: true })
      .eq('driver_id', id);

    // Log action
    await logAdminAction(req.userId, 'DRIVER_APPROVED', id, notes);

    res.json({
      success: true,
      message: 'Driver KYC approved',
      driver
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

/**
 * POST /admin/drivers/:id/reject-kyc
 * Reject driver KYC
 */
router.post('/drivers/:id/reject-kyc', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { reason, notes } = req.body;

    // Update driver verification status
    const { data: driver, error: updateError } = await supabase
      .from('drivers')
      .update({
        is_verified: false,
        updated_at: new Date()
      })
      .eq('id', id)
      .select()
      .single();

    if (updateError) throw updateError;

    // Create rejection record
    await supabase
      .from('driver_kyc_rejections')
      .insert({
        driver_id: id,
        reason,
        notes,
        rejected_at: new Date()
      });

    // Log action
    await logAdminAction(req.userId, 'DRIVER_REJECTED', id, notes);

    res.json({
      success: true,
      message: 'Driver KYC rejected',
      driver
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

/**
 * PUT /admin/drivers/:id/edit
 * Manually edit driver details
 */
router.put('/drivers/:id/edit', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, phone, vehicle_type, vehicle_number, vehicle_color, vehicle_model } = req.body;

    // Update profile
    if (name || phone) {
      await supabase
        .from('profiles')
        .update({ name, phone })
        .eq('id', id);
    }

    // Update driver details
    const updateData: any = {};
    if (vehicle_type) updateData.vehicle_type = vehicle_type;
    if (vehicle_number) updateData.vehicle_number = vehicle_number;
    if (vehicle_color) updateData.vehicle_color = vehicle_color;
    if (vehicle_model) updateData.vehicle_model = vehicle_model;

    const { data, error } = await supabase
      .from('drivers')
      .update({ ...updateData, updated_at: new Date() })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    // Log action
    await logAdminAction(req.userId, 'DRIVER_EDITED', id, `Updated: ${Object.keys(updateData).join(', ')}`);

    res.json({
      success: true,
      message: 'Driver details updated',
      driver: data
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

/**
 * PUT /admin/drivers/:id/toggle-status
 * Toggle driver online/offline status manually
 */
router.put('/drivers/:id/toggle-status', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { is_online } = req.body;

    const { data, error } = await supabase
      .from('drivers')
      .update({ is_online, updated_at: new Date() })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    await logAdminAction(req.userId, 'DRIVER_STATUS_CHANGED', id, `Status: ${is_online ? 'online' : 'offline'}`);

    res.json({
      success: true,
      driver: data
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

/**
 * POST /admin/drivers/:id/suspend
 * Suspend driver account
 */
router.post('/drivers/:id/suspend', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { reason, duration_days } = req.body;

    const { data, error } = await supabase
      .from('drivers')
      .update({
        is_online: false,
        updated_at: new Date(),
        suspension_reason: reason,
        suspension_until: new Date(Date.now() + duration_days * 24 * 60 * 60 * 1000)
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    await logAdminAction(req.userId, 'DRIVER_SUSPENDED', id, `Reason: ${reason}, Days: ${duration_days}`);

    res.json({
      success: true,
      message: `Driver suspended for ${duration_days} days`,
      driver: data
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// ============ TRIP MANAGEMENT ============

/**
 * GET /admin/trips
 * Get all trips with filters
 */
router.get('/trips', adminAuthMiddleware, async (req, res) => {
  try {
    const { status = 'all', date_from, date_to, search = '' } = req.query;

    let query = supabase
      .from('rides')
      .select(`
        *,
        rider:profiles!rider_id(*),
        driver:drivers(*),
        payment:payments(*)
      `)
      .order('created_at', { ascending: false });

    // Filter by status
    if (status !== 'all') {
      query = query.eq('status', status);
    }

    // Filter by date range
    if (date_from) {
      query = query.gte('created_at', date_from);
    }
    if (date_to) {
      query = query.lte('created_at', date_to);
    }

    const { data, error } = await query;

    if (error) throw error;

    // Filter by search
    let filtered = data || [];
    if (search) {
      filtered = filtered.filter((ride: any) =>
        ride.rider?.name?.toLowerCase().includes(search.toString().toLowerCase()) ||
        ride.rider?.phone?.includes(search.toString())
      );
    }

    res.json({
      total: filtered.length,
      trips: filtered
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

/**
 * GET /admin/trips/:id
 * Get detailed trip information
 */
router.get('/trips/:id', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;

    const { data: ride, error } = await supabase
      .from('rides')
      .select(`
        *,
        rider:profiles!rider_id(*),
        driver:drivers(*),
        payment:payments(*),
        rating:ratings(*)
      `)
      .eq('id', id)
      .single();

    if (error) throw error;

    res.json({ trip: ride });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

/**
 * PUT /admin/trips/:id
 * Manually edit trip details
 */
router.put('/trips/:id', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { pickup_address, drop_address, distance_km, total_fare, status } = req.body;

    const { data, error } = await supabase
      .from('rides')
      .update({
        pickup_address: pickup_address || undefined,
        drop_address: drop_address || undefined,
        distance_km: distance_km || undefined,
        total_fare: total_fare || undefined,
        status: status || undefined,
        updated_at: new Date()
      })
      .eq('id', id)
      .select()
      .single();

    if (error) throw error;

    await logAdminAction(req.userId, 'TRIP_EDITED', id, `Fields: ${Object.keys(req.body).join(', ')}`);

    res.json({
      success: true,
      message: 'Trip updated',
      trip: data
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

/**
 * POST /admin/trips/:id/refund
 * Process refund for a trip
 */
router.post('/trips/:id/refund', adminAuthMiddleware, async (req, res) => {
  try {
    const { id } = req.params;
    const { amount, reason } = req.body;

    const { data: ride } = await supabase
      .from('rides')
      .select('rider_id, total_fare')
      .eq('id', id)
      .single();

    if (!ride) throw new Error('Ride not found');

    // Update payment to refunded
    await supabase
      .from('payments')
      .update({ status: 'refunded' })
      .eq('ride_id', id);

    // Add refund to wallet
    const { data: wallet } = await supabase
      .from('wallets')
      .select('*')
      .eq('user_id', ride.rider_id)
      .single();

    await supabase
      .from('wallets')
      .update({ balance: (wallet.balance || 0) + (amount || ride.total_fare) })
      .eq('user_id', ride.rider_id);

    // Log transaction
    await supabase
      .from('wallet_transactions')
      .insert({
        wallet_id: wallet.id,
        amount: amount || ride.total_fare,
        transaction_type: 'credit',
        description: `Refund for ride ${id}: ${reason}`
      });

    await logAdminAction(req.userId, 'TRIP_REFUNDED', id, `Amount: ${amount || ride.total_fare}, Reason: ${reason}`);

    res.json({
      success: true,
      message: 'Refund processed',
      refund_amount: amount || ride.total_fare
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// ============ REAL-TIME METRICS & ANALYTICS ============

/**
 * GET /admin/metrics/dashboard
 * Real-time dashboard metrics
 */
router.get('/metrics/dashboard', adminAuthMiddleware, async (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];

    // Total users
    const { count: totalRiders } = await supabase
      .from('profiles')
      .select('*', { count: 'exact', head: true })
      .eq('role', 'rider');

    const { count: totalDrivers } = await supabase
      .from('profiles')
      .select('*', { count: 'exact', head: true })
      .eq('role', 'driver');

    // Today's rides
    const { data: todayRides, count: todayRidesCount } = await supabase
      .from('rides')
      .select('*', { count: 'exact' })
      .gte('created_at', `${today}T00:00:00`)
      .lte('created_at', `${today}T23:59:59`);

    // Today's revenue
    const todayRevenue = todayRides?.reduce((sum: number, ride: any) => {
      const commission = ride.total_fare * 0.2; // 20% commission
      return sum + commission;
    }, 0) || 0;

    // Active drivers
    const { count: activeDrivers } = await supabase
      .from('drivers')
      .select('*', { count: 'exact', head: true })
      .eq('is_online', true);

    // Completed rides today
    const { count: completedToday } = await supabase
      .from('rides')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'completed')
      .gte('created_at', `${today}T00:00:00`);

    // Average rating
    const { data: ratings } = await supabase
      .from('ratings')
      .select('rating');

    const avgRating = ratings?.length 
      ? ratings.reduce((sum: number, r: any) => sum + r.rating, 0) / ratings.length
      : 0;

    res.json({
      metrics: {
        total_riders: totalRiders,
        total_drivers: totalDrivers,
        active_drivers: activeDrivers,
        today_rides: todayRidesCount,
        today_completed: completedToday,
        today_revenue: todayRevenue,
        avg_rating: avgRating.toFixed(1)
      }
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

/**
 * GET /admin/metrics/revenue
 * Revenue analytics with filters
 */
router.get('/metrics/revenue', adminAuthMiddleware, async (req, res) => {
  try {
    const { period = 'daily' } = req.query; // daily, weekly, monthly

    const { data: rides } = await supabase
      .from('rides')
      .select('total_fare, created_at, status')
      .eq('status', 'completed')
      .order('created_at', { ascending: false })
      .limit(1000);

    const groupedData: any = {};

    rides?.forEach((ride: any) => {
      const date = new Date(ride.created_at);
      let key: string;

      if (period === 'daily') {
        key = date.toISOString().split('T')[0];
      } else if (period === 'weekly') {
        const weekNum = Math.ceil((date.getDate()) / 7);
        key = `Week ${weekNum}`;
      } else {
        key = date.toLocaleString('default', { month: 'long', year: 'numeric' });
      }

      if (!groupedData[key]) {
        groupedData[key] = { rides_count: 0, total_revenue: 0, platform_commission: 0 };
      }

      groupedData[key].rides_count += 1;
      groupedData[key].total_revenue += ride.total_fare;
      groupedData[key].platform_commission += ride.total_fare * 0.2; // 20% commission
    });

    res.json({
      period,
      data: Object.entries(groupedData).map(([key, value]: [string, any]) => ({
        period: key,
        ...value
      }))
    });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

/**
 * GET /admin/metrics/trip-details
 * Detailed trip statistics
 */
router.get('/metrics/trip-details', adminAuthMiddleware, async (req, res) => {
  try {
    const { data: rides } = await supabase
      .from('rides')
      .select('status, distance_km, total_fare, created_at')
      .order('created_at', { ascending: false })
      .limit(500);

    const stats = {
      total_trips: rides?.length || 0,
      completed: rides?.filter((r: any) => r.status === 'completed').length || 0,
      cancelled: rides?.filter((r: any) => r.status === 'cancelled').length || 0,
      avg_distance: (rides?.reduce((sum: number, r: any) => sum + (r.distance_km || 0), 0) || 0) / (rides?.length || 1),
      avg_fare: (rides?.reduce((sum: number, r: any) => sum + (r.total_fare || 0), 0) || 0) / (rides?.length || 1),
      total_distance: rides?.reduce((sum: number, r: any) => sum + (r.distance_km || 0), 0) || 0,
      total_revenue: rides?.reduce((sum: number, r: any) => sum + (r.total_fare || 0), 0) || 0
    };

    res.json({ stats });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

// ============ ADMIN ACTIONS LOG ============

async function logAdminAction(
  adminId: string,
  action: string,
  entityId: string,
  details: string
) {
  try {
    await supabase
      .from('admin_action_logs')
      .insert({
        admin_id: adminId,
        action,
        entity_id: entityId,
        details,
        created_at: new Date()
      });
  } catch (error) {
    console.error('Failed to log admin action:', error);
  }
}

/**
 * GET /admin/action-logs
 * View admin action logs
 */
router.get('/action-logs', adminAuthMiddleware, async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('admin_action_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) throw error;

    res.json({ logs: data });
  } catch (error: any) {
    res.status(400).json({ error: error.message });
  }
});

export default router;
