/**
 * Commission & Revenue Calculation System
 * Handles all financial calculations for Zap Ride app
 */

export interface RideDetails {
  rideId: string;
  baseFare: number;
  distanceKm: number;
  durationMinutes: number;
  pickupTime: Date;
  completionTime: Date;
  surgeMultiplier: number;
  cancellationFee?: number;
  discountApplied?: number;
  paymentMethod: 'card' | 'wallet' | 'cash' | 'upi';
  riderRating?: number;
  driverRating?: number;
}

export interface FareBreakdown {
  baseFare: number;
  distanceCharge: number;
  durationCharge: number;
  surgeFare: number;
  platformFee: number;
  taxes: number;
  discount: number;
  totalFare: number;
  riderPayAmount: number;
}

export interface CommissionDetails {
  totalRideFare: number;
  platformCommissionPercentage: number;
  platformCommissionAmount: number;
  driverEarnings: number;
  driverEarningsAfterTax: number;
  breakdownDetails: {
    baseFareDriver: number;
    distanceChargeDriver: number;
    durationChargeDriver: number;
    surgeFareDriver: number;
    taxDeducted: number;
    adminCommission: number;
  };
}

export interface RevenueMetrics {
  totalRidesCompleted: number;
  totalGrossRevenue: number;
  platformCommission: number;
  netRevenue: number;
  averageCommissionPerRide: number;
  driverEarnings: number;
  runningCosts: number;
  profit: number;
  profitMargin: number;
}

/**
 * PRICING CONFIGURATION
 */
const PRICING_CONFIG = {
  BASE_FARE: 50, // ₹50
  COST_PER_KM: 15, // ₹15 per km
  COST_PER_MINUTE: 2, // ₹2 per minute
  PLATFORM_COMMISSION_PERCENTAGE: 20, // 20% commission
  TAX_PERCENTAGE: 5, // 5% GST
  PLATFORM_FEE: 30, // ₹30 platform fee
  MINIMUM_FARE: 50, // ₹50 minimum
  MAXIMUM_SURGE_MULTIPLIER: 3, // 3x max
  MINIMUM_SURGE_MULTIPLIER: 1, // 1x min
};

/**
 * SURGE PRICING RULES
 */
const SURGE_PRICING_RULES = {
  // Based on demand (active requests vs online drivers ratio)
  LOW_DEMAND: 1.0, // Ratio < 0.5
  MEDIUM_DEMAND: 1.2, // Ratio 0.5 - 1.0
  HIGH_DEMAND: 1.5, // Ratio 1.0 - 2.0
  VERY_HIGH_DEMAND: 2.0, // Ratio 2.0 - 3.0
  EXTREME_DEMAND: 3.0, // Ratio > 3.0

  // Time-based surges
  PEAK_HOURS: { start: 8, end: 10, multiplier: 1.3 }, // 8-10 AM
  EVENING_RUSH: { start: 17, end: 20, multiplier: 1.5 }, // 5-8 PM
  LATE_NIGHT: { start: 23, end: 6, multiplier: 2.0 }, // 11 PM - 6 AM
  WEEKEND: { multiplier: 1.2 }, // Saturday & Sunday
};

/**
 * Calculate Fare from Ride Details
 */
export function calculateFare(
  distanceKm: number,
  durationMinutes: number,
  surgeMultiplier: number = 1.0,
  discountCode?: string
): FareBreakdown {
  const baseFare = PRICING_CONFIG.BASE_FARE;
  const distanceCharge = distanceKm * PRICING_CONFIG.COST_PER_KM;
  const durationCharge = durationMinutes * PRICING_CONFIG.COST_PER_MINUTE;

  let subtotal = baseFare + distanceCharge + durationCharge;
  subtotal = Math.max(subtotal, PRICING_CONFIG.MINIMUM_FARE);

  // Apply surge multiplier
  const surgeFare =
    (subtotal - baseFare) * (Math.min(surgeMultiplier, PRICING_CONFIG.MAXIMUM_SURGE_MULTIPLIER) - 1);

  // Subtotal after surge
  let fareAfterSurge = subtotal + surgeFare;

  // Apply discount if any
  let discount = 0;
  if (discountCode) {
    discount = applyDiscount(fareAfterSurge, discountCode);
  }

  // Apply platform fee
  const platformFee = PRICING_CONFIG.PLATFORM_FEE;

  // Calculate taxes
  const beforeTaxTotal = fareAfterSurge - discount + platformFee;
  const taxes = Math.round((beforeTaxTotal * PRICING_CONFIG.TAX_PERCENTAGE) / 100);

  // Final total
  const totalFare = beforeTaxTotal + taxes;

  return {
    baseFare,
    distanceCharge,
    durationCharge,
    surgeFare,
    platformFee,
    taxes,
    discount,
    totalFare,
    riderPayAmount: totalFare,
  };
}

