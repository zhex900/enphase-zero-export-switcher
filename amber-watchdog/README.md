# Amber Smart Shift Watchdog 🐕⚡

A TypeScript Lambda function that monitors and corrects Amber Electric's Smart Shift battery control decisions to minimize electricity costs and maximize solar efficiency.

## Problem Statement

Amber Smart Shift occasionally makes suboptimal decisions:
- Charging from grid at expensive rates
- Using grid power when battery has charge
- Exporting solar during negative pricing periods
- Not charging battery from available solar

This watchdog monitors every minute and applies overrides when bad states are detected.

## Features

✅ Real-time monitoring of Smart Shift decisions  
✅ Automatic override application for bad states  
✅ Configurable pricing thresholds  
✅ Email notifications via Resend  
✅ Weather forecast integration  
✅ Enphase zero-export control  
✅ **Persistent token storage with 30-day lifecycle (DynamoDB)**  
✅ Dry-run mode for testing  
✅ Full test coverage  
✅ Pulumi infrastructure-as-code

## Architecture

```
┌──────────────┐
│ EventBridge  │  (Every 1 minute)
│   Schedule   │
└──────┬───────┘
       │
       ▼
┌──────────────┐
│    Lambda    │
│   Function   │
└──────┬───────┘
       │
       ├──────► Cognito Auth
       ├──────► DynamoDB (Token Storage)
       ├──────► Amber GraphQL API
       ├──────► Enphase API
       ├──────► Weather API
       ├──────► Resend (Email)
       └──────► CloudWatch Logs
```

## Configuration

**Complete Guide**: See [docs/CONFIGURATION.md](docs/CONFIGURATION.md) for detailed configuration instructions.

### Quick Start

**Local Development**:
```bash
cp .env.example .env
# Edit .env with your values
```

**Lambda Deployment**:
- **Environment Variables**: All configuration (site IDs, thresholds, feature flags)
- **Secrets Manager**: Only sensitive credentials (passwords, API keys)

Required Secrets Manager values:
- `COGNITO_PASSWORD`: Your Amber account password
- `RESEND_API_KEY`: API key from resend.com
- `WEATHER_API_KEY`: OpenWeatherMap API key (optional)
- `ENPHASE_PASSWORD`: Enphase account password (optional)

### Pricing Rules

| Scenario | Action |
|----------|--------|
| Import price < 1¢/kWh | Allow grid charging |
| Import price > 1¢/kWh | Block grid charging |
| Export price > 50¢/kWh | Sell up to 30% battery |
| Export price < 0¢/kWh | Block solar export |
| 1¢ < price < 50¢ | Self-consume only |

### Override Duration

Default: 30 minutes (configurable via `OVERRIDE_DURATION_MINUTES`)

Overrides auto-renew if bad state persists.

## Installation

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment

```bash
cp .env.example .env
# Edit .env with your credentials
```

### 3. Build

```bash
npm run build
```

## Local Development

### Run Once

```bash
npm run dev
```

### With Dry Run

```bash
DRY_RUN=true npm run dev
```

### Watch Mode

```bash
npm run test:watch
```

## Testing

### Run All Tests

```bash
npm test
```

### Coverage Report

```bash
npm run test:coverage
```

### Test Scenarios

The test suite covers:
- ✅ Grid charging detection at expensive rates
- ✅ Grid usage when battery has power
- ✅ Solar export during negative pricing
- ✅ Not charging from available solar
- ✅ Selling recommendations
- ✅ Override renewal logic
- ✅ Configuration validation

## Infrastructure Setup

### DynamoDB Token Storage

The watchdog uses DynamoDB to persist Cognito authentication tokens for up to 30 days, eliminating frequent re-authentication and ensuring tokens survive Lambda cold starts.

**Setup Instructions**: See [docs/DYNAMODB_SETUP.md](docs/DYNAMODB_SETUP.md) for:
- Table creation (CloudFormation or manual)
- TTL configuration
- IAM permissions
- Cost analysis (free tier)
- Monitoring and troubleshooting

**Quick Setup**:
```bash
# Create DynamoDB table
aws dynamodb create-table \
  --table-name amber-watchdog-tokens \
  --attribute-definitions \
    AttributeName=tokenType,AttributeType=S \
    AttributeName=userId,AttributeType=S \
  --key-schema \
    AttributeName=tokenType,KeyType=HASH \
    AttributeName=userId,KeyType=RANGE \
  --billing-mode PAY_PER_REQUEST \
  --region ap-southeast-2

# Enable TTL for automatic cleanup
aws dynamodb update-time-to-live \
  --table-name amber-watchdog-tokens \
  --time-to-live-specification "Enabled=true, AttributeName=ttl" \
  --region ap-southeast-2

# Set Lambda environment variable (add to your deployment config)
# DYNAMODB_TABLE_NAME=amber-watchdog-tokens
```

