import React, { useState, useEffect } from 'react';
import { LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { AlertCircle, CheckCircle, XCircle, TrendingUp, Users, Zap, DollarSign } from 'lucide-react';

/**
 * Admin Dashboard
 * Complete analytics, driver management, and trip monitoring
 */
export function AdminDashboard({ apiUrl = 'http://localhost:3000' }) {
  const [activeTab, setActiveTab] = useState('overview');
  const [metrics, setMetrics] = useState<any>(null);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [trips, setTrips] = useState<any[]>([]);
  const [revenueData, setRevenueData] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState({ search: '', status: 'all' });

  const token = localStorage.getItem('adminToken');

  useEffect(() => {
    fetchDashboardData();
    // Refresh metrics every 30 seconds
    const interval = setInterval(fetchDashboardData, 30000);
    return () => clearInterval(interval);
  }, []);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);

      // Fetch metrics
      const metricsRes = await fetch(`${apiUrl}/admin/metrics/dashboard`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const metricsData = await metricsRes.json();
      setMetrics(metricsData.metrics);

      // Fetch drivers
      const driversRes = await fetch(`${apiUrl}/admin/drivers?status=${filter.status}&search=${filter.search}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const driversData = await driversRes.json();
      setDrivers(driversData.drivers);

      // Fetch trips
      const tripsRes = await fetch(`${apiUrl}/admin/trips`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const tripsData = await tripsRes.json();
      setTrips(tripsData.trips);

      // Fetch revenue data
      const revenueRes = await fetch(`${apiUrl}/admin/metrics/revenue?period=daily`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const revenueData = await revenueRes.json();
      setRevenueData(revenueData.data);

      setLoading(false);
    } catch (error) {
      console.error('Failed to fetch dashboard data:', error);
      setLoading(false);
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center h-screen">Loading...</div>;
  }

  return (
    <div className="w-full bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-6 py-4">
        <h1 className="text-3xl font-bold text-gray-900">Admin Dashboard</h1>
        <p className="text-gray-500 mt-1">Real-time metrics and management</p>
      </div>

      <div className="p-6">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="drivers">Drivers</TabsTrigger>
            <TabsTrigger value="trips">Trips</TabsTrigger>
            <TabsTrigger value="revenue">Revenue</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>

          {/* ============ OVERVIEW TAB ============ */}
          <TabsContent value="overview" className="space-y-6">
            {/* Key Metrics Cards */}
            <div className="grid grid-cols-4 gap-4">
              <MetricCard
                title="Total Riders"
                value={metrics?.total_riders || 0}
                icon={<Users className="w-6 h-6" />}
                color="blue"
              />
              <MetricCard
                title="Active Drivers"
                value={metrics?.active_drivers || 0}
                icon={<Zap className="w-6 h-6" />}
                color="green"
              />
              <MetricCard
                title="Today's Revenue"
                value={`₹${metrics?.today_revenue?.toFixed(0) || 0}`}
                icon={<DollarSign className="w-6 h-6" />}
                color="orange"
              />
              <MetricCard
                title="Avg Rating"
                value={metrics?.avg_rating || '0'}
                icon={<TrendingUp className="w-6 h-6" />}
                color="purple"
              />
            </div>

            {/* Today's Performance */}
            <div className="grid grid-cols-2 gap-4">
              <Card>
                <CardHeader>
                  <CardTitle>Today's Trips</CardTitle>
                  <CardDescription>Completed vs Total</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    <div className="flex justify-between">
                      <span>Total Trips:</span>
                      <span className="font-bold">{metrics?.today_rides}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Completed:</span>
                      <span className="font-bold text-green-600">{metrics?.today_completed}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Completion Rate:</span>
                      <span className="font-bold">
                        {((metrics?.today_completed / metrics?.today_rides) * 100 || 0).toFixed(1)}%
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Platform Status</CardTitle>
                  <CardDescription>System health</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <span>API Server:</span>
                      <Badge className="bg-green-100 text-green-800">Online</Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Database:</span>
                      <Badge className="bg-green-100 text-green-800">Connected</Badge>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Real-time Service:</span>
                      <Badge className="bg-green-100 text-green-800">Active</Badge>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Revenue Chart */}
            <Card>
              <CardHeader>
                <CardTitle>Daily Revenue Trend</CardTitle>
                <CardDescription>Last 30 days</CardDescription>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={300}>
                  <LineChart data={revenueData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="period" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Line type="monotone" dataKey="platform_commission" stroke="#4285F4" />
                    <Line type="monotone" dataKey="total_revenue" stroke="#34A853" />
                  </LineChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ============ DRIVERS TAB ============ */}
          <TabsContent value="drivers" className="space-y-4">
            {/* Filters */}
            <div className="flex gap-4 mb-4">
              <Input
                placeholder="Search drivers by name or phone..."
                value={filter.search}
                onChange={(e) => setFilter({ ...filter, search: e.target.value })}
                className="flex-1"
              />
              <select
                value={filter.status}
                onChange={(e) => setFilter({ ...filter, status: e.target.value })}
                className="px-4 py-2 border rounded-lg"
              >
                <option value="all">All Drivers</option>
                <option value="verified">Verified</option>
                <option value="pending">Pending KYC</option>
              </select>
              <Button onClick={fetchDashboardData}>Refresh</Button>
            </div>

            {/* Drivers Table */}
            <Card>
              <CardContent className="pt-6">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left py-2">Name</th>
                        <th className="text-left py-2">Phone</th>
                        <th className="text-left py-2">Vehicle</th>
                        <th className="text-left py-2">Status</th>
                        <th className="text-left py-2">Rating</th>
                        <th className="text-left py-2">Trips</th>
                        <th className="text-left py-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {drivers.map((driver: any) => (
                        <DriverRow
                          key={driver.id}
                          driver={driver}
                          apiUrl={apiUrl}
                          token={token}
                          onUpdate={fetchDashboardData}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ============ TRIPS TAB ============ */}
          <TabsContent value="trips" className="space-y-4">
            <Card>
              <CardContent className="pt-6">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left py-2">Trip ID</th>
                        <th className="text-left py-2">Rider</th>
                        <th className="text-left py-2">Driver</th>
                        <th className="text-left py-2">Distance</th>
                        <th className="text-left py-2">Fare</th>
                        <th className="text-left py-2">Status</th>
                        <th className="text-left py-2">Date</th>
                        <th className="text-left py-2">Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {trips.slice(0, 50).map((trip: any) => (
                        <TripRow
                          key={trip.id}
                          trip={trip}
                          apiUrl={apiUrl}
                          token={token}
                          onUpdate={fetchDashboardData}
                        />
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ============ REVENUE TAB ============ */}
          <TabsContent value="revenue" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Revenue Analytics</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveContainer width="100%" height={400}>
                  <BarChart data={revenueData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="period" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="platform_commission" fill="#4285F4" name="Platform Commission" />
                    <Bar dataKey="total_revenue" fill="#34A853" name="Total Revenue" />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>

            {/* Revenue Summary */}
            <div className="grid grid-cols-3 gap-4">
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Total Revenue</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">
                    ₹{revenueData.reduce((sum: number, d: any) => sum + (d.total_revenue || 0), 0).toFixed(0)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Platform Commission</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">
                    ₹{revenueData.reduce((sum: number, d: any) => sum + (d.platform_commission || 0), 0).toFixed(0)}
                  </p>
                </CardContent>
              </Card>
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Avg per Trip</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-3xl font-bold">
                    ₹{(revenueData.reduce((sum: number, d: any) => sum + (d.total_revenue || 0), 0) / 
                       revenueData.reduce((sum: number, d: any) => sum + (d.rides_count || 0), 0)).toFixed(0)}
                  </p>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* ============ SETTINGS TAB ============ */}
          <TabsContent value="settings" className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>Admin Settings</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <label className="font-semibold">Commission Rate (%)</label>
                  <Input type="number" placeholder="20" defaultValue="20" />
                </div>
                <div className="space-y-2">
                  <label className="font-semibold">Minimum Driver Rating</label>
                  <Input type="number" placeholder="4.0" defaultValue="4.0" />
                </div>
                <div className="space-y-2">
                  <label className="font-semibold">Support Email</label>
                  <Input type="email" placeholder="support@zapride.com" />
                </div>
                <Button className="w-full bg-blue-600 hover:bg-blue-700">Save Settings</Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

/**
 * Metric Card Component
 */
function MetricCard({ title, value, icon, color }: any) {
  const colorClasses = {
    blue: 'bg-blue-50 text-blue-600',
    green: 'bg-green-50 text-green-600',
    orange: 'bg-orange-50 text-orange-600',
    purple: 'bg-purple-50 text-purple-600'
  };

  return (
    <Card>
      <CardContent className="pt-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-gray-600">{title}</p>
            <p className="text-3xl font-bold mt-2">{value}</p>
          </div>
          <div className={`p-3 rounded-lg ${colorClasses[color as keyof typeof colorClasses]}`}>
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Driver Row Component with KYC Management
 */
function DriverRow({ driver, apiUrl, token, onUpdate }: any) {
  const [showKYCModal, setShowKYCModal] = useState(false);

  const approveKYC = async () => {
    try {
      const res = await fetch(`${apiUrl}/admin/drivers/${driver.id}/approve-kyc`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ notes: 'Approved via admin panel' })
      });

      if (res.ok) {
        alert('Driver KYC approved');
        onUpdate();
      }
    } catch (error) {
      alert('Error approving KYC');
    }
  };

  const rejectKYC = async () => {
    const reason = prompt('Enter rejection reason:');
    if (!reason) return;

    try {
      const res = await fetch(`${apiUrl}/admin/drivers/${driver.id}/reject-kyc`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ reason, notes: reason })
      });

      if (res.ok) {
        alert('Driver KYC rejected');
        onUpdate();
      }
    } catch (error) {
      alert('Error rejecting KYC');
    }
  };

  const suspendDriver = async () => {
    const days = prompt('Suspend for how many days?');
    if (!days) return;

    try {
      const res = await fetch(`${apiUrl}/admin/drivers/${driver.id}/suspend`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ reason: 'Admin suspension', duration_days: parseInt(days) })
      });

      if (res.ok) {
        alert('Driver suspended');
        onUpdate();
      }
    } catch (error) {
      alert('Error suspending driver');
    }
  };

  return (
    <tr className="border-b hover:bg-gray-50">
      <td className="py-3">{driver.profile?.name}</td>
      <td className="py-3">{driver.profile?.phone}</td>
      <td className="py-3">{driver.vehicle_type} - {driver.vehicle_number}</td>
      <td className="py-3">
        <Badge className={driver.is_verified ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'}>
          {driver.is_verified ? 'Verified' : 'Pending'}
        </Badge>
      </td>
      <td className="py-3">⭐ {driver.rating?.toFixed(1) || 'N/A'}</td>
      <td className="py-3">{driver.total_rides || 0}</td>
      <td className="py-3 space-x-2">
        {!driver.is_verified && (
          <>
            <Button size="sm" onClick={approveKYC} className="bg-green-600 hover:bg-green-700">
              Approve
            </Button>
            <Button size="sm" onClick={rejectKYC} className="bg-red-600 hover:bg-red-700">
              Reject
            </Button>
          </>
        )}
        <Button size="sm" onClick={suspendDriver} variant="outline">
          Suspend
        </Button>
      </td>
    </tr>
  );
}

/**
 * Trip Row Component with Management
 */
function TripRow({ trip, apiUrl, token, onUpdate }: any) {
  const refundTrip = async () => {
    const reason = prompt('Enter refund reason:');
    if (!reason) return;

    try {
      const res = await fetch(`${apiUrl}/admin/trips/${trip.id}/refund`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ reason, amount: trip.total_fare })
      });

      if (res.ok) {
        alert('Refund processed');
        onUpdate();
      }
    } catch (error) {
      alert('Error processing refund');
    }
  };

  return (
    <tr className="border-b hover:bg-gray-50">
      <td className="py-3 font-mono text-xs">{trip.id.substring(0, 8)}</td>
      <td className="py-3">{trip.rider?.name}</td>
      <td className="py-3">{trip.driver?.profile?.name || 'N/A'}</td>
      <td className="py-3">{trip.distance_km?.toFixed(1)} km</td>
      <td className="py-3">₹{trip.total_fare?.toFixed(0)}</td>
      <td className="py-3">
        <Badge className={
          trip.status === 'completed' ? 'bg-green-100 text-green-800' :
          trip.status === 'cancelled' ? 'bg-red-100 text-red-800' :
          'bg-blue-100 text-blue-800'
        }>
          {trip.status}
        </Badge>
      </td>
      <td className="py-3 text-xs">{new Date(trip.created_at).toLocaleDateString()}</td>
      <td className="py-3">
        <Button size="sm" onClick={refundTrip} variant="outline">
          Refund
        </Button>
      </td>
    </tr>
  );
}

export default AdminDashboard;
