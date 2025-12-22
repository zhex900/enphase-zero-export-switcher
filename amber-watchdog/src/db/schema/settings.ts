import { pgTable, timestamp, real, varchar, uuid, jsonb } from 'drizzle-orm/pg-core';
import { sites } from './sites.js';

// Settings table - each site has one settings record
export const settings = pgTable('settings', {
  id: uuid('id').primaryKey().defaultRandom(),
  siteId: uuid('site_id')
    .notNull()
    .references(() => sites.id, { onDelete: 'cascade' })
    .unique(),

  //
  // ENPHASE_SYSTEM_ID=5603087
  // ENPHASE_EMAIL=zhex900@gmail.com
  // ENPHASE_PASSWORD=TTP8vcqd.WpJA&8
  // ENPHASE_PART_NUMBER=800-00555-r01
  // ENPHASE_SERIAL_NUMBER=122327056503
  enphaseSystemId: varchar('enphase_system_id', { length: 255 }),
  enphaseEmail: varchar('enphase_email', { length: 255 }),
  enphasePasswordSalt: varchar('enphase_password_salt', { length: 255 }),
  enphasePasswordHashAlgorithm: varchar('enphase_password_hash_algorithm', { length: 255 }),
  enphasePasswordHash: varchar('enphase_password_hash', { length: 255 }),
  enphasePartNumber: varchar('enphase_part_number', { length: 255 }),
  enphaseSerialNumber: varchar('enphase_serial_number', { length: 255 }),

  // # https://enlighten.enphaseenergy.com/service/activation_backend/api/gateway/v4/systems/5603087/grid_profiles_filtered
  // ENPHASE_GRID_PROFILE_NAME_NORMAL_EXPORT_ID="agf:6643fec5c590722b21c4595b"
  // ENPHASE_GRID_PROFILE_NAME_ZERO_EXPORT_ID="agf:6643fae616246153786f318b"
  // ENPHASE_TABLE_NAME=enphase-solar
  enphaseGridProfileNameNormalExportId: varchar('enphase_grid_profile_name_normal_export_id', { length: 255 }),
  enphaseGridProfileNameZeroExportId: varchar('enphase_grid_profile_name_zero_export_id', { length: 255 }),

  // TESLA_TOKENS_TABLE=tokens-7b4d474
  // TESLA_CLIENT_ID=783f1191-1443-443b-8c95-91fd61edc8ed
  // TESLA_SCHEDULER_ARN=arn:aws:scheduler:ap-southeast-2:533267375294:schedule/default/everyMinuteTeslaOnly
  // teslaTokensTableName: varchar('tesla_tokens_table_name', { length: 255 }),
  teslaClientId: varchar('tesla_client_id', { length: 255 }),
  teslaSchedulerArn: varchar('tesla_scheduler_arn', { length: 255 }),

  minChargePriceCents: real('min_charge_price_cents').default(1),
  maxSellPriceCents: real('max_sell_price_cents').default(50),
  maxBatterySellPercentage: real('max_battery_sell_percentage').default(30),

  // Additional settings as JSON
  extraSettings: jsonb('extra_settings'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Type exports
export type Setting = typeof settings.$inferSelect;
export type NewSetting = typeof settings.$inferInsert;
