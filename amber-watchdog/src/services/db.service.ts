import { getDb } from '../db/index.js';
import { metrics } from '../db/schema/index.js';
import type { SmartShiftStatus } from '../types/index.js';

interface WeatherData {
  time?: string;
  sunset?: string;
  sunrise?: string;
  remainingSunlightHours?: number;
  cloudCoverMean?: number;
  currentCloudCover?: number;
}

export async function saveMetrics({
  smartShiftStatus,
  weatherData,
  badState,
  enphaseGridProfile,
  badStateReason,
  recommendedAction,
}: {
  smartShiftStatus: SmartShiftStatus;
  weatherData: WeatherData;
  badState: boolean;
  enphaseGridProfile: string | null;
  badStateReason: string;
  recommendedAction: string;
}) {
  try {
    const db = getDb();
    const { siteId, live, batteryOverridesInfo } = smartShiftStatus;
    await db.insert(metrics).values({
      siteId,
      ...weatherData,
      timestamp: new Date(),
      ...live,
      badState,
      badStateReason,
      recommendedAction,
      enphaseGridProfile,
      batteryOverrideValue: batteryOverridesInfo.effectiveOverride?.value,
      batteryOverrideState: batteryOverridesInfo.effectiveOverride?.state === 'active',
      batteryOverrideValidFrom: batteryOverridesInfo.effectiveOverride?.validFrom
        ? new Date(batteryOverridesInfo.effectiveOverride?.validFrom)
        : null,
      batteryOverrideValidTo: batteryOverridesInfo.effectiveOverride?.validTo
        ? new Date(batteryOverridesInfo.effectiveOverride?.validTo)
        : null,
      batteryOverrideEstimatedStartDate: batteryOverridesInfo.effectiveOverride?.estimatedStartDate
        ? new Date(batteryOverridesInfo.effectiveOverride?.estimatedStartDate)
        : null,
      batteryOverrideEstimatedEndDate: batteryOverridesInfo.effectiveOverride?.estimatedEndDate
        ? new Date(batteryOverridesInfo.effectiveOverride?.estimatedEndDate)
        : null,
    });
  } catch (error) {
    console.error('[Reading] Error saving reading to database:', error);
  }
}
