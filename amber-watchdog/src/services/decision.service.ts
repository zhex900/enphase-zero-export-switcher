import { Config } from '../config/index.js';
import { BadState } from '../types/index.js';
import { COMMANDS, createAmberService } from './amber.service.js';
import { createWeatherService } from './weather.service.js';
import { tesla } from './tesla/index.js';
import { createReadingService } from './db.service.js';

const MINIMUM_BATTERY_CHARGE_PERCENTAGE = 5;
export function createDecisionEngine(config: Config) {
  const readingService = createReadingService(config);

  async function analyzeBadStates() {
    const amberService = createAmberService(config);
    const smartShiftStatus = await amberService.getSmartShiftStatus();
    const {
      live: {
        sitePowerW,
        powerState,
        powerStateAction,
        stateOfChargePercentage,
        currentGeneralUsagePrice, // import price
        currentFeedInPrice, // export price
        solarPowerW,
        fixedLoadPowerW,
        batteryPowerW,
        powerStateActionTitle,
      },
    } = smartShiftStatus;
    const teslaStatus = await tesla(config);
    console.log('[Tesla] Status:', JSON.stringify(teslaStatus, null, 2));
    const weatherService = createWeatherService(config);
    const weather = await weatherService.getForecast();
    console.log('[Enphase] Weather forecast:', weather);
    const badStates: BadState[] = [];

    // Save reading to database (if siteId is configured)
    if (config.siteId) {
      await readingService.saveReading(config.siteId, smartShiftStatus.live, teslaStatus, weather);
    }

    console.log('[Decision] current state:', {
      sitePowerW,
      solarPowerW,
      batteryPowerW,
      fixedLoadPowerW,
      powerStateActionTitle,
      powerState,
      powerStateAction,
      percentage_charged: `${Math.round(teslaStatus?.percentage_charged)}%`,
    });
    // save to database
    if (config.siteId) {
      await readingService.saveReading(config.siteId, smartShiftStatus.live, teslaStatus, weather);
    }

    const SAFE_STATES = [
      'OFF_GRID_FROM_BATTERY', //
      'SAVING_SOLAR', //
      'OFF_GRID_FROM_SOLAR', //
      'POWERING_GRID_FROM_SOLAR', // exporting solar to grid
      'POWERING_GRID_FROM_BATTERY', // selling to grid
    ];

    const sunlightIsGood = weather && weather?.remainingSunlightHours > 4 && weather?.currentCloudCover < 40;

    // soloar not generating
    // this is possible when enphase is on zero export.
    if (teslaStatus?.solar_power === 0 && sunlightIsGood) {
      if (teslaStatus?.percentage_charged < 100 && currentGeneralUsagePrice < config.watchdog.minChargePriceCents) {
        console.log('[Decision] Solar not generating power, but there is light and no cloud coverage');
        return {
          type: 'SOLAR_NOT_GENERATING',
          description: `Solar not generating power, battery is not full ${teslaStatus?.percentage_charged}% charged, but there is light and no cloud coverage`,
          severity: 'critical',
          recommendedAction: COMMANDS.charge, // maybe self-consume
          threshold: config.watchdog.minChargePriceCents,
        };
      } else if (teslaStatus?.percentage_charged === 100) {
        console.log('[Decision] Solar not generating power, battery is full, but using grid power');
        return {
          type: 'SOLAR_NOT_GENERATING',
          description: `Solar not generating power, battery is full, but using grid power`,
          severity: 'critical',
          recommendedAction: COMMANDS.preserveCharge,
        };
      } else {
        // it is using the grid
        if (teslaStatus?.grid_power > 0) {
          console.log('[Decision] Solar not generating power, battery is full, but using grid power');
          return {
            type: 'SOLAR_NOT_GENERATING',
            description: `Solar not generating power, battery is full, but using grid power`,
            severity: 'critical',
            recommendedAction: COMMANDS.selfConsume,
          };
        }
      }
    }

    if (SAFE_STATES.includes(powerState) && teslaStatus?.grid_power <= 0) {
      // it is not charging from grid.
      console.log('[Decision] Current state is safe', { powerState });

      if ('POWERING_GRID_FROM_SOLAR' === powerState) {
        // if the price is better in the future, solar should charge the battery.
      }
      return null;
    }

    // in the morning, usage is low, there is some solar power, export to grid.
    // solar can charge later in the day.
    // action: preserveCharge

    // CHARGING_FROM_GRID
    // charging from grid
    // sitePowerW > 0
    // solarPowerW + sitePowerW = fixedLoadPowerW - batteryPowerW
    if (teslaStatus?.grid_power > 0 && currentGeneralUsagePrice > 0) {
      console.log('[Decision] Charging from grid', { teslaStatus });

      // using grid power when there is power in the battery
      if (teslaStatus?.grid_power > 0 && stateOfChargePercentage >= MINIMUM_BATTERY_CHARGE_PERCENTAGE) {
        return {
          type: 'GRID_USAGE_WITH_BATTERY',
          description: `Using grid power while battery at ${stateOfChargePercentage}% charge`,
          severity: 'critical',
          recommendedAction: COMMANDS.selfConsume,
          batteryChargePercentage: stateOfChargePercentage,
        };
      }
      if (sunlightIsGood) {
        return {
          type: 'GRID_USAGE_WITH_SOLAR',
          description: `Using grid power with solar`,
          severity: 'critical',
          recommendedAction: COMMANDS.selfConsume,
        };
      }

      console.log('[Decision] Using grid power, no battery power, doing nothing');
      return null;
    }

    //not discharging to grid when the price is high.
    // if (
    //   teslaStatus?.grid_power >= 0 &&
    //   teslaStatus?.percentage_charged > 20 &&
    //   currentFeedInPrice >= config.watchdog.maxSellPriceCents
    // ) {
    //   console.log('[Decision] Not discharging to grid when the price is high');
    //   return {
    //     type: 'NOT_DISCHARGING_TO_GRID_WHEN_PRICE_IS_HIGH',
    //     description: `Not discharging to grid when the price is high`,
    //     severity: 'critical',
    //     recommendedAction: COMMANDS.discharge,
    //   };
    // }

    return null;
  }

  return {
    analyzeBadStates,
  };
}

export type DecisionEngine = ReturnType<typeof createDecisionEngine>;
