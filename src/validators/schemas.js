/**
 * Joi Validation Schemas
 * Polymorphic validation for Meter and Vehicle telemetry streams
 */

const Joi = require('joi');

/**
 * Meter Stream Schema
 * Validates Smart Meter telemetry data
 * - meterId: Unique identifier for the smart meter
 * - kwhConsumedAc: Energy consumed from AC grid (always > 0)
 * - voltage: Grid voltage (typically 110-240V)
 * - timestamp: ISO8601 timestamp of the reading
 */
const meterSchema = Joi.object({
    meterId: Joi.string()
        .required()
        .min(1)
        .max(100)
        .pattern(/^[a-zA-Z0-9_-]+$/)
        .messages({
            'string.empty': 'Meter ID is required',
            'string.pattern.base': 'Meter ID must contain only alphanumeric characters, underscores, and hyphens'
        }),

    kwhConsumedAc: Joi.number()
        .required()
        .min(0)
        .max(1000000)
        .messages({
            'number.base': 'kwhConsumedAc must be a number',
            'number.min': 'kwhConsumedAc cannot be negative'
        }),

    voltage: Joi.number()
        .required()
        .min(0)
        .max(1000)
        .messages({
            'number.base': 'Voltage must be a number',
            'number.min': 'Voltage cannot be negative'
        }),

    timestamp: Joi.date()
        .iso()
        .required()
        .messages({
            'date.base': 'Timestamp must be a valid ISO8601 date',
            'any.required': 'Timestamp is required'
        })
});

/**
 * Vehicle Stream Schema
 * Validates EV/Charger telemetry data
 * - vehicleId: Unique identifier for the vehicle
 * - soc: State of Charge (battery percentage 0-100)
 * - kwhDeliveredDc: DC energy delivered to battery
 * - batteryTemp: Battery temperature in Celsius
 * - timestamp: ISO8601 timestamp of the reading
 */
const vehicleSchema = Joi.object({
    vehicleId: Joi.string()
        .required()
        .min(1)
        .max(100)
        .pattern(/^[a-zA-Z0-9_-]+$/)
        .messages({
            'string.empty': 'Vehicle ID is required',
            'string.pattern.base': 'Vehicle ID must contain only alphanumeric characters, underscores, and hyphens'
        }),

    soc: Joi.number()
        .required()
        .min(0)
        .max(100)
        .messages({
            'number.base': 'SoC must be a number',
            'number.min': 'SoC cannot be negative',
            'number.max': 'SoC cannot exceed 100%'
        }),

    kwhDeliveredDc: Joi.number()
        .required()
        .min(0)
        .max(1000000)
        .messages({
            'number.base': 'kwhDeliveredDc must be a number',
            'number.min': 'kwhDeliveredDc cannot be negative'
        }),

    batteryTemp: Joi.number()
        .required()
        .min(-50)
        .max(150)
        .messages({
            'number.base': 'Battery temperature must be a number',
            'number.min': 'Battery temperature seems too low',
            'number.max': 'Battery temperature seems too high'
        }),

    timestamp: Joi.date()
        .iso()
        .required()
        .messages({
            'date.base': 'Timestamp must be a valid ISO8601 date',
            'any.required': 'Timestamp is required'
        })
});

/**
 * Batch ingestion schemas for bulk operations
 */
const meterBatchSchema = Joi.array()
    .items(meterSchema)
    .min(1)
    .max(1000)
    .messages({
        'array.min': 'Batch must contain at least 1 reading',
        'array.max': 'Batch cannot exceed 1000 readings'
    });

const vehicleBatchSchema = Joi.array()
    .items(vehicleSchema)
    .min(1)
    .max(1000)
    .messages({
        'array.min': 'Batch must contain at least 1 reading',
        'array.max': 'Batch cannot exceed 1000 readings'
    });

/**
 * Analytics query parameter schema
 */
const analyticsQuerySchema = Joi.object({
    vehicleId: Joi.string()
        .required()
        .min(1)
        .max(100)
        .pattern(/^[a-zA-Z0-9_-]+$/),

    startTime: Joi.date().iso().optional(),
    endTime: Joi.date().iso().optional()
});

module.exports = {
    meterSchema,
    vehicleSchema,
    meterBatchSchema,
    vehicleBatchSchema,
    analyticsQuerySchema
};
