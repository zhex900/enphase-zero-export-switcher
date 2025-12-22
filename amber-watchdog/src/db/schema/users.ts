import { pgTable, timestamp, varchar, uuid } from 'drizzle-orm/pg-core';

// Users table - references Supabase auth.users
// Note: Supabase manages the auth.users table, we just reference it
export const users = pgTable('users', {
  id: uuid('id').primaryKey(), // References auth.users.id
  name: varchar('name', { length: 255 }).notNull(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  // amber password hashed
  amberPasswordHash: varchar('amber_password_hash', { length: 255 }),
  amberPasswordSalt: varchar('amber_password_salt', { length: 255 }),
  amberPasswordHashAlgorithm: varchar('amber_password_hash_algorithm', { length: 255 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Type exports
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
