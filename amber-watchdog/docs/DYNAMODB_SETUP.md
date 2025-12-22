# DynamoDB Token Storage Setup

## Overview

The Amber Watchdog uses DynamoDB to persist Cognito authentication tokens for up to 30 days. This eliminates the need for frequent re-authentication and ensures tokens survive Lambda cold starts.

## Table Schema

**Table Name**: `amber-watchdog-tokens` (configurable via SSM)

### Primary Key
- **Partition Key**: `tokenType` (String) - Always `"cognito_session"`
- **Sort Key**: `userId` (String) - The Cognito username/email

### Attributes
- `accessToken` (String) - The Cognito access token
- `idToken` (String) - The Cognito ID token
- `refreshToken` (String) - The Cognito refresh token for renewing access
- `expiresAt` (Number) - Unix timestamp (milliseconds) when access token expires
- `ttl` (Number) - Unix timestamp (seconds) for DynamoDB TTL - 30 days from creation

### Indexes
None required - single-item reads by primary key.

## CloudFormation Setup

```yaml
Resources:
  AmberWatchdogTokensTable:
    Type: AWS::DynamoDB::Table
    Properties:
      TableName: amber-watchdog-tokens
      BillingMode: PAY_PER_REQUEST
      AttributeDefinitions:
        - AttributeName: tokenType
          AttributeType: S
        - AttributeName: userId
          AttributeType: S
      KeySchema:
        - AttributeName: tokenType
          KeyType: HASH
        - AttributeName: userId
          KeyType: RANGE
      TimeToLiveSpecification:
        AttributeName: ttl
        Enabled: true
      Tags:
        - Key: Project
          Value: amber-watchdog
        - Key: Environment
          Value: production
```

## Manual Setup via AWS Console

### 1. Create DynamoDB Table

1. Go to **DynamoDB Console** → **Tables** → **Create table**
2. Configure:
   - **Table name**: `amber-watchdog-tokens`
   - **Partition key**: `tokenType` (String)
   - **Sort key**: `userId` (String)
3. **Table settings**: On-demand (no need to provision capacity)
4. Click **Create table**

### 2. Enable TTL

1. Open the table → **Additional settings** tab
2. Under **Time to Live (TTL)**, click **Manage TTL**
3. Set **TTL attribute**: `ttl`
4. Click **Enable**

### 3. Configure Lambda Environment Variable

Set the `DYNAMODB_TABLE_NAME` environment variable in your Lambda function configuration:

**Via Console**:
1. Go to **Lambda** → Your function → **Configuration** → **Environment variables**
2. Add variable:
   - **Key**: `DYNAMODB_TABLE_NAME`
   - **Value**: `amber-watchdog-tokens`
3. Click **Save**

**Via CLI**:
```bash
aws lambda update-function-configuration \
  --function-name amber-watchdog \
  --environment "Variables={DYNAMODB_TABLE_NAME=amber-watchdog-tokens,...}" \
  --region ap-southeast-2
```

## IAM Permissions

The Lambda execution role needs these DynamoDB permissions:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "dynamodb:GetItem",
        "dynamodb:PutItem",
        "dynamodb:UpdateItem",
        "dynamodb:DeleteItem"
      ],
      "Resource": "arn:aws:dynamodb:ap-southeast-2:*:table/amber-watchdog-tokens"
    }
  ]
}
```

## Token Lifecycle

### Storage Flow
1. **Initial Authentication**: Username/password → Cognito → Tokens
2. **Store in DynamoDB**: Save all three tokens (access, ID, refresh) with 30-day TTL
3. **Lambda Invocations**: Read tokens from DynamoDB (not memory)

### Refresh Flow
1. **Check Expiry**: If access token expires in < 5 minutes, refresh
2. **Use Refresh Token**: Call Cognito with refresh token
3. **Update DynamoDB**: Save new access/ID tokens (refresh token remains same)
4. **New TTL**: Reset 30-day TTL from current time

### Re-authentication Flow
1. **Refresh Fails**: If refresh token is invalid/expired
2. **Password Login**: Re-authenticate with username/password
3. **Store New Tokens**: Save fresh set with new 30-day TTL

## Cost Analysis

### DynamoDB Costs (Free Tier)
- **Storage**: First 25 GB/month free (tokens ~1KB = millions of tokens)
- **Reads**: 25 WCU free (1 read per Lambda invocation = ~750K reads/month free)
- **Writes**: 25 RCU free (1-2 writes/30 days = negligible)

**Expected cost**: $0/month (well within free tier)

### vs. Secrets Manager Alternative
- **Secrets Manager**: $0.40/secret/month + $0.05 per 10,000 API calls
- **DynamoDB**: Free tier covers usage

**Savings**: ~$5/year per deployment

## Monitoring

### CloudWatch Metrics

Monitor these DynamoDB metrics:
- `ConsumedReadCapacityUnits` - Should be ~1 per Lambda invocation
- `ConsumedWriteCapacityUnits` - Should be very low (only on refresh)
- `UserErrors` - Should be 0 (indicates permission/schema issues)

### Application Logs

Look for these log patterns:

```
[Auth] Loaded tokens from DynamoDB (expires in 120 minutes)
[Auth] Access token expiring soon, refreshing...
[Auth] Refreshed tokens successfully, updated DynamoDB
[Auth] Refresh failed, re-authenticating with password
[Auth] New authentication successful, stored in DynamoDB
```

## Testing

### 1. Verify Table Creation

```bash
aws dynamodb describe-table \
  --table-name amber-watchdog-tokens \
  --region ap-southeast-2 \
  --query 'Table.[TableName,TableStatus,TimeToLiveDescription]'
