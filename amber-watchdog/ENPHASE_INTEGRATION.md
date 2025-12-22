# Enphase Zero-Export Integration

This document explains how the Enphase zero-export control is integrated with the Amber Smart Shift Watchdog.

## Overview

The watchdog now includes automatic Enphase grid profile switching to prevent exporting solar energy to the grid during negative pricing periods. This prevents you from paying to export your solar power.

## How It Works

### Decision Logic

The system uses **three conditions** to decide when to enable zero-export mode:

**Zero-Export Mode** (ALL three conditions must be true):
1. Export price < 0¢/kWh (costs money to export)
2. Solar power > 100W (solar is actually generating)
3. Site export > 0W (actually exporting to grid)

**Normal-Export Mode** (any condition fails):
- Export price ≥ 0¢/kWh, OR
- Solar power ≤ 100W (cloudy/night), OR
- Site export ≤ 0W (not exporting)

**Why all three conditions?**

- **Cloudy days**: Even with negative prices, if solar isn't generating (< 100W), there's no export risk → keep normal-export
- **Night time**: No solar generation → no need for zero-export restriction
- **Battery mode**: If solar goes to battery/home but not grid → no export risk
- **Prevents unnecessary curtailment**: Only restrict when actually needed

### Execution Flow

```
Every Minute:
1. Fetch Amber prices and battery status
2. Check three conditions:
   ├─ Export price < 0¢/kWh? (negative pricing)
   ├─ Solar power > 100W? (actually generating)
   └─ Site export > 0W? (exporting to grid)
   
3. Decision:
   ├─ ALL true → Set Zero-Export profile
   └─ ANY false → Set Normal-Export profile
   
4. Continue with battery override decisions
```

## Configuration

### Required Environment Variables (Local Development)

```env
# Enphase Authentication
ENPHASE_EMAIL=your-enphase-account@example.com
ENPHASE_PASSWORD=your-enphase-password

# Enphase System Details
ENPHASE_SYSTEM_ID=1234567
ENPHASE_SERIAL_NUMBER=122xxxxx
ENPHASE_PART_NUMBER=800-00656-r03

# Grid Profile IDs (get from Enphase Enlighten)
ENPHASE_ZERO_EXPORT_PROFILE_ID=profile-id-for-zero-export
ENPHASE_ZERO_EXPORT_PROFILE_NAME=AS/NZS 4777.2: 2020 Australia A Region 0 kW Export
ENPHASE_NORMAL_EXPORT_PROFILE_ID=profile-id-for-normal-export
ENPHASE_NORMAL_EXPORT_PROFILE_NAME=AS/NZS 4777.2: 2020 Australia A Region Tesla 10 kW Export Limit
```

### AWS Secrets Manager

**Secret Name**: `amber-watchdog-secrets`

Add to existing secret JSON:
```json
{
  "COGNITO_PASSWORD": "...",
  "RESEND_API_KEY": "...",
  "WEATHER_API_KEY": "...",
  "ENPHASE_EMAIL": "your-enphase-account@example.com",
  "ENPHASE_PASSWORD": "your-enphase-password"
}
```

### AWS SSM Parameter Store

Add these parameters:
```bash
/amber-watchdog/enphase/system-id
/amber-watchdog/enphase/serial-number
/amber-watchdog/enphase/part-number
/amber-watchdog/enphase/zero-export-profile-id
/amber-watchdog/enphase/zero-export-profile-name
/amber-watchdog/enphase/normal-export-profile-id
/amber-watchdog/enphase/normal-export-profile-name
```

### Feature Flag

Enable/disable Enphase control:
```env
ENABLE_ENPHASE_CONTROL=true  # Enable automatic grid profile switching
ENABLE_ENPHASE_CONTROL=false # Disable (default)
```

## Finding Your Enphase Details

### 1. System ID

Login to https://enlighten.enphaseenergy.com/

URL will be: `https://enlighten.enphaseenergy.com/web/systems/XXXXXXX`

