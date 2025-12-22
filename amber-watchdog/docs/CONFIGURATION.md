# Configuration Guide

## Overview

The Amber Watchdog uses a simple configuration approach:
- **Environment Variables**: All non-sensitive configuration (Lambda or local)
- **Secrets Manager**: Only sensitive credentials (passwords, API keys)

This minimizes costs and complexity while maintaining security.

## Configuration Architecture

```
┌─────────────────────────────────────────────────────┐
│ Lambda Environment Variables (Free)                 │
│ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ │
│ • COGNITO_USER_POOL_ID                              │
│ • COGNITO_APP_CLIENT_ID                             │
│ • COGNITO_USERNAME                                  │
│ • AMBER_SITE_ID                                     │
│ • AMBER_CONFIG_ID                                   │
│ • ENPHASE_EMAIL                                     │
│ • ENPHASE_SYSTEM_ID                                 │
│ • DYNAMODB_TABLE_NAME                               │
│ • All thresholds and feature flags                  │
└─────────────────────────────────────────────────────┘
                         ▼
┌─────────────────────────────────────────────────────┐
│ AWS Secrets Manager ($0.40/month)                   │
│ ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ │
│ {                                                   │
│   "COGNITO_PASSWORD": "your-password",              │
│   "RESEND_API_KEY": "re_xxx",                       │
│   "WEATHER_API_KEY": "openweather-key",             │
│   "ENPHASE_PASSWORD": "enphase-pwd"                 │
│ }                                                   │
└─────────────────────────────────────────────────────┘
```

## Why This Approach?

| Aspect | Environment Variables | Secrets Manager |
|--------|----------------------|-----------------|
| **Use For** | Configuration values | Passwords & API keys |
| **Cost** | Free | $0.40/secret/month |
| **Update** | Redeploy function | Update without redeploy |
| **Access** | IAM (automatic) | IAM + read permission |
| **Examples** | Site IDs, thresholds | COGNITO_PASSWORD |

**Previous approach (SSM)**: Used SSM Parameter Store for everything ($0.05 per 10K API calls + complexity)  
**Current approach**: Free env vars + minimal Secrets Manager usage

## Environment Variables

### Required Variables

#### Cognito Authentication
```bash
COGNITO_USER_POOL_ID=ap-southeast-2_vPQVymJLn
COGNITO_APP_CLIENT_ID=11naqf0mbruts1osrjsnl2ee1
COGNITO_USERNAME=your-email@example.com
```

#### Amber Site Configuration
```bash
AMBER_SITE_ID=01JEZ84XRCV49W0ZWZTG6KAXS7
AMBER_CONFIG_ID=01JGZ477D7DP61YCGZRY0V15N6
```

#### Notifications
```bash
NOTIFICATION_EMAIL=your-email@example.com
```

#### DynamoDB
```bash
DYNAMODB_TABLE_NAME=amber-watchdog-tokens
```

### Optional Variables

#### Enphase Integration
```bash
ENPHASE_EMAIL=your-email@example.com
ENPHASE_SYSTEM_ID=3286584
ENPHASE_SERIAL_NUMBER=122341234567
ENPHASE_PART_NUMBER=800-01234-r01
ENPHASE_ZERO_EXPORT_PROFILE_ID=5679
ENPHASE_ZERO_EXPORT_PROFILE_NAME=zero-export
ENPHASE_NORMAL_EXPORT_PROFILE_ID=5680
ENPHASE_NORMAL_EXPORT_PROFILE_NAME=normal-export
```

#### Weather Integration
```bash
LOCATION_LAT=-33.8688
LOCATION_LON=151.2093
```

#### Watchdog Behavior
```bash
OVERRIDE_DURATION_MINUTES=30
MIN_CHARGE_PRICE_CENTS=1
MAX_SELL_PRICE_CENTS=50
MAX_BATTERY_SELL_PERCENTAGE=30
CHECK_INTERVAL_MINUTES=1
```

#### Feature Flags
```bash
ENABLE_EMAIL_NOTIFICATIONS=true
ENABLE_ENPHASE_CONTROL=true
ENABLE_WEATHER_FORECAST=true
DRY_RUN=false
```

#### AWS Configuration
```bash
AWS_REGION=ap-southeast-2
```

## Secrets Manager Setup

### 1. Create Secret

**Via Console**:
1. Go to **Secrets Manager** → **Store a new secret**
2. **Secret type**: Other type of secret
3. **Key/value pairs**:
   ```json
   {
     "COGNITO_PASSWORD": "your-amber-password",
     "RESEND_API_KEY": "re_xxxxxxxxx",
     "WEATHER_API_KEY": "openweather-api-key",
     "ENPHASE_PASSWORD": "your-enphase-password"
   }
   ```
4. **Secret name**: `amber-watchdog-secrets`
5. **Description**: Sensitive credentials for Amber Watchdog
6. Click **Next** → **Next** → **Store**

