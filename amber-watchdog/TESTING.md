# Testing Guide

## Quick Start

```bash
# Run all tests
npm test

# Watch mode
npm run test:watch

# Coverage report
npm run test:coverage
```

## Test Scenarios

### Scenario 1: Grid Charging at Expensive Rate

**Setup:**
- Import price: 25¢/kWh
- Grid charging battery: 5kW
- Battery SoC: 50%

**Expected:**
- Bad state: `GRID_CHARGING_EXPENSIVE`
- Severity: `critical`
- Action: `self-consume`
- Override duration: 30 minutes

**Test:**
```bash
npm test -- --testNamePattern="should detect grid charging"
```

### Scenario 2: Using Grid When Battery Has Power

**Setup:**
- Battery SoC: 70%
- Grid powering house: 3kW
- Import price: 25¢/kWh

**Expected:**
- Bad state: `GRID_USAGE_WITH_BATTERY`
- Severity: `critical`
- Action: `self-consume`

**Test:**
```bash
npm test -- --testNamePattern="should detect using grid when battery"
```

### Scenario 3: Solar Export During Negative Pricing

**Setup:**
- Export price: -5¢/kWh
- Solar exporting: 2kW
- Solar power: 3kW

**Expected:**
- Bad state: `SOLAR_EXPORT_NEGATIVE_CHARGE`
- Severity: `high`
- Action: `self-consume`

**Test:**
```bash
npm test -- --testNamePattern="should detect solar export during negative"
```

### Scenario 4: Not Charging From Solar

**Setup:**
- Solar power: 5kW
- Solar to battery: 0kW
- Battery SoC: 50%

**Expected:**
- Bad state: `NOT_CHARGING_FROM_SOLAR`
- Severity: `medium`
- Action: `self-consume`

**Test:**
```bash
npm test -- --testNamePattern="should detect not charging from solar"
```

### Scenario 5: Good Selling Opportunity

**Setup:**
- Export price: 60¢/kWh
- Battery SoC: 85%

**Expected:**
- No bad states
- Should sell: `true`
- Action: `discharge`

**Test:**
```bash
npm test -- --testNamePattern="should recommend selling when price is high"
```

### Scenario 6: Normal Operation

**Setup:**
- Solar: 3kW
- Solar to battery: 2kW
- Solar to house: 1kW
- Battery SoC: 80%
- Import price: 25¢/kWh
- Export price: 10¢/kWh

**Expected:**
- No bad states
- No action needed

**Test:**
```bash
npm test -- --testNamePattern="should return no bad states when everything is normal"
```

## Manual Testing

### Local Development Test

1. **Set up environment:**
```bash
cp .env.example .env
# Edit .env with real credentials
```

2. **Dry run mode:**
```bash
DRY_RUN=true npm run dev
```

Expected output:
```
🐕 Starting Amber Watchdog (Local Development Mode)

Configuration loaded:
  - Amber Site ID: 01JEZ84XRCV49W0ZWZTG6KAXS7
  - Override Duration: 30 minutes
  - Min Charge Price: 1 cents/kWh
  - Max Sell Price: 50 cents/kWh
  - Dry Run: true

[Watchdog] Starting execution...
[Watchdog] Current status: { ... }
[Watchdog] Bad states detected: 0

✅ Execution Complete
Status: ok
Action Taken: none
Reason: All systems operating normally
```

3. **Real execution (careful!):**
```bash
DRY_RUN=false npm run dev
```

### Integration Test with Real API

Create `tests/integration.test.ts`:

```typescript
import { loadConfig } from '../src/config';
import { WatchdogService } from '../src/services/watchdog.service';

describe('Integration Tests', () => {
  it('should successfully connect to Amber API', async () => {
    const config = loadConfig();
    config.features.dryRun = true;
    
    const watchdog = new WatchdogService(config);
    const decision = await watchdog.execute();
    
    expect(decision).toBeDefined();
    expect(decision.status).toMatch(/ok|intervention_required/);
  });
});
```

Run:
```bash
npm test -- tests/integration.test.ts
```

## Load Testing

Test Lambda performance:

