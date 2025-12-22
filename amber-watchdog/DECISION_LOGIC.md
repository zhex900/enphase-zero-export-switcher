# Decision Logic Documentation

This document explains the decision-making logic of the Amber Smart Shift Watchdog.

## Overview

The watchdog monitors battery and pricing conditions every minute and applies overrides to optimize energy costs based on real-time pricing and solar generation.

## Decision Flow

```
┌─────────────────────────────────────────────────────────────┐
│ 1. Get Smart Shift Status                                  │
│    - Battery SoC, power flows                              │
│    - Import/export prices                                  │
│    - Solar generation                                       │
│    - Current override state                                 │
└────────────────┬────────────────────────────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────────────────────────────┐
│ 2. Analyze Bad States                                       │
│    - Grid charging at expensive rates                       │
│    - Using grid when battery has power                      │
│    - Exporting solar at negative prices                     │
│    - Not charging from solar when available                 │
│    - Not discharging whent the price is good                │
└────────────────┬────────────────────────────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────────────────────────────┐
│ 3. Determine Action                                         │
│    Priority:                                                │
│    1. Fix critical bad states → self-consume               │
│    2. Sell at high prices → discharge                      │
│    3. Charge at low prices (daytime, no solar) → charge    │
│    4. Otherwise → no action                                 │
└────────────────┬────────────────────────────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────────────────────────────┐
│ 4. Apply Override (if needed)                              │
│    - Apply new override                                     │
│    - Renew expiring override                                │
│    - Cancel when no longer needed                           │
│    - Keep existing if still valid                           │
└─────────────────────────────────────────────────────────────┘
```

## Pricing Scenarios

| Scenario | Import Price | Export Price | Solar | Time | Action | Reason |
|----------|-------------|--------------|-------|------|--------|--------|
| **Expensive Grid** | > 1¢/kWh | Any | Any | Any | `self-consume` | Prevent expensive charging |
| **Cheap Grid** | ≤ 1¢/kWh | Any | None | Daytime (6am-6pm) | `charge` | Charge battery for later use |
| **High Export** | Any | > 50¢/kWh | Any | Any | `discharge` | Sell battery (up to 30%) |
| **Negative Export** | Any | < 0¢/kWh | Yes | Any | `self-consume` | Prevent paying to export |
| **Normal** | 1-50¢/kWh | 0-50¢/kWh | Any | Any | `null` | Let Smart Shift decide |

## Override Actions

### `self-consume`
- **Purpose**: Use solar and battery for home, avoid grid interaction
- **When Applied**:
  - Grid charging at > 1¢/kWh
  - Using grid when battery has power (> 5%)
  - Exporting solar at negative prices
  - Not charging from available solar

### `charge`
- **Purpose**: Charge battery from grid
- **When Applied**:
  - Import price ≤ 1¢/kWh
  - Battery < 95% charged
  - Daytime (6am-6pm)
  - No solar generation (< 100W)
- **Rationale**: Take advantage of very cheap grid power during the day when solar typically generates but currently isn't (cloudy day)

### `discharge`
- **Purpose**: Sell battery power to grid
- **When Applied**:
  - Export price > 50¢/kWh
  - Battery > 70% charged (30% buffer retained)
- **Rationale**: Maximize revenue during price spikes while keeping reserve

## Bad State Detection

### 1. GRID_CHARGING_EXPENSIVE
**Severity**: Critical

**Condition**:
```typescript
gridToBattery > 0 && importPrice > 1¢/kWh
```

**Example**:
- Battery charging from grid at 25¢/kWh
- This wastes money charging at expensive rates

**Action**: Block with `self-consume`

### 2. GRID_USAGE_WITH_BATTERY
**Severity**: Critical

**Condition**:
```typescript
gridToFixedLoad > 0 && batterySOC > 5% && importPrice > 1¢/kWh
```

**Example**:
- Using grid power while battery at 70%
- Should use battery instead of expensive grid

**Action**: Fix with `self-consume`

### 3. SOLAR_EXPORT_NEGATIVE_CHARGE
**Severity**: High

**Condition**:
```typescript
solarToGrid > 0 && exportPrice < 0¢/kWh
```

**Example**:
- Exporting 2kW solar at -5¢/kWh
- Literally paying to export solar

**Action**: Stop export with `self-consume`

### 4. NOT_CHARGING_FROM_SOLAR
**Severity**: Medium

**Condition**:
```typescript
solarPowerW > 100 && solarToBattery == 0 && batterySOC < 95%
```

**Example**:
- Solar generating 5kW
- Battery at 50% but not charging
- Wasting free solar energy

**Action**: Fix with `self-consume`

## Charging Strategy

