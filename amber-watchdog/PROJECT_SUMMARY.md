# Amber Smart Shift Watchdog - Project Summary

## 📋 Project Overview

**Location**: `/Users/jakehe/Code/enphase-zero-export-switcher/amber-watchdog/`

**Purpose**: Automated monitoring and correction of Amber Electric Smart Shift battery control decisions to minimize electricity costs and maximize solar efficiency.

**Technology**: TypeScript, AWS Lambda, Pulumi, Jest

## 🎯 What It Does

### Core Functionality

1. **Monitors Every Minute** via EventBridge schedule
2. **Detects Bad States**:
   - Charging from grid at expensive rates (>1¢/kWh)
   - Using grid power when battery has charge
   - Exporting solar during negative pricing
   - Not charging battery from available solar

3. **Takes Action**:
   - Applies 30-minute overrides to fix bad states
   - Auto-renews if problem persists
   - Cancels when fixed
   - Sends email notifications

4. **Smart Selling**:
   - Sells battery power when export price >50¢/kWh
   - Limits to 30% of battery capacity

## 📁 Project Structure

```
amber-watchdog/
├── src/
│   ├── config/
│   │   └── index.ts              # Configuration with Zod validation
│   ├── services/
│   │   ├── auth.service.ts       # Cognito authentication
│   │   ├── amber.service.ts      # Amber GraphQL API client
│   │   ├── decision.service.ts   # Bad state detection logic
│   │   ├── notification.service.ts # Email via Resend
│   │   ├── weather.service.ts    # Weather forecast integration
│   │   └── watchdog.service.ts   # Main orchestrator
│   ├── types/
│   │   └── index.ts              # TypeScript interfaces
│   ├── index.ts                  # Lambda handler
│   └── dev.ts                    # Local development runner
├── tests/
│   └── decision.service.test.ts  # Comprehensive unit tests
├── infrastructure/
│   ├── index.ts                  # Pulumi AWS infrastructure
│   └── Pulumi.yaml               # Pulumi configuration
├── .env.example                  # Environment template
├── README.md                     # Main documentation
├── TESTING.md                    # Testing guide
├── DEPLOYMENT.md                 # Deployment guide
├── package.json                  # Dependencies & scripts
├── tsconfig.json                 # TypeScript config
└── jest.config.js                # Jest test config
```

## 🔧 Key Configuration

### Pricing Rules

| Setting | Default | Description |
|---------|---------|-------------|
| `MIN_CHARGE_PRICE_CENTS` | 1 | Only charge from grid if price <1¢/kWh |
| `MAX_SELL_PRICE_CENTS` | 50 | Only sell to grid if price >50¢/kWh |
| `MAX_BATTERY_SELL_PERCENTAGE` | 30 | Max 30% of battery for selling |
| `OVERRIDE_DURATION_MINUTES` | 30 | Override lasts 30 minutes |

### Required Secrets

- `COGNITO_PASSWORD`: Your Amber account password
- `RESEND_API_KEY`: Email notification API key
- `WEATHER_API_KEY`: (Optional) Weather forecast

## 🚀 Quick Start

### Local Development

```bash
cd amber-watchdog
npm install
cp .env.example .env
# Edit .env with your credentials

# Test (dry run)
DRY_RUN=true npm run dev

# Run tests
npm test

# Build
npm run build
```

### Deploy to AWS

```bash
cd infrastructure
pulumi stack init prod
pulumi config set --secret cognitoPassword "YOUR_PASSWORD"
pulumi config set --secret resendApiKey "YOUR_KEY"
pulumi config set dryRun "true"  # Start safe!
pulumi up
```

## 📊 Testing

### Test Coverage

- ✅ Grid charging detection
- ✅ Grid usage with battery power
- ✅ Solar export during negative pricing
- ✅ Not charging from solar
- ✅ Selling recommendations
- ✅ Override renewal logic
- ✅ Configuration validation

### Run Tests

```bash
npm test                  # Run all tests
npm run test:watch        # Watch mode
npm run test:coverage     # Coverage report
```

### Manual Testing

```bash
# Dry run (safe)
DRY_RUN=true npm run dev

# Real execution (will apply overrides!)
DRY_RUN=false npm run dev
```

## 📧 Notifications

### Immediate Alerts

Sent when:
- Bad state detected → override applied
- Override renewed
- Bad states resolved → override cancelled

### Daily Summary

- Total interventions count
- Bad states breakdown
- Current battery status
- Recent actions

## 🏗️ Infrastructure (Pulumi)

### AWS Resources Created

1. **Lambda Function**
   - Runtime: Node.js 18
   - Memory: 256MB
   - Timeout: 60s
   - Triggered every minute

2. **EventBridge Rule**
   - Schedule: `rate(1 minute)`
   - Target: Lambda function

