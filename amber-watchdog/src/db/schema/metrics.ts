import { pgTable, timestamp, real, varchar, uuid, boolean } from 'drizzle-orm/pg-core';
import { sites } from './sites.js';

// Metrics table (formerly power_readings) - each site has its own metrics
export const metrics = pgTable('metrics', {
  id: uuid('id').primaryKey().defaultRandom(),
  siteId: uuid('site_id')
    .notNull()
    .references(() => sites.id, { onDelete: 'cascade' }),
  timestamp: timestamp('timestamp').defaultNow().notNull(),

  // Power data from Amber/Enphase
  sitePowerW: real('site_power_w'),
  solarPowerW: real('solar_power_w'),
  batteryPowerW: real('battery_power_w'),
  fixedLoadPowerW: real('fixed_load_power_w'),

  powerState: varchar('power_state', { length: 100 }),
  powerStateAction: varchar('power_state_action', { length: 100 }),

  stateOfChargePercentage: real('state_of_charge_percentage'),
  currentGeneralUsagePrice: real('current_general_usage_price'),
  currentFeedInPrice: real('current_feed_in_price'),

  // Weather data
  weatherTime: timestamp('weather_time'),
  sunset: varchar('sunset', { length: 50 }),
  sunrise: varchar('sunrise', { length: 50 }),
  remainingSunlightHours: real('remaining_sunlight_hours'),
  cloudCoverMean: real('cloud_cover_mean'),
  currentCloudCover: real('current_cloud_cover'),

  // bad state
  badState: boolean('bad_state').default(false),
  badStateReason: varchar('bad_state_reason', { length: 200 }),
  recommendedAction: varchar('recommended_action', { length: 200 }),

  batteryOverrideValue: varchar('battery_override_value', { length: 200 }),
  batteryOverrideValidFrom: timestamp('battery_override_valid_from'),
  batteryOverrideValidTo: timestamp('battery_override_valid_to'),
  batteryOverrideState: boolean('battery_override_state').default(false),
  batteryOverrideEstimatedStartDate: timestamp('battery_override_estimated_start_date'),
  batteryOverrideEstimatedEndDate: timestamp('battery_override_estimated_end_date'),
});

// Type exports
export type Metric = typeof metrics.$inferSelect;
export type NewMetric = typeof metrics.$inferInsert;

// Legacy export for backward compatibility
export const powerReadings = metrics;
export type PowerReading = Metric;
export type NewPowerReading = NewMetric;