/**
 * Calculate Driver Commission
 */
export function calculateDriverCommission(
  fareBreakdown: FareBreakdown,
  driverRating?: number
): CommissionDetails {
  const totalRideFare = fareBreakdown.totalFare;
  const platformCommissionPercentage = PRICING_CONFIG.PLATFORM_COMMISSION_PERCENTAGE;

  // Calculate platform commission (20%)
  const platformCommissionAmount = Math.round(
    (totalRideFare * platformCommissionPercentage) / 100
  );

  // Driver gets 80% of fare (before platform fee and taxes)
  const driverEarningsBeforeTax =
    fareBreakdown.baseFare +
    fareBreakdown.distanceCharge +
    fareBreakdown.durationCharge +
    fareBreakdown.surgeFare;

  const driverShare = Math.round((driverEarningsBeforeTax * (100 - platformCommissionPercentage)) / 100);

  // Tax deduction for driver
  const driverTaxDeduction = Math.round(
    (fareBreakdown.taxes * driverShare) / totalRideFare
  );

  const driverEarningsAfterTax = driverShare - driverTaxDeduction;

  // Bonus incentive for high-rated drivers (4.8+)
  const driverBonus =
    driverRating && driverRating >= 4.8
      ? Math.round(driverEarningsAfterTax * 0.05) // 5% bonus
      : 0;

  return {
    totalRideFare,
    platformCommissionPercentage,
    platformCommissionAmount,
    driverEarnings: driverEarningsAfterTax + driverBonus,
    driverEarningsAfterTax,
    breakdownDetails: {
      baseFareDriver: Math.round((fareBreakdown.baseFare * driverShare) / driverEarningsBeforeTax),
      distanceChargeDriver: Math.round(
        (fareBreakdown.distanceCharge * driverShare) / driverEarningsBeforeTax
      ),
      durationChargeDriver: Math.round(
        (fareBreakdown.durationCharge * driverShare) / driverEarningsBeforeTax
      ),
      surgeFareDriver: Math.round((fareBreakdown.surgeFare * driverShare) / driverEarningsBeforeTax),
      taxDeducted: driverTaxDeduction,
      adminCommission: platformCommissionAmount,
    },
  };
}

/**
 * Calculate Surge Multiplier based on Demand
 */
export function calculateSurgeMultiplier(
  activeRideRequests: number,
  onlineDrivers: number
): number {
  if (onlineDrivers === 0) return PRICING_CONFIG.MAXIMUM_SURGE_MULTIPLIER;

  const demandRatio = activeRideRequests / onlineDrivers;

  if (demandRatio < 0.5) return SURGE_PRICING_RULES.LOW_DEMAND;
  if (demandRatio < 1.0) return SURGE_PRICING_RULES.MEDIUM_DEMAND;
  if (demandRatio < 2.0) return SURGE_PRICING_RULES.HIGH_DEMAND;
  if (demandRatio < 3.0) return SURGE_PRICING_RULES.VERY_HIGH_DEMAND;
  return SURGE_PRICING_RULES.EXTREME_DEMAND;
}

/**
 * Calculate Time-based Surge
 */