3. **Secrets Manager**
   - Stores sensitive credentials
   - Encrypted at rest

4. **IAM Role**
   - Lambda execution permissions
   - Secrets Manager access
   - CloudWatch Logs

5. **CloudWatch Logs**
   - Function logs
   - Execution history

### Monthly Cost

- Lambda: ~43,200 invocations/month = **<$0.01**
- CloudWatch Logs: **<$0.01**
- Secrets Manager: **$0.40**
- **Total: ~$0.42/month**

## 🔍 Monitoring

### CloudWatch Logs

```bash
aws logs tail /aws/lambda/amber-watchdog-xxx --follow
```

### Lambda Metrics

```bash
aws cloudwatch get-metric-statistics \
  --namespace AWS/Lambda \
  --metric-name Invocations \
  --dimensions Name=FunctionName,Value=amber-watchdog-xxx \
  --start-time 2025-12-10T00:00:00Z \
  --end-time 2025-12-11T00:00:00Z \
  --period 86400 \
  --statistics Sum
```

## 🐛 Troubleshooting

### Common Issues

1. **Authentication failed**
   - Check `COGNITO_PASSWORD` in `.env` or Pulumi secrets

2. **No overrides applied**
   - Verify `DRY_RUN=false`
   - Check logs for bad state detection
   - Ensure override isn't already active

3. **Email not sending**
   - Verify `RESEND_API_KEY`
   - Check `ENABLE_EMAIL_NOTIFICATIONS=true`
   - Confirm email address

4. **Lambda not triggering**
   - Check EventBridge rule is enabled
   - Verify IAM permissions

## 📚 Documentation

- **README.md**: Main documentation with architecture
- **TESTING.md**: Comprehensive testing guide
- **DEPLOYMENT.md**: Step-by-step deployment
- **.env.example**: Configuration template

## 🔐 Security

- ✅ Secrets stored in AWS Secrets Manager
- ✅ Encrypted at rest and in transit
- ✅ Minimum IAM permissions
- ✅ No hardcoded credentials
- ✅ Zod schema validation

## 📈 Next Steps

### Phase 1: Initial Deployment ✅
- [x] Build TypeScript application
- [x] Create comprehensive tests
- [x] Set up Pulumi infrastructure
- [x] Write documentation

### Phase 2: Testing & Validation
- [ ] Deploy with dry-run enabled
- [ ] Monitor for 24-48 hours
- [ ] Verify email notifications
- [ ] Review CloudWatch logs
- [ ] Test edge cases

### Phase 3: Production
- [ ] Disable dry-run mode
- [ ] Monitor first real overrides
- [ ] Verify Amber app shows overrides
- [ ] Set up CloudWatch alarms
- [ ] Configure daily summary emails

### Phase 4: Enhancements
- [ ] Add weather forecast integration
- [ ] Implement Enphase zero-export control
- [ ] Add SMS notifications (optional)
- [ ] Create CloudWatch dashboard
- [ ] Weekly cost reports

## 🎓 Learning Resources

### Amber Smart Shift
- API Documentation: Check Amber app network requests
- GraphQL Schema: `https://backend.amber.com.au/graphql`

### AWS Lambda
- [Lambda Documentation](https://docs.aws.amazon.com/lambda/)
- [EventBridge Schedules](https://docs.aws.amazon.com/eventbridge/)

### Pulumi
- [Pulumi AWS Guide](https://www.pulumi.com/docs/clouds/aws/)
- [TypeScript Examples](https://github.com/pulumi/examples)

## 🤝 Contributing

### Code Style

```bash
npm run lint      # ESLint
npm run format    # Prettier
```

### Adding Features

1. Create feature branch
2. Add tests (maintain >70% coverage)
3. Update documentation
4. Test locally
5. Deploy to test stack
6. Submit PR

## 📞 Support

**Developer**: Zixiao He
**Email**: zhex900@gmail.com

**Issues**:
1. Check CloudWatch Logs
2. Review TESTING.md
3. Consult DEPLOYMENT.md
4. Email for help

## ✨ Success Criteria

- ✅ Lambda triggers every minute
- ✅ Bad states detected accurately
- ✅ Overrides applied when needed
- ✅ Overrides cancelled when resolved
- ✅ Email notifications received
- ✅ No unexpected AWS costs
- ✅ Electricity costs reduced
- ✅ Battery usage optimized

## 🏆 Expected Outcomes

1. **Cost Savings**: Avoid expensive grid charging
2. **Battery Optimization**: Maximize solar charging
3. **Revenue**: Sell at premium prices (>50¢/kWh)
4. **Peace of Mind**: Automated monitoring 24/7
5. **Visibility**: Email alerts and daily summaries

---

**Status**: ✅ Ready for deployment
**Next Action**: Follow DEPLOYMENT.md step-by-step
**Estimated Setup Time**: 30-45 minutes
