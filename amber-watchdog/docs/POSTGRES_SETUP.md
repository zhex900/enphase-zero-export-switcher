# PostgreSQL Setup for Power Readings

This document explains how to set up PostgreSQL database to track power and weather readings.

> **Note**: For multi-tenant setup with Supabase authentication, see [MULTI_TENANT_SETUP.md](./MULTI_TENANT_SETUP.md)

## Overview

The watchdog service now stores power and weather data in PostgreSQL using Drizzle ORM. This allows you to:
- Track historical power consumption and generation
- Monitor battery states over time
- Analyze weather patterns and their impact on solar generation
- Query and visualize data for insights

## Prerequisites

- PostgreSQL database (version 12 or higher)
- Connection string to your PostgreSQL database

## Setup Steps

### 1. Create Database

```sql
CREATE DATABASE amber_watchdog;
```

### 2. Run Migration

Run the migration SQL file to create the `power_readings` table:

```bash
psql -d amber_watchdog -f src/db/migrations/001_create_power_readings.sql
```

Or manually execute the SQL from `src/db/migrations/001_create_power_readings.sql` in your PostgreSQL client.

### 3. Configure Connection String

Set the `POSTGRES_CONNECTION_STRING` environment variable:

**Format:**
```
postgresql://username:password@host:port/database
```

**Example:**
```bash
export POSTGRES_CONNECTION_STRING="postgresql://user:password@localhost:5432/amber_watchdog"
```

For local development, add it to your `.env` file:
```
POSTGRES_CONNECTION_STRING=postgresql://user:password@localhost:5432/amber_watchdog
```

For AWS Lambda, set it as an environment variable or SSM parameter.

## Data Schema

The `power_readings` table stores:

### Power Data (from Amber/Enphase)
- `site_power_w`: Total site power in watts
- `solar_power_w`: Solar generation in watts
- `battery_power_w`: Battery power in watts
- `fixed_load_power_w`: Fixed load power in watts
- `power_state`: Current power state (e.g., "OFF_GRID_FROM_BATTERY")
- `power_state_action`: Power state action
- `power_state_action_title`: Human-readable action title
- `state_of_charge_percentage`: Battery state of charge
- `current_general_usage_price`: Current import price (cents/kWh)
- `current_feed_in_price`: Current export price (cents/kWh)

### Tesla Data
- `tesla_percentage_charged`: Tesla battery charge percentage
- `tesla_grid_power`: Grid power from Tesla perspective
- `tesla_solar_power`: Solar power from Tesla perspective
- `tesla_battery_power`: Battery power from Tesla perspective
- `tesla_load_power`: Load power from Tesla perspective
- `tesla_backup_reserve_percent`: Backup reserve percentage

### Weather Data
- `weather_time`: Timestamp of weather data
- `sunset`: Sunset time
- `sunrise`: Sunrise time
- `remaining_sunlight_hours`: Hours of sunlight remaining
- `cloud_cover_mean`: Mean cloud cover percentage
- `current_cloud_cover`: Current cloud cover percentage

## Usage

The service automatically saves readings every time `analyzeBadStates()` is called in the decision engine. No additional code is required - just ensure the connection string is configured.

## Querying Data

Example queries:

```sql
-- Get latest 100 readings
SELECT * FROM power_readings ORDER BY timestamp DESC LIMIT 100;

-- Get readings from last 24 hours
SELECT * FROM power_readings 
WHERE timestamp > NOW() - INTERVAL '24 hours'
ORDER BY timestamp DESC;

-- Average solar power by hour
SELECT 
  DATE_TRUNC('hour', timestamp) as hour,
  AVG(solar_power_w) as avg_solar_power
FROM power_readings
WHERE timestamp > NOW() - INTERVAL '7 days'
GROUP BY hour
ORDER BY hour DESC;

-- Find times when grid power was used
SELECT timestamp, tesla_grid_power, power_state
FROM power_readings
WHERE tesla_grid_power > 0
ORDER BY timestamp DESC;
```

## Optional: Using Drizzle Kit for Migrations

If you want to use Drizzle Kit for managing migrations:

1. Install Drizzle Kit:
```bash
npm install -D drizzle-kit
```

2. Add to `package.json`:
```json
{
  "scripts": {
    "db:generate": "drizzle-kit generate",
    "db:migrate": "drizzle-kit migrate",
    "db:studio": "drizzle-kit studio"
  }
}
```

3. Create `drizzle.config.ts`:
```typescript
import type { Config } from 'drizzle-kit';

export default {
  schema: './src/db/schema.ts',
  out: './src/db/migrations',
  driver: 'pg',
  dbCredentials: {
    connectionString: process.env.POSTGRES_CONNECTION_STRING!,
  },
} satisfies Config;
```

## Troubleshooting

### Connection Errors
- Verify your connection string format
- Check that PostgreSQL is running and accessible
- Ensure firewall rules allow connections
- Verify username and password are correct

### Missing Data
- Check that `POSTGRES_CONNECTION_STRING` is set correctly
- Verify the table was created successfully
- Check application logs for database errors

### Performance
- The table includes indexes on `timestamp` and `power_state` for efficient queries
- Consider partitioning by date if storing large amounts of historical data
- Regularly clean up old data if needed

