# Row Level Security (RLS) Implementation

This document explains how Row Level Security is implemented to ensure users can only access their own data.

## Overview

Row Level Security (RLS) is a PostgreSQL feature that restricts access to rows in a table based on policies. In Supabase, RLS policies use `auth.uid()` to get the current authenticated user's ID from the JWT token.

## How It Works

### 1. Enable RLS on Tables

First, RLS is enabled on all tables:

```sql
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sites ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE metrics ENABLE ROW LEVEL SECURITY;
```

When RLS is enabled:

- **By default, all rows are blocked** (no access)
- **Policies define exceptions** (who can access what)
- **Policies are checked on every query**

### 2. Policy Types

There are two types of policies:

- **`USING` clause**: Checks if a user can **read/update/delete** existing rows
- **`WITH CHECK` clause**: Checks if a user can **insert** new rows

### 3. The `auth.uid()` Function

`auth.uid()` is a Supabase function that:

- Extracts the user ID from the JWT token in the current database session
- Returns `NULL` if no user is authenticated
- Is automatically available in Supabase/PostgreSQL when using Supabase Auth

## Implementation Details

### Users Table Policies

```sql
-- Users can view their own data
CREATE POLICY "Users can view their own data"
  ON users FOR SELECT
  USING (auth.uid() = id);
```

**How it works:**

- When a user queries the `users` table, PostgreSQL checks: `auth.uid() = id`
- Only rows where the user's ID matches the row's ID are returned
- User A can only see their own user record, not User B's

```sql
-- Users can update their own data
CREATE POLICY "Users can update their own data"
  ON users FOR UPDATE
  USING (auth.uid() = id);
```

**How it works:**

- When updating, the same check applies
- User A can only update their own record

### Sites Table Policies

```sql
-- Users can view their own sites
CREATE POLICY "Users can view their own sites"
  ON sites FOR SELECT
  USING (auth.uid() = user_id);
```

**How it works:**

- Checks if `auth.uid()` matches the `user_id` in the site row
- User A can only see sites where `user_id = auth.uid()`
- User A cannot see sites owned by User B

```sql
-- Users can insert their own sites
CREATE POLICY "Users can insert their own sites"
  ON sites FOR INSERT
  WITH CHECK (auth.uid() = user_id);
```

**How it works:**

- When inserting, ensures the `user_id` being set matches the authenticated user
- Prevents User A from creating sites owned by User B
- The `WITH CHECK` clause validates the new row before insertion

```sql
-- Users can update their own sites
CREATE POLICY "Users can update their own sites"
  ON sites FOR UPDATE
  USING (auth.uid() = user_id);
```

**How it works:**

- Only allows updates to sites where the user owns the site
- User A cannot modify User B's sites

```sql
-- Users can delete their own sites
CREATE POLICY "Users can delete their own sites"
  ON sites FOR DELETE
  USING (auth.uid() = user_id);
```

**How it works:**

- Only allows deletion of sites owned by the user
- Cascade deletes will automatically handle related settings and metrics

### Settings Table Policies

```sql
-- Users can view settings for their sites
CREATE POLICY "Users can view settings for their sites"
  ON settings FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM sites
      WHERE sites.id = settings.site_id
      AND sites.user_id = auth.uid()
    )
  );
```

**How it works:**

- Uses a subquery to check if the site belongs to the user
- `EXISTS` returns true if there's a matching site owned by the user
- This ensures users can only see settings for sites they own

**Why not just `auth.uid() = site_id`?**

- Settings don't have a direct `user_id` column
- We need to check ownership through the `sites` table
- This is a **join-based policy**

### Metrics Table Policies

```sql
-- Users can view metrics for their sites
CREATE POLICY "Users can view metrics for their sites"
  ON metrics FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM sites
      WHERE sites.id = metrics.site_id
      AND sites.user_id = auth.uid()
    )
  );
```

**How it works:**

- Similar to settings, uses a subquery
- Checks if the metric's site belongs to the authenticated user
- User A can only see metrics for their own sites

```sql
-- Users can insert metrics for their sites
CREATE POLICY "Users can insert metrics for their sites"
  ON metrics FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM sites
      WHERE sites.id = metrics.site_id
      AND sites.user_id = auth.uid()
    )
  );
```

**How it works:**

- Validates that the `site_id` being inserted belongs to the user
- Prevents User A from inserting metrics for User B's sites

## How RLS Works in Practice

### Example 1: User Queries Their Sites

```sql
-- User A (auth.uid() = 'user-a-uuid') runs:
SELECT * FROM sites;
```

**What happens:**

1. PostgreSQL checks RLS policies
2. Policy "Users can view their own sites" applies
3. Evaluates: `auth.uid() = user_id` for each row
4. Only returns rows where `user_id = 'user-a-uuid'`
5. User A only sees their own sites

### Example 2: User Tries to Access Another User's Site

```sql
-- User A tries to access User B's site:
SELECT * FROM sites WHERE id = 'user-b-site-uuid';
```

**What happens:**

