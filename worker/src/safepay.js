import { HttpError, hmacHex, safeEqual } from './util.js';

const API = { sandbox: 'https://sandbox.api.getsafepay.com', production: 'https://api.getsafepay.com' };
const CHECKOUT = { sandbox: 'https://sandbox.api.getsafepay.com/components', production: 'https://www.getsafepay.com/components' };

const envName = (env) => (env.SAFEPAY_ENV === 'production' ? 'production' : 'sandbox');

/** Step 1 (server side): create a payment tracker. Secret keys never reach the browser. */
export async function createTracker(env, { amount, currency }) {
  const e = envName(env);
  const value = env.SAFEPAY_AMOUNT_UNIT === 'minor' ? Math.round(amount * 100) : Number(amount.toFixed(2));
  const res = await fetch(`${API[e]}/order/v1/init`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client: env.SAFEPAY_API_KEY, amount: value, currency, environment: e }),
  });
  const body = await res.json().catch(() => ({}));
  const token = body?.data?.token;
  if (!res.ok || !token) { console.error('Safepay init failed', res.status, JSON.stringify(body)); throw new HttpError(502, 'Payment provider error. Please try again.'); }
  return token;
}

/** Step 2: hosted checkout URL the customer is redirected to. */
export function checkoutUrl(env, { tracker, orderId }) {
  const e = envName(env);
  const p = new URLSearchParams({
    env: e, beacon: tracker, source: 'custom', order_id: orderId,
    redirect_url: `${env.API_ORIGIN}/api/payment/return?order_id=${encodeURIComponent(orderId)}`,
    cancel_url: `${env.API_ORIGIN}/api/payment/cancel?order_id=${encodeURIComponent(orderId)}`,
  });
  return `${CHECKOUT[e]}?${p}`;
}

/** Redirect signature: HMAC-SHA256(tracker) keyed with the merchant secret key. */
export async function verifyRedirectSignature(env, tracker, sig) {
  if (!tracker || !sig) return false;
  return safeEqual(await hmacHex('SHA-256', env.SAFEPAY_SECRET_KEY, tracker), String(sig).toLowerCase());
}

/** Webhook: X-SFPY-SIGNATURE = HMAC-SHA512(raw body) keyed with the webhook shared secret. */
export async function verifyWebhookSignature(env, rawBody, header) {
  if (!header || !env.SAFEPAY_WEBHOOK_SECRET) return false;
  return safeEqual(await hmacHex('SHA-512', env.SAFEPAY_WEBHOOK_SECRET, rawBody), String(header).toLowerCase());
}

const deepFind = (o, key) => {
  if (!o || typeof o !== 'object') return undefined;
  if (typeof o[key] === 'string') return o[key];
  for (const v of Object.values(o)) { const r = deepFind(v, key); if (r) return r; }
};
/** Extract tracker + paid flag from a webhook payload (payload shape must be confirmed in sandbox). */
export function parseWebhook(payload) {
  const tracker = deepFind(payload, 'tracker') || deepFind(payload, 'token');
  const state = String(deepFind(payload, 'state') || deepFind(payload, 'status') || '').toLowerCase();
  const type = String(payload?.type || payload?.event || '').toLowerCase();
  const paid = ['paid', 'tracker_ended', 'completed', 'success'].includes(state) || type.includes('payment:created') || type.includes('payment.success');
  return { tracker, paid };
}
