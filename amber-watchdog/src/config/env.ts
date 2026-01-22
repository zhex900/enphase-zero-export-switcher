import { DynamoDB } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';

import configJson from './config.json' with { type: 'json' };

interface Secrets {
  COGNITO_PASSWORD: string;
  RESEND_API_KEY: string;
  WEATHER_API_KEY?: string;
  ENPHASE_PASSWORD?: string;
  TESLA_CLIENT_SECRET?: string;
}

async function getSecrets(): Promise<Secrets> {
  //   const configJson = loadConfigJson();
  // Merge JSON config with environment variables (env vars take precedence)
  const env = {
    ...configJson,
    ...process.env,
  };

  return {
    COGNITO_PASSWORD: env.COGNITO_PASSWORD!,
    RESEND_API_KEY: env.RESEND_API_KEY!,
    WEATHER_API_KEY: env.WEATHER_API_KEY,
    ENPHASE_PASSWORD: env.ENPHASE_PASSWORD,
    TESLA_CLIENT_SECRET: env.TESLA_CLIENT_SECRET,
  };
}

const dynamoClient = DynamoDBDocumentClient.from(new DynamoDB({ region: 'ap-southeast-2' }), {
  marshallOptions: {
    removeUndefinedValues: true,
  },
});

export const saveConfigFromEnv = async () => {
  // Load config from JSON file (for local development)
  // In Lambda, environment variables are set via Lambda configuration
  // Merge JSON config with environment variables (env vars take precedence)
  console.log(configJson);
  const env = {
    ...configJson,
    ...process.env,
  };

  const item = {
    service: 'configs',
    key: env.COGNITO_USERNAME!,
  };

  // All configuration from JSON config or environment variables (Lambda or local)
  const cognitoUserPoolId = env.COGNITO_USER_POOL_ID || '';
  const cognitoAppClientId = env.COGNITO_APP_CLIENT_ID || '';
  const cognitoUsername = env.COGNITO_USERNAME || '';
  const amberSiteId = env.AMBER_SITE_ID || '';
  const amberConfigId = env.AMBER_CONFIG_ID || '';
  const notificationEmail = env.NOTIFICATION_EMAIL || '';
  const enphaseEmail = env.ENPHASE_EMAIL;
  const enphaseSystemId = env.ENPHASE_SYSTEM_ID;
  const enphaseSerialNumber = env.ENPHASE_SERIAL_NUMBER;
  const enphasePartNumber = env.ENPHASE_PART_NUMBER;
  const enphaseZeroExportProfileId = env.ENPHASE_ZERO_EXPORT_PROFILE_ID;
  const enphaseZeroExportProfileName = env.ENPHASE_ZERO_EXPORT_PROFILE_NAME;
  const enphaseNormalExportProfileId = env.ENPHASE_NORMAL_EXPORT_PROFILE_ID;
  const enphaseNormalExportProfileName = env.ENPHASE_NORMAL_EXPORT_PROFILE_NAME;
  const locationLat = parseFloat(env.LOCATION_LAT || '-33.0');
  const locationLon = parseFloat(env.LOCATION_LON || '151.0');
  const overrideDurationMinutes = parseInt(env.OVERRIDE_DURATION_MINUTES || '30');
  const minChargePriceCents = parseFloat(env.MIN_CHARGE_PRICE_CENTS || '1');
  const maxSellPriceCents = parseFloat(env.MAX_SELL_PRICE_CENTS || '50');
  const maxBatterySellPercentage = parseInt(env.MAX_BATTERY_SELL_PERCENTAGE || '30');
  const checkIntervalMinutes = parseInt(env.CHECK_INTERVAL_MINUTES || '1');

  const teslaClientId = env.TESLA_CLIENT_ID || '';
  const teslaAudience = env.TESLA_AUDIENCE || 'https://fleet-api.prd.na.vn.cloud.tesla.com';
  const teslaLocale = env.TESLA_LOCALE || 'en-US';
  const teslaDomain = env.TESLA_DOMAIN || '';
  const teslaScope =
    env.TESLA_SCOPE ||
    'openid user_data vehicle_device_data vehicle_cmds vehicle_charging_cmds energy_device_data energy_cmds offline_access';
  const teslaTokensTable = env.TESLA_TOKENS_TABLE || '';
  const enableEmailNotifications = env.ENABLE_EMAIL_NOTIFICATIONS !== 'false';
  const enableEnphaseControl = env.ENABLE_ENPHASE_CONTROL !== 'false';
  const enableWeatherForecast = env.ENABLE_WEATHER_FORECAST !== 'false';
  const dryRun = env.DRY_RUN === 'true';
  const postgresConnectionString = env.POSTGRES_URL;

  const secrets = await getSecrets();
  const Item = {
    ...item,
    cognito: {
      userPoolId: cognitoUserPoolId,
      clientId: cognitoAppClientId,
      username: cognitoUsername,
      password: secrets.COGNITO_PASSWORD,
    },
    amber: {
      siteId: amberSiteId,
      configId: amberConfigId,
    },
    enphase: {
      email: enphaseEmail,
      password: secrets.ENPHASE_PASSWORD,
      systemId: enphaseSystemId,
      serialNumber: enphaseSerialNumber,
      partNumber: enphasePartNumber,
      zeroExportProfileId: enphaseZeroExportProfileId,
      zeroExportProfileName: enphaseZeroExportProfileName,
      normalExportProfileId: enphaseNormalExportProfileId,
      normalExportProfileName: enphaseNormalExportProfileName,
    },
    resend: {
      apiKey: secrets.RESEND_API_KEY,
      notificationEmail,
    },
    weather: {
      apiKey: secrets.WEATHER_API_KEY,
      lat: locationLat,
      lon: locationLon,
    },
    tesla: {
      clientId: teslaClientId,
      clientSecret: secrets.TESLA_CLIENT_SECRET || '',
      audience: teslaAudience,
      locale: teslaLocale,
      domain: teslaDomain,
      scope: teslaScope,
      tokensTable: teslaTokensTable,
    },
    watchdog: {
      overrideDurationMinutes,
      minChargePriceCents,
      maxSellPriceCents,
      maxBatterySellPercentage,
      checkIntervalMinutes,
    },
    dynamodb: {
      tableName: process.env.DYNAMODB_TABLE_NAME!,
    },
    aws: {
      region: env.AWS_REGION || 'ap-southeast-2',
    },
    features: {
      enableEmailNotifications,
      enableEnphaseControl,
      enableWeatherForecast,
      dryRun,
    },
    postgres: postgresConnectionString
      ? {
          connectionString: postgresConnectionString,
        }
      : undefined,
  };
  //   console.log('Saving config from env', Item);
  await dynamoClient.send(
    new PutCommand({
      TableName: env.DYNAMODB_TABLE_NAME!,
      Item,
    })
  );
};
