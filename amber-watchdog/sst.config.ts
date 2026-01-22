/// <reference path="./.sst/platform/config.d.ts" />

export default $config({
  app(input) {
    return {
      name: 'amber-watchdog',
      removal: input?.stage === 'production' ? 'retain' : 'remove',
      protect: ['production'].includes(input?.stage),
      home: 'aws',
    };
  },
  async run() {
    const table = new sst.aws.Dynamo('AmberWatchdog', {
      fields: {
        service: 'string',
        key: 'string',
      },
      primaryIndex: { hashKey: 'service', rangeKey: 'key' },
    });

    // use event bridge scheduler to trigger the lambda function every minute
    new sst.aws.Cron('AmberWatchdogScheduler', {
      function: {
        handler: 'src/lambda-handler.handler',
        timeout: '5 minutes',
        memory: '256 MB',
        environment: {
          DYNAMODB_TABLE_NAME: table.name,
          COGNITO_USERNAME: 'zhex900@gmail.com',
        },
        link: [table],
        permissions: [
          {
            resources: ['arn:aws:dynamodb:ap-southeast-2:533267375294:table/tokens-7b4d474'],
            actions: ['dynamodb:GetItem', 'dynamodb:PutItem'],
          },
        ],
      },
      // every 2 minutes from 6am to 7pm Sydney time (UTC+10, so 20:00-08:00 UTC)
      // Note: SST Cron uses EventBridge Rule which doesn't support timezone
      // 6am Sydney = 8pm UTC (20:00), 7pm Sydney = 9am UTC (09:00)
      // To stop at 7pm (not run during 7pm), use hours 0-8 UTC (stops at 6:59pm Sydney)
      schedule: 'cron(*/2 20-23,0-8 * * ? *)',
    });
  },
});
