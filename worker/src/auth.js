import { HttpError, b64url, b64urlToBytes, enc, hmac, safeEqual, isEmail, str, uid, now, readJson } from './util.js';
import { readSheet, appendRow } from './sheets.js';

const PBKDF2_ITER = 100000; // Workers WebCrypto max

async function hashPassword(password, saltBytes) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: saltBytes, iterations: PBKDF2_ITER }, key, 256);
  return b64url(bits);
}
async function makePasswordRecord(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `${b64url(salt)}.${await hashPassword(password, salt)}`;
}
async function checkPassword(password, record) {
  const [salt, hash] = String(record || '').split('.');
  if (!salt || !hash) return false;
  return safeEqual(await hashPassword(password, b64urlToBytes(salt)), hash);
}

async function signToken(env, payload) {
  const body = b64url(enc.encode(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + 7 * 86400 })));
  return `${body}.${b64url(await hmac('SHA-256', env.JWT_SECRET, body))}`;
}
async function verifyToken(env, token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const expected = b64url(await hmac('SHA-256', env.JWT_SECRET, body));
  if (!safeEqual(sig, expected)) return null;
  try {
    const p = JSON.parse(new TextDecoder().decode(b64urlToBytes(body)));
    return p.exp > Date.now() / 1000 ? p : null;
  } catch { return null; }
}

export const isAdminEmail = (env, email) =>
  String(env.ADMIN_EMAILS || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean).includes(String(email).toLowerCase());

const publicUser = (env, u) => ({ id: u.customer_id, name: u.name, email: u.email, isAdmin: isAdminEmail(env, u.email) });

export async function register(req, env) {
  const b = await readJson(req);
  const name = str(b.name, { min: 2, max: 80, field: 'Name' });
  const email = str(b.email, { min: 3, max: 254, field: 'Email' }).toLowerCase();
  const password = str(b.password, { min: 8, max: 128, field: 'Password' });
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address');
  const { rows } = await readSheet(env, 'Customers');
  if (rows.some((r) => r.email.toLowerCase() === email)) throw new HttpError(409, 'An account with this email already exists');
  const user = { customer_id: uid('cus'), name, email, created_at: now(), password_hash: await makePasswordRecord(password) };
  await appendRow(env, 'Customers', user);
  return { token: await signToken(env, { sub: user.customer_id, email }), user: publicUser(env, user) };
}

export async function login(req, env) {
  const b = await readJson(req);
  const email = str(b.email, { min: 3, max: 254, field: 'Email' }).toLowerCase();
  const password = str(b.password, { min: 1, max: 128, field: 'Password' });
  const { rows } = await readSheet(env, 'Customers');
  const user = rows.find((r) => r.email.toLowerCase() === email);
  // Same message for unknown email / wrong password
  if (!user || !(await checkPassword(password, user.password_hash))) throw new HttpError(401, 'Email or password is incorrect');
  return { token: await signToken(env, { sub: user.customer_id, email }), user: publicUser(env, user) };
}

export async function getUser(req, env) {
  const h = req.headers.get('authorization') || '';
  const p = await verifyToken(env, h.startsWith('Bearer ') ? h.slice(7) : '');
  if (!p) return null;
  const { rows } = await readSheet(env, 'Customers');
  const u = rows.find((r) => r.customer_id === p.sub);
  return u ? publicUser(env, u) : null;
}
export async function requireUser(req, env) {
  const u = await getUser(req, env);
  if (!u) throw new HttpError(401, 'Please sign in');
  return u;
}
export async function requireAdmin(req, env) {
  const u = await requireUser(req, env);
  if (!u.isAdmin) throw new HttpError(403, 'Administrator access required');
  return u;
}
