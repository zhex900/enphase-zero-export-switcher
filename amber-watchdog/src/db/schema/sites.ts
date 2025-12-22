import { pgTable, timestamp, varchar, uuid, text, boolean } from 'drizzle-orm/pg-core';
import { users } from './users.js';

// Sites table - users can have many sites
export const sites = pgTable('sites', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  address1: varchar('address1', { length: 255 }),
  address2: varchar('address2', { length: 255 }),
  city: varchar('city', { length: 255 }),
  state: varchar('state', { length: 255 }),
  postcode: varchar('postcode', { length: 255 }),
  country: varchar('country', { length: 255 }),
  name: varchar('name', { length: 255 }).notNull(),
  description: text('description'),

  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Type exports
export type Site = typeof sites.$inferSelect;
export type NewSite = typeof sites.$inferInsert;
