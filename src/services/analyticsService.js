/**
 * Analytics Service
 * Provides analytical insights for vehicle performance
 * 
 * Key Metrics:
 * - Energy Efficiency (DC Delivered / AC Consumed)
 * - Power consumption trends
 * - Battery health indicators
 */

const { query } = require('../config/database');

/**
 * Get 24-hour performance summary for a vehicle
 * 
 * IMPORTANT: This query uses indexed columns and time-based filtering
 * to avoid full table scans on the historical data.
 * 
 * @param {string} vehicleId - Vehicle ID to analyze
 * @param {Object} options - Optional time range override
 * @returns {Promise<Object>} Performance summary
 */
const getVehiclePerformance = async (vehicleId, options = {}) => {
    // Default to last 24 hours
    const endTime = options.endTime || new Date();
    const startTime = options.startTime || new Date(endTime.getTime() - 24 * 60 * 60 * 1000);

    // Query to correlate vehicle (DC) data with associated meter (AC) data
    // Uses indexed time columns to avoid full table scans
    const result = await query(`
    WITH vehicle_data AS (
      SELECT 
        vehicle_id,
        SUM(kwh_delivered_dc) as total_dc_delivered,
        AVG(battery_temp) as avg_battery_temp,
        MIN(soc) as min_soc,
        MAX(soc) as max_soc,
        COUNT(*) as reading_count
      FROM vehicle_telemetry_history
      WHERE vehicle_id = $1 
        AND recorded_at >= $2 
        AND recorded_at <= $3
      GROUP BY vehicle_id
    ),
    -- Get meter data correlated with vehicle
    -- In real-world, there would be a vehicle_meter mapping table
    -- For this demo, we use a naming convention or direct association
    meter_data AS (
      SELECT 
        SUM(kwh_consumed_ac) as total_ac_consumed,
        AVG(voltage) as avg_voltage,
        COUNT(*) as meter_reading_count
      FROM meter_telemetry_history
      WHERE meter_id = $1 || '_meter'
        AND recorded_at >= $2 
        AND recorded_at <= $3
    )
    SELECT 
      COALESCE(v.vehicle_id, $1) as vehicle_id,
      COALESCE(v.total_dc_delivered, 0) as total_kwh_delivered_dc,
      COALESCE(m.total_ac_consumed, 0) as total_kwh_consumed_ac,
      CASE 
        WHEN COALESCE(m.total_ac_consumed, 0) > 0 
        THEN ROUND((COALESCE(v.total_dc_delivered, 0) / m.total_ac_consumed * 100)::numeric, 2)
        ELSE NULL 
      END as efficiency_ratio,
      COALESCE(ROUND(v.avg_battery_temp::numeric, 2), 0) as avg_battery_temp,
      COALESCE(ROUND(m.avg_voltage::numeric, 2), 0) as avg_voltage,
      COALESCE(v.min_soc, 0) as min_soc,
      COALESCE(v.max_soc, 0) as max_soc,
      COALESCE(v.reading_count, 0) as vehicle_readings,
      COALESCE(m.meter_reading_count, 0) as meter_readings,
      $2::timestamp as period_start,
      $3::timestamp as period_end
    FROM vehicle_data v
    FULL OUTER JOIN meter_data m ON true
  `, [vehicleId, startTime, endTime]);

    const data = result.rows[0];

    if (!data || (data.vehicle_readings === 0 && data.meter_readings === 0)) {
        return null;
    }

    // Calculate efficiency status
    let efficiencyStatus = 'unknown';
    if (data.efficiency_ratio !== null) {
        if (data.efficiency_ratio >= 90) {
            efficiencyStatus = 'excellent';
        } else if (data.efficiency_ratio >= 85) {
            efficiencyStatus = 'good';
        } else if (data.efficiency_ratio >= 75) {
            efficiencyStatus = 'fair';
        } else {
            efficiencyStatus = 'poor'; // Potential hardware fault
        }
    }

    return {
        vehicleId: data.vehicle_id,
        periodStart: data.period_start,
        periodEnd: data.period_end,
        energy: {
            totalKwhConsumedAc: parseFloat(data.total_kwh_consumed_ac) || 0,
            totalKwhDeliveredDc: parseFloat(data.total_kwh_delivered_dc) || 0,
            efficiencyRatio: data.efficiency_ratio ? parseFloat(data.efficiency_ratio) : null,
            efficiencyStatus
        },
        battery: {
            avgTemperature: parseFloat(data.avg_battery_temp) || 0,
            minSoc: parseFloat(data.min_soc) || 0,
            maxSoc: parseFloat(data.max_soc) || 0
        },
        grid: {
            avgVoltage: parseFloat(data.avg_voltage) || 0
        },
        metadata: {
            vehicleReadings: parseInt(data.vehicle_readings) || 0,
            meterReadings: parseInt(data.meter_readings) || 0
        }
    };
};

