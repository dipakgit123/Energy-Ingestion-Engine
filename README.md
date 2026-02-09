# Energy Ingestion Engine

A high-scale telemetry ingestion system designed to handle **14.4+ million records daily** from Smart Meters and EV Fleets. Built with Node.js, Express, and PostgreSQL.

![Architecture](https://img.shields.io/badge/Architecture-Microservice-blue)
![Node.js](https://img.shields.io/badge/Node.js-18+-green)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-15-blue)
![Docker](https://img.shields.io/badge/Docker-Ready-2496ED)

---

## 📑 Table of Contents

- [Executive Summary](#-executive-summary)
- [Architecture Overview](#-architecture-overview)
- [Data Strategy](#-data-strategy)
- [Quick Start](#-quick-start)
- [API Reference](#-api-reference)
- [Performance Considerations](#-performance-considerations)
- [Database Schema](#-database-schema)

---

## 🎯 Executive Summary

This system manages a fleet ecosystem of **10,000+ Smart Meters and EV Fleets**, consuming two independent data streams arriving every **60 seconds** from each device:

| Stream | Source | Data Points |
|--------|--------|-------------|
| **Meter Stream** | Smart Meter (Grid Side) | `meterId`, `kwhConsumedAc`, `voltage`, `timestamp` |
| **Vehicle Stream** | EV & Charger (Vehicle Side) | `vehicleId`, `soc`, `kwhDeliveredDc`, `batteryTemp`, `timestamp` |

### Power Loss Thesis
- **AC Consumed** is always higher than **DC Delivered** due to conversion loss
- **Efficiency < 85%** indicates potential hardware fault or energy leakage

---

## 🏗 Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                     DATA INGESTION LAYER                         │
├─────────────────────────────────────────────────────────────────┤
│                                                                  │
│   ┌──────────────┐          ┌──────────────┐                    │
│   │ Meter Stream │          │Vehicle Stream│                    │
│   │  (1-min)     │          │   (1-min)    │                    │
│   └──────┬───────┘          └──────┬───────┘                    │
│          │                         │                             │
│          ▼                         ▼                             │
│   ┌──────────────────────────────────────────┐                  │
│   │         Validation Layer (Joi)           │                  │
│   │   • Schema validation                    │                  │
│   │   • Type coercion                        │                  │
│   │   • Sanitization                         │                  │
│   └──────────────────┬───────────────────────┘                  │
│                      │                                           │
│          ┌───────────┴───────────┐                              │
│          │                       │                               │
│          ▼                       ▼                               │
│   ┌─────────────┐         ┌─────────────┐                       │
│   │  UPSERT     │         │   INSERT    │                       │
│   │ (Live Path) │         │(History Path)│                       │
│   └──────┬──────┘         └──────┬──────┘                       │
│          │                       │                               │
└──────────┼───────────────────────┼───────────────────────────────┘
           │                       │
           ▼                       ▼
┌──────────────────┐    ┌────────────────────────┐
│   HOT DATA       │    │      COLD DATA         │
│ ─────────────────│    │ ──────────────────────│
│ • meter_status   │    │ • meter_telemetry_     │
│ • vehicle_status │    │   history (partitioned)│
│                  │    │ • vehicle_telemetry_   │
│ Fast dashboard   │    │   history (partitioned)│
│ queries          │    │                        │
│                  │    │ Analytics & Reporting  │
└──────────────────┘    └────────────────────────┘
```

---

## 💾 Data Strategy

### Hot vs Cold Data Separation

This system implements a **dual-write pattern** to optimize for both real-time dashboards and historical analytics:

| Aspect | Hot Data (Live) | Cold Data (Historical) |
|--------|-----------------|------------------------|
| **Tables** | `meter_status`, `vehicle_status` | `*_telemetry_history` |
| **Operation** | UPSERT (ON CONFLICT UPDATE) | INSERT (append-only) |
| **Purpose** | "What's the current SoC?" | "24-hour efficiency report" |
| **Row Count** | 1 per device (~10K rows) | Billions over time |
| **Query Speed** | <10ms | Optimized via indexes |

### Why This Approach?

```
WITHOUT Hot/Cold Separation:
─────────────────────────────
Dashboard Query: "Get current battery % for Vehicle-001"
→ Scans 14.4M daily rows to find latest
→ Query time: 5-30 seconds ❌

WITH Hot/Cold Separation:
─────────────────────────────
Dashboard Query: "Get current battery % for Vehicle-001"
→ Direct primary key lookup on status table
→ Query time: <10ms ✅
```

### Insert vs Upsert Strategy

```javascript
// HOT PATH: UPSERT for live status
INSERT INTO vehicle_status (vehicle_id, soc, ...)
VALUES ($1, $2, ...)
ON CONFLICT (vehicle_id) 
DO UPDATE SET soc = EXCLUDED.soc, ...

// COLD PATH: INSERT for historical audit trail
INSERT INTO vehicle_telemetry_history (vehicle_id, soc, ...)
VALUES ($1, $2, ...)
```

### Table Partitioning

Historical tables are **partitioned by month** for:
- ✅ Efficient time-range queries (partition pruning)
- ✅ Easy data lifecycle management (drop old partitions)
- ✅ Improved query performance (smaller index sizes)

```sql
-- Partitioned table definition
CREATE TABLE vehicle_telemetry_history (
    id BIGSERIAL,
    vehicle_id VARCHAR(100) NOT NULL,
    soc DECIMAL(5, 2) NOT NULL,
    ...
    recorded_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (id, recorded_at)
) PARTITION BY RANGE (recorded_at);

-- Monthly partitions
CREATE TABLE vehicle_telemetry_history_2026_02
PARTITION OF vehicle_telemetry_history
FOR VALUES FROM ('2026-02-01') TO ('2026-03-01');
```

---

## 🚀 Quick Start

### Prerequisites

- Docker & Docker Compose
- Node.js 18+ (for local development)

### Using Docker Compose (Recommended)

```bash
# Clone the repository
cd energy-ingestion-engine

# Start all services
docker-compose up -d

# The API will be available at http://localhost:3000
# PostgreSQL at localhost:5432
```

### Local Development

```bash
# Install dependencies
npm install

# Start PostgreSQL (ensure it's running on localhost:5432)
# Or use: docker-compose up -d postgres

# Initialize database schema
npm run db:init

# Start development server
npm run dev
```

### Verify Installation

```bash
# Health check
curl http://localhost:3000/health

# Expected response:
{
  "status": "healthy",
  "services": {
    "database": "connected",
    "api": "running"
  }
}
```

---

## 📡 API Reference

### Base URL
```
http://localhost:3000
```

### Endpoints Overview

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/v1/ingest/meter` | Ingest single meter reading |
| `POST` | `/v1/ingest/meter/batch` | Ingest batch meter readings |
| `GET` | `/v1/ingest/meter/:id/status` | Get current meter status |
| `POST` | `/v1/ingest/vehicle` | Ingest single vehicle reading |
| `POST` | `/v1/ingest/vehicle/batch` | Ingest batch vehicle readings |
| `GET` | `/v1/ingest/vehicle/:id/status` | Get current vehicle status |
| `GET` | `/v1/analytics/performance/:vehicleId` | **24-hour performance summary** |
| `GET` | `/v1/analytics/fleet/summary` | Fleet-wide summary |
| `GET` | `/v1/analytics/alerts/efficiency` | Low efficiency alerts |

---

### Ingest Meter Reading

```bash
POST /v1/ingest/meter
Content-Type: application/json

{
  "meterId": "METER-001",
  "kwhConsumedAc": 125.5,
  "voltage": 230.5,
  "timestamp": "2026-02-08T10:00:00Z"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Meter reading ingested successfully",
  "data": {
    "meterId": "METER-001",
    "timestamp": "2026-02-08T10:00:00Z"
  }
}
```

---

### Ingest Vehicle Reading

```bash
POST /v1/ingest/vehicle
Content-Type: application/json

{
  "vehicleId": "VEH-001",
  "soc": 75.5,
  "kwhDeliveredDc": 45.2,
  "batteryTemp": 32.5,
  "timestamp": "2026-02-08T10:00:00Z"
}
```

---

### Batch Ingestion

```bash
POST /v1/ingest/vehicle/batch
Content-Type: application/json

[
  {
    "vehicleId": "VEH-001",
    "soc": 75.5,
    "kwhDeliveredDc": 45.2,
    "batteryTemp": 32.5,
    "timestamp": "2026-02-08T10:00:00Z"
  },
  {
    "vehicleId": "VEH-002",
    "soc": 80.0,
    "kwhDeliveredDc": 50.0,
    "batteryTemp": 30.0,
    "timestamp": "2026-02-08T10:00:00Z"
  }
]
```

**Response:**
```json
{
  "success": true,
  "message": "Batch processed: 2 succeeded, 0 failed",
  "data": {
    "success": 2,
    "failed": 0,
    "totalProcessed": 2,
    "processingTimeMs": 45,
    "throughputPerSecond": 44
  }
}
```

---

### Get 24-Hour Performance (Analytics Endpoint)

```bash
GET /v1/analytics/performance/VEH-001
```

**Response:**
```json
{
  "success": true,
  "data": {
    "vehicleId": "VEH-001",
    "periodStart": "2026-02-07T10:00:00Z",
    "periodEnd": "2026-02-08T10:00:00Z",
    "energy": {
      "totalKwhConsumedAc": 500.5,
      "totalKwhDeliveredDc": 425.4,
      "efficiencyRatio": 85.0,
      "efficiencyStatus": "good"
    },
    "battery": {
      "avgTemperature": 32.5,
      "minSoc": 20.0,
      "maxSoc": 95.0
    },
    "grid": {
      "avgVoltage": 230.5
    },
    "metadata": {
      "vehicleReadings": 1440,
      "meterReadings": 1440
    }
  }
}
```

**Efficiency Status Thresholds:**
- `excellent`: ≥ 90%
- `good`: 85-89%
- `fair`: 75-84%
- `poor`: < 75% ⚠️ (potential hardware fault)

---

## ⚡ Performance Considerations

### Handling 14.4 Million Records Daily

| Metric | Value |
|--------|-------|
| Devices | 10,000+ |
| Streams per device | 2 (meter + vehicle) |
| Readings per minute | ~20,000 |
| Readings per day | ~14.4M |
| Writes per second (avg) | ~167 |
| Peak writes per second | ~500+ |

### Optimizations Implemented

1. **Connection Pooling**
   - Min: 5 connections
   - Max: 50 connections
   - Prevents connection exhaustion under load

2. **Indexed Queries**
   ```sql
   -- Composite index for time-range + device queries
   CREATE INDEX idx_vehicle_history_vehicle_time 
   ON vehicle_telemetry_history (vehicle_id, recorded_at DESC);
   ```

3. **Partition Pruning**
   - Queries on `recorded_at` automatically skip irrelevant partitions
   - 24-hour query only scans current partition

4. **Hot/Cold Separation**
   - Dashboard queries hit 10K-row status tables
   - Never scan billions of historical rows

5. **Batch Operations**
   - Support up to 1000 readings per batch
   - Transaction-wrapped for consistency

### Query Performance (No Full Table Scans)

```sql
-- This query uses partition pruning + index
EXPLAIN ANALYZE
SELECT * FROM vehicle_telemetry_history
WHERE vehicle_id = 'VEH-001'
  AND recorded_at >= NOW() - INTERVAL '24 hours';

-- Result: Index Scan on idx_vehicle_history_vehicle_time
-- Time: ~5-20ms (not 30+ seconds!)
```

---

## 📊 Database Schema

### Entity Relationship

```
┌─────────────────────┐         ┌─────────────────────┐
│    meter_status     │         │   vehicle_status    │
│─────────────────────│         │─────────────────────│
│ meter_id (PK)       │         │ vehicle_id (PK)     │
│ kwh_consumed_ac     │         │ soc                 │
│ voltage             │         │ kwh_delivered_dc    │
│ last_reading_at     │         │ battery_temp        │
│ updated_at          │         │ last_reading_at     │
└─────────────────────┘         │ updated_at          │
                                └─────────────────────┘
         │                                │
         │ 1:N                            │ 1:N
         ▼                                ▼
┌─────────────────────────┐   ┌─────────────────────────┐
│ meter_telemetry_history │   │vehicle_telemetry_history│
│ (PARTITIONED)           │   │ (PARTITIONED)           │
│─────────────────────────│   │─────────────────────────│
│ id                      │   │ id                      │
│ meter_id                │   │ vehicle_id              │
│ kwh_consumed_ac         │   │ soc                     │
│ voltage                 │   │ kwh_delivered_dc        │
│ recorded_at (PARTITION) │   │ battery_temp            │
│ ingested_at             │   │ recorded_at (PARTITION) │
└─────────────────────────┘   │ ingested_at             │
                              └─────────────────────────┘
```

---

## 🔧 Configuration

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | 3000 | API server port |
| `NODE_ENV` | development | Environment mode |
| `DB_HOST` | localhost | PostgreSQL host |
| `DB_PORT` | 5432 | PostgreSQL port |
| `DB_NAME` | energy_db | Database name |
| `DB_USER` | postgres | Database user |
| `DB_PASSWORD` | postgres | Database password |
| `DB_POOL_MIN` | 5 | Min pool connections |
| `DB_POOL_MAX` | 50 | Max pool connections |

---

## 📁 Project Structure

```
energy-ingestion-engine/
├── src/
│   ├── config/
│   │   └── database.js       # PostgreSQL connection pool
│   ├── middleware/
│   │   ├── errorHandler.js   # Global error handling
│   │   └── validation.js     # Request validation middleware
│   ├── routes/
│   │   ├── analyticsRoutes.js
│   │   ├── healthRoutes.js
│   │   └── ingestRoutes.js
│   ├── services/
│   │   ├── analyticsService.js  # Performance analytics
│   │   └── telemetryService.js  # Ingestion logic
│   ├── validators/
│   │   └── schemas.js        # Joi validation schemas
│   └── index.js              # Express app entry point
├── scripts/
│   ├── init-db.js            # Database initialization
│   └── schema.sql            # SQL schema reference
├── docker-compose.yml
├── Dockerfile
├── package.json
└── README.md
```

---

## 🧪 Testing the System

### Sample Test Flow

```bash
# 1. Start the system
docker-compose up -d

# 2. Ingest meter readings
curl -X POST http://localhost:3000/v1/ingest/meter \
  -H "Content-Type: application/json" \
  -d '{
    "meterId": "VEH-001_meter",
    "kwhConsumedAc": 100.0,
    "voltage": 230.0,
    "timestamp": "2026-02-08T10:00:00Z"
  }'

# 3. Ingest vehicle readings
curl -X POST http://localhost:3000/v1/ingest/vehicle \
  -H "Content-Type: application/json" \
  -d '{
    "vehicleId": "VEH-001",
    "soc": 75.5,
    "kwhDeliveredDc": 85.0,
    "batteryTemp": 32.5,
    "timestamp": "2026-02-08T10:00:00Z"
  }'

# 4. Check current status (HOT data)
curl http://localhost:3000/v1/ingest/vehicle/VEH-001/status

# 5. Get 24-hour analytics
curl http://localhost:3000/v1/analytics/performance/VEH-001
```

---

## 📜 License

MIT License - See LICENSE file for details.

---

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Commit your changes
4. Push to the branch
5. Open a Pull Request

---

**Built with ❤️ for high-scale IoT telemetry processing**
