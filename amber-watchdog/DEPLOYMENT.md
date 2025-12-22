# Deployment Guide

## Prerequisites

### 1. Required Accounts

- ✅ AWS Account with admin access
- ✅ Amber Electric account
- ✅ Resend account (https://resend.com - free tier available)
- ⚠️ OpenWeatherMap account (optional, for weather forecasts)

### 2. Required Tools

```bash
# Node.js 18+
node --version  # Should be >= 18.0.0

# Install Pulumi
brew install pulumi  # macOS
# or
curl -fsSL https://get.pulumi.com | sh  # Linux

# AWS CLI
brew install awscli  # macOS
# Configure
aws configure
```

## Step-by-Step Deployment

### Step 1: Clone and Setup

```bash
cd /Users/jakehe/Code/enphase-zero-export-switcher/amber-watchdog
npm install
```

### Step 2: Configure Secrets

#### Create .env file:

```bash
cp .env.example .env
```

#### Edit .env:

```bash
# Required
COGNITO_PASSWORD="YOUR_AMBER_PASSWORD"
RESEND_API_KEY="re_xxxxx"  # Get from https://resend.com/api-keys

# Optional (for weather forecasts)
WEATHER_API_KEY="YOUR_OPENWEATHER_KEY"  # Get from https://openweathermap.org/api

# Optional (for Enphase control)
ENPHASE_API_KEY="YOUR_ENPHASE_KEY"
ENPHASE_SYSTEM_ID="YOUR_SYSTEM_ID"
```

### Step 3: Test Locally (Important!)

```bash
# Dry run first (won't make changes)
DRY_RUN=true npm run dev
```

Expected output:
```
🐕 Starting Amber Watchdog (Local Development Mode)

Configuration loaded:
  - Amber Site ID: 01JEZ84XRCV49W0ZWZTG6KAXS7
  ...
  - Dry Run: true

[Watchdog] Starting execution...
✅ Execution Complete
```

```bash
# Real test (will apply override if needed - use carefully!)
DRY_RUN=false npm run dev
```

### Step 4: Build Lambda Package

```bash
npm run build
npm run bundle
```

This creates `dist/bundle.js` for Lambda deployment.

### Step 5: Initialize Pulumi

```bash
cd infrastructure

# Login to Pulumi (choose option)
pulumi login  # Uses Pulumi Cloud (free for individuals)
# or
pulumi login --local  # Uses local filesystem

# Create new stack
pulumi stack init prod

# Set AWS region
pulumi config set aws:region ap-southeast-2
```

### Step 6: Configure Pulumi Secrets

```bash
cd infrastructure

# Required secrets
pulumi config set --secret cognitoPassword "YOUR_AMBER_PASSWORD"
pulumi config set --secret resendApiKey "re_xxxxx"

# Optional secrets
pulumi config set --secret weatherApiKey "YOUR_WEATHER_KEY"
pulumi config set --secret enphaseApiKey "YOUR_ENPHASE_KEY"

# Non-secret configs (already have defaults)
pulumi config set cognitoUsername "zhex900@gmail.com"
pulumi config set notificationEmail "zhex900@gmail.com"
pulumi config set amberSiteId "01JEZ84XRCV49W0ZWZTG6KAXS7"
pulumi config set amberConfigId "01JGZ477D7DP61YCGZRY0V15N6"

# Feature flags
pulumi config set enableEmailNotifications "true"
pulumi config set enableWeatherForecast "true"
pulumi config set enableEnphaseControl "false"  # Enable when ready

# Pricing thresholds
pulumi config set minChargePriceCents "1"
pulumi config set maxSellPriceCents "50"
pulumi config set maxBatterySellPercentage "30"
pulumi config set overrideDurationMinutes "30"

# Safety: Start with dry run
pulumi config set dryRun "true"
```

### Step 7: Preview Deployment

```bash
cd infrastructure
pulumi preview
```

Review the resources to be created:
- Lambda function
- IAM role and policies
- EventBridge schedule rule
- Secrets Manager secret
- CloudWatch log group

### Step 8: Deploy

```bash
pulumi up
```

Type "yes" when prompted.

Expected output:
```
Updating (prod)

     Type                                      Name                    Status
 +   pulumi:pulumi:Stack                       amber-watchdog-prod     created
 +   ├─ aws:iam:Role                          amber-watchdog-role     created
 +   ├─ aws:secretsmanager:Secret             amber-watchdog-secrets  created
 +   ├─ aws:lambda:Function                   amber-watchdog          created
 +   ├─ aws:cloudwatch:EventRule              amber-watchdog-schedule created
 +   └─ aws:cloudwatch:EventTarget            amber-watchdog-target   created

Outputs:
    lambdaArn: "arn:aws:lambda:ap-southeast-2:xxx:function:amber-watchdog-xxx"
    lambdaName: "amber-watchdog-xxx"

Resources:
    + 8 created

Duration: 45s
```

### Step 9: Verify Deployment

#### Check Lambda exists:
```bash
aws lambda list-functions | grep amber-watchdog
```

#### View logs:
```bash
pulumi stack output lambdaName
aws logs tail /aws/lambda/$(pulumi stack output lambdaName) --follow
```

#### Manual invoke:
```bash
aws lambda invoke \
  --function-name $(pulumi stack output lambdaName) \
  --payload '{"source":"manual-test"}' \
  response.json

cat response.json
```

### Step 10: Monitor First Run

Wait 1 minute for EventBridge to trigger, then:

```bash
aws logs tail /aws/lambda/$(pulumi stack output lambdaName) --follow
```

Look for:
```
[Lambda] Amber Watchdog triggered at: 2025-12-11T...
[Watchdog] Starting execution...
[Watchdog] Current status: { ... }
[Watchdog] Bad states detected: 0
[Lambda] Execution complete
```

### Step 11: Disable Dry Run (When Ready)

```bash
cd infrastructure
pulumi config set dryRun "false"
pulumi up
```

⚠️ **Warning**: This will allow the watchdog to apply actual overrides!

### Step 12: Verify Override in Amber App

1. Open Amber Electric app
2. Go to Smart Shift
3. Check for active override (if any bad state was detected)

## Updating Configuration

### Change Pricing Thresholds

```bash
cd infrastructure
pulumi config set minChargePriceCents "2"  # More strict
pulumi config set maxSellPriceCents "60"   # Higher sell threshold
pulumi up
```

### Change Override Duration

```bash
pulumi config set overrideDurationMinutes "45"
pulumi up
```

### Enable/Disable Features

```bash
pulumi config set enableWeatherForecast "false"
pulumi config set enableEmailNotifications "true"
pulumi up
```

## Monitoring

### CloudWatch Dashboard

Create a dashboard:

```bash
aws cloudwatch put-dashboard \
  --dashboard-name amber-watchdog \
  --dashboard-body '{
    "widgets": [
      {
        "type": "metric",
        "properties": {
          "metrics": [
            ["AWS/Lambda", "Invocations", {"stat": "Sum"}],
            [".", "Errors", {"stat": "Sum"}],
            [".", "Duration", {"stat": "Average"}]
          ],
          "period": 300,
          "stat": "Sum",
          "region": "ap-southeast-2",
          "title": "Amber Watchdog Metrics"
        }
      }
    ]
  }'
```

### Set Up Alarms

```bash
aws cloudwatch put-metric-alarm \
  --alarm-name amber-watchdog-errors \
  --alarm-description "Alert on Lambda errors" \
  --metric-name Errors \
  --namespace AWS/Lambda \
  --statistic Sum \
  --period 300 \
  --threshold 1 \
  --comparison-operator GreaterThanThreshold \
  --evaluation-periods 1
```

## Troubleshooting

### Issue: Lambda not triggering

**Check EventBridge rule:**
```bash
aws events list-rules | grep amber-watchdog
aws events describe-rule --name amber-watchdog-schedule-xxx
```

**Fix:**
```bash
cd infrastructure
pulumi up --refresh
```

### Issue: Permission denied errors

**Check IAM role:**
```bash
aws iam get-role --role-name amber-watchdog-role-xxx
```

**Fix:**
```bash
cd infrastructure
pulumi destroy
pulumi up
```

### Issue: Secrets not accessible

**Check secret exists:**
```bash
aws secretsmanager list-secrets | grep amber-watchdog
```

**Update secret:**
```bash
pulumi config set --secret cognitoPassword "NEW_PASSWORD"
pulumi up
```

### Issue: High costs

**Check invocation count:**
```bash
aws cloudwatch get-metric-statistics \
  --namespace AWS/Lambda \
  --metric-name Invocations \
  --dimensions Name=FunctionName,Value=$(pulumi stack output lambdaName) \
  --start-time 2025-12-10T00:00:00Z \
  --end-time 2025-12-11T00:00:00Z \
  --period 86400 \
  --statistics Sum
```

**Expected**: ~1440 invocations/day (every minute)

**Cost**: < $0.01/month

## Rollback

### Pause Watchdog

```bash
cd infrastructure
pulumi config set dryRun "true"
pulumi up
```

### Disable Schedule

```bash
aws events disable-rule --name amber-watchdog-schedule-xxx
```

### Full Teardown

```bash
cd infrastructure
pulumi destroy
```

## Production Checklist

Before going live:

- [ ] Tested locally with dry run
- [ ] Tested locally with real execution (1-2 runs)
- [ ] Email notifications working
- [ ] Pulumi deployed successfully
- [ ] Manual Lambda invoke works
- [ ] EventBridge triggering confirmed
- [ ] CloudWatch logs appearing
- [ ] First dry-run execution successful
- [ ] Pricing thresholds configured correctly
- [ ] Email address confirmed
- [ ] Dry run disabled
- [ ] Real override verified in Amber app
- [ ] Monitoring/alarms set up

## Backup and Disaster Recovery

### Backup Pulumi State

```bash
cd infrastructure
pulumi stack export > backup-$(date +%Y%m%d).json
```

### Restore from Backup

```bash
pulumi stack import < backup-20251211.json
```

### Export Configuration

```bash
pulumi config > config-backup.txt
```

## Security Best Practices

1. ✅ Never commit `.env` or secrets
2. ✅ Use Pulumi secrets for sensitive data
3. ✅ Rotate passwords regularly
4. ✅ Use minimum required IAM permissions
5. ✅ Enable CloudTrail for audit logs
6. ✅ Review Lambda logs regularly
7. ✅ Set up budget alerts

## Support

Need help?

1. Check CloudWatch Logs first
2. Review TESTING.md for debugging
3. Check Pulumi logs: `pulumi logs`
4. Email: zhex900@gmail.com

## Next Steps

1. Monitor for 24 hours in dry-run mode
2. Review logs and email notifications
3. Disable dry-run when confident
4. Set up daily summary emails
5. Add weather forecast integration
6. Enable Enphase zero-export control