**Via CLI**:
```bash
aws secretsmanager create-secret \
  --name amber-watchdog-secrets \
  --description "Sensitive credentials for Amber Watchdog" \
  --secret-string '{
    "COGNITO_PASSWORD": "your-amber-password",
    "RESEND_API_KEY": "re_xxxxxxxxx",
    "WEATHER_API_KEY": "openweather-api-key",
    "ENPHASE_PASSWORD": "your-enphase-password"
  }' \
  --region ap-southeast-2
```

### 2. Grant Lambda Access

The Lambda execution role needs permission to read the secret:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "secretsmanager:GetSecretValue"
      ],
      "Resource": "arn:aws:secretsmanager:ap-southeast-2:*:secret:amber-watchdog-secrets-*"
    }
  ]
}
```

**Via Console**:
1. **IAM** → **Roles** → Your Lambda execution role
2. **Add permissions** → **Create inline policy**
3. Paste JSON above
4. Name: `SecretsManagerAccess`

### 3. Update Secrets (No Redeploy Required)

**Console**:
1. **Secrets Manager** → `amber-watchdog-secrets`
2. **Retrieve secret value** → **Edit**
3. Update values → **Save**

**CLI**:
```bash
aws secretsmanager update-secret \
  --secret-id amber-watchdog-secrets \
  --secret-string '{
    "COGNITO_PASSWORD": "new-password",
    "RESEND_API_KEY": "re_new_key",
    "WEATHER_API_KEY": "new-weather-key",
    "ENPHASE_PASSWORD": "new-enphase-pwd"
  }' \
  --region ap-southeast-2
```

Changes take effect on next Lambda invocation (within 1 minute).

## Local Development

Create a `.env` file:

```bash
# Copy example
cp .env.example .env

# Edit with your values
nano .env
```

The `.env` file is used for local development only. Lambda uses environment variables + Secrets Manager.

## Lambda Deployment Configuration

### Option 1: AWS Console

1. **Lambda** → Your function → **Configuration** → **Environment variables**
2. Add all required variables from the list above
3. Click **Save**

### Option 2: AWS CLI

```bash
aws lambda update-function-configuration \
  --function-name amber-watchdog \
  --environment "Variables={
    COGNITO_USER_POOL_ID=ap-southeast-2_vPQVymJLn,
    COGNITO_APP_CLIENT_ID=11naqf0mbruts1osrjsnl2ee1,
    COGNITO_USERNAME=your-email@example.com,
    AMBER_SITE_ID=01JEZ84XRCV49W0ZWZTG6KAXS7,
    AMBER_CONFIG_ID=01JGZ477D7DP61YCGZRY0V15N6,
    NOTIFICATION_EMAIL=your-email@example.com,
    DYNAMODB_TABLE_NAME=amber-watchdog-tokens,
    LOCATION_LAT=-33.8688,
    LOCATION_LON=151.2093,
    OVERRIDE_DURATION_MINUTES=30,
    MIN_CHARGE_PRICE_CENTS=1,
    MAX_SELL_PRICE_CENTS=50,
    MAX_BATTERY_SELL_PERCENTAGE=30,
    CHECK_INTERVAL_MINUTES=1,
    ENABLE_EMAIL_NOTIFICATIONS=true,
    ENABLE_ENPHASE_CONTROL=true,
    ENABLE_WEATHER_FORECAST=true,
    DRY_RUN=false
  }" \
  --region ap-southeast-2