```

Expected output:
```json
[
  "amber-watchdog-tokens",
  "ACTIVE",
  {
    "TimeToLiveStatus": "ENABLED",
    "AttributeName": "ttl"
  }
]
```

### 2. Test Token Storage (Local)

Set environment variables:
```bash
export AWS_REGION=ap-southeast-2
export DYNAMODB_TABLE_NAME=amber-watchdog-tokens
export COGNITO_USERNAME=your-email@example.com
# ... other env vars
```

Run a test invocation:
```bash
cd amber-watchdog
npm run dev
```

Check DynamoDB:
```bash
aws dynamodb get-item \
  --table-name amber-watchdog-tokens \
  --key '{"tokenType":{"S":"cognito_session"},"userId":{"S":"your-email@example.com"}}' \
  --region ap-southeast-2
```

### 3. Verify TTL

Check that items have `ttl` attribute (Unix timestamp in seconds):
```bash
aws dynamodb scan \
  --table-name amber-watchdog-tokens \
  --region ap-southeast-2 \
  --query 'Items[0].[ttl,expiresAt]'
```

TTL should be ~30 days from now (current time + 2,592,000 seconds).

## Troubleshooting

### Error: "Table not found"
- Verify table exists: `aws dynamodb list-tables --region ap-southeast-2`
- Check Lambda environment variable `DYNAMODB_TABLE_NAME` is set correctly
- Verify Lambda region matches table region

### Error: "AccessDeniedException"
- Check Lambda execution role has `dynamodb:GetItem` and `dynamodb:PutItem` permissions
- Verify resource ARN in IAM policy matches table ARN

### Tokens Not Persisting
- Check CloudWatch logs for DynamoDB errors
- Verify TTL is enabled on the table
- Ensure `ttl` attribute is being set (check via AWS Console → DynamoDB → Items)

### High DynamoDB Costs
- Should never happen (1 read/minute = 43,800 reads/month, well under 750K free tier)
- If seeing charges, check for unexpected scan operations or provisioned capacity mode

## Migration from In-Memory Cache

The updated auth service automatically handles migration:
1. No code changes needed
2. First Lambda invocation will authenticate and store in DynamoDB
3. Subsequent invocations use stored tokens
4. Old in-memory cache is removed

## Security Considerations

### Encryption
- **At Rest**: DynamoDB encrypts all data at rest by default (AWS managed keys)
- **In Transit**: All API calls use TLS 1.2+
- **No Plaintext Storage**: Tokens stored as-is (they're already opaque bearer tokens)

### Access Control
- **IAM Only**: No public access to DynamoDB table
- **Lambda Only**: Only Lambda execution role can read/write
- **No Cross-Account**: Table and Lambda in same AWS account

### Token Rotation
- **Access Token**: Rotated every ~1 hour (Cognito default)
- **Refresh Token**: Rotated every 30 days (on re-authentication)
- **TTL Cleanup**: DynamoDB automatically deletes expired items within 48 hours

## Future Enhancements

Possible improvements:
- **Multi-Region**: Replicate table to additional regions for disaster recovery
- **Point-in-Time Recovery**: Enable PITR for table backups
- **CloudWatch Alarms**: Alert on authentication failures or high error rates
- **Token Versioning**: Store multiple token versions for rollback capability
