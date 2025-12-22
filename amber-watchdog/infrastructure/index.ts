import * as pulumi from '@pulumi/pulumi';
import * as aws from '@pulumi/aws';

// Create a DynamoDB table
const dynamoTable = new aws.dynamodb.Table('amber-watchdog', {
  attributes: [
    { name: 'service', type: 'S' },
    { name: 'key', type: 'S' },
  ],
  hashKey: 'service',
  rangeKey: 'key',
  billingMode: 'PAY_PER_REQUEST',
  serverSideEncryption: {
    enabled: true,
  },
});

export const tableName = dynamoTable.name;
export const tableArn = dynamoTable.arn;
