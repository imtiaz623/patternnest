// Offline end-to-end test of the Worker logic against an in-memory fake of Google Sheets/Drive/Safepay/Resend.
// Run: node test/flow.test.mjs      (Node 18+)
import { generateKeyPairSync, createHmac } from 'node:crypto';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

const HEAD = {
  Products: 'product_id,title,slug,description,price,sale_price,category_id,subcategory_id,image_url,pdf_file_id,status,created_at,gallery_urls,sizes,skill_level,materials,specifications,file_format,is_demo',
  Categories: 'category_id,category_name,slug,parent_category_id,image_url,status',
  Orders: 'order_id,customer_name,customer_email,product_ids,amount,payment_status,transaction_id,created_at,currency,paid_at',
  Customers: 'customer_id,name,email,created_at,password_hash',
  Downloads: 'download_id,order_id,product_id,customer_email,download_status,expiry_date,download_count,max_downloads,created_at',
  Subscribers: 'email,created_at',
  Reviews: 'review_id,product_id,customer_name,customer_email,rating,review_text,status,created_at',
};
const db = Object.fromEntries(Object.entries(HEAD).map(([k, v]) => [k, [v.split(',')]]));
db.Categories.push(['c01', 'Womens', 'womens', '', '', 'active'], ['c01s01', 'Dresses', 'dresses', 'c01', '', 'active']);
db.Products.push(['p1', 'Test Dress', 'test-dress', 'desc', '1000', '800', 'c01', 'c01s01', '', 'DRIVEFILEID12345', 'published', new Date().toISOString(), '', 'S|M', 'Beginner', 'Cotton', 'Pages: 10', 'PDF', 'FALSE']);
db.Products.push(['p2', '[DEMO] Demo', 'demo', 'd', '500', '', 'c01', 'c01s01', '', '', 'published', new Date().toISOString(), '', '', '', '', '', 'PDF', 'TRUE']);

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const env = {
  SITE_URL: 'https://shop.test', API_ORIGIN: 'https://shop.test', ADMIN_EMAILS: 'admin@test.com', CURRENCY: 'PKR',
  SAFEPAY_ENV: 'sandbox', SAFEPAY_API_KEY: 'sec_x', SAFEPAY_SECRET_KEY: 'shh', SAFEPAY_WEBHOOK_SECRET: 'whsec',
  JWT_SECRET: 'jwt', DOWNLOAD_SECRET: 'dl', RESEND_API_KEY: 'k', MAIL_FROM: 'a@b.c', SHEET_ID: 'S',
  GOOGLE_SERVICE_ACCOUNT_EMAIL: 'sa@x', GOOGLE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }),
};
const emails = []; let safepayInits = 0;
globalThis.fetch = async (input, init = {}) => {
  const url = String(input), body = init.body && typeof init.body === 'string' ? init.body : '';
  const ok = (o) => new Response(JSON.stringify(o), { status: 200 });
  if (url.includes('oauth2.googleapis.com')) return ok({ access_token: 'tok', expires_in: 3600 });
  if (url.includes('sandbox.api.getsafepay.com/order/v1/init')) { safepayInits++; return ok({ data: { token: 'track_' + safepayInits } }); }
  if (url.includes('api.resend.com')) { emails.push(JSON.parse(body)); return ok({ id: 1 }); }
  if (url.includes('googleapis.com/drive')) return new Response('%PDF-fake', { status: 200 });
  const m = decodeURIComponent(url).match(/values\/([A-Za-z]+)!?([^?]*)/);
  if (m) {
    const [, sheet, rng] = m;
    if (url.includes(':append')) { db[sheet].push(JSON.parse(body).values[0].map(String)); return ok({}); }
    if (init.method === 'PUT') { const r = Number(rng.match(/A(\d+):/)[1]); db[sheet][r - 1] = JSON.parse(body).values[0].map(String); return ok({}); }
    return ok({ values: db[sheet] });
  }
  throw new Error('Unmocked fetch ' + url);
};
const ctx = { waitUntil: (p) => p };
const call = async (path, { method = 'GET', body, token, headers = {} } = {}) => {
  const res = await worker.fetch(new Request('https://shop.test' + path, { method, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...headers } }), env, ctx);
  return res;
};
const j = async (r) => r.json();
let n = 0; const ok = (name) => console.log(`  ✓ ${++n}. ${name}`);

// catalog
let r = await j(await call('/api/products')); assert.equal(r.total, 2); assert.ok(!JSON.stringify(r).includes('DRIVEFILEID')); ok('catalog lists products and never leaks pdf_file_id');
r = await j(await call('/api/products?q=test&sort=price_asc')); assert.equal(r.total, 1); ok('live search works');
r = await j(await call('/api/categories')); assert.equal(r[0].children[0].slug, 'dresses'); ok('categories + subcategories are dynamic');

// auth
assert.equal((await call('/api/checkout', { method: 'POST', body: { items: ['p1'] } })).status, 401); ok('checkout requires login');
r = await j(await call('/api/auth/register', { method: 'POST', body: { name: 'Ali', email: 'ali@test.com', password: 'password123' } })); const tok = r.token; assert.ok(tok);
assert.equal((await call('/api/auth/register', { method: 'POST', body: { name: 'Ali', email: 'ali@test.com', password: 'password123' } })).status, 409); ok('register + duplicate email rejected');
assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'ali@test.com', password: 'wrongpass1' } })).status, 401);
assert.equal((await call('/api/auth/login', { method: 'POST', body: { email: 'ali@test.com', password: 'password123' } })).status, 200); ok('login accepts correct and rejects wrong password');
assert.ok(!JSON.stringify(db.Customers).includes('password123')); ok('password stored only as PBKDF2 hash');
assert.equal((await call('/api/admin/stats', { token: tok })).status, 403); ok('non-admin blocked from admin API');

