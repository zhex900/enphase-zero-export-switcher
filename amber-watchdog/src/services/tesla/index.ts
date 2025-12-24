import {
  getTeslaSiteId,
  adjustBackupReservePercent,
  getToken,
  getTeslaSiteInfo,
  getBatteryLiveStatus,
} from './service.js';
import type { Config } from '../../config/index.js';

export const tesla = async (config: Config) => {
  const token = await getToken(config.tesla, config.cognito.username);

  if (token === 'NO_TOKEN') {
    console.warn('Tesla: no token found; skipping Tesla adjustments');
    return {
      backup_reserve_percent: 0,
      battery_power: 0,
      grid_power: 0,
      solar_power: 0,
      load_power: 0,
      percentage_charged: 0,
    };
  }
  const siteId = await getTeslaSiteId(config.tesla, token.access_token);

  const {
    response: { backup_reserve_percent },
  } = await getTeslaSiteInfo({ config: config.tesla, accessToken: token.access_token, siteId });
  const {
    response: { grid_power, percentage_charged, solar_power, load_power, battery_power },
  } = await getBatteryLiveStatus({ config: config.tesla, accessToken: token.access_token, siteId });

  //   console.log({ percentage_charged, backup_reserve_percent, battery_power, grid_power, solar_power, load_power });
  return { percentage_charged, backup_reserve_percent, battery_power, grid_power, solar_power, load_power };
};

export async function adjustBackupReserve(config: Config, backupReservePercent: number) {
  const token = await getToken(config.tesla, config.cognito.username);

  if (token === 'NO_TOKEN') {
    console.warn('Tesla: no token found; skipping Tesla adjustments');
    return;
  }
  const siteId = await getTeslaSiteId(config.tesla, token.access_token);
  await adjustBackupReservePercent({
    config: config.tesla,
    accessToken: token.access_token,
    siteId,
    backupReservePercent,
  });
}
