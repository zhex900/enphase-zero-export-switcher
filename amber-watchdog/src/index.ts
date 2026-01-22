import { loadConfig } from './config/index.js';
import { createEnphaseService } from './services/enphase.service.js';
import { createAmberService } from './services/amber.service.js';
import { createDecisionEngine } from './services/decision.service.js';
import { saveMetrics } from './services/db.service.js';
import { createWeatherService } from './services/weather.service.js';

export async function main() {
  try {
    const config = await loadConfig();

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
      await amberService.addBatteryOverride(badState.recommendedAction, 10);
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
    console.log('✅ Execution completed successfully');
  } catch (error) {
    console.error('\n❌ Error:', error);
    // Re-throw error so Lambda handler can catch it and return proper error response
    throw error;
  }
}

// main();
