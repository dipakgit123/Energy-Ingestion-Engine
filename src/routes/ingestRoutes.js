/**
 * Ingestion Routes
 * Handles telemetry data ingestion for Meter and Vehicle streams
 * 
 * Endpoints:
 * - POST /v1/ingest/meter - Single meter reading
 * - POST /v1/ingest/meter/batch - Batch meter readings
 * - POST /v1/ingest/vehicle - Single vehicle reading
 * - POST /v1/ingest/vehicle/batch - Batch vehicle readings
 * - GET /v1/ingest/meter/:meterId/status - Current meter status
 * - GET /v1/ingest/vehicle/:vehicleId/status - Current vehicle status
 */

const express = require('express');
const router = express.Router();

const { validate, validateBatch } = require('../middleware/validation');
const { asyncHandler } = require('../middleware/errorHandler');
const {
    meterSchema,
    vehicleSchema,
    meterBatchSchema,
    vehicleBatchSchema
} = require('../validators/schemas');
const telemetryService = require('../services/telemetryService');

/**
 * ========================================
 * METER ENDPOINTS
 * ========================================
 */

/**
 * POST /v1/ingest/meter
 * Ingest a single meter reading
 */
router.post('/meter',
    validate(meterSchema),
    asyncHandler(async (req, res) => {
        const result = await telemetryService.ingestMeterReading(req.body);

        res.status(201).json({
            success: true,
            message: 'Meter reading ingested successfully',
            data: result
        });
    })
);

/**
 * POST /v1/ingest/meter/batch
 * Ingest multiple meter readings in a single request
 */
router.post('/meter/batch',
    validateBatch(meterBatchSchema),
    asyncHandler(async (req, res) => {
        const startTime = Date.now();
        const result = await telemetryService.ingestMeterBatch(req.body);
        const processingTime = Date.now() - startTime;

        res.status(201).json({
            success: true,
            message: `Batch processed: ${result.success} succeeded, ${result.failed} failed`,
            data: {
                ...result,
                totalProcessed: req.body.length,
                processingTimeMs: processingTime,
                throughputPerSecond: Math.round((req.body.length / processingTime) * 1000)
            }
        });
    })
);

/**
 * GET /v1/ingest/meter/:meterId/status
 * Get current status of a meter (from hot data store)
 */
router.get('/meter/:meterId/status',
    asyncHandler(async (req, res) => {
        const { meterId } = req.params;
        const status = await telemetryService.getMeterStatus(meterId);

        if (!status) {
            return res.status(404).json({
                success: false,
                error: 'Not Found',
                message: `Meter ${meterId} not found`
            });
        }

        res.json({
            success: true,
            data: {
                meterId: status.meter_id,
                kwhConsumedAc: parseFloat(status.kwh_consumed_ac),
                voltage: parseFloat(status.voltage),
                lastReadingAt: status.last_reading_at,
                updatedAt: status.updated_at
            }
        });
    })
);

/**
 * ========================================
 * VEHICLE ENDPOINTS
 * ========================================
 */

/**
 * POST /v1/ingest/vehicle
 * Ingest a single vehicle reading
 */
router.post('/vehicle',
    validate(vehicleSchema),
    asyncHandler(async (req, res) => {
        const result = await telemetryService.ingestVehicleReading(req.body);

        res.status(201).json({
            success: true,
            message: 'Vehicle reading ingested successfully',
            data: result
        });
    })
);

/**
 * POST /v1/ingest/vehicle/batch
 * Ingest multiple vehicle readings in a single request
 */
router.post('/vehicle/batch',
    validateBatch(vehicleBatchSchema),
    asyncHandler(async (req, res) => {
        const startTime = Date.now();
        const result = await telemetryService.ingestVehicleBatch(req.body);
        const processingTime = Date.now() - startTime;

        res.status(201).json({
            success: true,
            message: `Batch processed: ${result.success} succeeded, ${result.failed} failed`,
            data: {
                ...result,
                totalProcessed: req.body.length,
                processingTimeMs: processingTime,
                throughputPerSecond: Math.round((req.body.length / processingTime) * 1000)
            }
        });
    })
);

/**
 * GET /v1/ingest/vehicle/:vehicleId/status
 * Get current status of a vehicle (from hot data store)
 */
router.get('/vehicle/:vehicleId/status',
    asyncHandler(async (req, res) => {
        const { vehicleId } = req.params;
        const status = await telemetryService.getVehicleStatus(vehicleId);

        if (!status) {
            return res.status(404).json({
                success: false,
                error: 'Not Found',
                message: `Vehicle ${vehicleId} not found`
            });
        }

        res.json({
            success: true,
            data: {
                vehicleId: status.vehicle_id,
                soc: parseFloat(status.soc),
                kwhDeliveredDc: parseFloat(status.kwh_delivered_dc),
                batteryTemp: parseFloat(status.battery_temp),
                lastReadingAt: status.last_reading_at,
                updatedAt: status.updated_at
            }
        });
    })
);

module.exports = router;
