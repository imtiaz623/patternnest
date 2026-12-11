import { api, setToken } from './api.js';
import { $, $$, esc, mountLayout, money, dateStr, authForm, toast } from './ui.js';

let user = await mountLayout();
const root = $('#admin');
if (!user) { root.innerHTML = '<p class="notice">Sign in with an administrator account.</p><div id="auth"></div>'; authForm($('#auth'), () => location.reload()); }
else if (!user.isAdmin) root.innerHTML = '<div class="empty"><h2>Access denied</h2><p>This account is not an administrator.</p></div>';
else start();

const TABS = ['dashboard', 'products', 'categories', 'reviews', 'customers', 'orders'];
let cats = [];
function start() {
  const go = () => { const t = TABS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'dashboard'; draw(t); };
  window.addEventListener('hashchange', go); go();
}
const table = (cols, rows) => `<div class="tablewrap"><table class="data"><thead><tr>${cols.map((c) => `<th>${esc(c.h)}</th>`).join('')}</tr></thead><tbody>${rows.length ? rows.map((r) => `<tr>${cols.map((c) => `<td>${c.f(r)}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${cols.length}" class="muted">Nothing here yet.</td></tr>`}</tbody></table></div>`;
const status = (s) => `<span class="status ${esc(s)}">${esc(s)}</span>`;

async function draw(tab) {
  root.innerHTML = `<div class="tabs">${TABS.map((t) => `<a href="#${t}" class="${t === tab ? 'on' : ''}">${t[0].toUpperCase() + t.slice(1)}</a>`).join('')}</div><div id="pane">Loading…</div>`;
  const pane = $('#pane');
  try { await ({ dashboard, products, categories, reviews, customers, orders })[tab](pane); }
  catch (e) { pane.innerHTML = `<div class="empty">${esc(e.message)}</div>`; if (e.status === 401) { setToken(''); location.reload(); } }
}
async function dashboard(el) {
  const s = await api('/admin/stats');
  const cards = [['Total products', s.totalProducts], ['Total categories', s.totalCategories], ['Total orders', s.totalOrders], ['Total revenue', money(s.totalRevenue)], ['Pending orders', s.pendingOrders], ['Completed payments', s.completedPayments]];
  el.innerHTML = `<div class="stats">${cards.map(([l, v]) => `<div class="stat"><b>${esc(v)}</b>${l}</div>`).join('')}</div>`;
}
const loadCats = async () => { cats = await api('/admin/categories'); return cats; };
const parents = () => cats.filter((c) => !c.parent_category_id && c.status !== 'deleted');
const nameOf = (id) => cats.find((c) => c.category_id === id)?.category_name || id;

async function products(el) {
  await loadCats(); const rows = (await api('/admin/products')).filter((p) => p.status !== 'deleted');
  el.innerHTML = `<p><button class="btn" id="new">Add product</button></p>` + table([
    { h: 'Title', f: (p) => esc(p.title) }, { h: 'Price', f: (p) => money(p.price) + (p.sale_price ? ` <s>${money(p.sale_price)}</s>` : '') },
    { h: 'Category', f: (p) => esc(nameOf(p.category_id)) + ' / ' + esc(nameOf(p.subcategory_id)) }, { h: 'Status', f: (p) => status(p.status) },
    { h: '', f: (p) => `<button class="btn ghost sm" data-edit="${esc(p.product_id)}">Edit</button> <button class="btn danger sm" data-del="${esc(p.product_id)}">Delete</button>` }], rows);
  $('#new').onclick = () => productDialog(null, () => draw('products'));
  el.onclick = async (e) => {
    const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]');
    if (ed) productDialog(rows.find((p) => p.product_id === ed.dataset.edit), () => draw('products'));
    if (del && confirm('Delete this product? It will be hidden from the shop. Past orders keep working.')) { try { await api('/admin/products/' + del.dataset.del, { method: 'DELETE' }); toast('Product deleted'); draw('products'); } catch (x) { toast(x.message); } }
  };
}
function dialog(html) { const d = document.createElement('dialog'); d.innerHTML = html; document.body.appendChild(d); d.showModal(); d.addEventListener('close', () => d.remove()); $$('[data-close]', d).forEach((b) => b.addEventListener('click', () => d.close())); return d; }
const input = (n, l, v = '', extra = '') => `<div class="field"><label for="f-${n}">${l}</label><input id="f-${n}" name="${n}" value="${esc(v)}" ${extra}></div>`;

function productDialog(p, done) {
  p ||= { status: 'draft', file_format: 'PDF', is_demo: 'FALSE' };
  const d = dialog(`<h2>${p.product_id ? 'Edit' : 'Add'} product</h2><form novalidate><div class="fgrid2">
    ${input('title', 'Title', p.title, 'required')}${input('slug', 'URL slug (optional)', p.slug)}${input('price', 'Price', p.price, 'type="number" min="1" step="1" required')}${input('sale_price', 'Sale price (optional)', p.sale_price, 'type="number" min="0" step="1"')}
    <div class="field"><label for="f-category_id">Main category</label><select id="f-category_id" name="category_id" required></select></div>
    <div class="field"><label for="f-subcategory_id">Subcategory</label><select id="f-subcategory_id" name="subcategory_id" required></select></div>
    ${input('image_url', 'Main image URL (https)', p.image_url)}${input('pdf_file_id', 'Google Drive PDF file ID', p.pdf_file_id, 'required')}
    ${input('sizes', 'Sizes (separate with |)', p.sizes)}${input('skill_level', 'Skill level', p.skill_level)}
    ${input('materials', 'Materials (separate with |)', p.materials)}${input('file_format', 'File format', p.file_format)}</div>
    ${input('gallery_urls', 'More image URLs (separate with |)', p.gallery_urls)}${input('specifications', 'Specifications (Key: Value | Key: Value)', p.specifications)}
    <div class="field"><label for="f-description">Description</label><textarea id="f-description" name="description" rows="4">${esc(p.description || '')}</textarea></div>
    <div class="fgrid2"><div class="field"><label for="f-status">Status</label><select id="f-status" name="status"><option value="draft">Draft</option><option value="published">Published</option></select></div>
    <div class="field"><label for="f-is_demo">Demo product (cannot be purchased)</label><select id="f-is_demo" name="is_demo"><option value="FALSE">No</option><option value="TRUE">Yes</option></select></div></div>
    <p class="err" role="alert"></p><button class="btn">Save product</button> <button type="button" class="btn ghost" data-close>Cancel</button></form>`);
  const f = $('form', d), cs = f.category_id, ss = f.subcategory_id;
  const fillSubs = () => { ss.innerHTML = cats.filter((c) => c.parent_category_id === cs.value && c.status !== 'deleted').map((c) => `<option value="${esc(c.category_id)}">${esc(c.category_name)}</option>`).join(''); };
  cs.innerHTML = parents().map((c) => `<option value="${esc(c.category_id)}">${esc(c.category_name)}</option>`).join('');
  cs.value = p.category_id || cs.value; fillSubs(); ss.value = p.subcategory_id || ss.value; cs.onchange = fillSubs;
  f.status.value = p.status; f.is_demo.value = String(p.is_demo).toUpperCase() === 'TRUE' ? 'TRUE' : 'FALSE';
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const err = $('.err', f); err.textContent = '';
    try { await api('/admin/products' + (p.product_id ? '/' + p.product_id : ''), { method: p.product_id ? 'PUT' : 'POST', body: Object.fromEntries(new FormData(f)) }); d.close(); toast('Product saved'); done(); }
    catch (x) { err.textContent = x.message; }
  });
}
async function categories(el) {
  await loadCats(); const rows = cats.filter((c) => c.status !== 'deleted');
  el.innerHTML = `<p><button class="btn" id="new">Add category or subcategory</button></p>` + table([
    { h: 'Name', f: (c) => (c.parent_category_id ? '— ' : '') + esc(c.category_name) }, { h: 'Parent', f: (c) => esc(c.parent_category_id ? nameOf(c.parent_category_id) : '') }, { h: 'Slug', f: (c) => esc(c.slug) }, { h: 'Status', f: (c) => status(c.status || 'active') },
    { h: '', f: (c) => `<button class="btn ghost sm" data-edit="${esc(c.category_id)}">Edit</button> <button class="btn danger sm" data-del="${esc(c.category_id)}">Delete</button>` }],
    [...rows.filter((c) => !c.parent_category_id).flatMap((c) => [c, ...rows.filter((s) => s.parent_category_id === c.category_id)])]);
  const open = (c) => { const d = dialog(`<h2>${c ? 'Edit' : 'Add'} category</h2><form novalidate>${input('category_name', 'Name', c?.category_name, 'required')}${input('slug', 'Slug (optional)', c?.slug)}${input('image_url', 'Image URL (https, optional)', c?.image_url)}
    <div class="field"><label for="f-parent">Parent (leave empty for a main category)</label><select id="f-parent" name="parent_category_id"><option value="">None (main category)</option>${parents().filter((x) => x.category_id !== c?.category_id).map((x) => `<option value="${esc(x.category_id)}">${esc(x.category_name)}</option>`).join('')}</select></div>
    <div class="field"><label for="f-cs">Status</label><select id="f-cs" name="status"><option value="active">Active</option><option value="inactive">Hidden</option></select></div>
    <p class="err" role="alert"></p><button class="btn">Save</button> <button type="button" class="btn ghost" data-close>Cancel</button></form>`);
    const f = $('form', d); f.parent_category_id.value = c?.parent_category_id || ''; f.status.value = c?.status || 'active';
    f.addEventListener('submit', async (e) => { e.preventDefault(); try { await api('/admin/categories' + (c ? '/' + c.category_id : ''), { method: c ? 'PUT' : 'POST', body: Object.fromEntries(new FormData(f)) }); d.close(); toast('Saved'); draw('categories'); } catch (x) { $('.err', f).textContent = x.message; } }); };
  $('#new').onclick = () => open(null);
  el.onclick = async (e) => { const ed = e.target.closest('[data-edit]'), del = e.target.closest('[data-del]'); if (ed) open(cats.find((c) => c.category_id === ed.dataset.edit)); if (del && confirm('Delete this category?')) { try { await api('/admin/categories/' + del.dataset.del, { method: 'DELETE' }); toast('Deleted'); draw('categories'); } catch (x) { toast(x.message); } } };
}
async function reviews(el) {
  const [rows, prods] = await Promise.all([api('/admin/reviews'), api('/admin/products')]);
  el.innerHTML = table([{ h: 'Product', f: (r) => esc(prods.find((p) => p.product_id === r.product_id)?.title || r.product_id) }, { h: 'Customer', f: (r) => esc(r.customer_name) }, { h: 'Rating', f: (r) => '★'.repeat(Number(r.rating)) }, { h: 'Review', f: (r) => esc(r.review_text) }, { h: 'Status', f: (r) => status(r.status) },
    { h: '', f: (r) => `<button class="btn sm" data-s="approved" data-id="${esc(r.review_id)}">Approve</button> <button class="btn ghost sm" data-s="rejected" data-id="${esc(r.review_id)}">Reject</button>` }], rows);
  el.onclick = async (e) => { const b = e.target.closest('[data-s]'); if (!b) return; try { await api('/admin/reviews/' + b.dataset.id, { method: 'PUT', body: { status: b.dataset.s } }); draw('reviews'); } catch (x) { toast(x.message); } };
}
async function customers(el) { el.innerHTML = table([{ h: 'Name', f: (c) => esc(c.name) }, { h: 'Email', f: (c) => esc(c.email) }, { h: 'Joined', f: (c) => dateStr(c.created_at) }], await api('/admin/customers')); }
async function orders(el) { el.innerHTML = table([{ h: 'Order', f: (o) => esc(o.order_id) }, { h: 'Customer', f: (o) => esc(o.customer_name) + '<br>' + esc(o.customer_email) }, { h: 'Amount', f: (o) => money(o.amount) }, { h: 'Payment', f: (o) => status(o.payment_status) }, { h: 'Tracker', f: (o) => esc(o.transaction_id) }, { h: 'Date', f: (o) => dateStr(o.created_at) }], await api('/admin/orders')); }
