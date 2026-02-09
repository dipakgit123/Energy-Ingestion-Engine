/**
 * Validation Middleware
 * Express middleware for request validation using Joi schemas
 */

/**
 * Creates a validation middleware for the given schema
 * @param {Object} schema - Joi schema to validate against
 * @param {string} property - Request property to validate (body, query, params)
 * @returns {Function} Express middleware function
 */
const validate = (schema, property = 'body') => {
    return (req, res, next) => {
        const { error, value } = schema.validate(req[property], {
            abortEarly: false,  // Return all errors, not just the first
            stripUnknown: true, // Remove unknown fields
            convert: true       // Type coercion
        });

        if (error) {
            const errorDetails = error.details.map(detail => ({
                field: detail.path.join('.'),
                message: detail.message
            }));

            return res.status(400).json({
                success: false,
                error: 'Validation failed',
                details: errorDetails
            });
        }

        // Replace request data with validated/sanitized data
        req[property] = value;
        next();
    };
};

/**
 * Validates batch requests with additional size checks
 * @param {Object} schema - Joi schema for array validation
 * @returns {Function} Express middleware function
 */
const validateBatch = (schema) => {
    return (req, res, next) => {
        // Check content-type
        if (!req.is('application/json')) {
            return res.status(415).json({
                success: false,
                error: 'Content-Type must be application/json'
            });
        }

        // Validate array
        const { error, value } = schema.validate(req.body, {
            abortEarly: false,
            stripUnknown: true,
            convert: true
        });

        if (error) {
            const errorDetails = error.details.map(detail => ({
                field: detail.path.join('.'),
                message: detail.message
            }));

            return res.status(400).json({
                success: false,
                error: 'Batch validation failed',
                details: errorDetails,
                invalidCount: errorDetails.length
            });
        }

        req.body = value;
        next();
    };
};

module.exports = {
    validate,
    validateBatch
};
