import { HttpError, uid, now, readJson, hmacHex, safeEqual } from './util.js';
import { readSheet, appendRow, updateRow, googleToken } from './sheets.js';
import { loadCatalog } from './catalog.js';
import * as safepay from './safepay.js';
import { sendEmail, orderEmail } from './email.js';

const downloadSig = (env, id) => hmacHex('SHA-256', env.DOWNLOAD_SECRET, id).then((h) => h.slice(0, 40));
export const downloadUrl = async (env, id) => `${env.API_ORIGIN}/api/download/${id}.${await downloadSig(env, id)}`;

export async function createCheckout(req, env, user) {
  const body = await readJson(req);
  const ids = [...new Set(Array.isArray(body.items) ? body.items.map(String) : [])];
  if (!ids.length || ids.length > 20) throw new HttpError(400, 'Your cart is empty or too large');
  const { products } = await loadCatalog(env);
  const items = ids.map((id) => products.find((p) => p.id === id));
  if (items.some((p) => !p)) throw new HttpError(400, 'One or more products are no longer available');
  if (items.some((p) => p.isDemo)) throw new HttpError(400, 'Demo products cannot be purchased');
  // Price is ALWAYS recomputed on the server; client-supplied prices are ignored.
  const amount = Math.round(items.reduce((s, p) => s + p.finalPrice, 0) * 100) / 100;
  if (amount <= 0) throw new HttpError(400, 'Invalid order total');

  const orderId = uid('ord');
  const tracker = await safepay.createTracker(env, { amount, currency: env.CURRENCY || 'PKR' });
  await appendRow(env, 'Orders', {
    order_id: orderId, customer_name: user.name, customer_email: user.email, product_ids: ids.join(','),
    amount, payment_status: 'pending', transaction_id: tracker, created_at: now(), currency: env.CURRENCY || 'PKR', paid_at: '',
  });
  return { orderId, url: safepay.checkoutUrl(env, { tracker, orderId }) };
}

async function findOrder(env, orderId) {
  const { rows } = await readSheet(env, 'Orders'); // never cached: payment state must be fresh
  return rows.find((o) => o.order_id === orderId);
}

/** Idempotent: safe to call from both the redirect and the webhook. */
export async function fulfillOrder(env, ctx, order) {
  const fresh = await findOrder(env, order.order_id);
  if (!fresh || fresh.payment_status === 'paid') return false;          // duplicate processing guard
  await updateRow(env, 'Orders', fresh._row, { ...fresh, payment_status: 'paid', paid_at: now() });

  const days = Number(env.DOWNLOAD_EXPIRY_DAYS) || 30, max = Number(env.MAX_DOWNLOADS) || 5;
  const existing = (await readSheet(env, 'Downloads')).rows.filter((d) => d.order_id === fresh.order_id);
  const prods = (await readSheet(env, 'Products')).rows;
  const links = [];
  for (const pid of String(fresh.product_ids).split(',').filter(Boolean)) {
    let d = existing.find((x) => x.product_id === pid);
    if (!d) {
      d = { download_id: uid('dl'), order_id: fresh.order_id, product_id: pid, customer_email: fresh.customer_email,
        download_status: 'active', expiry_date: new Date(Date.now() + days * 86400_000).toISOString(),
        download_count: 0, max_downloads: max, created_at: now() };
      await appendRow(env, 'Downloads', d);
    }
    links.push({ title: prods.find((p) => p.product_id === pid)?.title || pid, url: await downloadUrl(env, d.download_id) });
  }
  const mail = sendEmail(env, {
    to: fresh.customer_email, subject: `Your PatternNest order ${fresh.order_id}`,
    html: orderEmail(env, { name: fresh.customer_name, orderId: fresh.order_id, items: links, total: fresh.amount, currency: fresh.currency, expiryDays: days }),
  });
  ctx ? ctx.waitUntil(mail) : await mail;
  return true;
}

export async function paymentReturn(env, ctx, url) {
  const orderId = url.searchParams.get('order_id') || '';
  const tracker = url.searchParams.get('tracker') || '', sig = url.searchParams.get('sig') || '';
  const order = await findOrder(env, orderId);
  let status = 'pending';
  if (order && tracker === order.transaction_id && (await safepay.verifyRedirectSignature(env, tracker, sig))) {
    await fulfillOrder(env, ctx, order); status = 'paid';
  } else if (order?.payment_status === 'paid') status = 'paid';
  // If the signature is missing/invalid we do NOT mark paid; the verified webhook will.
  return Response.redirect(`${env.SITE_URL}/account.html?order=${encodeURIComponent(orderId)}&status=${status}#orders`, 302);
}

