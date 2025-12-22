import 'dotenv/config';
import { ddbGet, ddbPut } from '../../utils/db.js';
import type { Config } from '../../config/index.js';

type TeslaConfig = Config['tesla'];

type Token = {
  access_token: string;
  refresh_token: string;
  expiration: number;
};

type TokenExchangeResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
};

type TokenRow = Token & { username: string };

export function getAuthURL(config: TeslaConfig, state: string) {
  const redirectUrl = `https://${config.domain}/tesla-callback`;
  const params = new URLSearchParams({
    client_id: config.clientId,
    locale: config.locale,
    prompt: 'login',
    redirect_uri: redirectUrl,
    response_type: 'code',
    scope: config.scope,
    state,
  });
  return `https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3/authorize?${params.toString()}`;
}

export async function doTokenExchange(config: TeslaConfig, code: string): Promise<Token> {
  const redirectUrl = `https://${config.domain}/tesla-callback`;
  const req = await fetch('https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      audience: config.audience,
      redirect_uri: redirectUrl,
    }),
  });
  const json = (await req.json()) as TokenExchangeResponse;
  if (!req.ok) throw new Error(`${req.status}: ${JSON.stringify(json)}`);
  return {
    access_token: json.access_token,
    refresh_token: json.refresh_token,
    expiration: Math.floor(Date.now() / 1000) + json.expires_in,
  };
}

export async function doRefresh(config: TeslaConfig, refresh_token: string): Promise<Token> {
  const req = await fetch('https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: config.clientId,
      refresh_token,
    }),
  });
  const json = (await req.json()) as TokenExchangeResponse;
  if (!req.ok) throw new Error(`${req.status}: ${JSON.stringify(json)}`);
  return {
    access_token: json.access_token,
    refresh_token: json.refresh_token,
    expiration: Math.floor(Date.now() / 1000) + json.expires_in,
  };
}

export async function getUsername(config: TeslaConfig, accessToken: string) {
  const req = await fetch(`${config.audience}/api/1/users/me`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json = (await req.json()) as { response: { email: string } };
  if (!req.ok) throw new Error(`${req.status}: ${JSON.stringify(json)}`);
  return json.response.email;
}

export async function doRegister(config: TeslaConfig) {
  const partnerTokenResp = await fetch('https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: config.clientId,
      client_secret: config.clientSecret,
      scope: config.scope,
      audience: config.audience,
    }),
  });
  const partnerJson = (await partnerTokenResp.json()) as { access_token: string };
  if (!partnerTokenResp.ok) throw new Error(`${partnerTokenResp.status}: ${JSON.stringify(partnerJson)}`);
  const partnerToken = partnerJson.access_token;

  const req = await fetch(`${config.audience}/api/1/partner_accounts`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${partnerToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ domain: config.domain }),
  });
  const json = await req.json();
  if (!req.ok) throw new Error(`${req.status}: ${JSON.stringify(json)}`);
}

export async function getTeslaSiteId(config: TeslaConfig, accessToken: string) {
  const req = await fetch(`${config.audience}/api/1/products`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json = (await req.json()) as { response: Array<{ energy_site_id?: string }> };
  if (!req.ok) throw new Error(`${req.status}: ${JSON.stringify(json)}`);
  const first = json.response[0];
  if (!first?.energy_site_id) throw new Error('No energy_site_id found in products response');
  return first.energy_site_id;
}

//grid_import_export
export async function gridImportExport({
  config,
  accessToken,
  siteId,
  gridImportExport,
}: {
  config: TeslaConfig;
  accessToken: string;
  siteId: string;
  gridImportExport: {
    //Allow/disallow charging from the grid and exporting energy to the grid.
    disallow_charge_grid: boolean;
  };
}) {
  const req = await fetch(`${config.audience}/api/1/energy_sites/${siteId}/grid_import_export`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(gridImportExport),
  });
  console.log({ siteId }, { accessToken }, await req.text());
  // console.log(req.status, req.statusText, await req.text());
  const json = await req.json();
  if (!req.ok) throw new Error(`${req.status}: ${JSON.stringify(json)}`);
  return json;
}
export async function operation({
  config,
  accessToken,
  siteId,
  operation,
}: {
  config: TeslaConfig;
  accessToken: string;
  siteId: string;
  operation: {
    default_real_mode: 'self_consumption' | 'autonomous';
  };
}) {
  const req = await fetch(`${config.audience}/api/1/energy_sites/${siteId}/operation`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(operation),
  });
  console.log({ siteId }, { accessToken }, await req.text());
  // console.log(req.status, req.statusText, await req.text());
  const json = await req.json();
  if (!req.ok) throw new Error(`${req.status}: ${JSON.stringify(json)}`);
  return json;
}

export async function adjustBackupReservePercent({
  config,
  accessToken,
  siteId,
  backupReservePercent,
}: {
  config: TeslaConfig;
  accessToken: string;
  siteId: string;
  backupReservePercent: number;
}) {
  const req = await fetch(`${config.audience}/api/1/energy_sites/${siteId}/backup`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ backup_reserve_percent: backupReservePercent }),
  });
  const json = await req.json();
  if (!req.ok) throw new Error(`${req.status}: ${JSON.stringify(json)}`);
}

export async function getTeslaSiteInfo({
  config,
  accessToken,
  siteId,
}: {
  config: TeslaConfig;
  accessToken: string;
  siteId: string;
}) {
  const req = await fetch(`${config.audience}/api/1/energy_sites/${siteId}/site_info`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json = await req.json();
  if (!req.ok) throw new Error(`${req.status}: ${JSON.stringify(json)}`);
  return json as {
    response: {
      id: string;
      site_name: string;
      backup_reserve_percent: number;
    };
  };
}

export async function getBatteryLiveStatus({
  config,
  accessToken,
  siteId,
}: {
  config: TeslaConfig;
  accessToken: string;
  siteId: string;
}) {
  const req = await fetch(`${config.audience}/api/1/energy_sites/${siteId}/live_status`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const json = await req.json();
  if (!req.ok) throw new Error(`${req.status}: ${JSON.stringify(json)}`);

  return json as {
    response: {
      solar_power: number;
      percentage_charged: number;
      battery_power: number;
      load_power: number;
      grid_status: string;
      grid_power: number;
      generator_power: number;
      island_status: string;
      storm_mode_active: boolean;
      timestamp: string;
    };
  };
}

export async function getToken(
  config: TeslaConfig,
  username: string
): Promise<{ access_token: string; refresh_token: string; username: string; expiration: number } | 'NO_TOKEN'> {
  let userToken = await ddbGet<TokenRow>(config.tokensTable, { username });

  if (!userToken) {
    return 'NO_TOKEN';
  }

  if (userToken.expiration < Date.now() / 1000 + 3600) {
    const newToken = await doRefresh(config, userToken.refresh_token);
    userToken = { username: userToken.username, ...newToken };
  }

  // save the access_token and refresh_token to the database
  await ddbPut(config.tokensTable, {
    username,
    access_token: userToken.access_token,
    refresh_token: userToken.refresh_token,
    expiration: userToken.expiration,
  });
  return userToken;
}