The number `XXXXXXX` is your System ID.

### 2. Serial Number & Part Number

1. Go to your system page in Enlighten
2. Click on "Devices" → "Envoy"
3. Find:
   - **Serial Number**: 122xxxxxxxxx
   - **Part Number**: 800-00656-r03 (or similar)

### 3. Grid Profile IDs

This requires browser developer tools:

1. Open https://enlighten.enphaseenergy.com/ and login
2. Go to your system page
3. Open Browser Developer Tools (F12)
4. Go to Network tab
5. Navigate to "Settings" → "Grid Profile" in Enlighten
6. Look for API call to `/envoys` endpoint
7. In the Response, find available grid profiles with their IDs

Example response:
```json
{
  "grid_profiles": [
    {
      "id": "abc123",
      "name": "AS/NZS 4777.2: 2020 Australia A Region 0 kW Export"
    },
    {
      "id": "def456",
      "name": "AS/NZS 4777.2: 2020 Australia A Region Tesla 10 kW Export Limit"
    }
  ]
}
```

## Example Scenarios

### Scenario 1: Negative Price with Active Solar Export

```
Time: 11:00 AM
Solar Generation: 5kW
Site Export: 3kW (to grid)
Home Load: 2kW

Amber Export Price: -5¢/kWh

Conditions:
✓ Export price < 0¢/kWh (negative)
✓ Solar power > 100W (5000W)
✓ Site export > 0W (3000W)

Decision: Switch to Zero-Export
Result: 
  - Solar charging battery instead
  - No grid export
  - Saved: 3kW × 5¢/kWh = 15¢/hour
```

### Scenario 2: Negative Price BUT Cloudy Day

```
Time: 11:00 AM (Overcast)
Solar Generation: 50W
Site Export: 0W
Home Load: 300W (from grid)

Amber Export Price: -5¢/kWh

Conditions:
✓ Export price < 0¢/kWh (negative)
✗ Solar power > 100W (only 50W)
✗ Site export > 0W (0W)

Decision: Keep Normal-Export
Reason: No solar to export anyway, no benefit to zero-export
Result: Normal operation, ready when sun comes out
```

### Scenario 3: Negative Price with Battery Charging

```
Time: 12:00 PM
Solar Generation: 4kW
Site Export: 0W (all to battery)
Battery Charging: 4kW
Home Load: 0W

Amber Export Price: -3¢/kWh

Conditions:
✓ Export price < 0¢/kWh (negative)
✓ Solar power > 100W (4000W)
✗ Site export > 0W (0W - going to battery)

Decision: Keep Normal-Export
Reason: Not exporting to grid, battery absorbing all solar
Result: Normal operation, battery charges
```

### Scenario 4: Positive Export Price

```
Time: 2:00 PM
Solar Generation: 6kW
Site Export: 5kW
Battery: Full (100%)

Amber Export Price: 8¢/kWh

Conditions:
✗ Export price < 0¢/kWh (positive 8¢)

Decision: Keep Normal-Export
Result:
  - 1kW powers home
  - 5kW exported to grid
  - Earned: 5kW × 8¢/kWh = 40¢/hour
```

### Scenario 5: Night Time with Negative Prices

```
Time: 9:00 PM
Solar Generation: 0W
Site Export: 0W
Home Load: 1.5kW (from battery)

Amber Export Price: -2¢/kWh

Conditions:
✓ Export price < 0¢/kWh (negative)
✗ Solar power > 100W (0W - nighttime)
✗ Site export > 0W (0W)

Decision: Keep Normal-Export
Reason: No solar at night, zero-export unnecessary
Result: Normal battery operation
```

### Scenario 6: Price Transition During Sunny Day