export function calculateTimeSurge(date: Date = new Date()): number {
  const hour = date.getHours();
  const day = date.getDay();

  // Check peak hours
  if (hour >= SURGE_PRICING_RULES.PEAK_HOURS.start && hour < SURGE_PRICING_RULES.PEAK_HOURS.end) {
    return SURGE_PRICING_RULES.PEAK_HOURS.multiplier;
  }

  if (
    hour >= SURGE_PRICING_RULES.EVENING_RUSH.start ||
    hour < SURGE_PRICING_RULES.EVENING_RUSH.end
  ) {
    return SURGE_PRICING_RULES.EVENING_RUSH.multiplier;
  }

  if (
    (hour >= SURGE_PRICING_RULES.LATE_NIGHT.start ||
      hour < SURGE_PRICING_RULES.LATE_NIGHT.end) &&
    hour !== 6
  ) {
    return SURGE_PRICING_RULES.LATE_NIGHT.multiplier;
  }

  // Check weekend
  if (day === 0 || day === 6) {
    return SURGE_PRICING_RULES.WEEKEND.multiplier;
  }

  return 1.0; // Normal pricing
}

/**
 * Apply Discount Code
 */
function applyDiscount(fare: number, discountCode: string): number {
  const discounts: { [key: string]: { type: 'percentage' | 'fixed'; value: number; maxDiscount?: number } } = {
    WELCOME50: { type: 'percentage', value: 50, maxDiscount: 100 }, // 50% off, max ₹100
    SAVE30: { type: 'fixed', value: 30 }, // ₹30 off
    FIRSTRIDE: { type: 'percentage', value: 100, maxDiscount: 50 }, // 100% off, max ₹50
  };

  const discount = discounts[discountCode];
  if (!discount) return 0;

  let discountAmount = 0;
  if (discount.type === 'percentage') {
    discountAmount = Math.round((fare * discount.value) / 100);
    if (discount.maxDiscount) {
      discountAmount = Math.min(discountAmount, discount.maxDiscount);
    }
  } else {
    discountAmount = discount.value;
  }

  return Math.min(discountAmount, fare);
}

/**
 * Calculate Ride Cancellation Charges
 */
export function calculateCancellationFee(
  minutesBeforeRide: number,
  cancellationType: 'rider' | 'driver'
): number {
  if (minutesBeforeRide > 5) return 0; // Free cancellation
  if (minutesBeforeRide > 2) return 10; // ₹10
  return cancellationType === 'driver' ? 50 : 25; // Driver: ₹50, Rider: ₹25
}

/**
 * Calculate Platform Revenue Metrics
 */
export function calculateRevenueMetrics(rides: RideDetails[]): RevenueMetrics {
  const completedRides = rides.filter((r) => r.completionTime !== null);
  const totalRidesCompleted = completedRides.length;

  let totalGrossRevenue = 0;
  let totalPlatformCommission = 0;
  let totalDriverEarnings = 0;

  completedRides.forEach((ride) => {
    const fareBreakdown = calculateFare(
      ride.distanceKm,
      ride.durationMinutes,
      ride.surgeMultiplier
    );
    const commission = calculateDriverCommission(fareBreakdown, ride.driverRating);

    totalGrossRevenue += fareBreakdown.totalFare;
    totalPlatformCommission += commission.platformCommissionAmount;
    totalDriverEarnings += commission.driverEarnings;
  });

  const runningCosts = totalGrossRevenue * 0.15; // Assume 15% running costs
  const netRevenue = totalPlatformCommission - runningCosts;
  const profit = netRevenue;
  const profitMargin = totalGrossRevenue > 0 ? (profit / totalGrossRevenue) * 100 : 0;

  return {
    totalRidesCompleted,
    totalGrossRevenue,
    platformCommission: totalPlatformCommission,
    netRevenue,
    averageCommissionPerRide:
      totalRidesCompleted > 0 ? totalPlatformCommission / totalRidesCompleted : 0,
    driverEarnings: totalDriverEarnings,
    runningCosts,
    profit,
    profitMargin,
  };
}

/**
 * Calculate Driver Monthly Earnings Report
 */