/**
 * Get fleet-wide efficiency summary
 * Aggregates performance across all vehicles
 * 
 * @param {Object} options - Time range options
 * @returns {Promise<Object>} Fleet summary
 */
const getFleetSummary = async (options = {}) => {
    const endTime = options.endTime || new Date();
    const startTime = options.startTime || new Date(endTime.getTime() - 24 * 60 * 60 * 1000);

    const result = await query(`
    SELECT 
      COUNT(DISTINCT vehicle_id) as total_vehicles,
      SUM(kwh_delivered_dc) as total_dc_delivered,
      AVG(battery_temp) as avg_battery_temp,
      AVG(soc) as avg_soc,
      COUNT(*) as total_readings
    FROM vehicle_telemetry_history
    WHERE recorded_at >= $1 AND recorded_at <= $2
  `, [startTime, endTime]);

    const meterResult = await query(`
    SELECT 
      COUNT(DISTINCT meter_id) as total_meters,
      SUM(kwh_consumed_ac) as total_ac_consumed,
      AVG(voltage) as avg_voltage,
      COUNT(*) as total_readings
    FROM meter_telemetry_history
    WHERE recorded_at >= $1 AND recorded_at <= $2
  `, [startTime, endTime]);

    const vehicleData = result.rows[0];
    const meterData = meterResult.rows[0];

    const totalAc = parseFloat(meterData.total_ac_consumed) || 0;
    const totalDc = parseFloat(vehicleData.total_dc_delivered) || 0;
    const fleetEfficiency = totalAc > 0 ? ((totalDc / totalAc) * 100).toFixed(2) : null;

    return {
        periodStart: startTime,
        periodEnd: endTime,
        fleet: {
            totalVehicles: parseInt(vehicleData.total_vehicles) || 0,
            totalMeters: parseInt(meterData.total_meters) || 0
        },
        energy: {
            totalKwhConsumedAc: totalAc,
            totalKwhDeliveredDc: totalDc,
            fleetEfficiencyRatio: fleetEfficiency ? parseFloat(fleetEfficiency) : null,
            estimatedPowerLoss: totalAc > 0 ? (totalAc - totalDc).toFixed(2) : 0
        },
        averages: {
            batteryTemp: parseFloat(vehicleData.avg_battery_temp)?.toFixed(2) || 0,
            soc: parseFloat(vehicleData.avg_soc)?.toFixed(2) || 0,
            voltage: parseFloat(meterData.avg_voltage)?.toFixed(2) || 0
        },
        metadata: {
            vehicleReadings: parseInt(vehicleData.total_readings) || 0,
            meterReadings: parseInt(meterData.total_readings) || 0
        }
    };
};

/**
 * Get efficiency alerts for vehicles below threshold
 * @param {number} threshold - Efficiency threshold percentage (default 85)
 * @returns {Promise<Array>} List of vehicles with low efficiency
 */
const getEfficiencyAlerts = async (threshold = 85) => {
    const endTime = new Date();
    const startTime = new Date(endTime.getTime() - 24 * 60 * 60 * 1000);

    const result = await query(`
    WITH vehicle_efficiency AS (
      SELECT 
        v.vehicle_id,
        SUM(v.kwh_delivered_dc) as total_dc,
        SUM(m.kwh_consumed_ac) as total_ac,
        AVG(v.battery_temp) as avg_temp
      FROM vehicle_telemetry_history v
      LEFT JOIN meter_telemetry_history m 
        ON m.meter_id = v.vehicle_id || '_meter'
        AND m.recorded_at >= $2 AND m.recorded_at <= $3
      WHERE v.recorded_at >= $2 AND v.recorded_at <= $3
      GROUP BY v.vehicle_id
    )
    SELECT 
      vehicle_id,
      total_dc,
      total_ac,
      CASE WHEN total_ac > 0 
        THEN ROUND((total_dc / total_ac * 100)::numeric, 2) 
        ELSE NULL 
      END as efficiency,
      avg_temp
    FROM vehicle_efficiency
    WHERE total_ac > 0 
      AND (total_dc / total_ac * 100) < $1
    ORDER BY efficiency ASC
  `, [threshold, startTime, endTime]);

    return result.rows.map(row => ({
        vehicleId: row.vehicle_id,
        efficiency: parseFloat(row.efficiency),
        totalDcDelivered: parseFloat(row.total_dc),
        totalAcConsumed: parseFloat(row.total_ac),
        avgBatteryTemp: parseFloat(row.avg_temp)?.toFixed(2),
        alert: 'LOW_EFFICIENCY',
        recommendation: row.efficiency < 75
            ? 'Immediate hardware inspection recommended'
            : 'Schedule maintenance check'
    }));
};

module.exports = {
    getVehiclePerformance,
    getFleetSummary,
    getEfficiencyAlerts
};