1. PostgreSQL checks RLS policies
2. Policy evaluates: `auth.uid() = user_id`
3. For User B's site: `'user-a-uuid' = 'user-b-uuid'` → **false**
4. Row is filtered out
5. Query returns **empty result** (not an error, just no rows)

### Example 3: User Inserts Metric for Their Site

```sql
-- User A inserts a metric:
INSERT INTO metrics (site_id, site_power_w, ...)
VALUES ('user-a-site-uuid', 100, ...);
```

**What happens:**

1. PostgreSQL checks RLS policies
2. Policy "Users can insert metrics for their sites" applies
3. Evaluates `WITH CHECK` clause:
   ```sql
   EXISTS (
     SELECT 1 FROM sites
     WHERE sites.id = 'user-a-site-uuid'
     AND sites.user_id = 'user-a-uuid'
   )
   ```
4. If true → Insert succeeds
5. If false → Insert fails with permission error

### Example 4: User Tries to Insert Metric for Another User's Site

```sql
-- User A tries to insert metric for User B's site:
INSERT INTO metrics (site_id, site_power_w, ...)
VALUES ('user-b-site-uuid', 100, ...);
```

**What happens:**

1. PostgreSQL checks RLS policies
2. `WITH CHECK` clause evaluates:
   ```sql
   EXISTS (
     SELECT 1 FROM sites
     WHERE sites.id = 'user-b-site-uuid'
     AND sites.user_id = 'user-a-uuid'  -- This is false!
   )
   ```
3. Returns false
4. Insert is **rejected** with a permission error

## Using RLS with Supabase Client

When using Supabase's JavaScript client, RLS works automatically:

```typescript
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(supabaseUrl, supabaseKey);

// User must be authenticated
const {
  data: { user },
} = await supabase.auth.getUser();

// This query automatically respects RLS
// Only returns sites for the authenticated user
const { data: sites } = await supabase.from('sites').select('*');

// This also respects RLS
// Only returns metrics for the user's sites
const { data: metrics } = await supabase.from('metrics').select('*').eq('site_id', siteId);
```

## Using RLS with Direct Database Connections

When using Drizzle ORM or direct PostgreSQL connections, you need to set the user context:

### Option 1: Set JWT in Connection (Supabase)

```typescript
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';

// Get JWT token from Supabase
const {
  data: { session },
} = await supabase.auth.getSession();
const jwt = session?.access_token;

// Create connection with JWT
const client = postgres(connectionString, {
  connection: {
    // Set the JWT as a session variable
    // Supabase will use this to set auth.uid()
    search_path: 'public',
  },
  // Pass JWT in connection string or headers
});

// Or use Supabase's service role key for admin access
// (bypasses RLS - use with caution!)
```

### Option 2: Use Service Role (Bypass RLS)

For server-side operations that need to bypass RLS:

```typescript
// Use Supabase service role key (bypasses RLS)
const supabaseAdmin = createClient(
  supabaseUrl,
  serviceRoleKey, // Admin key, bypasses RLS
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);

// This bypasses RLS - use carefully!
const { data: allSites } = await supabaseAdmin.from('sites').select('*');
```

**⚠️ Warning:** Service role key bypasses all RLS policies. Only use for:

- Admin operations
- Background jobs
- System-level operations

## Testing RLS Policies

### Test as Different Users

```sql
-- Test as User A
SET LOCAL request.jwt.claim.sub = 'user-a-uuid';
SELECT * FROM sites;  -- Should only see User A's sites

-- Test as User B
SET LOCAL request.jwt.claim.sub = 'user-b-uuid';
SELECT * FROM sites;  -- Should only see User B's sites
```

### Verify Policies

```sql
-- Check if RLS is enabled
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public';

-- List all policies
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public';
```

## Common Issues

### Issue: "No rows returned" when rows exist

**Cause:** RLS policy is blocking access

**Solution:**

- Verify user is authenticated: `SELECT auth.uid();`
- Check policy conditions match your query
- Verify user owns the resource

### Issue: "Permission denied" on insert

**Cause:** `WITH CHECK` clause is failing

**Solution:**

- Verify the `site_id` belongs to the user
- Check foreign key relationships
- Ensure user is authenticated

### Issue: RLS not working

**Possible causes:**

1. RLS not enabled: `ALTER TABLE table_name ENABLE ROW LEVEL SECURITY;`
2. No policies created (default is deny all)
3. Using service role key (bypasses RLS)
4. Not authenticated (auth.uid() returns NULL)

## Best Practices

1. **Always enable RLS** on user-facing tables
2. **Test policies** with different users
3. **Use service role sparingly** - prefer user context
4. **Document policies** - explain why each policy exists
5. **Use `EXISTS` subqueries** for join-based policies
6. **Test edge cases** - what happens with NULL values?

## Summary

RLS is implemented through:

1. **Enabling RLS** on tables
2. **Creating policies** with `USING` and `WITH CHECK` clauses
3. **Using `auth.uid()`** to get the current user
4. **Checking ownership** directly or through joins
5. **Automatic enforcement** on every query

The policies ensure:

- ✅ Users can only see their own data
- ✅ Users can only modify their own data
- ✅ Users cannot access other users' sites/metrics
- ✅ All access is validated at the database level