export function calculateDriverMonthlyReport(
  rides: RideDetails[],
  driverId: string
): {
  totalRides: number;
  totalEarnings: number;
  totalDistance: number;
  totalDuration: number;
  averageEarningPerRide: number;
  averageEarningPerKm: number;
  topEarningRide: number;
  acceptanceRate: number;
  completionRate: number;
} {
  const driverRides = rides.filter((r) => r.rideId.includes(driverId) && r.completionTime);
  const totalRides = driverRides.length;

  let totalEarnings = 0;
  let totalDistance = 0;
  let totalDuration = 0;
  let topEarningRide = 0;

  driverRides.forEach((ride) => {
    const fareBreakdown = calculateFare(
      ride.distanceKm,
      ride.durationMinutes,
      ride.surgeMultiplier
    );
    const commission = calculateDriverCommission(fareBreakdown);

    totalEarnings += commission.driverEarnings;
    totalDistance += ride.distanceKm;
    totalDuration += ride.durationMinutes;
    topEarningRide = Math.max(topEarningRide, commission.driverEarnings);
  });

  return {
    totalRides,
    totalEarnings,
    totalDistance,
    totalDuration,
    averageEarningPerRide: totalRides > 0 ? totalEarnings / totalRides : 0,
    averageEarningPerKm: totalDistance > 0 ? totalEarnings / totalDistance : 0,
    topEarningRide,
    acceptanceRate: 0.85, // Placeholder
    completionRate: 0.95, // Placeholder
  };
}

/**
 * Generate Invoice for Rider
 */
export function generateRiderInvoice(
  rideId: string,
  riderName: string,
  driverName: string,
  pickupLocation: string,
  dropLocation: string,
  fareBreakdown: FareBreakdown,
  paymentMethod: string
): string {
  const invoice = `
╔════════════════════════════════════╗
║       RIDE INVOICE - ZapRide       ║
╚════════════════════════════════════╝

Ride ID: ${rideId}
Date: ${new Date().toLocaleDateString()}
Time: ${new Date().toLocaleTimeString()}

─────────────────────────────────────
RIDE DETAILS
─────────────────────────────────────
Rider: ${riderName}
Driver: ${driverName}
From: ${pickupLocation}
To: ${dropLocation}

─────────────────────────────────────
FARE BREAKDOWN
─────────────────────────────────────
Base Fare:        ₹${fareBreakdown.baseFare}
Distance Charge:  ₹${fareBreakdown.distanceCharge}
Duration Charge:  ₹${fareBreakdown.durationCharge}
Surge Charge:     ₹${fareBreakdown.surgeFare}
Platform Fee:     ₹${fareBreakdown.platformFee}
Discount:         -₹${fareBreakdown.discount}
Taxes (GST):      ₹${fareBreakdown.taxes}
─────────────────────────────────────
TOTAL FARE:       ₹${fareBreakdown.totalFare}
─────────────────────────────────────

Payment Method: ${paymentMethod}
Status: Completed ✓

Thank you for using ZapRide!
Rate your driver and earn rewards.

═════════════════════════════════════
  `;

  return invoice;
}

/**
 * Generate Invoice for Driver
 */
export function generateDriverInvoice(
  rideId: string,
  driverName: string,
  riderName: string,
  fareBreakdown: FareBreakdown,
  commission: CommissionDetails
): string {
  const invoice = `
╔════════════════════════════════════╗
║     DRIVER EARNINGS - ZapRide      ║
╚════════════════════════════════════╝

Ride ID: ${rideId}
Date: ${new Date().toLocaleDateString()}
Driver: ${driverName}
Rider: ${riderName}

─────────────────────────────────────
EARNINGS BREAKDOWN
─────────────────────────────────────
Total Ride Fare:       ₹${fareBreakdown.totalFare}
Platform Commission:   -₹${commission.platformCommissionAmount}
Tax Deducted:          -₹${commission.breakdownDetails.taxDeducted}
─────────────────────────────────────
YOUR EARNINGS:         ₹${commission.driverEarnings}
─────────────────────────────────────

Details:
Base Fare:   ₹${commission.breakdownDetails.baseFareDriver}
Distance:    ₹${commission.breakdownDetails.distanceChargeDriver}
Duration:    ₹${commission.breakdownDetails.durationChargeDriver}
Surge:       ₹${commission.breakdownDetails.surgeFareDriver}

Commission Rate: ${commission.platformCommissionPercentage}%

═════════════════════════════════════
Amount transferred to your wallet.
  `;

  return invoice;
}

export default {
  calculateFare,
  calculateDriverCommission,
  calculateSurgeMultiplier,
  calculateTimeSurge,
  calculateCancellationFee,
  calculateRevenueMetrics,
  calculateDriverMonthlyReport,
  generateRiderInvoice,
  generateDriverInvoice,
  PRICING_CONFIG,
  SURGE_PRICING_RULES,
};
