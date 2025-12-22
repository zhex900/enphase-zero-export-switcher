import { COMMANDS } from '../services/amber.service.js';

export interface SmartShiftLiveData {
  sitePowerW: number;
  solarPowerW: number;
  fixedLoadPowerW: number;
  batteryPowerW: number;
  batteryEnergyWh: number;
  batteryMaxEnergyWh: number;
  powerState: string;
  powerStateAction: string;
  stateOfChargePercentage: number;
  currentGeneralUsagePrice: number;
  currentFeedInPrice: number;
  isSolarCurtailmentActive: boolean;
  powerStateActionTitle: string;
  liveMetrics?: {
    gridToBattery: number;
    batteryToGrid: number;
    solarToBattery: number;
    solarToGrid: number;
    gridToFixedLoad: number;
    batteryToFixedLoad: number;
    solarToFixedLoad: number;
  };
}

export interface PriceInfo {
  generalRemark: string;
  solarRemark: string;
  spikeRemark: string;
  remarkAgainstDmo: string;
  generalRemarkAgainstDmo: string;
  fiveMinMeterWindows: {
    usageType: 'GENERAL' | 'FEED_IN' | 'CONTROLLED_LOAD';
    currentPeriod: {
      start: string;
      kwhPriceInCents: number;
      kwhPriceRange: number;
      indicator: string;
    };
    forecastPeriods: {
      start: string;
      kwhPriceInCents: number;
      kwhPriceRange: number;
      indicator: string;
    }[];
  }[];
}

export interface SmartShiftOverride {
  overrideId: string;
  value: 'self-consume' | 'discharge' | 'charge' | 'preserve-charge';
  validFrom: string;
  validTo: string;
  state: 'active' | 'ended' | 'pending';
  estimatedStartDate?: string;
  estimatedEndDate?: string;
}

export interface SmartShiftStatus {
  siteId: string;
  configId: string;
  live: SmartShiftLiveData;
  batteryOverridesInfo: {
    effectiveOverride: SmartShiftOverride | null;
  };
}

export type OverrideValue = 'self-consume' | 'discharge' | 'charge' | 'preserve-charge';

export interface BadState {
  type:
    | 'GRID_CHARGING_EXPENSIVE'
    | 'GRID_USAGE_WITH_BATTERY'
    | 'SOLAR_EXPORT_NEGATIVE_CHARGE'
    | 'NOT_CHARGING_FROM_SOLAR'
    | 'SOLAR_NOT_GENERATING';
  description: string;
  severity: 'critical' | 'high' | 'medium';
  recommendedAction: (typeof COMMANDS)[keyof typeof COMMANDS];
  batteryChargePercentage?: number;
  threshold?: number;
}

export interface WatchdogDecision {
  timestamp: string;
  status: 'ok' | 'intervention_required';
  badStates: BadState[];
  currentOverride: SmartShiftOverride | null;
  actionTaken: 'none' | 'override_applied' | 'override_renewed' | 'override_cancelled';
  newOverride?: {
    value: OverrideValue;
    durationMinutes: number;
  };
  reason: string;
}

export interface WeatherForecastResponse {
  latitude: number;
  longitude: number;
  generationtime_ms: number;
  utc_offset_seconds: number;
  timezone: string;
  timezone_abbreviation: string;
  elevation: number;
  current_units: {
    time: string;
    interval: number;
    temperature_2m: string;
    precipitation: string;
    rain: string;
    showers: string;
  };
  current: {
    time: string;
    interval: number;
    temperature_2m: number;
    precipitation: number;
    rain: number;
    showers: number;
    cloud_cover: number;
  };
  daily_units: {
    time: string;
    sunset: string;
    sunrise: string;
    daylight_duration: string;
    sunshine_duration: string;
    cloud_cover_max: string;
    cloud_cover_mean: string;
  };
  daily: {
    time: string[];
    sunset: string[];
    sunrise: string[];
    daylight_duration: number[];
    sunshine_duration: number[];
    cloud_cover_max: number[];
    cloud_cover_mean: number[];
    cloud_cover_min: number[];
  };
}

export interface AuthTokens {
  idToken: string;
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}
