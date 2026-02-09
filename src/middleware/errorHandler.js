/**
 * Error Handler Middleware
 * Centralized error handling for the application
 */

/**
 * Not Found Handler
 * Catches 404 errors for undefined routes
 */
const notFoundHandler = (req, res, next) => {
    res.status(404).json({
        success: false,
        error: 'Not Found',
        message: `Route ${req.method} ${req.originalUrl} not found`
    });
};

/**
 * Global Error Handler
 * Catches and formats all errors
 */
const errorHandler = (err, req, res, next) => {
    console.error('[ERROR]', {
        message: err.message,
        stack: process.env.NODE_ENV === 'development' ? err.stack : undefined,
        path: req.path,
        method: req.method
    });

    // Handle specific error types
    if (err.name === 'ValidationError') {
        return res.status(400).json({
            success: false,
            error: 'Validation Error',
            message: err.message
        });
    }

    if (err.code === '23505') {
        // PostgreSQL unique constraint violation
        return res.status(409).json({
            success: false,
            error: 'Conflict',
            message: 'Resource already exists'
        });
    }

    if (err.code === '23503') {
        // PostgreSQL foreign key violation
        return res.status(400).json({
            success: false,
            error: 'Invalid Reference',
            message: 'Referenced resource does not exist'
        });
    }

    if (err.code === 'ECONNREFUSED') {
        return res.status(503).json({
            success: false,
            error: 'Service Unavailable',
            message: 'Database connection failed'
        });
    }

    // Default error response
    const statusCode = err.statusCode || err.status || 500;
    res.status(statusCode).json({
        success: false,
        error: err.name || 'Internal Server Error',
        message: process.env.NODE_ENV === 'development'
            ? err.message
            : 'An unexpected error occurred'
    });
};

/**
 * Async Handler Wrapper
 * Wraps async functions to catch errors and pass to error handler
 */
const asyncHandler = (fn) => {
    return (req, res, next) => {
        Promise.resolve(fn(req, res, next)).catch(next);
    };
};

module.exports = {
    notFoundHandler,
    errorHandler,
    asyncHandler
};