export async function paymentCancel(env, url) {
  const order = await findOrder(env, url.searchParams.get('order_id') || '');
  if (order?.payment_status === 'pending') await updateRow(env, 'Orders', order._row, { ...order, payment_status: 'cancelled' });
  return Response.redirect(`${env.SITE_URL}/cart.html?cancelled=1`, 302);
}

export async function paymentWebhook(req, env, ctx) {
  const raw = await req.text();
  if (!(await safepay.verifyWebhookSignature(env, raw, req.headers.get('x-sfpy-signature')))) throw new HttpError(401, 'Invalid signature');
  let payload; try { payload = JSON.parse(raw); } catch { throw new HttpError(400, 'Bad payload'); }
  const { tracker, paid } = safepay.parseWebhook(payload);
  if (!tracker) return { ok: true, ignored: true };
  const { rows } = await readSheet(env, 'Orders');
  const order = rows.find((o) => o.transaction_id === tracker);
  if (order && paid) await fulfillOrder(env, ctx, order);
  return { ok: true };
}

export async function myOrders(env, user) {
  const { rows } = await readSheet(env, 'Orders');
  const { products } = await loadCatalog(env);
  return rows.filter((o) => o.customer_email.toLowerCase() === user.email.toLowerCase())
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
    .map((o) => ({ id: o.order_id, amount: Number(o.amount), currency: o.currency, status: o.payment_status, date: o.created_at,
      items: String(o.product_ids).split(',').map((id) => products.find((p) => p.id === id)?.title || 'Product') }));
}

export async function myDownloads(env, user) {
  const [dl, prods] = await Promise.all([readSheet(env, 'Downloads'), readSheet(env, 'Products')]);
  const out = [];
  for (const d of dl.rows.filter((x) => x.customer_email.toLowerCase() === user.email.toLowerCase())) {
    const expired = Date.parse(d.expiry_date) < Date.now(), used = Number(d.download_count) >= Number(d.max_downloads);
    out.push({ id: d.download_id, title: prods.rows.find((p) => p.product_id === d.product_id)?.title || 'Product',
      expires: d.expiry_date, remaining: Math.max(0, Number(d.max_downloads) - Number(d.download_count)),
      active: d.download_status === 'active' && !expired && !used, url: await downloadUrl(env, d.download_id) });
  }
  return out;
}

export async function serveDownload(env, ctx, param) {
  const i = param.lastIndexOf('.');
  const id = param.slice(0, i), sig = param.slice(i + 1);
  if (i < 1 || !safeEqual(await downloadSig(env, id), sig)) throw new HttpError(403, 'Invalid download link');
  const d = (await readSheet(env, 'Downloads')).rows.find((x) => x.download_id === id);
  if (!d || d.download_status !== 'active') throw new HttpError(403, 'This download is not available');
  if (Date.parse(d.expiry_date) < Date.now()) throw new HttpError(410, 'This download link has expired. Contact support to renew it.');
  if (Number(d.download_count) >= Number(d.max_downloads)) throw new HttpError(429, 'Download limit reached');
  const order = await findOrder(env, d.order_id);
  if (!order || order.payment_status !== 'paid') throw new HttpError(403, 'Payment not verified');
  const prod = (await readSheet(env, 'Products')).rows.find((p) => p.product_id === d.product_id);
  if (!prod?.pdf_file_id) throw new HttpError(404, 'File not found');

  const token = await googleToken(env);
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(prod.pdf_file_id)}?alt=media`, { headers: { authorization: `Bearer ${token}` } });
  if (!res.ok) { console.error('Drive error', res.status); throw new HttpError(502, 'File temporarily unavailable'); }
  ctx.waitUntil(updateRow(env, 'Downloads', d._row, { ...d, download_count: Number(d.download_count) + 1 }));
  return new Response(res.body, { headers: {
    'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${(prod.slug || 'pattern').replace(/[^\w-]/g, '')}.pdf"`,
    'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' } });
}
