import { describe, it, expect, beforeEach } from 'vitest';
import { createDecisionEngine } from '../src/services/decision.service.js';
import { Config } from '../src/config/index.js';
import { SmartShiftStatus } from '../src/types/index.js';

describe('DecisionEngine', () => {
  let config: Config;

  beforeEach(() => {
    config = {
      watchdog: {
        minChargePriceCents: 1,
        maxSellPriceCents: 50,
        maxBatterySellPercentage: 30,
        overrideDurationMinutes: 30,
        checkIntervalMinutes: 1,
      },
    } as Config;
  });

  describe('analyzeBadStates', () => {
    it('should detect grid charging at expensive rates', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentGeneralUsagePrice: 25,
          currentFeedInPrice: 10,
          stateOfChargePercentage: 50,
          solarPowerW: 0,
          batteryPowerW: 0,
          batteryEnergyWh: 5000,
          batteryMaxEnergyWh: 10000,
          liveMetrics: {
            gridToBattery: 5000,
            batteryToGrid: 0,
            solarToBattery: 0,
            solarToGrid: 0,
            gridToFixedLoad: 0,
            batteryToFixedLoad: 0,
            solarToFixedLoad: 0,
          },
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const badStates = engine.analyzeBadStates(status);

      expect(badStates).toHaveLength(1);
      expect(badStates[0].type).toBe('GRID_CHARGING_EXPENSIVE');
      expect(badStates[0].severity).toBe('critical');
    });

    it('should detect using grid when battery has power', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentGeneralUsagePrice: 25,
          currentFeedInPrice: 10,
          stateOfChargePercentage: 70,
          solarPowerW: 0,
          batteryPowerW: 0,
          batteryEnergyWh: 7000,
          batteryMaxEnergyWh: 10000,
          liveMetrics: {
            gridToBattery: 0,
            batteryToGrid: 0,
            solarToBattery: 0,
            solarToGrid: 0,
            gridToFixedLoad: 3000,
            batteryToFixedLoad: 0,
            solarToFixedLoad: 0,
          },
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const badStates = engine.analyzeBadStates(status);

      expect(badStates).toHaveLength(1);
      expect(badStates[0].type).toBe('GRID_USAGE_WITH_BATTERY');
    });

    it('should detect solar export during negative pricing', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentGeneralUsagePrice: 25,
          currentFeedInPrice: -5,
          stateOfChargePercentage: 50,
          solarPowerW: 3000,
          batteryPowerW: 0,
          batteryEnergyWh: 5000,
          batteryMaxEnergyWh: 10000,
          liveMetrics: {
            gridToBattery: 0,
            batteryToGrid: 0,
            solarToBattery: 0,
            solarToGrid: 2000,
            gridToFixedLoad: 0,
            batteryToFixedLoad: 0,
            solarToFixedLoad: 1000,
          },
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const badStates = engine.analyzeBadStates(status);

      expect(badStates.length).toBeGreaterThan(0);
      expect(badStates.some((bs) => bs.type === 'SOLAR_EXPORT_NEGATIVE_CHARGE')).toBe(true);
    });

    it('should detect not charging from solar when available', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentGeneralUsagePrice: 25,
          currentFeedInPrice: 10,
          stateOfChargePercentage: 50,
          solarPowerW: 5000,
          batteryPowerW: 0,
          batteryEnergyWh: 5000,
          batteryMaxEnergyWh: 10000,
          liveMetrics: {
            gridToBattery: 0,
            batteryToGrid: 0,
            solarToBattery: 0,
            solarToGrid: 3000,
            gridToFixedLoad: 0,
            batteryToFixedLoad: 0,
            solarToFixedLoad: 2000,
          },
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const badStates = engine.analyzeBadStates(status);

      expect(badStates.length).toBeGreaterThan(0);
      expect(badStates.some((bs) => bs.type === 'NOT_CHARGING_FROM_SOLAR')).toBe(true);
    });

    it('should return no bad states when everything is normal', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentGeneralUsagePrice: 25,
          currentFeedInPrice: 10,
          stateOfChargePercentage: 80,
          solarPowerW: 3000,
          batteryPowerW: 0,
          batteryEnergyWh: 8000,
          batteryMaxEnergyWh: 10000,
          liveMetrics: {
            gridToBattery: 0,
            batteryToGrid: 0,
            solarToBattery: 2000,
            solarToGrid: 0,
            gridToFixedLoad: 0,
            batteryToFixedLoad: 0,
            solarToFixedLoad: 1000,
          },
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const badStates = engine.analyzeBadStates(status);

      expect(badStates).toHaveLength(0);
    });
  });

  describe('shouldSell', () => {
    it('should recommend selling when price is high and battery is charged', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentFeedInPrice: 60,
          stateOfChargePercentage: 85,
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const shouldSell = engine.shouldSell(status);

      expect(shouldSell).toBe(true);
    });

    it('should not recommend selling when price is low', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentFeedInPrice: 20,
          stateOfChargePercentage: 85,
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const shouldSell = engine.shouldSell(status);

      expect(shouldSell).toBe(false);
    });

    it('should not recommend selling when battery is low', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentFeedInPrice: 60,
          stateOfChargePercentage: 50,
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const shouldSell = engine.shouldSell(status);

      expect(shouldSell).toBe(false);
    });
  });

  describe('determineAction', () => {
    it('should recommend self-consume when critical bad states exist', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentFeedInPrice: 10,
          stateOfChargePercentage: 50,
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const badStates = [
        {
          type: 'GRID_CHARGING_EXPENSIVE' as const,
          description: 'Test',
          severity: 'critical' as const,
          recommendedAction: 'self-consume' as const,
        },
      ];

      const action = engine.determineAction(status, badStates);

      expect(action).toBe('self-consume');
    });

    it('should recommend discharge when selling conditions are met and no bad states', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentFeedInPrice: 60,
          stateOfChargePercentage: 85,
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const action = engine.determineAction(status, []);

      expect(action).toBe('discharge');
    });

    it('should return null when no action needed', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentGeneralUsagePrice: 10,
          currentFeedInPrice: 10,
          stateOfChargePercentage: 50,
          solarPowerW: 0,
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const action = engine.determineAction(status, []);

      expect(action).toBeNull();
    });
  });

  describe('shouldChargeFromGrid', () => {
    it('should recommend charging during daytime with cheap prices and no solar', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentGeneralUsagePrice: 0.5,
          currentFeedInPrice: 5,
          stateOfChargePercentage: 50,
          solarPowerW: 0,
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const shouldCharge = engine.shouldChargeFromGrid(status);
      const currentHour = new Date().getHours();
      const isDaytime = currentHour >= 6 && currentHour < 18;

      if (isDaytime) {
        expect(shouldCharge).toBe(true);
      } else {
        expect(shouldCharge).toBe(false);
      }
    });

    it('should not charge when price is too high', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentGeneralUsagePrice: 10,
          currentFeedInPrice: 5,
          stateOfChargePercentage: 50,
          solarPowerW: 0,
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const shouldCharge = engine.shouldChargeFromGrid(status);

      expect(shouldCharge).toBe(false);
    });

    it('should not charge when battery is full', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentGeneralUsagePrice: 0.5,
          currentFeedInPrice: 5,
          stateOfChargePercentage: 98,
          solarPowerW: 0,
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const shouldCharge = engine.shouldChargeFromGrid(status);

      expect(shouldCharge).toBe(false);
    });

    it('should not charge when solar is generating', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentGeneralUsagePrice: 0.5,
          currentFeedInPrice: 5,
          stateOfChargePercentage: 50,
          solarPowerW: 2000,
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const shouldCharge = engine.shouldChargeFromGrid(status);

      expect(shouldCharge).toBe(false);
    });

    it('should recommend charge action when conditions are met', () => {
      const engine = createDecisionEngine(config);
      const status: SmartShiftStatus = {
        siteId: 'test-site',
        configId: 'test-config',
        live: {
          currentGeneralUsagePrice: 0.5,
          currentFeedInPrice: 5,
          stateOfChargePercentage: 50,
          solarPowerW: 0,
        } as any,
        batteryOverridesInfo: { effectiveOverride: null },
      };

      const action = engine.determineAction(status, []);

      if (new Date().getHours() >= 6 && new Date().getHours() < 18) {
        expect(action).toBe('charge');
      } else {
        expect(action).toBeNull();
      }
    });
  });
});