## Deployment

### Prerequisites

1. Install Pulumi:
```bash
brew install pulumi
```

2. Configure AWS credentials:
```bash
aws configure
```

3. Set Pulumi secrets:
```bash
cd infrastructure
pulumi config set --secret cognitoPassword "YOUR_PASSWORD"
pulumi config set --secret resendApiKey "YOUR_RESEND_KEY"
pulumi config set --secret weatherApiKey "YOUR_WEATHER_KEY"
```

### Deploy

```bash
npm run bundle
cd infrastructure
pulumi up
```

### Update Configuration

```bash
cd infrastructure
pulumi config set minChargePriceCents 1
pulumi config set maxSellPriceCents 50
pulumi config set overrideDurationMinutes 30
pulumi up
```

### Monitor

```bash
# View Lambda logs
aws logs tail /aws/lambda/amber-watchdog --follow

# Check recent executions
pulumi stack output lambdaName
aws lambda list-invocations --function-name $(pulumi stack output lambdaName)
```

## How It Works

### 1. Every Minute

EventBridge triggers the Lambda function.

### 2. Fetch Current State

```typescript
const status = await amberService.getSmartShiftStatus();
```

Returns:
- Battery state of charge
- Solar power generation
- Import/export prices
- Current power flows
- Active overrides

### 3. Analyze Bad States

```typescript
const badStates = decisionEngine.analyzeBadStates(status);
```

Detects:
- `GRID_CHARGING_EXPENSIVE`: Charging from grid > 1¢/kWh
- `GRID_USAGE_WITH_BATTERY`: Using grid when battery > 5%
- `SOLAR_EXPORT_NEGATIVE_CHARGE`: Exporting at negative price
- `NOT_CHARGING_FROM_SOLAR`: Solar available but not charging

### 4. Determine Action

```typescript
const action = decisionEngine.determineAction(status, badStates);
```

Actions:
- `self-consume`: Use solar/battery, don't charge/discharge
- `discharge`: Sell battery power to grid
- `charge`: Charge battery from grid
- `preserve-charge`: Maintain current battery level

### 5. Apply Override

```typescript
if (action) {
  await amberService.addBatteryOverride(action, 30);
  await notificationService.sendAlert(decision, status);
}
```

### 6. Auto-Renew

If bad state persists and override is expiring (<5 min), automatically renew.

### 7. Cancel When Fixed

When all bad states are resolved, cancel override and let Smart Shift take over.

## Email Notifications

### Immediate Alerts

Sent when:
- Bad state detected and override applied
- Override renewed
- Bad states resolved and override cancelled

### Daily Summary

Sent at midnight (configurable):
- Total interventions count
- Bad states breakdown
- Current battery status
- Recent intervention details

## API Reference

### AmberService

```typescript
// Get current status
const status = await amberService.getSmartShiftStatus();

// Apply override
const override = await amberService.addBatteryOverride('self-consume', 30);

// Cancel override
await amberService.cancelBatteryOverride(overrideId);
```

### DecisionEngine

```typescript
// Analyze for bad states
const badStates = engine.analyzeBadStates(status);

// Check if should sell
const shouldSell = engine.shouldSell(status);

// Determine best action
const action = engine.determineAction(status, badStates);
```

## Troubleshooting

### Authentication Errors

```
Error: Authentication failed
```

**Solution**: Check `COGNITO_PASSWORD` in secrets or `.env`

### No Override Applied

Check:
1. Is `DRY_RUN=true`? Set to `false` for real actions
2. Are bad states actually detected? Check logs
3. Is there already an active override with >5 min remaining?

### Email Not Sending

Check:
1. `RESEND_API_KEY` is set correctly
2. `ENABLE_EMAIL_NOTIFICATIONS=true`
3. Resend account is active

### High AWS Costs

The Lambda runs every minute (1440 times/day).

At $0.20 per 1M requests:
- Monthly requests: ~43,200
- Monthly cost: ~$0.009 (less than 1 cent)

Plus minimal CloudWatch Logs storage.

## Contributing

### Code Style

```bash
npm run lint
npm run format
```

### Adding Features

1. Create feature branch
2. Add tests
3. Update documentation
4. Submit PR

## License

ISC

## Support

For issues or questions:
- Check CloudWatch Logs for errors
- Review test cases for expected behavior
- Email: zhex900@gmail.com

---

**Built with ❤️ to save money and optimize solar+battery usage**
