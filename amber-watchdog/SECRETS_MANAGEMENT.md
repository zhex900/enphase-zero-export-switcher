# Secrets and Configuration Management

This document explains how secrets and configuration are managed in the Amber Watchdog application.

## Overview

The application uses a two-tier configuration approach:
- **AWS Secrets Manager**: For sensitive data (passwords, API keys)
- **AWS Systems Manager (SSM) Parameter Store**: For non-sensitive configuration
- **Environment Variables**: For local development

## Architecture

### In Lambda (Production)
1. Lambda starts → Detects `AWS_LAMBDA_FUNCTION_NAME` environment variable
2. Loads secrets from Secrets Manager (`amber-watchdog-secrets`)
3. Loads configuration from SSM Parameter Store (`/amber-watchdog/*`)
4. Creates config object with all settings

### In Local Development
1. Loads `.env` file with `dotenv`
2. Reads all values from environment variables
3. Creates config object (no AWS API calls)

## Token Caching Strategy

### Access Token Lifecycle
- **Initial Authentication**: Uses username + password via Cognito
- **Token Caching**: Tokens cached in memory with 1-hour expiry
- **Auto-Refresh**: Tokens auto-refreshed 5 minutes before expiry using refresh token
- **Fallback**: If refresh fails, re-authenticates with password

### URQL Client Caching
- **Client Reuse**: URQL client cached for 50 minutes
- **Fresh Tokens**: Client recreated when tokens are refreshed
- **Benefits**: Reduces auth overhead, reuses HTTP connections

```typescript
// Example token flow:
getTokens() {
  if (cachedTokens && expiresAt > now + 5min) {
    return cachedTokens;  // Use cached
  }
  
  if (cachedTokens.refreshToken) {
    return refreshWithToken();  // Use refresh token
  }
  
  return authenticate();  // Re-authenticate with password
}
```

## AWS Secrets Manager

### Secret Structure

**Secret Name**: `amber-watchdog-secrets`

**Secret Value** (JSON):
```json
{
  "COGNITO_PASSWORD": "your-cognito-password",
  "RESEND_API_KEY": "re_xxxxxxxxxxxxx",
  "WEATHER_API_KEY": "optional-openweather-api-key",
  "ENPHASE_API_KEY": "optional-enphase-api-key"
}
```

### Creating the Secret

#### Option 1: AWS Console
1. Go to AWS Secrets Manager
2. Click "Store a new secret"
3. Select "Other type of secret"
4. Enter the JSON above with your actual values
5. Name it `amber-watchdog-secrets`
6. Click "Store"

#### Option 2: AWS CLI
```bash
aws secretsmanager create-secret \
  --name amber-watchdog-secrets \
  --description "Secrets for Amber Smart Shift Watchdog" \
  --secret-string '{
    "COGNITO_PASSWORD": "your-password",
    "RESEND_API_KEY": "re_xxxxx",
    "WEATHER_API_KEY": "optional",
    "ENPHASE_API_KEY": "optional"
  }' \
  --region ap-southeast-2
```

### Updating the Secret

```bash
aws secretsmanager update-secret \
  --secret-id amber-watchdog-secrets \
  --secret-string '{
    "COGNITO_PASSWORD": "new-password",
    "RESEND_API_KEY": "re_xxxxx",
    "WEATHER_API_KEY": "optional",
    "ENPHASE_API_KEY": "optional"
  }' \
  --region ap-southeast-2
```

## AWS Systems Manager Parameter Store

### Parameter Hierarchy

All parameters are stored under `/amber-watchdog/` prefix:

```
/amber-watchdog/
├── cognito/
│   ├── user-pool-id
│   ├── app-client-id
│   └── username
├── amber/
│   ├── site-id
│   └── config-id
├── enphase/
│   └── system-id (optional)
├── location/
│   ├── lat
│   └── lon
├── notification-email
├── watchdog/
│   ├── override-duration-minutes
│   ├── min-charge-price-cents
│   ├── max-sell-price-cents
│   ├── max-battery-sell-percentage
│   └── check-interval-minutes
└── features/
    ├── enable-email-notifications
    ├── enable-enphase-control
    ├── enable-weather-forecast
    └── dry-run
```

### Setup Script

Use the provided script to set up all parameters interactively:

```bash
./scripts/setup-ssm-parameters.sh
```

### Manual Parameter Creation

Example for creating a single parameter:

```bash
aws ssm put-parameter \
  --name /amber-watchdog/amber/site-id \
  --value "your-site-id" \
  --description "Amber site ID" \
  --type String \
  --overwrite \
  --region ap-southeast-2
```

### Listing All Parameters

```bash
aws ssm get-parameters-by-path \
  --path /amber-watchdog \
  --recursive \
  --region ap-southeast-2
```

### Updating a Parameter

```bash
aws ssm put-parameter \
  --name /amber-watchdog/watchdog/dry-run \
  --value "false" \
  --overwrite \
  --region ap-southeast-2
```

## Local Development

### .env File Structure

Create a `.env` file in the project root (already in `.gitignore`):