### Daytime Cheap Grid Charging

**Conditions** (all must be true):
1. Import price ≤ 1¢/kWh
2. Battery < 95% charged
3. Current time: 6:00 AM - 6:00 PM
4. Solar generation < 100W

**Logic**:
```typescript
function shouldChargeFromGrid(status) {
  const isChargingPrice = importPrice <= 1¢/kWh;
  const batteryNotFull = batterySOC < 95%;
  const isDaytime = hour >= 6 && hour < 18;
  const noSolarGeneration = solarPowerW < 100;
  
  return isChargingPrice && batteryNotFull && isDaytime && noSolarGeneration;
}
```

**Why Daytime Only?**
- During the day, solar *should* be generating
- If it's not (cloudy/rainy), and prices are very cheap (≤1¢/kWh)
- Charge the battery to have power for expensive evening hours
- Don't charge at night even if cheap - let Smart Shift handle it

**Example Scenario**:
```
Time: 11:00 AM
Import Price: 0.8¢/kWh (very cheap!)
Export Price: 5¢/kWh
Battery: 45%
Solar: 0W (cloudy day)

Decision: CHARGE
Reason: Daytime cheap power, no solar, battery not full
Action: Apply 'charge' override for 30 minutes
```

## Selling Strategy

### High Export Price Discharge

**Conditions** (all must be true):
1. Export price > 50¢/kWh
2. Battery > 70% charged

**Battery Limit**:
- Only sell down to 70% (retain 70% as buffer)
- Configured as `maxBatterySellPercentage: 30` (max 30% to sell)

**Logic**:
```typescript
function shouldSell(status) {
  return (
    exportPrice > 50¢/kWh &&
    batterySOC > (100 - 30)  // 70%
  );
}
```

**Example Scenario**:
```
Time: 6:00 PM
Import Price: 30¢/kWh
Export Price: 80¢/kWh (spike event!)
Battery: 85%
Solar: 0W (evening)

Decision: DISCHARGE
Reason: High export price, battery well charged
Action: Apply 'discharge' override for 30 minutes
Result: Sell battery down to ~70%, earn ~80¢/kWh
```

## Override Management

### Override Duration
- Default: 30 minutes
- Configurable via `OVERRIDE_DURATION_MINUTES`

### Renewal Logic
If existing override matches recommended action:
- **> 5 minutes remaining**: Keep existing (no action)
- **≤ 5 minutes remaining**: Renew for another 30 minutes

### Cancellation Logic
If no action needed but override active:
- Cancel override
- Let Smart Shift resume normal operation

### Example Timeline
```
00:00 - Price drops to 0.5¢/kWh, battery at 60%, cloudy day
00:00 - Apply 'charge' override (30 min)
00:25 - Check: still 0.5¢/kWh, still cloudy, 5 min left → Renew
00:55 - Check: still 0.5¢/kWh, still cloudy, 5 min left → Renew
01:25 - Price rises to 15¢/kWh → Cancel override
01:26 - Smart Shift resumes normal operation
```

## Configuration Parameters

### Pricing Thresholds

**`minChargePriceCents`** (default: 1)
- Minimum price threshold for grid charging
- Only allow grid charging if price ≤ this value
- Example: 1¢/kWh = very cheap, okay to charge

**`maxSellPriceCents`** (default: 50)
- Minimum price threshold for selling battery
- Only discharge to grid if price > this value
- Example: 50¢/kWh = high price, worth selling

**`maxBatterySellPercentage`** (default: 30)
- Maximum % of battery to sell during high prices
- Ensures reserve capacity for home use
- Example: 30% = sell down to 70% minimum

### Timing Parameters

**`overrideDurationMinutes`** (default: 30)
- How long each override lasts
- Shorter = more responsive to price changes
- Longer = fewer API calls, more stable

**`checkIntervalMinutes`** (default: 1)
- How often to check and decide
- Set by EventBridge schedule
- 1 minute = real-time response

### Solar/Battery Thresholds

**Solar Generation Threshold**: 100W
- Below this = "no solar"
- Above this = "has solar"

**Battery Low Threshold**: 5%
- Below this = "battery empty"
- Don't try to use battery for home

**Battery Full Threshold**: 95%
- Above this = "battery full"
- Don't try to charge more

**Daytime Hours**: 6:00 AM - 6:00 PM
- Used for charging decision
- When solar should be generating

## Decision Priority

When multiple actions are possible:

1. **Critical Bad States** → `self-consume`
   - Always fix money-losing situations first
   
2. **High Export Price** → `discharge`
   - If no bad states, sell at premium prices
   
3. **Cheap Grid Price (Daytime)** → `charge`
   - If no bad states, no selling opportunity, charge cheaply
   