```
10:00 AM: 
  Export @ -3¢/kWh, Solar 5kW, Export 3kW
  → Zero-Export active ✓

10:30 AM: 
  Export @ -2¢/kWh, Solar 5.5kW, Export 0W (battery full, curtailed)
  → Normal-Export ✓ (not exporting anyway)

11:00 AM: 
  Export @ 1¢/kWh, Solar 6kW, Export 4kW
  → Normal-Export ✓ (positive price)

11:30 AM: 
  Export @ 5¢/kWh, Solar 6kW, Export 4kW
  → Normal-Export ✓ (positive price)
```

## Monitoring

### CloudWatch Logs

Look for these log entries:

**Grid Profile Decision**:
```
[Watchdog] Enphase grid profile decision: {
  exportPrice: -5,
  solarPower: 5000,
  siteExport: 3000,
  gridProfile: 'zero-export',
  reason: 'Negative export price (-5¢/kWh) with active solar export (3000W) - blocking export'
}
```

**Cloudy Day Exception**:
```
[Watchdog] Enphase grid profile decision: {
  exportPrice: -5,
  solarPower: 50,
  siteExport: 0,
  gridProfile: 'normal-export',
  reason: 'Negative export price but no solar generation (50W) or export - allowing normal mode'
}
```

**Profile Change**:
```
[Enphase] Setting grid profile to: zero-export
[Enphase] Current grid profile: AS/NZS 4777.2: 2020 Australia A Region Tesla 10 kW Export Limit
[Enphase] Applying grid profile change via Enphase API
[Enphase] New grid profile: AS/NZS 4777.2: 2020 Australia A Region 0 kW Export
[Enphase] Grid profile successfully changed
```

**No Change Needed**:
```
[Enphase] Setting grid profile to: zero-export
[Enphase] Current grid profile: AS/NZS 4777.2: 2020 Australia A Region 0 kW Export
[Enphase] Grid profile already set to desired value
```

**Feature Disabled**:
```
[Enphase] Enphase control disabled, skipping grid profile change
```

**Dry Run Mode**:
```
[DRY RUN] Would set Enphase grid profile to: zero-export
```

## Authentication & Caching

### Session Management

The Enphase service maintains an authenticated session:
- **Token lifetime**: 50 minutes
- **Auto-refresh**: Tokens refreshed automatically
- **Cookie handling**: Session cookies maintained in memory
- **Reuse**: Same session reused across multiple calls

### Benefits

- **Reduced API calls**: Login once per hour instead of every minute
- **Faster execution**: Cached session = instant API access
- **Rate limit friendly**: Minimizes load on Enphase servers

## Error Handling

### Authentication Failures

```typescript
try {
  await enphaseService.setGridProfile(gridProfile);
} catch (error) {
  console.error('[Watchdog] Failed to set Enphase grid profile:', error);
  // Watchdog continues with battery override decisions
  // Enphase failure does not stop main functionality
}
```

### Retry Logic

- Failed grid profile changes are logged but don't block execution
- Next minute execution will retry
- If credentials invalid, check `ENPHASE_EMAIL` and `ENPHASE_PASSWORD`

## Cost Savings Example

### Real-World Impact

**Scenario**: High solar day with 4 hours of negative pricing

```
Without Zero-Export:
11:00 AM: Export 4kW @ -5¢/kWh = -$0.20 (cost)
12:00 PM: Export 5kW @ -3¢/kWh = -$0.15 (cost)
1:00 PM:  Export 5kW @ -2¢/kWh = -$0.10 (cost)
2:00 PM:  Export 4kW @ -1¢/kWh = -$0.04 (cost)
Total Cost: -$0.49

With Zero-Export:
11:00 AM: Export 0kW @ -5¢/kWh = $0.00
12:00 PM: Export 0kW @ -3¢/kWh = $0.00
1:00 PM:  Export 0kW @ -2¢/kWh = $0.00
2:00 PM:  Export 0kW @ -1¢/kWh = $0.00
Total Cost: $0.00

Savings: $0.49 per event
Annual Savings: ~$50-100 (depends on negative price frequency)
```

## Limitations

