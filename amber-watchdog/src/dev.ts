import * as dotenv from 'dotenv';
import { loadConfig } from './config/index.js';
import { createEnphaseService } from './services/enphase.service.js';
import { createAmberService } from './services/amber.service.js';
import { createDecisionEngine } from './services/decision.service.js';
import { saveMetrics } from './services/db.service.js';
import { createWeatherService } from './services/weather.service.js';

dotenv.config();

async function main() {
  console.log('🐕 Starting Amber Watchdog (Local Development Mode)\n');

  try {
    const config = await loadConfig();
    console.log('Configuration loaded:', JSON.stringify(config, null, 2));

    const amberService = createAmberService(config);
    const weatherService = createWeatherService(config);
    const smartShiftStatus = await amberService.getSmartShiftStatus();
    const weather = await weatherService.getForecast();

    const enphaseService = createEnphaseService(config);
    const enphaseGridProfile = await enphaseService.autoAdjustGridProfile();

    const decisionEngine = createDecisionEngine(config);
    const badState = await decisionEngine.analyzeBadStates();
    console.log('Bad states:', JSON.stringify(badState, null, 2));
    if (badState) {
      amberService.addBatteryOverride(badState.recommendedAction, 10);
    }

    // save to database

    console.log('Saving metrics to database');
    await saveMetrics({
      smartShiftStatus: smartShiftStatus,
      weatherData: weather || {},
      badState: !!badState,
      enphaseGridProfile,
      badStateReason: badState?.description || '',
      recommendedAction: badState?.recommendedAction || '',
    });
    process.exit(0);
  } catch (error) {
    console.error('\n❌ Error:', error);
    process.exit(1);
  }
}

main();
