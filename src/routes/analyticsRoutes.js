/**
 * Analytics Routes
 * Provides analytical endpoints for vehicle and fleet performance
 * 
 * Endpoints:
 * - GET /v1/analytics/performance/:vehicleId - 24-hour vehicle performance
 * - GET /v1/analytics/fleet/summary - Fleet-wide performance summary
 * - GET /v1/analytics/alerts/efficiency - Vehicles with low efficiency
 */

const express = require('express');
const router = express.Router();

const { asyncHandler } = require('../middleware/errorHandler');
const analyticsService = require('../services/analyticsService');

/**
 * GET /v1/analytics/performance/:vehicleId
 * 
 * Returns a 24-hour performance summary for a specific vehicle:
 * - Total energy consumed (AC) vs. delivered (DC)
 * - Efficiency Ratio (DC/AC as percentage)
 * - Average battery temperature
 * 
 * Query Parameters:
 * - startTime (optional): ISO8601 start time
 * - endTime (optional): ISO8601 end time
 */
router.get('/performance/:vehicleId',
    asyncHandler(async (req, res) => {
        const { vehicleId } = req.params;
        const { startTime, endTime } = req.query;

        // Build options from query params
        const options = {};
        if (startTime) options.startTime = new Date(startTime);
        if (endTime) options.endTime = new Date(endTime);

        const performance = await analyticsService.getVehiclePerformance(vehicleId, options);

        if (!performance) {
            return res.status(404).json({
                success: false,
                error: 'Not Found',
                message: `No performance data found for vehicle ${vehicleId} in the specified time range`
            });
        }

        res.json({
            success: true,
            data: performance
        });
    })
);

/**
 * GET /v1/analytics/fleet/summary
 * 
 * Returns fleet-wide performance summary:
 * - Total vehicles and meters
 * - Aggregate energy metrics
 * - Fleet efficiency ratio
 * 
 * Query Parameters:
 * - startTime (optional): ISO8601 start time
 * - endTime (optional): ISO8601 end time
 */
router.get('/fleet/summary',
    asyncHandler(async (req, res) => {
        const { startTime, endTime } = req.query;

        const options = {};
        if (startTime) options.startTime = new Date(startTime);
        if (endTime) options.endTime = new Date(endTime);

        const summary = await analyticsService.getFleetSummary(options);

        res.json({
            success: true,
            data: summary
        });
    })
);

/**
 * GET /v1/analytics/alerts/efficiency
 * 
 * Returns vehicles with efficiency below threshold (default 85%)
 * Useful for identifying hardware faults or energy leakage
 * 
 * Query Parameters:
 * - threshold (optional): Efficiency threshold percentage (default 85)
 */
router.get('/alerts/efficiency',
    asyncHandler(async (req, res) => {
        const threshold = parseFloat(req.query.threshold) || 85;

        if (threshold < 0 || threshold > 100) {
            return res.status(400).json({
                success: false,
                error: 'Invalid Parameter',
                message: 'Threshold must be between 0 and 100'
            });
        }

        const alerts = await analyticsService.getEfficiencyAlerts(threshold);

        res.json({
            success: true,
            data: {
                threshold,
                alertCount: alerts.length,
                alerts
            }
        });
    })
);

module.exports = router;
