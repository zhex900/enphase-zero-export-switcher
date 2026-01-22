import { DynamoDB } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { z } from 'zod';
import { saveConfigFromEnv } from './env.js';

const dynamoClient = DynamoDBDocumentClient.from(new DynamoDB({ region: 'ap-southeast-2' }), {
  marshallOptions: {
    removeUndefinedValues: true,
  },
});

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
});

export type Config = z.infer<typeof ConfigSchema>;

export async function loadConfig(): Promise<Config> {
  const config = await dynamoClient.send(
    new GetCommand({
      TableName: process.env.DYNAMODB_TABLE_NAME!,
      Key: {
        service: 'configs',
        key: process.env.COGNITO_USERNAME!,
      },
    })
  );
  if (!config.Item) {
    throw new Error('Config not found');
  }

  const item = config.Item as Record<string, unknown>;

  return ConfigSchema.parse({ ...item, dynamodb: { tableName: process.env.DYNAMODB_TABLE_NAME! } });
}