4. **Normal Operation** → `null`
   - Let Smart Shift AI decide

## Examples

### Example 1: Cloudy Day, Cheap Power
```
Time: 10:30 AM
Weather: Overcast, no solar
Import: 0.7¢/kWh (off-peak wholesale)
Export: 8¢/kWh
Battery: 55%

Analysis:
✓ Import price ≤ 1¢/kWh
✓ Battery < 95%
✓ Daytime (6am-6pm)
✓ No solar (< 100W)

Decision: CHARGE
Reason: "Applied charge override for optimal pricing (0.7¢/kWh)"
Duration: 30 minutes
```

### Example 2: Evening Peak, High Prices
```
Time: 6:30 PM
Weather: Clear, solar finished
Import: 45¢/kWh (peak demand)
Export: 75¢/kWh (grid stressed)
Battery: 90%

Analysis:
✓ Export price > 50¢/kWh
✓ Battery > 70%
✗ No bad states

Decision: DISCHARGE
Reason: "Applied discharge override for optimal pricing (75¢/kWh)"
Duration: 30 minutes
Revenue: ~15¢ profit per kWh vs import
```

### Example 3: Negative Pricing Event
```
Time: 12:00 PM
Weather: Sunny, high solar
Import: 15¢/kWh
Export: -8¢/kWh (grid oversupply)
Battery: 65%
Solar: Exporting 3kW

Analysis:
✗ Exporting solar at negative price
Severity: High

Bad State: SOLAR_EXPORT_NEGATIVE_CHARGE
Decision: SELF-CONSUME
Reason: "Applied self-consume override to fix: SOLAR_EXPORT_NEGATIVE_CHARGE"
Action: Stop export, charge battery or use at home
```

### Example 4: Normal Operation
```
Time: 2:00 PM
Weather: Sunny
Import: 25¢/kWh
Export: 12¢/kWh
Battery: 75%
Solar: 4kW charging battery

Analysis:
✗ No bad states
✗ Export not high enough (< 50¢)
✗ Import not cheap enough (> 1¢)
✗ Solar is generating

Decision: null
Reason: "All systems operating normally"
Action: None - let Smart Shift AI manage
```

## Testing

### Unit Tests

The decision engine has comprehensive test coverage:

```bash
npm test
```

**Test Categories**:
1. Bad state detection (4 types)
2. Selling logic (3 tests)
3. Charging logic (5 tests)
4. Action determination (4 tests)

**Total**: 16 tests, all passing

### Manual Testing

**Test Charging Logic**:
```bash
# Set environment for testing
export DRY_RUN=true
export MIN_CHARGE_PRICE_CENTS=1

# Run during daytime with low price
npm run dev
```

**Expected Output**:
```
[Watchdog] Current status: {
  batterySOC: 50,
  importPrice: 0.5,
  solarPower: 0
}
[Watchdog] Bad states detected: 0
[Watchdog] Applying new override: charge
✅ Execution Complete
Action Taken: override_applied
Reason: Applied charge override for optimal pricing (0.5¢/kWh)
```

## Monitoring

### CloudWatch Logs

Look for these patterns:

**Charging Decision**:
```
[Watchdog] Applying new override: charge
Applied charge override for optimal pricing (0.8¢/kWh)
```

**Selling Decision**:
```
[Watchdog] Applying new override: discharge
Applied discharge override for optimal pricing (65¢/kWh)
```

**Bad State Detected**:
```
[Watchdog] Bad states detected: 1
  - GRID_CHARGING_EXPENSIVE: Charging from grid at 25¢/kWh
[Watchdog] Applying new override: self-consume
```

### Metrics to Track

1. **Override Frequency**: How often each action is applied
2. **Cost Savings**: Compare actual costs vs no intervention
3. **Battery Cycles**: Track charge/discharge patterns
4. **Response Time**: Time from price change to override

## Future Enhancements

Potential improvements to consider:

1. **Weather Forecast Integration**: 
   - Use forecast to predict solar generation
   - Make smarter charging decisions

2. **Machine Learning**:
   - Learn optimal thresholds from historical data
   - Predict price patterns

3. **Multi-Day Planning**:
   - Consider next day's forecast
   - Pre-charge for expected high-price events

4. **Dynamic Thresholds**:
   - Adjust thresholds based on season
   - Learn from battery degradation

5. **Cost Tracking**:
   - Calculate actual savings
   - Report monthly summaries

## References

- [Amber Electric API Documentation](https://app.amber.com.au/developers)
- [Smart Shift Overview](https://www.amber.com.au/smart-shift)
- [AWS EventBridge Schedules](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-scheduled-rule.html)
