import { z } from 'zod';

export const ConfigSchema = z.object({
  cognito: z.object({
    userPoolId: z.string(),
    clientId: z.string(),
    username: z.email(),
    password: z.string().min(1),
  }),
  amber: z.object({
    siteId: z.string(),
    configId: z.string(),
  }),
  enphase: z.object({
    email: z.email().optional(),
    password: z.string().optional(),
    systemId: z.string().optional(),
    serialNumber: z.string().optional(),
    partNumber: z.string().optional(),
    zeroExportProfileId: z.string().optional(),
    zeroExportProfileName: z.string().optional(),
    normalExportProfileId: z.string().optional(),
    normalExportProfileName: z.string().optional(),
  }),
  resend: z.object({
    apiKey: z.string(),
    notificationEmail: z.email(),
  }),
  weather: z.object({
    apiKey: z.string().optional(),
    lat: z.number(),
    lon: z.number(),
  }),
  tesla: z.object({
    clientId: z.string(),
    clientSecret: z.string(),
    audience: z.string().default('https://fleet-api.prd.na.vn.cloud.tesla.com'),
    locale: z.string().default('en-US'),
    domain: z.string(),
    scope: z
      .string()
      .default(
        'openid user_data vehicle_device_data vehicle_cmds vehicle_charging_cmds energy_device_data energy_cmds offline_access'
      ),
    tokensTable: z.string(),
  }),
  watchdog: z.object({
    overrideDurationMinutes: z.number().default(30),
    minChargePriceCents: z.number().default(1),
    maxSellPriceCents: z.number().default(50),
    maxBatterySellPercentage: z.number().default(30),
    checkIntervalMinutes: z.number().default(1),
  }),
  dynamodb: z.object({
    tableName: z.string(),
  }),
  aws: z.object({
    region: z.string().default('ap-southeast-2'),
  }),
  features: z.object({
    enableEmailNotifications: z.boolean().default(true),
    enableEnphaseControl: z.boolean().default(true),
    enableWeatherForecast: z.boolean().default(true),
    dryRun: z.boolean().default(false),
  }),
  postgres: z
    .object({
      connectionString: z.string(),
    })
    .optional(),
  siteId: z.string().uuid().optional(), // UUID of the site for multi-tenant support
});

export type Config = z.infer<typeof ConfigSchema>;

interface Secrets {
  COGNITO_PASSWORD: string;
  RESEND_API_KEY: string;
  WEATHER_API_KEY?: string;
  ENPHASE_PASSWORD?: string;
  TESLA_CLIENT_SECRET?: string;
}

async function getSecrets(): Promise<Secrets> {
  return {
    COGNITO_PASSWORD: process.env.COGNITO_PASSWORD!,
    RESEND_API_KEY: process.env.RESEND_API_KEY!,
    WEATHER_API_KEY: process.env.WEATHER_API_KEY,
    ENPHASE_PASSWORD: process.env.ENPHASE_PASSWORD,
    TESLA_CLIENT_SECRET: process.env.TESLA_CLIENT_SECRET,
  };
}

export async function loadConfig(): Promise<Config> {
  const region = process.env.AWS_REGION || 'ap-southeast-2';

  const secrets = await getSecrets();

  // All configuration from environment variables (Lambda or local)
  const cognitoUserPoolId = process.env.COGNITO_USER_POOL_ID || '';
  const cognitoAppClientId = process.env.COGNITO_APP_CLIENT_ID || '';
  const cognitoUsername = process.env.COGNITO_USERNAME || '';
  const amberSiteId = process.env.AMBER_SITE_ID || '';
  const amberConfigId = process.env.AMBER_CONFIG_ID || '';
  const notificationEmail = process.env.NOTIFICATION_EMAIL || '';
  const enphaseEmail = process.env.ENPHASE_EMAIL;
  const enphaseSystemId = process.env.ENPHASE_SYSTEM_ID;
  const enphaseSerialNumber = process.env.ENPHASE_SERIAL_NUMBER;
  const enphasePartNumber = process.env.ENPHASE_PART_NUMBER;
  const enphaseZeroExportProfileId = process.env.ENPHASE_ZERO_EXPORT_PROFILE_ID;
  const enphaseZeroExportProfileName = process.env.ENPHASE_ZERO_EXPORT_PROFILE_NAME;
  const enphaseNormalExportProfileId = process.env.ENPHASE_NORMAL_EXPORT_PROFILE_ID;
  const enphaseNormalExportProfileName = process.env.ENPHASE_NORMAL_EXPORT_PROFILE_NAME;
  const locationLat = parseFloat(process.env.LOCATION_LAT || '-33.0');
  const locationLon = parseFloat(process.env.LOCATION_LON || '151.0');
  const overrideDurationMinutes = parseInt(process.env.OVERRIDE_DURATION_MINUTES || '30');
  const minChargePriceCents = parseFloat(process.env.MIN_CHARGE_PRICE_CENTS || '1');
  const maxSellPriceCents = parseFloat(process.env.MAX_SELL_PRICE_CENTS || '50');
  const maxBatterySellPercentage = parseInt(process.env.MAX_BATTERY_SELL_PERCENTAGE || '30');
  const checkIntervalMinutes = parseInt(process.env.CHECK_INTERVAL_MINUTES || '1');
  const dynamoTableName = process.env.DYNAMODB_TABLE_NAME || 'amber-watchdog-tokens';
  const teslaClientId = process.env.TESLA_CLIENT_ID || '';
  const teslaAudience = process.env.TESLA_AUDIENCE || 'https://fleet-api.prd.na.vn.cloud.tesla.com';
  const teslaLocale = process.env.TESLA_LOCALE || 'en-US';
  const teslaDomain = process.env.TESLA_DOMAIN || '';
  const teslaScope =
    process.env.TESLA_SCOPE ||
    'openid user_data vehicle_device_data vehicle_cmds vehicle_charging_cmds energy_device_data energy_cmds offline_access';
  const teslaTokensTable = process.env.TESLA_TOKENS_TABLE || '';
  const enableEmailNotifications = process.env.ENABLE_EMAIL_NOTIFICATIONS !== 'false';
  const enableEnphaseControl = process.env.ENABLE_ENPHASE_CONTROL !== 'false';
  const enableWeatherForecast = process.env.ENABLE_WEATHER_FORECAST !== 'false';
  const dryRun = process.env.DRY_RUN === 'true';
  const postgresConnectionString = process.env.POSTGRES_CONNECTION_STRING;
  const siteId = process.env.SITE_ID;

  return ConfigSchema.parse({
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
      tableName: dynamoTableName,
    },
    aws: {
      region,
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
    siteId: siteId || undefined,
  });
}
