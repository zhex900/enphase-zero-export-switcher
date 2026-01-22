import { Config } from '../config/index.js';
import { createAuthService } from './auth.service.js';
import { createAmberService } from './amber.service.js';
import { createDecisionEngine } from './decision.service.js';
import { createNotificationService } from './notification.service.js';
import { createWeatherService } from './weather.service.js';
// import { createEnphaseService, ZERO_EXPORT, NORMAL_EXPORT } from './enphase.js';
import { WatchdogDecision } from '../types/index.js';
import { createEnphaseService } from './enphase.service.js';

export function createWatchdogService(config: Config) {
  const amberService = createAmberService(config);
  const decisionEngine = createDecisionEngine(config);
  // const notificationService = createNotificationService(config);
  const weatherService = createWeatherService(config);
  const enphaseService = createEnphaseService(config);

  async function applyOverride(action: string): Promise<void> {
    if (config.features.dryRun) {
      console.log(`[DRY RUN] Would apply override: ${action}`);
      return;
    }

    await amberService.addBatteryOverride(action as any, config.watchdog.overrideDurationMinutes);
  }

  async function cancelOverride(overrideId: string): Promise<void> {
    if (config.features.dryRun) {
      console.log(`[DRY RUN] Would cancel override: ${overrideId}`);
      return;
    }

    await amberService.cancelBatteryOverride();
  }

  async function execute() {
    console.log('[Watchdog] Starting execution...');

    // await enphaseService.autoAdjustGridProfile();

    // const status = await amberService.getSmartShiftStatus();
    // const weather = await weatherService.getForecast();
    // // console.log(JSON.stringify(status, null, 2));
    // console.log('[Watchdog] Current status:', {
    //   powerState: status.live.powerState,
    //   powerStateAction: status.live.powerStateAction,
    //   batteryCharge: status.live.stateOfChargePercentage,
    //   solarPower: status.live.solarPowerW,
    //   importPrice: status.live.currentGeneralUsagePrice,
    //   exportPrice: status.live.currentFeedInPrice,
    //   weather,
    // });

    // const badStates = decisionEngine.analyzeBadStates(status);
    // // const currentOverride = status.batteryOverridesInfo.effectiveOverride;

    // console.log('[Watchdog] Bad states detected:', JSON.stringify(badStates, null, 2));
    // badStates.forEach((bs) => console.log(`  - ${bs.type}: ${bs.description}`));

    // const recommendedAction = decisionEngine.determineAction(status, badStates);
    // console.log('[Watchdog] Recommended action:', JSON.stringify(recommendedAction, null, 2));

    // if (!recommendedAction) {
    //   if (currentOverride && currentOverride.state === 'active') {
    //     console.log('[Watchdog] No action needed, cancelling existing override');
    //     await cancelOverride(currentOverride.overrideId);

    //     const decision: WatchdogDecision = {
    //       timestamp: new Date().toISOString(),
    //       status: 'ok',
    //       badStates: [],
    //       currentOverride,
    //       actionTaken: 'override_cancelled',
    //       reason: 'All systems normal, removing intervention',
    //     };

    //     await notificationService.sendAlert(decision, status);
    //     return decision;
    //   }

    //   console.log('[Watchdog] No action needed - all systems normal');
    //   return {
    //     timestamp: new Date().toISOString(),
    //     status: 'ok',
    //     badStates: [],
    //     currentOverride,
    //     actionTaken: 'none',
    //     reason: 'All systems operating normally',
    //   };
    // }

    // if (currentOverride && currentOverride.state === 'active' && currentOverride.value === recommendedAction) {
    //   const validTo = new Date(currentOverride.validTo);
    //   const minutesRemaining = (validTo.getTime() - Date.now()) / 1000 / 60;

    //   if (minutesRemaining > 5) {
    //     console.log(`[Watchdog] Existing override still valid (${Math.round(minutesRemaining)} min remaining)`);
    //     return {
    //       timestamp: new Date().toISOString(),
    //       status: 'intervention_required',
    //       badStates,
    //       currentOverride,
    //       actionTaken: 'none',
    //       reason: `Existing ${recommendedAction} override still active`,
    //     };
    //   }

    //   console.log('[Watchdog] Renewing override (expiring soon)');
    //   await applyOverride(recommendedAction);

    //   const decision: WatchdogDecision = {
    //     timestamp: new Date().toISOString(),
    //     status: badStates.length > 0 ? 'intervention_required' : 'ok',
    //     badStates,
    //     currentOverride,
    //     actionTaken: 'override_renewed',
    //     newOverride: {
    //       value: recommendedAction,
    //       durationMinutes: config.watchdog.overrideDurationMinutes,
    //     },
    //     reason:
    //       badStates.length > 0
    //         ? `Renewed ${recommendedAction} override to address: ${badStates.map((bs) => bs.type).join(', ')}`
    //         : `Renewed ${recommendedAction} override for optimal pricing`,
    //   };

    //   await notificationService.sendAlert(decision, status);
    //   return decision;
    // }

    // console.log(`[Watchdog] Applying new override: ${recommendedAction}`);
    // if (currentOverride && currentOverride.state === 'active') {
    //   await cancelOverride(currentOverride.overrideId);
    // }

    // await applyOverride(recommendedAction);

    // const decision: WatchdogDecision = {
    //   timestamp: new Date().toISOString(),
    //   status: badStates.length > 0 ? 'intervention_required' : 'ok',
    //   badStates,
    //   currentOverride,
    //   actionTaken: 'override_applied',
    //   newOverride: {
    //     value: recommendedAction,
    //     durationMinutes: config.watchdog.overrideDurationMinutes,
    //   },
    //   reason:
    //     badStates.length > 0
    //       ? `Applied ${recommendedAction} override to fix: ${badStates.map((bs) => bs.type).join(', ')}`
    //       : `Applied ${recommendedAction} override for optimal pricing (${status.live.currentGeneralUsagePrice}¢/kWh)`,
    // };

    // await notificationService.sendAlert(decision, status);
    // return decision;
  }

  return {
    execute,
  };
}

export type WatchdogService = ReturnType<typeof createWatchdogService>;
