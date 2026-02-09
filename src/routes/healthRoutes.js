/**
 * Health Check Routes
 * Provides system health and status endpoints
 */

const express = require('express');
const router = express.Router();

const { healthCheck } = require('../config/database');
const { asyncHandler } = require('../middleware/errorHandler');

/**
 * GET /health
 * Basic health check
 */
router.get('/',
    asyncHandler(async (req, res) => {
        const dbHealthy = await healthCheck();
        const status = dbHealthy ? 'healthy' : 'degraded';
        const statusCode = dbHealthy ? 200 : 503;

        res.status(statusCode).json({
            status,
            timestamp: new Date().toISOString(),
            uptime: process.uptime(),
            services: {
                database: dbHealthy ? 'connected' : 'disconnected',
                api: 'running'
            }
        });
    })
);

/**
 * GET /health/ready
 * Readiness probe for Kubernetes/container orchestration
 */
router.get('/ready',
    asyncHandler(async (req, res) => {
        const dbHealthy = await healthCheck();

        if (!dbHealthy) {
            return res.status(503).json({
                ready: false,
                message: 'Database not ready'
            });
        }

        res.json({
            ready: true,
            message: 'Service is ready to accept traffic'
        });
    })
);

/**
 * GET /health/live
 * Liveness probe
 */
router.get('/live', (req, res) => {
    res.json({
        alive: true,
        timestamp: new Date().toISOString()
    });
});

module.exports = router;
