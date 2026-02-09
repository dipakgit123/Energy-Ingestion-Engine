/**
 * Database Configuration
 * Optimized PostgreSQL connection pool for high-throughput ingestion
 * Supports both local PostgreSQL and Neon cloud database
 */

const { Pool } = require('pg');
require('dotenv').config();

// Determine connection configuration
// Priority: DATABASE_URL (for Neon/cloud) > individual env vars (for local)
const getPoolConfig = () => {
  if (process.env.DATABASE_URL) {
    // Cloud database (Neon) configuration
    return {
      connectionString: process.env.DATABASE_URL,
      ssl: {
        rejectUnauthorized: false
      },
      // Connection Pool Settings
      min: parseInt(process.env.DB_POOL_MIN) || 2,
      max: parseInt(process.env.DB_POOL_MAX) || 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      statement_timeout: 30000,
    };
  }

  // Local database configuration
  return {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT) || 5432,
    database: process.env.DB_NAME || 'energy_db',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    min: parseInt(process.env.DB_POOL_MIN) || 5,
    max: parseInt(process.env.DB_POOL_MAX) || 50,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    statement_timeout: 30000,
  };
};

const pool = new Pool(getPoolConfig());

// Log pool events for monitoring
pool.on('connect', () => {
  console.log('[DB] New client connected to pool');
});

pool.on('error', (err) => {
  console.error('[DB] Unexpected error on idle client:', err);
});

/**
 * Execute a query with automatic client management
 * @param {string} text - SQL query text
 * @param {Array} params - Query parameters
 * @returns {Promise<Object>} Query result
 */
const query = async (text, params) => {
  const start = Date.now();
  try {
    const result = await pool.query(text, params);
    const duration = Date.now() - start;

    // Log slow queries (> 100ms) for optimization
    if (duration > 100) {
      console.warn(`[DB] Slow query detected (${duration}ms):`, text.substring(0, 100));
    }

    return result;
  } catch (error) {
    console.error('[DB] Query error:', error.message);
    throw error;
  }
};

/**
 * Get a client for transaction support
 * @returns {Promise<Object>} Pool client
 */
const getClient = async () => {
  return await pool.connect();
};

/**
 * Check database connection health
 * @returns {Promise<boolean>}
 */
const healthCheck = async () => {
  try {
    const result = await query('SELECT NOW()');
    return !!result.rows[0];
  } catch (error) {
    return false;
  }
};

/**
 * Graceful shutdown
 */
const closePool = async () => {
  console.log('[DB] Closing connection pool...');
  await pool.end();
  console.log('[DB] Connection pool closed');
};

module.exports = {
  pool,
  query,
  getClient,
  healthCheck,
  closePool
};