// checkout
assert.equal((await call('/api/checkout', { method: 'POST', token: tok, body: { items: ['p2'] } })).status, 400); ok('demo products cannot be bought');
r = await j(await call('/api/checkout', { method: 'POST', token: tok, body: { items: ['p1'], price: 1 } }));
assert.ok(r.url.includes('beacon=track_1')); const orderId = r.orderId;
assert.equal(db.Orders[1][4], '800'); assert.equal(db.Orders[1][5], 'pending'); ok('order created pending with server-computed sale price (client price ignored)');

// return without valid signature must NOT mark paid
await call(`/api/payment/return?order_id=${orderId}&tracker=track_1&sig=bad`);
assert.equal(db.Orders[1][5], 'pending'); ok('invalid redirect signature does not mark order paid');
// download before payment denied
assert.equal(db.Downloads.length, 1); ok('no download rows exist before verified payment');

// valid webhook marks paid; replay doesn't duplicate
const payload = JSON.stringify({ type: 'payment:created', data: { notification: { tracker: 'track_1', state: 'PAID' } } });
const hook = (sig) => call('/api/payment/webhook', { method: 'POST', body: payload, headers: { 'x-sfpy-signature': sig } });
assert.equal((await hook('00')).status, 401); ok('webhook with bad signature rejected');
const good = createHmac('sha512', 'whsec').update(payload).digest('hex');
assert.equal((await hook(good)).status, 200); assert.equal(db.Orders[1][5], 'paid');
assert.equal((await hook(good)).status, 200); assert.equal(db.Downloads.length, 2); assert.equal(emails.length, 1); ok('verified webhook marks paid once; replay creates no duplicate download/email');

// redirect with valid sig after paid is idempotent
const sig = createHmac('sha256', 'shh').update('track_1').digest('hex');
const rr = await call(`/api/payment/return?order_id=${orderId}&tracker=track_1&sig=${sig}`); assert.equal(rr.status, 302); assert.equal(db.Downloads.length, 2); ok('valid redirect signature is idempotent');

// my downloads + secure download
const dls = await j(await call('/api/downloads', { token: tok })); assert.equal(dls.length, 1);
const link = new URL(dls[0].url).pathname;
assert.equal((await call(link.slice(0, -2) + 'zz')).status, 403); ok('tampered download link rejected');
let d = await call(link); assert.equal(d.status, 200); assert.equal(await d.text(), '%PDF-fake'); assert.equal(db.Downloads[1][6], '1'); ok('valid link streams PDF and counts download');
db.Downloads[1][6] = '5'; assert.equal((await call(link)).status, 429); db.Downloads[1][6] = '0'; ok('download limit enforced');
db.Downloads[1][5] = new Date(Date.now() - 1000).toISOString(); assert.equal((await call(link)).status, 410); ok('expired link refused');

// reviews: only buyers, goes to pending
r = await call('/api/reviews', { method: 'POST', token: tok, body: { product_id: 'p1', rating: 5, review_text: 'Great pattern' } }); assert.equal(r.status, 201); assert.equal(db.Reviews[1][6], 'pending'); ok('verified buyer review saved as pending');
const bob = await j(await call('/api/auth/register', { method: 'POST', body: { name: 'Bob', email: 'bob@test.com', password: 'password123' } }));
assert.equal((await call('/api/reviews', { method: 'POST', token: bob.token, body: { product_id: 'p1', rating: 5, review_text: 'Great pattern' } })).status, 403); ok('non-buyer cannot review');

// admin
const adm = await j(await call('/api/auth/register', { method: 'POST', body: { name: 'Admin', email: 'admin@test.com', password: 'password123' } }));
r = await j(await call('/api/admin/stats', { token: adm.token })); assert.equal(r.completedPayments, 1); assert.equal(r.totalRevenue, 800); ok('admin stats');
r = await call('/api/admin/products', { method: 'POST', token: adm.token, body: { title: 'New Top', price: 900, category_id: 'c01', subcategory_id: 'c01s01', pdf_file_id: 'ABCDEFGHIJKLMN', status: 'published' } }); assert.equal(r.status, 201); ok('admin can add product');
r = await call('/api/admin/products', { method: 'POST', token: adm.token, body: { title: 'Bad', price: 900, category_id: 'c01', subcategory_id: 'nope', pdf_file_id: 'ABCDEFGHIJKLMN' } }); assert.equal(r.status, 400); ok('admin product validation rejects bad subcategory');
r = await j(await call('/api/admin/customers', { token: adm.token })); assert.ok(!JSON.stringify(r).includes('password_hash') || !r[0].password_hash); ok('customer list hides password hashes');
assert.equal((await call('/api/newsletter', { method: 'POST', body: { email: 'x@test.com' } })).status, 200); await call('/api/newsletter', { method: 'POST', body: { email: 'x@test.com' } });
assert.equal(db.Subscribers.length, 2); assert.equal((await call('/api/newsletter', { method: 'POST', body: { email: 'bad' } })).status, 400); ok('newsletter validates and de-duplicates');
r = await call('/sitemap.xml'); assert.ok((await r.text()).includes('/product/test-dress')); ok('sitemap lists products');
console.log(`\nAll ${n} checks passed (offline mocks, NOT live Google/Safepay).`);
