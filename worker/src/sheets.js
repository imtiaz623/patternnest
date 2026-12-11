import { enc, b64url } from './util.js';

let tokenCache = { token: null, exp: 0 };
const headerCache = {};

function pemToBuf(pem) {
  const b64 = pem.replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer;
}

export async function googleToken(env) {
  const t = Math.floor(Date.now() / 1000);
  if (tokenCache.token && tokenCache.exp - 60 > t) return tokenCache.token;
  const header = b64url(enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' })));
  const claim = b64url(enc.encode(JSON.stringify({
    iss: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    scope: 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.readonly',
    aud: 'https://oauth2.googleapis.com/token', iat: t, exp: t + 3600,
  })));
  const key = await crypto.subtle.importKey('pkcs8', pemToBuf(env.GOOGLE_PRIVATE_KEY),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = b64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(`${header}.${claim}`)));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claim}.${sig}` }),
  });
  if (!res.ok) throw new Error('Google auth failed: ' + (await res.text()));
  const data = await res.json();
  tokenCache = { token: data.access_token, exp: t + (data.expires_in || 3600) };
  return tokenCache.token;
}

async function sheetsFetch(env, path, init = {}) {
  const token = await googleToken(env);
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${env.SHEET_ID}${path}`, {
    ...init, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...(init.headers || {}) },
  });
  if (!res.ok) throw new Error(`Sheets API ${res.status}: ${await res.text()}`);
  return res.json();
}

const colLetter = (n) => { let s = ''; n++; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };

/** Returns { headers, rows } where each row is an object plus _row (1-based sheet row number). */
export async function readSheet(env, name) {
  const data = await sheetsFetch(env, `/values/${encodeURIComponent(name)}!A1:AZ?majorDimension=ROWS`);
  const values = data.values || [];
  const headers = (values[0] || []).map((h) => String(h).trim());
  headerCache[name] = headers;
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const r = values[i]; if (!r || r.every((c) => c === '' || c == null)) continue;
    const o = { _row: i + 1 };
    headers.forEach((h, j) => { o[h] = r[j] ?? ''; });
    rows.push(o);
  }
  return { headers, rows };
}

export async function appendRow(env, name, obj) {
  let headers = headerCache[name];
  if (!headers) headers = (await readSheet(env, name)).headers;
  const row = headers.map((h) => (obj[h] === undefined || obj[h] === null ? '' : obj[h]));
  await sheetsFetch(env, `/values/${encodeURIComponent(name)}!A:A:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, {
    method: 'POST', body: JSON.stringify({ values: [row] }),
  });
}

/** Overwrite a row with the merged object. */
export async function updateRow(env, name, rowNumber, obj) {
  let headers = headerCache[name];
  if (!headers) headers = (await readSheet(env, name)).headers;
  const row = headers.map((h) => (obj[h] === undefined || obj[h] === null ? '' : obj[h]));
  const range = `${name}!A${rowNumber}:${colLetter(headers.length - 1)}${rowNumber}`;
  await sheetsFetch(env, `/values/${encodeURIComponent(range)}?valueInputOption=RAW`, {
    method: 'PUT', body: JSON.stringify({ values: [row] }),
  });
}
