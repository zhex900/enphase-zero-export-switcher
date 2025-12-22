# Token Storage Migration Guide

## Overview

The authentication system has been upgraded from in-memory token caching to persistent DynamoDB storage. This change provides:

✅ **30-day token lifecycle** (previously 1 hour)  
✅ **Persistence across Lambda cold starts** (no re-authentication needed)  
✅ **Reduced authentication overhead** (~1 authentication per 30 days vs. ~24 per day)  
✅ **Better reliability** (tokens survive Lambda container recycling)

## What Changed

### Before (In-Memory Cache)
- Tokens cached in Lambda memory
- Lost on cold start (container shutdown)
- 1-hour lifetime, refreshed every hour
- Multiple authentications per day

### After (DynamoDB Storage)
- Tokens stored in DynamoDB table
- Persists across all Lambda invocations
- 30-day TTL with automatic cleanup
- Refresh tokens extended to 30 days
- One authentication per month (unless refresh fails)

## Migration Steps

### 1. Create DynamoDB Table

Choose one method:

#### Option A: AWS Console
1. Go to **DynamoDB** → **Tables** → **Create table**
2. **Table name**: `amber-watchdog-tokens`
3. **Partition key**: `tokenType` (String)
4. **Sort key**: `userId` (String)
5. **Billing mode**: On-demand
6. Click **Create table**

#### Option B: AWS CLI
```bash
aws dynamodb create-table \
  --table-name amber-watchdog-tokens \
  --attribute-definitions \
    AttributeName=tokenType,AttributeType=S \
    AttributeName=userId,AttributeType=S \
  --key-schema \
    AttributeName=tokenType,KeyType=HASH \
    AttributeName=userId,KeyType=RANGE \
  --billing-mode PAY_PER_REQUEST \
  --region ap-southeast-2
```

#### Option C: CloudFormation
See [DYNAMODB_SETUP.md](./DYNAMODB_SETUP.md) for CloudFormation template.

### 2. Enable TTL

**Console**:
1. Open table → **Additional settings** tab
2. **Time to Live (TTL)** → **Manage TTL**
3. **TTL attribute**: `ttl`
4. Click **Enable**

**CLI**:
```bash
aws dynamodb update-time-to-live \
  --table-name amber-watchdog-tokens \
  --time-to-live-specification "Enabled=true, AttributeName=ttl" \
  --region ap-southeast-2
```

### 3. Configure Lambda Environment Variable

Set the `DYNAMODB_TABLE_NAME` environment variable:

**Console**:
1. Go to **Lambda** → Your function → **Configuration** → **Environment variables**
2. Add or update variable:
   - **Key**: `DYNAMODB_TABLE_NAME`
   - **Value**: `amber-watchdog-tokens`
3. Click **Save**

**CLI**:
```bash
aws lambda update-function-configuration \
  --function-name amber-watchdog \
  --environment "Variables={DYNAMODB_TABLE_NAME=amber-watchdog-tokens}" \
  --region ap-southeast-2
```

Note: This will merge with existing environment variables.

### 4. Update IAM Permissions

Add DynamoDB permissions to your Lambda execution role:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "dynamodb:GetItem",
        "dynamodb:PutItem"
      ],
      "Resource": "arn:aws:dynamodb:ap-southeast-2:*:table/amber-watchdog-tokens"
    }
  ]
}
```

**Via Console**:
1. Go to **IAM** → **Roles** → Find your Lambda execution role
2. **Add permissions** → **Create inline policy**
3. Paste the JSON above
4. Name it `DynamoDBTokenStorage`
5. **Create policy**

**Via CLI**:
```bash
# Save the policy JSON to a file first
cat > /tmp/dynamodb-policy.json << 'EOF'
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "dynamodb:GetItem",
        "dynamodb:PutItem"
      ],
      "Resource": "arn:aws:dynamodb:ap-southeast-2:*:table/amber-watchdog-tokens"
    }
  ]
}
EOF

# Attach to your Lambda role
aws iam put-role-policy \
  --role-name <your-lambda-role-name> \
  --policy-name DynamoDBTokenStorage \
  --policy-document file:///tmp/dynamodb-policy.json
