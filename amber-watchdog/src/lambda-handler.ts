import { Handler, ScheduledEvent } from 'aws-lambda';
import { main } from './index.js';

export const handler: Handler = async (event: ScheduledEvent) => {
  console.log('[Lambda] Amber Watchdog (dev) triggered at:', event.time);

  try {
    console.log('🐕 Starting Amber Watchdog\n');

    await main();

    // console.log('[Lambda] Execution complete');

    return {
      statusCode: 200,
      body: JSON.stringify({
        success: true,
        // badState: !!badState,
        // enphaseGridProfile,
      }),
    };
  } catch (error) {
    console.error('\n❌ Error:', error);

    return {
      statusCode: 500,
      body: JSON.stringify({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      }),
    };
  }
};


// s     [AmberService] Adding battery override: {
//   │ |  +18.27s       siteId: '01JEZ84XRCV49W0ZWZTG6KAXS7',
//   │ |  +18.27s       configId: '01JGZ477D7DP61YCGZRY0V15N6',
//   │ |  +18.27s       overrideValue: 'self-consume',
//   │ |  +18.27s       durationMinutes: 10,
//   │ |  +18.27s       validFrom: '2026-01-05T02:47:43.993Z',
//   │ |  +18.27s       validTo: '2026-01-05T02:57:43.993Z'
//   │ |  +18.27s     }