```

### Option 3: Pulumi/Terraform

**Pulumi** (TypeScript):
```typescript
const lambda = new aws.lambda.Function("amber-watchdog", {
  // ... other config
  environment: {
    variables: {
      COGNITO_USER_POOL_ID: "ap-southeast-2_vPQVymJLn",
      COGNITO_APP_CLIENT_ID: "11naqf0mbruts1osrjsnl2ee1",
      COGNITO_USERNAME: "your-email@example.com",
      AMBER_SITE_ID: "01JEZ84XRCV49W0ZWZTG6KAXS7",
      AMBER_CONFIG_ID: "01JGZ477D7DP61YCGZRY0V15N6",
      NOTIFICATION_EMAIL: "your-email@example.com",
      DYNAMODB_TABLE_NAME: "amber-watchdog-tokens",
      LOCATION_LAT: "-33.8688",
      LOCATION_LON: "151.2093",
      OVERRIDE_DURATION_MINUTES: "30",
      MIN_CHARGE_PRICE_CENTS: "1",
      MAX_SELL_PRICE_CENTS: "50",
      MAX_BATTERY_SELL_PERCENTAGE: "30",
      CHECK_INTERVAL_MINUTES: "1",
      ENABLE_EMAIL_NOTIFICATIONS: "true",
      ENABLE_ENPHASE_CONTROL: "true",
      ENABLE_WEATHER_FORECAST: "true",
      DRY_RUN: "false",
    },
  },
});
```

**Terraform**:
```hcl
resource "aws_lambda_function" "amber_watchdog" {
  # ... other config
  
  environment {
    variables = {
      COGNITO_USER_POOL_ID        = "ap-southeast-2_vPQVymJLn"
      COGNITO_APP_CLIENT_ID       = "11naqf0mbruts1osrjsnl2ee1"
      COGNITO_USERNAME            = "your-email@example.com"
      AMBER_SITE_ID               = "01JEZ84XRCV49W0ZWZTG6KAXS7"
      AMBER_CONFIG_ID             = "01JGZ477D7DP61YCGZRY0V15N6"
      NOTIFICATION_EMAIL          = "your-email@example.com"
      DYNAMODB_TABLE_NAME         = "amber-watchdog-tokens"
      LOCATION_LAT                = "-33.8688"
      LOCATION_LON                = "151.2093"
      OVERRIDE_DURATION_MINUTES   = "30"
      MIN_CHARGE_PRICE_CENTS      = "1"
      MAX_SELL_PRICE_CENTS        = "50"
      MAX_BATTERY_SELL_PERCENTAGE = "30"
      CHECK_INTERVAL_MINUTES      = "1"
      ENABLE_EMAIL_NOTIFICATIONS  = "true"
      ENABLE_ENPHASE_CONTROL      = "true"
      ENABLE_WEATHER_FORECAST     = "true"
      DRY_RUN                     = "false"
    }
  }
}
```

## Finding Your Configuration Values

### Cognito Pool & Client ID

1. Log in to Amber Electric web app
2. Open browser DevTools → Network tab
3. Filter for GraphQL requests
4. Look for request headers:
   - `x-amzn-identity-cognito-pool-id` → `COGNITO_USER_POOL_ID`
   - In request payload, look for `clientId` → `COGNITO_APP_CLIENT_ID`

### Amber Site & Config ID

1. In browser DevTools, find a GraphQL query
2. Look for variables like:
   ```json
   {
     "siteId": "01JEZ84XRCV49W0ZWZTG6KAXS7",
     "configId": "01JGZ477D7DP61YCGZRY0V15N6"
   }
   ```

### Enphase System Details

See [ENPHASE_INTEGRATION.md](./ENPHASE_INTEGRATION.md) for complete instructions.

## Configuration Validation

The application validates all configuration on startup using Zod schema. If any required value is missing or invalid, you'll see an error in CloudWatch Logs:

```
ZodError: [
  {
    "code": "invalid_type",
    "expected": "string",
    "received": "undefined",
    "path": ["cognito", "userPoolId"],
    "message": "Required"
  }
]
```

Fix by adding the missing environment variable.

## Cost Comparison

| Approach | Cost/Month | Complexity |
|----------|------------|------------|
| **SSM Parameters** | ~$0.02 | High (many API calls) |
| **Environment Variables Only** | $0.00 | Medium (hardcoded secrets) |
| **Env Vars + Secrets Manager** | $0.40 | Low (best practice) ✅ |

We use the recommended approach: free environment variables for configuration, Secrets Manager for credentials.

## Security Best Practices

✅ **DO**:
- Store passwords/API keys in Secrets Manager
- Use environment variables for non-sensitive config
- Use IAM roles (never hardcode credentials)
- Rotate secrets periodically

❌ **DON'T**:
- Put passwords in environment variables
- Commit secrets to git
- Share secrets via plain text
- Use overly permissive IAM policies

## Troubleshooting

### Error: "Missing required configuration"
Check CloudWatch logs for specific missing variables. Add them to Lambda environment variables.

### Error: "Failed to load secrets from Secrets Manager"
- Verify secret exists: `aws secretsmanager describe-secret --secret-id amber-watchdog-secrets`
- Check Lambda IAM role has `secretsmanager:GetSecretValue` permission
- Verify secret name matches (default: `amber-watchdog-secrets`)

### Environment variable not updating
- Lambda caches function configuration
- Changes take effect on next cold start
- Force update: change any function setting (e.g., timeout)

### Secrets not updating
- Secrets Manager changes take effect immediately
- Check secret was actually updated: `aws secretsmanager get-secret-value --secret-id amber-watchdog-secrets`
- Verify no typos in secret key names

## Migration from SSM

If you're migrating from the old SSM-based configuration:

1. **Export current SSM values**:
   ```bash
   aws ssm get-parameters-by-path \
     --path /amber-watchdog \
     --recursive \
     --region ap-southeast-2
   ```

2. **Set Lambda environment variables** with those values

3. **Move secrets to Secrets Manager**:
   - COGNITO_PASSWORD
   - RESEND_API_KEY
   - WEATHER_API_KEY
   - ENPHASE_PASSWORD

4. **Delete old SSM parameters** (optional):
   ```bash
   aws ssm delete-parameters \
     --names $(aws ssm get-parameters-by-path --path /amber-watchdog --recursive --query 'Parameters[].Name' --output text) \
     --region ap-southeast-2
   ```

5. **Redeploy** with updated code

## Summary

- ✅ **Environment Variables**: All configuration (free, fast, simple)
- ✅ **Secrets Manager**: Only passwords/API keys ($0.40/month, secure)
- ❌ **SSM Parameters**: Removed (complexity, costs)
- ✅ **Best Practice**: Separation of config and secrets