```env
# Cognito
COGNITO_USER_POOL_ID=ap-southeast-2_xxxxx
COGNITO_APP_CLIENT_ID=xxxxxxxxxxxxxxxxx
COGNITO_USERNAME=your-email@example.com
COGNITO_PASSWORD=your-password

# Amber
AMBER_SITE_ID=your-site-id
AMBER_CONFIG_ID=your-config-id

# Resend
RESEND_API_KEY=re_xxxxxxxxxxxxx
NOTIFICATION_EMAIL=your-email@example.com

# Weather (optional)
WEATHER_API_KEY=your-openweather-api-key
LOCATION_LAT=-33.0
LOCATION_LON=151.0

# Enphase (optional)
ENPHASE_API_KEY=your-enphase-api-key
ENPHASE_SYSTEM_ID=your-system-id

# Watchdog Configuration
OVERRIDE_DURATION_MINUTES=30
MIN_CHARGE_PRICE_CENTS=1
MAX_SELL_PRICE_CENTS=50
MAX_BATTERY_SELL_PERCENTAGE=30

# Feature Flags
ENABLE_EMAIL_NOTIFICATIONS=true
ENABLE_ENPHASE_CONTROL=false
ENABLE_WEATHER_FORECAST=true
DRY_RUN=true

# AWS (optional, for testing)
AWS_REGION=ap-southeast-2
```

### Running Locally

```bash
npm run dev
```

The app detects it's not running in Lambda and loads from environment variables.

## IAM Permissions

### Lambda Execution Role

The Lambda function needs these permissions:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["secretsmanager:GetSecretValue"],
      "Resource": "arn:aws:secretsmanager:*:*:secret:amber-watchdog-secrets-*"
    },
    {
      "Effect": "Allow",
      "Action": ["ssm:GetParameter", "ssm:GetParameters"],
      "Resource": "arn:aws:ssm:*:*:parameter/amber-watchdog/*"
    },
    {
      "Effect": "Allow",
      "Action": [
        "logs:CreateLogGroup",
        "logs:CreateLogStream",
        "logs:PutLogEvents"
      ],
      "Resource": "*"
    }
  ]
}
```

These are automatically created by the Pulumi infrastructure.

## Security Best Practices

### ✅ DO
- Use Secrets Manager for all sensitive data (passwords, API keys)
- Use SSM Parameter Store for non-sensitive configuration
- Rotate secrets regularly
- Use least-privilege IAM permissions
- Enable CloudTrail logging for secret access
- Use environment-specific secrets (dev, staging, prod)

### ❌ DON'T
- Commit `.env` files to git
- Store secrets in SSM Parameter Store (use Secrets Manager)
- Store secrets in Lambda environment variables
- Hardcode secrets in code
- Share secrets via email or chat

## Deployment Checklist

- [ ] Create Secrets Manager secret `amber-watchdog-secrets`
- [ ] Run `./scripts/setup-ssm-parameters.sh` to configure SSM
- [ ] Verify IAM permissions are correctly set
- [ ] Test locally with `.env` file
- [ ] Deploy infrastructure with `pulumi up`
- [ ] Verify Lambda can access secrets and parameters
- [ ] Monitor CloudWatch Logs for auth success

## Troubleshooting

### Lambda can't access secrets
**Error**: `AccessDeniedException: User is not authorized`

**Solution**: Check IAM role has `secretsmanager:GetSecretValue` permission

### Lambda can't access SSM parameters
**Error**: `AccessDeniedException` or `ParameterNotFound`

**Solutions**:
1. Check IAM role has `ssm:GetParameter` permission
2. Verify parameter names match `/amber-watchdog/*` pattern
3. Check parameters exist: `aws ssm get-parameters-by-path --path /amber-watchdog --recursive`

### Token refresh failing
**Error**: `Token refresh failed: Invalid Refresh Token`

**Solutions**:
1. Refresh tokens expire after 30 days - check Cognito user pool settings
2. If user password changed, refresh token is invalidated
3. The service will auto-fallback to password authentication

### Config loading timeout
**Error**: `Timeout loading configuration`

**Solutions**:
1. Increase Lambda timeout (default: 60s)
2. Check Secrets Manager and SSM are in same region
3. Verify VPC/network settings if Lambda is in VPC

## Monitoring

### CloudWatch Logs

Look for these log messages:

```
[Auth] No cached tokens, authenticating...
[Auth] Authentication successful, tokens cached
[Auth] Using cached tokens (valid for X more minutes)
[Auth] Access token expired or expiring soon, refreshing...
[Auth] Token refresh successful
[AmberService] Creating new urql client with fresh token
```

### Metrics to Monitor

- **Auth failures**: Count of authentication errors
- **Token refreshes**: Frequency of token refresh operations
- **Secret access**: CloudTrail events for `GetSecretValue`
- **Parameter access**: CloudTrail events for `GetParameter`

## Cost Optimization

### Secrets Manager
- $0.40/month per secret
- $0.05 per 10,000 API calls

**Estimated**: ~$0.40/month (1 secret, minimal API calls due to caching)

### SSM Parameter Store (Standard)
- Free up to 10,000 parameters
- Free API calls for standard parameters

**Estimated**: $0/month

### Total Configuration Cost
**~$0.40/month**

## Reference

- [AWS Secrets Manager Documentation](https://docs.aws.amazon.com/secretsmanager/)
- [AWS Systems Manager Parameter Store](https://docs.aws.amazon.com/systems-manager/latest/userguide/systems-manager-parameter-store.html)
- [Cognito Token Management](https://docs.aws.amazon.com/cognito/latest/developerguide/amazon-cognito-user-pools-using-tokens-with-identity-providers.html)