```bash
# Install artillery
npm install -g artillery

# Create load test config
cat > load-test.yml << EOF
config:
  target: "https://your-lambda-url"
  phases:
    - duration: 60
      arrivalRate: 1
scenarios:
  - flow:
      - get:
          url: "/"
EOF

# Run load test
artillery run load-test.yml
```

## End-to-End Testing

### 1. Deploy to Test Stack

```bash
cd infrastructure
pulumi stack init test
pulumi config set dryRun true
pulumi up
```

### 2. Trigger Lambda Manually

```bash
aws lambda invoke \
  --function-name $(pulumi stack output lambdaName) \
  --payload '{}' \
  response.json

cat response.json
```

### 3. Check CloudWatch Logs

```bash
aws logs tail /aws/lambda/amber-watchdog --follow
```

### 4. Verify Email Notification

Check your email for alert.

### 5. Check Override in Amber App

Open Amber app → Smart Shift → Should see active override.

## Debugging

### Enable Verbose Logging

Add to `.env`:
```bash
DEBUG=true
LOG_LEVEL=debug
```

### Test Specific Service

```typescript
// tests/debug.test.ts
import { AmberService } from '../src/services/amber.service';
import { AuthService } from '../src/services/auth.service';
import { loadConfig } from '../src/config';

describe('Debug', () => {
  it('should fetch status', async () => {
    const config = loadConfig();
    const authService = new AuthService(config);
    const amberService = new AmberService(config, authService);
    
    const status = await amberService.getSmartShiftStatus();
    console.log(JSON.stringify(status, null, 2));
    
    expect(status.siteId).toBe(config.amber.siteId);
  });
});
```

### Mock Responses

```typescript
jest.mock('axios');
import axios from 'axios';

it('should handle API error', async () => {
  (axios.post as jest.Mock).mockRejectedValue(new Error('API Error'));
  
  await expect(amberService.getSmartShiftStatus())
    .rejects.toThrow('API Error');
});
```

## Coverage Requirements

Maintain >70% coverage:

```bash
npm run test:coverage
```

Target coverage:
- Branches: 70%
- Functions: 70%
- Lines: 70%
- Statements: 70%

## CI/CD Testing

GitHub Actions workflow (`.github/workflows/test.yml`):

```yaml
name: Test

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    
    steps:
      - uses: actions/checkout@v3
      
      - name: Setup Node
        uses: actions/setup-node@v3
        with:
          node-version: '18'
          
      - name: Install
        run: npm ci
        
      - name: Lint
        run: npm run lint
        
      - name: Test
        run: npm run test:coverage
        
      - name: Build
        run: npm run build
```

## Performance Testing

Test execution time:

```typescript
it('should complete within 10 seconds', async () => {
  const start = Date.now();
  await watchdog.execute();
  const duration = Date.now() - start;
  
  expect(duration).toBeLessThan(10000);
});
```

## Security Testing

Check for exposed secrets:

```bash
# Install git-secrets
brew install git-secrets

# Initialize
git secrets --install
git secrets --register-aws

# Scan
git secrets --scan
```

## Troubleshooting Tests

### Issue: Tests timeout

**Solution:**
```typescript
jest.setTimeout(30000); // Increase timeout
```

### Issue: Auth fails in tests

**Solution:**
Use mock:
```typescript
jest.mock('../src/services/auth.service');
```

### Issue: Rate limiting

**Solution:**
Add delays between tests:
```typescript
afterEach(() => new Promise(resolve => setTimeout(resolve, 1000)));
```

## Test Checklist

Before deploying:

- [ ] All unit tests pass
- [ ] Integration tests pass
- [ ] Coverage > 70%
- [ ] Linting passes
- [ ] Build succeeds
- [ ] Dry run mode works locally
- [ ] Real execution works locally (1 run)
- [ ] Email notifications received
- [ ] Lambda manual invoke works
- [ ] CloudWatch logs appear
- [ ] Amber app shows override

## Support

Stuck? Check:
1. Test output and error messages
2. CloudWatch Logs
3. Amber app for actual behavior
4. README for configuration issues
