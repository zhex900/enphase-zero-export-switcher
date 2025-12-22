import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import * as schema from './schema/index.js';
import type { Config } from '../config/index.js';

let dbInstance: ReturnType<typeof drizzle> | null = null;

export function getDb(config: Config) {
  if (dbInstance) {
    return dbInstance;
  }

  const connectionString = config.postgres?.connectionString;
  if (!connectionString) {
    throw new Error('PostgreSQL connection string not configured');
  }

  const client = postgres(connectionString);
  dbInstance = drizzle(client, { schema });
  return dbInstance;
}

export { schema };
