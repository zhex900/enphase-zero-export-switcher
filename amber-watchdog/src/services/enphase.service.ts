import axios, { AxiosInstance } from 'axios';
import { wrapper } from 'axios-cookiejar-support';
import { CookieJar } from 'tough-cookie';
import { DynamoDB } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { Config } from '../config/index.js';
import { createAmberService } from './amber.service.js';
import { createWeatherService } from './weather.service.js';
import { adjustBackupReserve } from './tesla/index.js';

const DEFAULT_USER_AGENT = 'amber-watchdog/1.0.0';

const SERVICE_NAME = 'enphase-session';
// Session expires in 24 hours (Enphase sessions typically last a while)
const SESSION_EXPIRATION_TIME = 24 * 60 * 60 * 1000;

interface EnphaseAuth {
  token: string;
  jar: CookieJar;
  client: AxiosInstance;
}

interface StoredSession {
  service: string;
  key: string;
  token: string;
  cookieString: string;
  expiresAt: number;
}

interface Envoys {
  envoys: {
    id: number;
    name: string;
    serial_number: string;
    grid_profile: string;
  }[];
}

export function createEnphaseService(config: Config) {
  const dynamoClient = DynamoDBDocumentClient.from(new DynamoDB({ region: config.aws.region }), {
    marshallOptions: {
      removeUndefinedValues: true,
    },
  });

  async function loadSessionFromDynamoDB(): Promise<{ token: string; cookieString: string; expiresAt: number } | null> {
    try {
      const email = config.enphase.email!;
      const response = await dynamoClient.send(
        new GetCommand({
          TableName: config.dynamodb.tableName,
          Key: {
            service: SERVICE_NAME,
            key: email,
          },
        })
      );

      if (!response.Item) {
        console.log('[Enphase] No session found in DynamoDB');
        return null;
      }

      const item = response.Item as StoredSession;
      const now = Date.now();

      if (item.expiresAt <= now) {
        console.log('[Enphase] Session in DynamoDB is expired');
        return null;
      }

      console.log(
        '[Enphase] Loaded session from DynamoDB (expires in',
        Math.round((item.expiresAt - now) / 1000 / 60),
        'minutes)'
      );
      return {
        token: item.token,
        cookieString: item.cookieString,
        expiresAt: item.expiresAt,
      };
    } catch (error) {
      console.error('[Enphase] Failed to load session from DynamoDB:', error);
      return null;
    }
  }

  async function saveSessionToDynamoDB(token: string, cookieString: string): Promise<void> {
    try {
      const email = config.enphase.email!;
      const item: StoredSession = {
        service: SERVICE_NAME,
        key: email,
        token,
        cookieString,
        expiresAt: Date.now() + SESSION_EXPIRATION_TIME,
      };

      await dynamoClient.send(
        new PutCommand({
          TableName: config.dynamodb.tableName,
          Item: item,
        })
      );

      console.log('[Enphase] Saved session to DynamoDB');
    } catch (error) {
      console.error('[Enphase] Failed to save session to DynamoDB:', error);
    }
  }

  async function reconstructCookieJar(cookieString: string): Promise<CookieJar> {
    const jar = new CookieJar();
    // Parse and set cookies from the stored cookie string
    const cookies = cookieString.split(/;\s*/);
    for (const cookie of cookies) {
      if (cookie.trim()) {
        // Set cookie with proper domain
        await jar.setCookie(cookie, 'https://enlighten.enphaseenergy.com/');
      }
    }
    return jar;
  }

  async function loginAndGetToken(): Promise<{ token: string; jar: CookieJar; client: AxiosInstance }> {
    // Try to load existing session from DynamoDB
    const cachedSession = await loadSessionFromDynamoDB();
    if (cachedSession) {
      const now = Date.now();
      const bufferTime = 5 * 60 * 1000; // 5 minutes buffer

      if (cachedSession.expiresAt > now + bufferTime) {
        console.log(
          '[Enphase] Using cached session (valid for',
          Math.round((cachedSession.expiresAt - now) / 1000 / 60),
          'more minutes)'
        );
        const jar = await reconstructCookieJar(cachedSession.cookieString);
        const client = wrapper(
          axios.create({
            withCredentials: true,
            headers: {
              'User-Agent': DEFAULT_USER_AGENT,
            },
          })
        );
        return { token: cachedSession.token, jar, client };
      }
    }

    // Session not found or expired, login again
    console.log('[Enphase] No valid session, logging in...');
    const email = config.enphase.email!;
    const password = config.enphase.password!;
    const jar = new CookieJar();
    const client = wrapper(
      axios.create({
        withCredentials: true,
        headers: {
          'User-Agent': DEFAULT_USER_AGENT,
        },
      })
    );

    const loginUrl =
      'https://enlighten.enphaseenergy.com/login/login' +
      `?user%5Bemail%5D=${encodeURIComponent(email)}` +
      `&user%5Bpassword%5D=${encodeURIComponent(password)}`;

    const loginRes = await client.post(loginUrl, undefined, { jar });

    // Compose Cookie header for the domain and find the token cookie
    let cookieHeader = await jar.getCookieString('https://enlighten.enphaseenergy.com/');

    if (!cookieHeader.includes('enlighten_manager_token_production=')) {
      // Fallback: if the cookie jar didn't capture the cookie, try to read Set-Cookie from response and set it manually
      const setCookie = loginRes.headers['set-cookie'] as string[] | string | undefined;
      if (setCookie) {
        const cookieArray = Array.isArray(setCookie) ? setCookie : [setCookie];
        for (const c of cookieArray) {
          try {
            await jar.setCookie(c, 'https://enlighten.enphaseenergy.com/');
          } catch {
            // ignore bad cookie formats in fallback
          }
        }
        cookieHeader = await jar.getCookieString('https://enlighten.enphaseenergy.com/');
      }
    }
    const cookies = cookieHeader.split(/;\s*/);

    const tokenCookie = cookies.find((c) => c.startsWith('enlighten_manager_token_production='));

    if (!tokenCookie) {
      throw new Error('No enlighten_manager_token_production cookie found!');
    }

    const tokenValue = tokenCookie.split(';')[0]?.split('=')[1];
    if (!tokenValue) {
      throw new Error('Unable to extract token value from cookie');
    }

    // Save session to DynamoDB
    await saveSessionToDynamoDB(tokenValue, cookieHeader);

    return { token: tokenValue, jar, client };
  }

  async function changeGridProfile(gridProfileId: string) {
    const { token, jar, client } = await loginAndGetToken();
    const systemId = config.enphase.systemId;
    const url = `https://enlighten.enphaseenergy.com/service/activation_backend/api/gateway/v4/systems/${systemId}/envoys`;
    console.log(`[Enphase] Changing grid profile to ${gridProfileId} via Enphase API`);

    const res = await client.put(
      url,
      [
        {
          grid_profile_id: gridProfileId,
          serial_num: config.enphase.serialNumber,
          part_num: config.enphase.partNumber,
          ensemble_envoy: true,
        },
      ],
      {
        jar,
        headers: {
          Authorization: `Bearer ${token}`,
          'User-Agent': DEFAULT_USER_AGENT,
        },
      }
    );
    console.log('[Enphase] Grid profile change response:', JSON.stringify(res.data, null, 2));
  }

  interface Envoys {
    envoys: {
      id: number;
      name: string;
      serial_number: string;
      grid_profile: string;
    }[];
  }

  async function fetchCurrentGridProfile(): Promise<string | undefined> {
    const { token, jar, client } = await loginAndGetToken();
    const url = `https://enlighten.enphaseenergy.com/service/system_dashboard/api_internal/dashboard/sites/${config.enphase.systemId}/devices_details?type=envoys`;

    const res = await client.get(url, {
      jar,
      headers: {
        Authorization: `Bearer ${token}`,
        'User-Agent': DEFAULT_USER_AGENT,
      },
    });

    const data = res.data as Envoys;
    const envoy = data.envoys.find((e) => e.serial_number === config.enphase.serialNumber);

    return envoy?.grid_profile;
  }

  async function isProfileUpdating(): Promise<boolean> {
    const { token, jar, client } = await loginAndGetToken();
    const url = `https://enlighten.enphaseenergy.com/systems/${config.enphase.systemId}/details`;
    const res = await client.get(url, {
      jar,
      headers: {
        Authorization: `Bearer ${token}`,
        'User-Agent': DEFAULT_USER_AGENT,
      },
    });

    return res.data.includes('Grid Profile update is in progress');
  }

  async function calculateDesiredGridProfile() {
    // get smart shift status
    const amberService = createAmberService(config);
    const smartShiftStatus = await amberService.getSmartShiftStatus();
    // console.log('[Enphase] Smart shift status:', JSON.stringify(smartShiftStatus, null, 2));
    const avgFeedInPrice = await amberService.getAvgFeedInPrice();
    const feedInPrice = smartShiftStatus.live.currentFeedInPrice;
    console.log(
      smartShiftStatus.live,
      '[Enphase] Average feed-in price:',
      avgFeedInPrice,
      '¢/kWh',
      { feedInPrice },
      'sitePowerW:',
      smartShiftStatus.live.sitePowerW
    );
    // console.log('[Enphase] Smart shift status:', JSON.stringify(smartShiftStatus, null, 2));

    const normalExport = {
      profileId: config.enphase.normalExportProfileId!,
      profileName: config.enphase.normalExportProfileName!,
    };
    const zeroExport = {
      profileId: config.enphase.zeroExportProfileId!,
      profileName: config.enphase.zeroExportProfileName!,
    };

    // decide based on feed-in price, with simple sunny-hours override
    if (avgFeedInPrice <= 0 && feedInPrice < 0) {
      // exporting to grid
      if (smartShiftStatus.live.sitePowerW < 0) {
        console.log('[Enphase] Solar is exporting, zero export');
        return zeroExport;
      }
      // if solar is not exporting, keep at it normal profile
      const weatherService = createWeatherService(config);
      const weather = await weatherService.getForecast();
      console.log('[Enphase] Weather forecast:', weather);
      const cloudyConditions =
        !!weather &&
        weather.remainingSunlightHours > 4 &&
        weather.cloudCoverMean > 60 &&
        weather.currentCloudCover > 60;

      if (cloudyConditions) {
        console.log(
          '[Enphase] Sunny conditions (sunlight > 4h, low cloud cover). Using normal export despite negative feed-in price.'
        );
        return normalExport;
      }
      console.log(`[Enphase] Feed-in price negative (${feedInPrice} c/kWh). Using zero export.`);
      return zeroExport;
    }
    console.log(`[Enphase] Feed-in price positive (${feedInPrice} c/kWh). Using normal export.`);
    return normalExport;
  }

  async function autoAdjustGridProfile(): Promise<string | null> {
    if (!config.features.enableEnphaseControl) {
      console.log('[Enphase] Enphase control disabled, skipping grid profile change');
      return null;
    }
    let isUpdating = await isProfileUpdating();
    console.log('[Enphase] Profile updating:', isUpdating);
    if (isUpdating) {
      console.log('[Enphase] Profile updating, skipping grid profile change');
      return 'profile_updating';
    }

    const desiredProfile = await calculateDesiredGridProfile();
    const currentProfile = await fetchCurrentGridProfile();

    console.log('[Enphase] Current grid profile:', currentProfile);

    if (currentProfile === desiredProfile.profileName) {
      console.log('[Enphase] Grid profile already set to desired value');
      return currentProfile;
    }

    console.log(`[Enphase] Applying grid profile ${desiredProfile.profileName} change via Enphase API`);
    await changeGridProfile(desiredProfile.profileId);

    console.log('profile name:', desiredProfile.profileName);
    await adjustBackupReserve(config, desiredProfile.profileName.includes('10 kW Export Limit') ? 0 : 100);
    isUpdating = await isProfileUpdating();
    console.log('[Enphase] Profile updating:', isUpdating);
    return desiredProfile.profileName;
  }

  return {
    autoAdjustGridProfile,
    fetchCurrentGridProfile,
  };
}

export type EnphaseService = ReturnType<typeof createEnphaseService>;
