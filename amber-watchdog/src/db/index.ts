import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from './schema/index.js';
import configJson from '../config/config.json' with { type: 'json' };

let dbInstance: ReturnType<typeof drizzle> | null = null;

export function getDb() {
  if (dbInstance) {
    return dbInstance;
  }

  const connectionString = configJson.POSTGRES_URL;
  if (!connectionString) {
    throw new Error('PostgreSQL connection string not configured');
  }

  const client = postgres(connectionString);
  dbInstance = drizzle(client, { schema });
  return dbInstance;
}

export { schema };
