/**
 * Telemetry Service
 * Handles data persistence for Meter and Vehicle telemetry
 * 
 * Data Strategy:
 * - Hot Data (Live Status): UPSERT for current device status
 * - Cold Data (History): INSERT for append-only historical records
 */

const { query, getClient } = require('../config/database');

/**
 * ========================================
 * METER TELEMETRY OPERATIONS
 * ========================================
 */

/**
 * Ingest a single meter reading
 * Performs dual-write: UPSERT to live status + INSERT to history
 * 
 * @param {Object} data - Meter telemetry data
 * @returns {Promise<Object>} Ingestion result
 */
const ingestMeterReading = async (data) => {
    const { meterId, kwhConsumedAc, voltage, timestamp } = data;
    const client = await getClient();

    try {
        await client.query('BEGIN');

        // HOT PATH: UPSERT to meter_status (live data for dashboards)
        await client.query(`
      INSERT INTO meter_status (meter_id, kwh_consumed_ac, voltage, last_reading_at, updated_at)
      VALUES ($1, $2, $3, $4, NOW())
      ON CONFLICT (meter_id) 
      DO UPDATE SET 
        kwh_consumed_ac = EXCLUDED.kwh_consumed_ac,
        voltage = EXCLUDED.voltage,
        last_reading_at = EXCLUDED.last_reading_at,
        updated_at = NOW()
    `, [meterId, kwhConsumedAc, voltage, timestamp]);

        // COLD PATH: INSERT to meter_telemetry_history (append-only audit trail)
        await client.query(`
      INSERT INTO meter_telemetry_history (meter_id, kwh_consumed_ac, voltage, recorded_at)
      VALUES ($1, $2, $3, $4)
    `, [meterId, kwhConsumedAc, voltage, timestamp]);

        await client.query('COMMIT');

        return { success: true, meterId, timestamp };
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
};

/**
 * Batch ingest meter readings
 * Optimized for high-throughput using bulk INSERT
 * 
 * @param {Array} readings - Array of meter readings
 * @returns {Promise<Object>} Batch ingestion result
 */
const ingestMeterBatch = async (readings) => {
    const client = await getClient();
    const results = { success: 0, failed: 0, errors: [] };

    try {
        await client.query('BEGIN');

        for (const reading of readings) {
            try {
                const { meterId, kwhConsumedAc, voltage, timestamp } = reading;

                // HOT PATH: UPSERT
                await client.query(`
          INSERT INTO meter_status (meter_id, kwh_consumed_ac, voltage, last_reading_at, updated_at)
          VALUES ($1, $2, $3, $4, NOW())
          ON CONFLICT (meter_id) 
          DO UPDATE SET 
            kwh_consumed_ac = EXCLUDED.kwh_consumed_ac,
            voltage = EXCLUDED.voltage,
            last_reading_at = EXCLUDED.last_reading_at,
            updated_at = NOW()
        `, [meterId, kwhConsumedAc, voltage, timestamp]);

                // COLD PATH: INSERT
                await client.query(`
          INSERT INTO meter_telemetry_history (meter_id, kwh_consumed_ac, voltage, recorded_at)
          VALUES ($1, $2, $3, $4)
        `, [meterId, kwhConsumedAc, voltage, timestamp]);

                results.success++;
            } catch (error) {
                results.failed++;
                results.errors.push({ meterId: reading.meterId, error: error.message });
            }
        }

        await client.query('COMMIT');
        return results;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
};

/**
 * Get current meter status
 * @param {string} meterId 
 * @returns {Promise<Object>}
 */
const getMeterStatus = async (meterId) => {
    const result = await query(
        'SELECT * FROM meter_status WHERE meter_id = $1',
        [meterId]
    );
    return result.rows[0] || null;
};

/**
 * ========================================
 * VEHICLE TELEMETRY OPERATIONS
 * ========================================
 */

/**
 * Ingest a single vehicle reading
 * Performs dual-write: UPSERT to live status + INSERT to history
 * 
 * @param {Object} data - Vehicle telemetry data
 * @returns {Promise<Object>} Ingestion result
 */
const ingestVehicleReading = async (data) => {
    const { vehicleId, soc, kwhDeliveredDc, batteryTemp, timestamp } = data;
    const client = await getClient();

    try {
        await client.query('BEGIN');

        // HOT PATH: UPSERT to vehicle_status (live data for dashboards)
        await client.query(`
      INSERT INTO vehicle_status (vehicle_id, soc, kwh_delivered_dc, battery_temp, last_reading_at, updated_at)
      VALUES ($1, $2, $3, $4, $5, NOW())
      ON CONFLICT (vehicle_id) 
      DO UPDATE SET 
        soc = EXCLUDED.soc,
        kwh_delivered_dc = EXCLUDED.kwh_delivered_dc,
        battery_temp = EXCLUDED.battery_temp,
        last_reading_at = EXCLUDED.last_reading_at,
        updated_at = NOW()
    `, [vehicleId, soc, kwhDeliveredDc, batteryTemp, timestamp]);

        // COLD PATH: INSERT to vehicle_telemetry_history (append-only audit trail)
        await client.query(`
      INSERT INTO vehicle_telemetry_history (vehicle_id, soc, kwh_delivered_dc, battery_temp, recorded_at)
      VALUES ($1, $2, $3, $4, $5)
    `, [vehicleId, soc, kwhDeliveredDc, batteryTemp, timestamp]);

        await client.query('COMMIT');

        return { success: true, vehicleId, timestamp };
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
};

/**
 * Batch ingest vehicle readings
 * Optimized for high-throughput
 * 
 * @param {Array} readings - Array of vehicle readings
 * @returns {Promise<Object>} Batch ingestion result
 */
const ingestVehicleBatch = async (readings) => {
    const client = await getClient();
    const results = { success: 0, failed: 0, errors: [] };

    try {
        await client.query('BEGIN');

        for (const reading of readings) {
            try {
                const { vehicleId, soc, kwhDeliveredDc, batteryTemp, timestamp } = reading;

                // HOT PATH: UPSERT
                await client.query(`
          INSERT INTO vehicle_status (vehicle_id, soc, kwh_delivered_dc, battery_temp, last_reading_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, NOW())
          ON CONFLICT (vehicle_id) 
          DO UPDATE SET 
            soc = EXCLUDED.soc,
            kwh_delivered_dc = EXCLUDED.kwh_delivered_dc,
            battery_temp = EXCLUDED.battery_temp,
            last_reading_at = EXCLUDED.last_reading_at,
            updated_at = NOW()
        `, [vehicleId, soc, kwhDeliveredDc, batteryTemp, timestamp]);

                // COLD PATH: INSERT
                await client.query(`
          INSERT INTO vehicle_telemetry_history (vehicle_id, soc, kwh_delivered_dc, battery_temp, recorded_at)
          VALUES ($1, $2, $3, $4, $5)
        `, [vehicleId, soc, kwhDeliveredDc, batteryTemp, timestamp]);

                results.success++;
            } catch (error) {
                results.failed++;
                results.errors.push({ vehicleId: reading.vehicleId, error: error.message });
            }
        }

        await client.query('COMMIT');
        return results;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
};

/**
 * Get current vehicle status
 * @param {string} vehicleId 
 * @returns {Promise<Object>}
 */
const getVehicleStatus = async (vehicleId) => {
    const result = await query(
        'SELECT * FROM vehicle_status WHERE vehicle_id = $1',
        [vehicleId]
    );
    return result.rows[0] || null;
};

module.exports = {
    // Meter operations
    ingestMeterReading,
    ingestMeterBatch,
    getMeterStatus,

    // Vehicle operations
    ingestVehicleReading,
    ingestVehicleBatch,
    getVehicleStatus
};
