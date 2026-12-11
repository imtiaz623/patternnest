import { HttpError, json, readJson, str, num, uid, now, isEmail } from './util.js';
import { readSheet, appendRow } from './sheets.js';
import { loadCatalog, publicCategories, listProducts, homeData, productDetail } from './catalog.js';
import * as auth from './auth.js';
import * as orders from './orders.js';
import * as admin from './admin.js';
import { sendEmail } from './email.js';

const cors = (env, req) => {
  const o = req.headers.get('origin');
  return o && o === env.ALLOWED_ORIGIN
    ? { 'access-control-allow-origin': o, 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PUT,DELETE,OPTIONS', vary: 'origin' } : {};
};

async function postReview(req, env, user) {
  const b = await readJson(req);
  const productId = str(b.product_id, { min: 1, max: 40 });
  const rating = Math.round(num(b.rating, { min: 1, max: 5, field: 'Rating' }));
  const text = str(b.review_text, { min: 5, max: 1000, field: 'Review' });
  const { rows: ords } = await readSheet(env, 'Orders');
  const bought = ords.some((o) => o.customer_email.toLowerCase() === user.email.toLowerCase() && o.payment_status === 'paid' && o.product_ids.split(',').includes(productId));
  if (!bought) throw new HttpError(403, 'Only verified buyers can review this product');
  const { rows } = await readSheet(env, 'Reviews');
  if (rows.some((r) => r.product_id === productId && String(r.customer_email).toLowerCase() === user.email.toLowerCase())) throw new HttpError(409, 'You already reviewed this product');
  await appendRow(env, 'Reviews', { review_id: uid('rev'), product_id: productId, customer_name: user.name, customer_email: user.email, rating, review_text: text, status: 'pending', created_at: now() });
  return { ok: true, message: 'Thanks! Your review will appear after approval.' };
}

async function contact(req, env) {
  const b = await readJson(req);
  const name = str(b.name, { min: 2, max: 80, field: 'Name' }), email = str(b.email, { min: 3, max: 254, field: 'Email' });
  const msg = str(b.message, { min: 10, max: 3000, field: 'Message' });
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address');
  if (b.website) return { ok: true }; // honeypot
  const to = String(env.ADMIN_EMAILS).split(',')[0].trim();
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  await sendEmail(env, { to, replyTo: email, subject: `Contact form: ${name}`, html: `<p>${esc(name)} &lt;${esc(email)}&gt;</p><p>${esc(msg).replace(/\n/g, '<br>')}</p>` });
  return { ok: true };
}

async function newsletter(req, env) {
  const b = await readJson(req); const email = str(b.email, { min: 3, max: 254, field: 'Email' }).toLowerCase();
  if (!isEmail(email)) throw new HttpError(400, 'Enter a valid email address');
  const { rows } = await readSheet(env, 'Subscribers');
  if (!rows.some((r) => r.email === email)) await appendRow(env, 'Subscribers', { email, created_at: now() });
  return { ok: true };
}

async function sitemap(env) {
  const { categories, products } = await loadCatalog(env);
  const u = (p, d) => `<url><loc>${env.SITE_URL}${p}</loc>${d ? `<lastmod>${d.slice(0, 10)}</lastmod>` : ''}</url>`;
  const parent = new Map(categories.map((c) => [c.category_id, c]));
  const urls = ['/', '/shop.html', '/categories.html', '/about.html', '/contact.html', '/privacy.html', '/terms.html', '/refund.html'].map((p) => u(p));
  for (const c of categories) urls.push(u(c.parent_category_id ? `/category/${parent.get(c.parent_category_id)?.slug}/${c.slug}` : `/category/${c.slug}`));
  for (const p of products) urls.push(u(`/product/${p.slug}`, p.createdAt));
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`,
    { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}

async function route(req, env, ctx) {
  const url = new URL(req.url), p = url.pathname, m = req.method;
  let x;
  if (p === '/sitemap.xml') return sitemap(env);
  if (p === '/api/health') return json({ ok: true });

  // ---- public catalog ----
  if (p === '/api/categories' && m === 'GET') return json(publicCategories((await loadCatalog(env)).categories), 200, { 'cache-control': 'public, max-age=60' });
  if (p === '/api/home' && m === 'GET') return json(await homeData(env), 200, { 'cache-control': 'public, max-age=60' });
  if (p === '/api/products' && m === 'GET') return json(await listProducts(env, url), 200, { 'cache-control': 'public, max-age=30' });
  if ((x = p.match(/^\/api\/products\/([\w-]+)$/)) && m === 'GET') {
    const d = await productDetail(env, x[1]); if (!d) throw new HttpError(404, 'Product not found'); return json(d);
  }
  if (p === '/api/newsletter' && m === 'POST') return json(await newsletter(req, env));
  if (p === '/api/contact' && m === 'POST') return json(await contact(req, env));

  // ---- auth ----
  if (p === '/api/auth/register' && m === 'POST') return json(await auth.register(req, env), 201);
  if (p === '/api/auth/login' && m === 'POST') return json(await auth.login(req, env));
  if (p === '/api/auth/me' && m === 'GET') return json({ user: await auth.requireUser(req, env) });

  // ---- shopper ----
  if (p === '/api/checkout' && m === 'POST') return json(await orders.createCheckout(req, env, await auth.requireUser(req, env)));
  if (p === '/api/orders' && m === 'GET') return json(await orders.myOrders(env, await auth.requireUser(req, env)));
  if (p === '/api/downloads' && m === 'GET') return json(await orders.myDownloads(env, await auth.requireUser(req, env)));
  if (p === '/api/reviews' && m === 'POST') return json(await postReview(req, env, await auth.requireUser(req, env)), 201);

  // ---- payment ----
  if (p === '/api/payment/return' && m === 'GET') return orders.paymentReturn(env, ctx, url);
  if (p === '/api/payment/cancel' && m === 'GET') return orders.paymentCancel(env, url);
  if (p === '/api/payment/webhook' && m === 'POST') return json(await orders.paymentWebhook(req, env, ctx));
  if ((x = p.match(/^\/api\/download\/([\w.-]+)$/)) && m === 'GET') return orders.serveDownload(env, ctx, x[1]);

  // ---- admin (every route re-checks the admin allowlist) ----
  if (p.startsWith('/api/admin/')) {
    await auth.requireAdmin(req, env);
    if (p === '/api/admin/stats' && m === 'GET') return json(await admin.stats(env));
    if ((x = p.match(/^\/api\/admin\/(products|categories|reviews|customers|orders)$/))) {
      if (m === 'GET') return json(await admin.listAdmin(env, x[1]));
      if (m === 'POST' && x[1] === 'products') return json(await admin.saveProduct(req, env), 201);
      if (m === 'POST' && x[1] === 'categories') return json(await admin.saveCategory(req, env), 201);
    }
    if ((x = p.match(/^\/api\/admin\/products\/([\w-]+)$/))) {
      if (m === 'PUT') return json(await admin.saveProduct(req, env, x[1]));
      if (m === 'DELETE') return json(await admin.deleteProduct(env, x[1]));
    }
    if ((x = p.match(/^\/api\/admin\/categories\/([\w-]+)$/))) {
      if (m === 'PUT') return json(await admin.saveCategory(req, env, x[1]));
      if (m === 'DELETE') return json(await admin.deleteCategory(env, x[1]));
    }
    if ((x = p.match(/^\/api\/admin\/reviews\/([\w-]+)$/)) && m === 'PUT') return json(await admin.moderateReview(req, env, x[1]));
  }
  throw new HttpError(404, 'Not found');
}

export default {
  async fetch(req, env, ctx) {
    const c = cors(env, req);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: c });
    try {
      const res = await route(req, env, ctx);
      if (res.status >= 300 && res.status < 400) return res;
      const out = new Response(res.body, res); Object.entries(c).forEach(([k, v]) => out.headers.set(k, v)); return out;
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status, c);
      console.error(e); return json({ error: 'Something went wrong. Please try again.' }, 500, c);
    }
  },
};
