# Multi-Tenant Setup with Supabase

This document explains the multi-tenant architecture using Supabase for user authentication and PostgreSQL for data storage.

## Architecture Overview

The system supports multiple users, each with their own sites. Each site has:

- **One settings record** - Configuration for that specific site
- **Many metrics records** - Historical power and weather data

### Database Schema

```
users (references Supabase auth.users)
  ├── sites (one-to-many)
  │   ├── settings (one-to-one)
  │   └── metrics (one-to-many)
```

## Tables

### `users`

- References Supabase's `auth.users` table
- Stores user email and metadata
- Primary key: `id` (UUID, references `auth.users.id`)

### `sites`

- Each user can have multiple sites
- Stores site-specific configuration (Amber site ID, Enphase system ID, Tesla site ID, etc.)
- Foreign key: `user_id` → `users.id`
- Primary key: `id` (UUID)

### `settings`

- One settings record per site
- Stores watchdog configuration (prices, intervals, feature flags)
- Foreign key: `site_id` → `sites.id` (unique constraint)
- Primary key: `id` (UUID)

### `metrics`

- Historical power and weather readings
- Each metric belongs to a site
- Foreign key: `site_id` → `sites.id`
- Primary key: `id` (UUID)

## Setup

### 1. Run Migrations

Run the migration SQL file in your Supabase database:

```bash
psql -d your_database -f src/db/migrations/002_create_multi_tenant_schema.sql
```

Or execute it in the Supabase SQL editor.

### 2. Configure Connection

Set the PostgreSQL connection string (Supabase provides this):

```bash
export POSTGRES_CONNECTION_STRING="postgresql://postgres:[password]@[host]:5432/postgres"
```

### 3. Set Site ID

For each watchdog instance, set the site ID:

```bash
export SITE_ID="your-site-uuid-here"
```

## Row Level Security (RLS)

The schema includes RLS policies that ensure:

- Users can only view/modify their own data
- Users can only access sites they own
- Users can only view metrics for their sites

> **📖 For detailed RLS implementation explanation, see [RLS_IMPLEMENTATION.md](./RLS_IMPLEMENTATION.md)**

### RLS Policies

All tables have RLS enabled with policies that:

1. **Users**: Can view/update their own user record
2. **Sites**: Can view/insert/update/delete their own sites
3. **Settings**: Can view/insert/update settings for their sites
4. **Metrics**: Can view/insert metrics for their sites

## Usage

### Creating a User

When a user signs up via Supabase Auth, create a corresponding user record:

```typescript
import { createSiteService } from './services/site.service.js';

const siteService = createSiteService(config);

// After Supabase auth signup
await siteService.createOrUpdateUser(userId, email);
```

### Creating a Site

```typescript
const site = await siteService.createSite(userId, {
  name: 'My Home',
  description: 'Primary residence',
  amberSiteId: 'amber-site-123',
  amberConfigId: 'config-456',
  enphaseSystemId: 'system-789',
  locationLat: -33.8688,
  locationLon: 151.2093,
  isActive: true,
});

// Settings are automatically created with defaults
```

### Updating Settings

```typescript
await siteService.updateSettings(siteId, {
  minChargePriceCents: 5,
  maxSellPriceCents: 60,
  enableEnphaseControl: true,
});
```

### Saving Metrics

Metrics are automatically saved when the decision engine runs (if `SITE_ID` is configured):

```typescript
// In decision.service.ts - automatically called
await readingService.saveReading(siteId, smartShiftData, teslaStatus, weather);
```

### Querying Data

```typescript
// Get all sites for a user
const userSites = await siteService.getSitesByUserId(userId);

// Get site with settings
const siteWithSettings = await siteService.getSiteWithSettings(siteId);

// Query metrics (using Drizzle directly)
import { getDb } from './db/index.js';
import { metrics } from './db/schema/index.js';
import { eq, desc } from 'drizzle-orm';

const db = getDb(config);
const recentMetrics = await db
  .select()
  .from(metrics)
  .where(eq(metrics.siteId, siteId))
  .orderBy(desc(metrics.timestamp))
  .limit(100);
```

## Supabase Integration

### Authentication Flow

1. User signs up/logs in via Supabase Auth
2. Supabase creates a record in `auth.users`
3. Your application creates a corresponding record in `users` table
4. User can create sites and start monitoring

### Getting Current User

In Supabase, you can get the current user from the JWT token:

```typescript
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(supabaseUrl, supabaseKey);
const {
  data: { user },
} = await supabase.auth.getUser();
const userId = user?.id;
```

### API Routes with RLS

When using Supabase's PostgREST API, RLS policies automatically enforce access control:

```typescript
// Only returns sites for the authenticated user
const { data: sites } = await supabase.from('sites').select('*');

// Only returns metrics for the user's sites
const { data: metrics } = await supabase.from('metrics').select('*').eq('site_id', siteId);
```

## Environment Variables

```bash
# Required
POSTGRES_CONNECTION_STRING=postgresql://...

# Optional (for watchdog service)
SITE_ID=your-site-uuid-here
```

## Migration from Single-Tenant

If you have existing data in the `power_readings` table:

1. Create a default user and site
2. Migrate existing readings to the `metrics` table with the new site ID
3. Update your application to use the new schema

Example migration script:

```sql
-- Create default user (replace with actual user ID from Supabase)
INSERT INTO users (id, email)
VALUES ('00000000-0000-0000-0000-000000000000', 'default@example.com')
ON CONFLICT (id) DO NOTHING;

-- Create default site
INSERT INTO sites (id, user_id, name, is_active)
VALUES (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', 'Default Site', true)
RETURNING id;

-- Migrate power_readings to metrics (replace site_id with actual site ID)
INSERT INTO metrics (
  site_id, timestamp, site_power_w, solar_power_w, ...
)
SELECT
  'your-site-id-here', -- Replace with actual site ID
  timestamp, site_power_w, solar_power_w, ...
FROM power_readings;
```

## Best Practices

1. **Always use RLS**: Never disable RLS in production
2. **Validate site ownership**: When accepting site IDs from API requests, verify the user owns the site
3. **Use transactions**: When creating sites, use transactions to ensure settings are created atomically
4. **Index queries**: The schema includes indexes on common query patterns (site_id, timestamp)
5. **Clean up**: When deleting sites, cascade deletes handle related records automatically

## Troubleshooting

### RLS Blocking Queries

- Ensure you're authenticated with Supabase
- Check that the user ID matches the site's user_id
- Verify RLS policies are correctly set up

### Missing Site ID

- Set `SITE_ID` environment variable
- Or pass siteId explicitly to the reading service

### Foreign Key Violations

- Ensure users exist before creating sites
- Ensure sites exist before creating settings/metrics
- Check that UUIDs are valid
