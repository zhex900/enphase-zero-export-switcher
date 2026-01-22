import axios, { AxiosError, AxiosRequestConfig } from 'axios';
import { Config } from '../config/index.js';
import { AuthService, createAuthService } from './auth.service.js';
import { SmartShiftStatus, OverrideValue, SmartShiftOverride, PriceInfo } from '../types/index.js';
import { adjustBackupReserve } from './tesla/index.js';

export const COMMANDS = {
  selfConsume: 'self-consume',
  charge: 'charge',
  discharge: 'discharge',
  preserveCharge: 'preserve-charge',
} as {
  [key: string]: OverrideValue;
};

export function createAmberService(config: Config) {
  let authService: AuthService = createAuthService(config);
  const graphqlClient = axios.create({
    baseURL: 'https://backend.amber.com.au/graphql',
    timeout: 9000,
    headers: { 'content-type': 'application/json' },
  });

  graphqlClient.interceptors.request.use(async (req) => {
    const tokens = await authService.getTokens();
    req.headers = req.headers ?? {};
    (req.headers as Record<string, string>).Authorization = `Bearer ${tokens.idToken}`;
    return req;
  });

  graphqlClient.interceptors.response.use(
    (res) => res,
    async (error: AxiosError) => {
      const config = error.config as (AxiosRequestConfig & { retryCount?: number }) | undefined;
      const status = error.response?.status;
      if (!config || status !== 401) {
        throw error;
      }

      const previousAttempts = config.retryCount ?? 0;
      const nextAttempt = previousAttempts + 1;
      const maxAttempts = 3;

      if (nextAttempt > maxAttempts) {
        console.log('[AmberService] Unauthorized, authenticating...');
        await authService.authenticate();
        return graphqlClient.request(config);
      }
      console.log('[AmberService] Unauthorized, refreshing tokens...', nextAttempt);
      config.retryCount = nextAttempt;
      await authService.refreshTokens();
      return graphqlClient.request(config);
    }
  );

  async function gql<T>(query: string, variables?: Record<string, any>): Promise<T> {
    const res = await graphqlClient.post('', { query, variables });
    return (res.data as any).data as T;
  }
  async function getAvgFeedInPrice(): Promise<number> {
    const priceInfo = await getPriceInfo();
    const { forecastPeriods, currentPeriod } = priceInfo.fiveMinMeterWindows.find(
      (period) => period.usageType === 'FEED_IN'
    ) ?? { forecastPeriods: [], currentPeriod: { kwhPriceInCents: 0 } };

    return (
      Math.ceil(
        ((forecastPeriods.reduce((acc: number, curr: { kwhPriceInCents: number }) => acc + curr.kwhPriceInCents, 0) +
          currentPeriod.kwhPriceInCents) /
          (forecastPeriods.length + 1)) *
          -1 *
          100
      ) / 100
    );
  }

  async function getPriceInfo(): Promise<PriceInfo> {
    const query = `
query Home($period: String, $siteId: String, $showSolarPrice: Boolean, $numberOfPrevFiveMinPeriods: Float) {
  sitePricing(
    period: $period
    siteId: $siteId
    showSolarPrice: $showSolarPrice
    numberOfPrevFiveMinPeriods: $numberOfPrevFiveMinPeriods
  ) {
    generalRemark
    solarRemark
    spikeRemark
    remarkAgainstDmo
    generalRemarkAgainstDmo
    fiveMinMeterWindows {
      usageType
      forecastInformation {
        start
        end
        level
        title
        message
        __typename
      }
      currentPeriod {
        ...periodFields
        __typename
      }
      forecastPeriods {
        ...periodFields
        __typename
      }
      __typename
    }
    __typename
  }
}
fragment periodFields on MarketPeriod {
  start
  kwhPriceInCents
  kwhPriceRange {
    minInCents
    maxInCents
    __typename
  }
  mlKwhPriceInCents
  mlKwhPriceRange {
    minInCents
    maxInCents
    __typename
  }
  renewablePercentage
  indicator
  indicatorAgainstDmo
  demandWindow
  estimate
  __typename
}
    `;
    const data = await gql<{
      sitePricing: PriceInfo;
    }>(query, { numberOfPrevFiveMinPeriods: 78, showSolarPrice: true });
    return data.sitePricing;
  }
  async function getSmartShiftStatus(): Promise<SmartShiftStatus> {
    const query = `
      query SmartShiftLive($siteId: String) {
        smartshift {
          live(siteId: $siteId) {
            sitePowerW
            solarPowerW
            fixedLoadPowerW
            batteryPowerW
            batteryEnergyWh
            batteryMaxEnergyWh
            powerState
            powerStateAction
            stateOfChargePercentage
            currentGeneralUsagePrice
            currentFeedInPrice
            isSolarCurtailmentActive
            liveMetrics {
              ... on SmartShiftMetricsWithInterval {
                gridToBattery
                batteryToGrid
                solarToBattery
                solarToGrid
                gridToFixedLoad
                batteryToFixedLoad
                solarToFixedLoad
              }
            }
          }
          batteryOverridesInfo(siteId: $siteId) {
            effectiveOverride {
              overrideId
              value
              validFrom
              validTo
              state
              estimatedStartDate
              estimatedEndDate
            }
          }
        }
      }
    `;

    const data = await gql<{
      smartshift: {
        live: SmartShiftStatus['live'];
        batteryOverridesInfo: SmartShiftStatus['batteryOverridesInfo'];
      };
    }>(query, { siteId: config.amber.siteId });
    return {
      siteId: config.amber.siteId,
      configId: config.amber.configId,
      live: data.smartshift.live,
      batteryOverridesInfo: data.smartshift.batteryOverridesInfo,
    };
  }

  async function addBatteryOverride(
    overrideValue: OverrideValue,
    durationMinutes: number
  ): Promise<SmartShiftOverride> {
    const now = new Date();
    const validFrom = now
      .toLocaleString('sv-SE', {
        timeZone: 'Australia/Sydney',
      })
      .replace(' ', 'T');
    const validTo = new Date(now.getTime() + durationMinutes * 60 * 1000)
      .toLocaleString('sv-SE', { timeZone: 'Australia/Sydney' })
      .replace(' ', 'T');
    console.log('[AmberService] Adding battery override:', {
      siteId: config.amber.siteId,
      configId: config.amber.configId,
      overrideValue,
      durationMinutes,
      validFrom,
      validTo,
    });
    // if self-consume, set battery to 0%
    if (overrideValue === COMMANDS.selfConsume) {
      await adjustBackupReserve(config, 0);
    }
    const mutation = `
      mutation SmartShiftAddBatteryOverride($input: AddBatteryOverrideInput!) {
        smartshift {
          addBatteryOverride(input: $input) {
            siteId
            configId
            overrideId
            value
            validFrom
            validTo
          }
        }
      }
    `;

    const data = await gql<{
      smartshift: { addBatteryOverride: SmartShiftOverride };
    }>(mutation, {
      input: {
        siteId: config.amber.siteId,
        configId: config.amber.configId,
        overrideValue,
        validFrom,
        validTo,
      },
    });
    console.log('[AmberService] Added battery override:', JSON.stringify(data, null, 2));
    return data.smartshift.addBatteryOverride;
  }

  async function cancelBatteryOverride(): Promise<void> {
    const status = await getSmartShiftStatus();
    console.log('[AmberService] Status:', JSON.stringify(status, null, 2));
    const overrideId = status.batteryOverridesInfo.effectiveOverride?.overrideId;
    if (!overrideId) {
      console.log('[AmberService] No override found');
      return;
    }
    console.log('[AmberService] Cancelling override:', overrideId);
    const mutation = `
      mutation SmartShiftCancelBatteryOverride($input: CancelBatteryOverrideInput!) {
        smartshift {
          cancelBatteryOverride(input: $input) {
            overrideId
          }
        }
      }
    `;
    await gql(mutation, {
      input: {
        siteId: config.amber.siteId,
        configId: config.amber.configId,
        overrideId,
      },
    });
  }

  return {
    getSmartShiftStatus,
    addBatteryOverride,
    cancelBatteryOverride,
    getPriceInfo,
    getAvgFeedInPrice,
  };
}

export type AmberService = ReturnType<typeof createAmberService>;
