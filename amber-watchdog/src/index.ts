import { Handler, ScheduledEvent } from 'aws-lambda';
import * as dotenv from 'dotenv';
import { loadConfig } from './config/index.js';
import { createWatchdogService } from './services/watchdog.service.js';

dotenv.config();

export const handler: Handler = async (event: ScheduledEvent) => {
  console.log('[Lambda] Amber Watchdog triggered at:', event.time);

  try {
    const config = await loadConfig();
    const watchdog = createWatchdogService(config);
    const decision = await watchdog.execute();

    console.log('[Lambda] Execution complete:', decision);

    return {
      statusCode: 200,
      body: JSON.stringify({
        success: true,
        decision,
      }),
    };
  } catch (error) {
    console.error('[Lambda] Error:', error);

    return {
      statusCode: 500,
      body: JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }),
    };
  }
};
