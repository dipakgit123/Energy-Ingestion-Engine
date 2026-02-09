/**
 * Energy Ingestion Engine - Main Application Entry Point
 * 
 * High-Scale Telemetry Ingestion System for Smart Meters and EV Fleets
 * Designed to handle 14.4M+ records daily (10,000+ devices)
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');

// Import middleware
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

// Import routes
const healthRoutes = require('./routes/healthRoutes');
const ingestRoutes = require('./routes/ingestRoutes');
const analyticsRoutes = require('./routes/analyticsRoutes');

// Import database
const { closePool } = require('./config/database');

// Create Express app
const app = express();

// ===========================================
// MIDDLEWARE CONFIGURATION
// ===========================================

// Security middleware
app.use(helmet());

// CORS configuration
app.use(cors({
    origin: process.env.CORS_ORIGIN || '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));

// Request logging
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Body parsing - increased limit for batch operations
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request timing middleware
app.use((req, res, next) => {
    req.startTime = Date.now();
    res.on('finish', () => {
        const duration = Date.now() - req.startTime;
        if (duration > 500) {
            console.warn(`[SLOW REQUEST] ${req.method} ${req.path} took ${duration}ms`);
        }
    });
    next();
});

// ===========================================
// ROUTES
// ===========================================

// Health check endpoints
app.use('/health', healthRoutes);

// API v1 routes
app.use('/v1/ingest', ingestRoutes);
app.use('/v1/analytics', analyticsRoutes);

// Root endpoint
app.get('/', (req, res) => {
    res.json({
        name: 'Energy Ingestion Engine',
        version: '1.0.0',
        description: 'High-Scale Telemetry Ingestion for Smart Meters and EV Fleets',
        endpoints: {
            health: '/health',
            ingest: {
                meter: 'POST /v1/ingest/meter',
                meterBatch: 'POST /v1/ingest/meter/batch',
                meterStatus: 'GET /v1/ingest/meter/:meterId/status',
                vehicle: 'POST /v1/ingest/vehicle',
                vehicleBatch: 'POST /v1/ingest/vehicle/batch',
                vehicleStatus: 'GET /v1/ingest/vehicle/:vehicleId/status'
            },
            analytics: {
                vehiclePerformance: 'GET /v1/analytics/performance/:vehicleId',
                fleetSummary: 'GET /v1/analytics/fleet/summary',
                efficiencyAlerts: 'GET /v1/analytics/alerts/efficiency'
            }
        },
        documentation: 'See README.md for detailed API documentation'
    });
});

// ===========================================
// ERROR HANDLING
// ===========================================

// 404 handler
app.use(notFoundHandler);

// Global error handler
app.use(errorHandler);

// ===========================================
// SERVER STARTUP
// ===========================================

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
    console.log('=========================================');
    console.log('  Energy Ingestion Engine Started');
    console.log('=========================================');
    console.log(`  Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`  Port: ${PORT}`);
    console.log(`  Time: ${new Date().toISOString()}`);
    console.log('=========================================');
    console.log('  Available Endpoints:');
    console.log('  - Health: GET /health');
    console.log('  - Ingest Meter: POST /v1/ingest/meter');
    console.log('  - Ingest Vehicle: POST /v1/ingest/vehicle');
    console.log('  - Analytics: GET /v1/analytics/performance/:vehicleId');
    console.log('=========================================');
});

// ===========================================
// GRACEFUL SHUTDOWN
// ===========================================

const gracefulShutdown = async (signal) => {
    console.log(`\n[${signal}] Initiating graceful shutdown...`);

    server.close(async () => {
        console.log('[SHUTDOWN] HTTP server closed');

        try {
            await closePool();
            console.log('[SHUTDOWN] Database connections closed');
            process.exit(0);
        } catch (error) {
            console.error('[SHUTDOWN] Error closing database:', error);
            process.exit(1);
        }
    });

    // Force exit after 30 seconds
    setTimeout(() => {
        console.error('[SHUTDOWN] Forced shutdown after timeout');
        process.exit(1);
    }, 30000);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

module.exports = app;