```

### 5. Deploy Updated Code

```bash
cd amber-watchdog
npm install  # Installs @aws-sdk/client-dynamodb and @aws-sdk/lib-dynamodb
npm run build
npm run deploy  # Or your deployment method
```

### 6. Verify Migration

After deploying, check the logs:

**Expected log messages**:
```
[Auth] No tokens found in DynamoDB
[Auth] No valid tokens, authenticating...
[Auth] Authentication successful, tokens saved to DynamoDB
```

On subsequent invocations:
```
[Auth] Loaded tokens from DynamoDB (expires in 120 minutes)
[Auth] Using cached tokens (valid for 120 more minutes)
```

**Verify DynamoDB**:
```bash
aws dynamodb get-item \
  --table-name amber-watchdog-tokens \
  --key '{"tokenType":{"S":"cognito_session"},"userId":{"S":"your-email@example.com"}}' \
  --region ap-southeast-2
```

Should return an item with:
- `accessToken` (string)
- `idToken` (string)
- `refreshToken` (string)
- `expiresAt` (number, milliseconds)
- `ttl` (number, seconds, ~30 days from now)

## Rollback Plan

If you need to rollback to in-memory caching:

### 1. Revert Code
```bash
git revert <migration-commit-hash>
npm run build
npm run deploy
```

### 2. Remove IAM Policy (Optional)
```bash
aws iam delete-role-policy \
  --role-name <your-lambda-role-name> \
  --policy-name DynamoDBTokenStorage
```

### 3. Delete DynamoDB Table (Optional)
```bash
aws dynamodb delete-table \
  --table-name amber-watchdog-tokens \
  --region ap-southeast-2
```

**Note**: The old in-memory cache will work immediately - no configuration needed.

## Cost Impact

**Before**: $0/month (in-memory)  
**After**: $0/month (DynamoDB free tier)

DynamoDB costs with this usage pattern:
- **Storage**: ~1KB per user = negligible (25GB free)
- **Reads**: 1 per Lambda invocation = ~43,800/month (750K free)
- **Writes**: 2-3 per month (25 million free)

**Total**: Well within AWS free tier permanently.

## Troubleshooting

### Error: "Table not found"
- Verify table exists: `aws dynamodb list-tables --region ap-southeast-2`
- Check Lambda environment variable: `DYNAMODB_TABLE_NAME=amber-watchdog-tokens`
- Ensure table and Lambda are in the same region

### Error: "AccessDeniedException"
- Check Lambda execution role has DynamoDB permissions
- Verify resource ARN in IAM policy matches table ARN
- Wait a few seconds for IAM changes to propagate

### Tokens not persisting
- Check CloudWatch logs for DynamoDB errors
- Verify TTL is enabled: `aws dynamodb describe-table --table-name amber-watchdog-tokens --query 'Table.TimeToLiveDescription'`
- Check table items: `aws dynamodb scan --table-name amber-watchdog-tokens --region ap-southeast-2`

### High authentication frequency
- Check `expiresAt` value in DynamoDB (should be ~1 hour from creation)
- Check `ttl` value (should be ~30 days from creation, in seconds)
- Look for refresh errors in CloudWatch logs

## FAQ

### Q: Will this cause downtime?
**A**: No. First invocation will authenticate and save tokens. There's no interruption.

### Q: What happens to existing in-memory tokens?
**A**: They're discarded on the next cold start. The new system will authenticate once and store in DynamoDB.

### Q: Do I need to change my Cognito configuration?
**A**: No. Cognito settings remain the same.

### Q: Can I use a different table name?
**A**: Yes. Set the Lambda environment variable `DYNAMODB_TABLE_NAME` to your custom table name.

### Q: What if DynamoDB is down?
**A**: The Lambda will fall back to re-authentication on every invocation (same as before). It won't crash.

### Q: How do I monitor token usage?
**A**: Check CloudWatch Logs for `[Auth]` messages. You should see "Loaded tokens from DynamoDB" on most invocations.

## Benefits Summary

| Metric | Before | After | Improvement |
|--------|--------|-------|-------------|
| Auth calls/day | ~24 | ~0.03 | **800x fewer** |
| Cold start auth | Yes | No | **Faster cold starts** |
| Token lifetime | 1 hour | 30 days | **720x longer** |
| Persistence | Memory only | DynamoDB | **Survives restarts** |
| Cost | $0 | $0 | **No change** |

## Next Steps

After successful migration:

1. ✅ Monitor CloudWatch logs for a few days
2. ✅ Verify authentication frequency is low (~1-2/month)
3. ✅ Check DynamoDB metrics (should show minimal read/write activity)
4. ✅ Consider enabling Point-in-Time Recovery for the DynamoDB table (optional)

## Support

For issues or questions:
- Check [DYNAMODB_SETUP.md](./DYNAMODB_SETUP.md) for detailed configuration
- Review CloudWatch logs for error messages
- Check AWS Service Health Dashboard for DynamoDB status
