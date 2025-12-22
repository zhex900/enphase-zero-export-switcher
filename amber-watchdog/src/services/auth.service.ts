import {
  CognitoUser,
  AuthenticationDetails,
  CognitoUserPool,
  CognitoUserSession,
  CognitoRefreshToken,
} from 'amazon-cognito-identity-js';
import { DynamoDB } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand } from '@aws-sdk/lib-dynamodb';
import { Config } from '../config/index.js';
import { AuthTokens } from '../types/index.js';

interface AuthState {
  userPool: CognitoUserPool;
  cognitoUser: CognitoUser;
  token: StoredTokens | null;
}

interface StoredTokens extends AuthTokens {
  service: string;
  key: string;
}
const SERVICE_NAME = 'amber-auth-token';
const KEY = 'username';

// token expires in 28 days
const TOKEN_EXPIRATION_TIME = 28 * 24 * 60 * 60 * 1000;

const dynamoClient = DynamoDBDocumentClient.from(new DynamoDB({ region: 'ap-southeast-2' }), {
  marshallOptions: {
    removeUndefinedValues: true,
  },
});

export function createAuthService(config: Config) {
  const state: AuthState = {
    userPool: new CognitoUserPool({
      UserPoolId: config.cognito.userPoolId,
      ClientId: config.cognito.clientId,
    }),
    cognitoUser: new CognitoUser({
      Username: config.cognito.username,
      Pool: new CognitoUserPool({
        UserPoolId: config.cognito.userPoolId,
        ClientId: config.cognito.clientId,
      }),
    }),
    token: null,
  };

  async function loadTokensFromDynamoDB(): Promise<AuthTokens | null> {
    try {
      if (state.token) {
        return state.token;
      }
      const response = await dynamoClient.send(
        new GetCommand({
          TableName: config.dynamodb.tableName,
          Key: {
            service: SERVICE_NAME,
            key: config.cognito.username,
          },
        })
      );

      if (!response.Item) {
        console.log('[Auth] No tokens found in DynamoDB');
        return null;
      }

      const item = response.Item as StoredTokens;
      const now = Date.now();

      if (item.expiresAt <= now) {
        console.log('[Auth] Tokens in DynamoDB are expired');
        return null;
      }

      console.log(
        '[Auth] Loaded tokens from DynamoDB (expires in',
        Math.round((item.expiresAt - now) / 1000 / 60),
        'minutes)'
      );
      state.token = item;
      return {
        idToken: item.idToken,
        accessToken: item.accessToken,
        refreshToken: item.refreshToken,
        expiresAt: item.expiresAt,
      };
    } catch (error) {
      console.error('[Auth] Failed to load tokens from DynamoDB:', error);
      return null;
    }
  }

  async function saveTokensToDynamoDB(tokens: AuthTokens): Promise<void> {
    try {
      const item: StoredTokens = {
        service: SERVICE_NAME,
        key: config.cognito.username,
        ...tokens,
      };

      await dynamoClient.send(
        new PutCommand({
          TableName: config.dynamodb.tableName,
          Item: item,
        })
      );

      console.log('[Auth] Saved tokens to DynamoDB');
    } catch (error) {
      console.error('[Auth] Failed to save tokens to DynamoDB:', error);
    }
  }

  async function getTokens(): Promise<AuthTokens> {
    const cachedTokens = await loadTokensFromDynamoDB();
    if (cachedTokens) {
      const now = Date.now();
      const bufferTime = 5 * 60 * 1000;

      if (cachedTokens.expiresAt > now + bufferTime) {
        console.log(
          '[Auth] Using cached tokens (valid for',
          Math.round((cachedTokens.expiresAt - now) / 1000 / 60),
          'more minutes)'
        );
        return cachedTokens;
      }

      console.log('[Auth] Access token expiring soon, refreshing...');
      try {
        return await refreshWithToken(cachedTokens.refreshToken);
      } catch (error) {
        console.log(
          '[Auth] Refresh failed, re-authenticating:',
          error instanceof Error ? error.message : 'Unknown error'
        );
      }
    }

    console.log('[Auth] No valid tokens, authenticating...');
    return authenticate();
  }

  function authenticate(): Promise<AuthTokens> {
    return new Promise((resolve, reject) => {
      const authenticationDetails = new AuthenticationDetails({
        Username: config.cognito.username,
        Password: config.cognito.password,
      });

      state.cognitoUser.authenticateUser(authenticationDetails, {
        onSuccess: async (result: CognitoUserSession) => {
          const tokens: AuthTokens = {
            idToken: result.getIdToken().getJwtToken(),
            accessToken: result.getAccessToken().getJwtToken(),
            refreshToken: result.getRefreshToken().getToken(),
            expiresAt: Date.now() + TOKEN_EXPIRATION_TIME,
          };
          state.token = {
            service: SERVICE_NAME,
            key: config.cognito.username,
            ...tokens,
          };
          await saveTokensToDynamoDB(tokens);
          console.log('[Auth] Authentication successful, tokens saved to DynamoDB');
          resolve(tokens);
        },
        onFailure: (err) => {
          reject(new Error(`Authentication failed: ${err.message}`));
        },
      });
    });
  }

  function refreshWithToken(refreshToken: string): Promise<AuthTokens> {
    return new Promise((resolve, reject) => {
      const cognitoRefreshToken = new CognitoRefreshToken({ RefreshToken: refreshToken });

      state.cognitoUser.refreshSession(cognitoRefreshToken, async (err, session: CognitoUserSession) => {
        if (err) {
          reject(new Error(`Token refresh failed: ${err.message}`));
          return;
        }

        const tokens: AuthTokens = {
          idToken: session.getIdToken().getJwtToken(),
          accessToken: session.getAccessToken().getJwtToken(),
          refreshToken: session.getRefreshToken().getToken(),
          expiresAt: Date.now() + TOKEN_EXPIRATION_TIME,
        };
        state.token = {
          service: SERVICE_NAME,
          key: config.cognito.username,
          ...tokens,
        };
        await saveTokensToDynamoDB(tokens);
        console.log('[Auth] Token refresh successful, updated DynamoDB');
        resolve(tokens);
      });
    });
  }

  async function refreshTokens(): Promise<AuthTokens> {
    const cachedTokens = await loadTokensFromDynamoDB();

    if (cachedTokens?.refreshToken) {
      try {
        return await refreshWithToken(cachedTokens.refreshToken);
      } catch (error) {
        console.log('[Auth] Refresh failed, re-authenticating');
      }
    }
    return authenticate();
  }

  return {
    getTokens,
    authenticate,
    refreshTokens,
    SERVICE_NAME,
    KEY,
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
