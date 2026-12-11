import { HttpError, uid, now, readJson, str, num, slugify, isHttpsUrl } from './util.js';
import { readSheet, appendRow, updateRow } from './sheets.js';
import { bustCatalog } from './catalog.js';

const clean = (rows, drop = []) => rows.map(({ _row, ...r }) => { drop.forEach((k) => delete r[k]); return r; });

export async function stats(env) {
  const [p, c, o] = await Promise.all([readSheet(env, 'Products'), readSheet(env, 'Categories'), readSheet(env, 'Orders')]);
  const paid = o.rows.filter((x) => x.payment_status === 'paid');
  return {
    totalProducts: p.rows.filter((x) => x.status !== 'deleted').length,
    totalCategories: c.rows.filter((x) => x.status !== 'deleted').length,
    totalOrders: o.rows.length, pendingOrders: o.rows.filter((x) => x.payment_status === 'pending').length,
    completedPayments: paid.length, totalRevenue: paid.reduce((s, x) => s + (Number(x.amount) || 0), 0),
  };
}

export async function listAdmin(env, what) {
  const map = { products: 'Products', categories: 'Categories', reviews: 'Reviews', customers: 'Customers', orders: 'Orders' };
  if (!map[what]) throw new HttpError(404, 'Not found');
  const { rows } = await readSheet(env, map[what]);
  return clean(what === 'orders' ? [...rows].reverse() : rows, ['password_hash']);
}

async function validateProduct(env, b, existing) {
  const { rows: cats } = await readSheet(env, 'Categories');
  const { rows: prods } = await readSheet(env, 'Products');
  const title = str(b.title, { min: 3, max: 150, field: 'Title' });
  const price = num(b.price, { min: 1, max: 1e7, field: 'Price' });
  const sale = num(b.sale_price, { min: 0, max: 1e7, field: 'Sale price', allowEmpty: true });
  if (sale && sale >= price) throw new HttpError(400, 'Sale price must be lower than price');
  const cat = cats.find((c) => c.category_id === b.category_id && !c.parent_category_id);
  if (!cat) throw new HttpError(400, 'Choose a valid main category');
  const sub = cats.find((c) => c.category_id === b.subcategory_id);
  if (!sub || sub.parent_category_id !== cat.category_id) throw new HttpError(400, 'Subcategory does not belong to the main category');
  const image = str(b.image_url, { max: 500 });
  if (image && !isHttpsUrl(image)) throw new HttpError(400, 'Image URL must start with https://');
  const pdf = str(b.pdf_file_id, { max: 120, field: 'PDF file ID' });
  if (!/^[\w-]{10,120}$/.test(pdf)) throw new HttpError(400, 'PDF file ID looks invalid (use the Google Drive file ID)');
  const status = ['published', 'draft'].includes(b.status) ? b.status : 'draft';
  let slug = slugify(b.slug || title);
  if (!slug) throw new HttpError(400, 'Could not create a slug');
  if (prods.some((p) => p.slug === slug && p.product_id !== existing?.product_id)) slug += '-' + Math.random().toString(36).slice(2, 6);
  return {
    title, slug, description: str(b.description, { max: 5000 }), price, sale_price: sale || '',
    category_id: cat.category_id, subcategory_id: sub.category_id, image_url: image, pdf_file_id: pdf, status,
    gallery_urls: str(b.gallery_urls, { max: 2000 }), sizes: str(b.sizes, { max: 300 }), skill_level: str(b.skill_level, { max: 40 }),
    materials: str(b.materials, { max: 1000 }), specifications: str(b.specifications, { max: 2000 }),
    file_format: str(b.file_format || 'PDF', { max: 40 }), is_demo: String(b.is_demo).toUpperCase() === 'TRUE' ? 'TRUE' : 'FALSE',
  };
}

export async function saveProduct(req, env, id) {
  const b = await readJson(req);
  let existing;
  if (id) {
    existing = (await readSheet(env, 'Products')).rows.find((p) => p.product_id === id && p.status !== 'deleted');
    if (!existing) throw new HttpError(404, 'Product not found');
  }
  const v = await validateProduct(env, b, existing);
  if (existing) await updateRow(env, 'Products', existing._row, { ...existing, ...v });
  else await appendRow(env, 'Products', { product_id: uid('prd'), created_at: now(), ...v });
  bustCatalog(); return { ok: true };
}

export async function deleteProduct(env, id) {
  const p = (await readSheet(env, 'Products')).rows.find((x) => x.product_id === id);
  if (!p) throw new HttpError(404, 'Product not found');
  await updateRow(env, 'Products', p._row, { ...p, status: 'deleted' }); // soft delete keeps order history intact
  bustCatalog(); return { ok: true };
}

export async function saveCategory(req, env, id) {
  const b = await readJson(req);
  const { rows } = await readSheet(env, 'Categories');
  const existing = id ? rows.find((c) => c.category_id === id) : null;
  if (id && !existing) throw new HttpError(404, 'Category not found');
  const name = str(b.category_name, { min: 2, max: 80, field: 'Name' });
  let parent = str(b.parent_category_id, { max: 40 });
  if (parent && !rows.find((c) => c.category_id === parent && !c.parent_category_id)) throw new HttpError(400, 'Parent must be a main category');
  if (parent && parent === id) throw new HttpError(400, 'A category cannot be its own parent');
  let slug = slugify(b.slug || name);
  if (rows.some((c) => c.slug === slug && c.category_id !== id)) slug += '-' + Math.random().toString(36).slice(2, 5);
  const image = str(b.image_url, { max: 500 }); if (image && !isHttpsUrl(image)) throw new HttpError(400, 'Image URL must start with https://');
  const v = { category_name: name, slug, parent_category_id: parent, image_url: image, status: ['active', 'inactive'].includes(b.status) ? b.status : 'active' };
  if (existing) await updateRow(env, 'Categories', existing._row, { ...existing, ...v });
  else await appendRow(env, 'Categories', { category_id: uid('cat'), ...v });
  bustCatalog(); return { ok: true };
}

export async function deleteCategory(env, id) {
  const [{ rows: cats }, { rows: prods }] = await Promise.all([readSheet(env, 'Categories'), readSheet(env, 'Products')]);
  const c = cats.find((x) => x.category_id === id); if (!c) throw new HttpError(404, 'Category not found');
  if (cats.some((x) => x.parent_category_id === id && x.status !== 'deleted')) throw new HttpError(409, 'Delete its subcategories first');
  if (prods.some((p) => p.status !== 'deleted' && (p.category_id === id || p.subcategory_id === id))) throw new HttpError(409, 'Products still use this category');
  await updateRow(env, 'Categories', c._row, { ...c, status: 'deleted' }); bustCatalog(); return { ok: true };
}

export async function moderateReview(req, env, id) {
  const { status } = await readJson(req);
  if (!['approved', 'rejected', 'pending'].includes(status)) throw new HttpError(400, 'Invalid status');
  const r = (await readSheet(env, 'Reviews')).rows.find((x) => x.review_id === id);
  if (!r) throw new HttpError(404, 'Review not found');
  await updateRow(env, 'Reviews', r._row, { ...r, status }); bustCatalog(); return { ok: true };
}