1. **Grid Profile Change Delay**: Takes 1-2 minutes for Enphase to apply profile change
2. **Curtailment Impact**: Zero-export may curtail solar if battery full and home load low
3. **Binary Decision**: Profile is either zero-export or normal-export (no partial limits)
4. **Manual Override**: Users can manually change profile in Enlighten app (will be overridden next cycle)

## Troubleshooting

### Issue: Grid profile not changing

**Check:**
1. Is `ENABLE_ENPHASE_CONTROL=true`?
2. Are credentials correct?
3. Is system ID correct?
4. Are profile IDs correct?
5. Check CloudWatch logs for errors

**Solution**: Verify all configuration values, test locally first

### Issue: Authentication fails

**Error**: `No enlighten_manager_token_production cookie found!`

**Solution**: 
- Verify `ENPHASE_EMAIL` and `ENPHASE_PASSWORD` are correct
- Try logging into Enlighten web manually to verify credentials
- Check if account requires 2FA (not currently supported)

### Issue: Profile changes but reverts

**Cause**: Enphase app or system may have automation that changes profile back

**Solution**: 
- Disable any Enphase automation rules
- Let watchdog manage profile changes exclusively
- Check Enphase app for conflicting settings

## Testing

### Local Testing

```bash
# Set environment variables
export ENPHASE_EMAIL="your-email"
export ENPHASE_PASSWORD="your-password"
export ENPHASE_SYSTEM_ID="123456"
export ENPHASE_SERIAL_NUMBER="122xxxxx"
export ENPHASE_PART_NUMBER="800-00656-r03"
export ENPHASE_ZERO_EXPORT_PROFILE_ID="abc123"
export ENPHASE_ZERO_EXPORT_PROFILE_NAME="AS/NZS 4777.2: 2020 Australia A Region 0 kW Export"
export ENPHASE_NORMAL_EXPORT_PROFILE_ID="def456"
export ENPHASE_NORMAL_EXPORT_PROFILE_NAME="AS/NZS 4777.2: 2020 Australia A Region Tesla 10 kW Export Limit"
export ENABLE_ENPHASE_CONTROL=true
export DRY_RUN=true  # Test without actual changes

# Run
npm run dev
```

**Expected Output**:
```
[Watchdog] Enphase grid profile decision: {
  exportPrice: -5,
  gridProfile: 'zero-export',
  reason: 'Negative export price - blocking solar export'
}
[DRY RUN] Would set Enphase grid profile to: zero-export
```

### Production Testing

1. Deploy with `ENABLE_ENPHASE_CONTROL=false` initially
2. Monitor logs to verify authentication works
3. Enable `ENABLE_ENPHASE_CONTROL=true`
4. Monitor for 24 hours to ensure profile changes work
5. Verify no unexpected curtailment during positive pricing

## Integration with Smart Shift

The Enphase zero-export control works **alongside** Amber Smart Shift battery control:

- **Smart Shift**: Controls battery charge/discharge behavior
- **Enphase**: Controls solar export to grid
- **Both active**: Optimal energy management

Example combined behavior:
```
Export Price: -5¢/kWh
Import Price: 25¢/kWh
Battery: 60%

Enphase Decision: Zero-Export (block solar export)
Smart Shift Decision: Self-Consume (use battery for home)

Result:
- Solar charges battery
- Battery powers home
- No grid import
- No grid export
- Maximum savings
```

## Future Enhancements

Potential improvements:

1. **Dynamic Export Limits**: Set profile to partial export (e.g., 5kW) instead of binary zero/full
2. **Forecast Integration**: Pre-switch profile based on upcoming price forecast
3. **Battery State Aware**: Consider battery SoC in profile decision
4. **Load Aware**: Consider home load when deciding zero-export
5. **Multi-Profile Support**: Support more than 2 profiles for finer control

## References

- [Enphase Enlighten](https://enlighten.enphaseenergy.com/)
- [AS/NZS 4777.2:2020 Standard](https://www.standards.org.au/)
- [Amber Electric Pricing](https://www.amber.com.au/how-it-works)
