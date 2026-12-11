import { readSheet } from './sheets.js';
import { list } from './util.js';

let cache = { at: 0, data: null };
export const bustCatalog = () => { cache = { at: 0, data: null }; };

const effectivePrice = (p) => (p.sale_price > 0 && p.sale_price < p.price ? p.sale_price : p.price);

export async function loadCatalog(env) {
  if (cache.data && Date.now() - cache.at < 30_000) return cache.data;
  const [cats, prods, revs, orders] = await Promise.all([
    readSheet(env, 'Categories'), readSheet(env, 'Products'), readSheet(env, 'Reviews'), readSheet(env, 'Orders'),
  ]);
  const categories = cats.rows.filter((c) => (c.status || 'active') !== 'deleted' && c.status !== 'inactive');
  const catById = new Map(categories.map((c) => [c.category_id, c]));

  const ratings = {};
  for (const r of revs.rows) {
    if (r.status !== 'approved') continue;
    (ratings[r.product_id] ||= []).push(Number(r.rating) || 0);
  }
  const sales = {}, recent = {}; const cutoff = Date.now() - 30 * 86400_000;
  for (const o of orders.rows) {
    if (o.payment_status !== 'paid') continue;
    const recentOrder = Date.parse(o.created_at) >= cutoff;
    for (const id of String(o.product_ids).split(',').map((s) => s.trim()).filter(Boolean)) {
      sales[id] = (sales[id] || 0) + 1; if (recentOrder) recent[id] = (recent[id] || 0) + 1;
    }
  }

  const products = prods.rows.filter((p) => p.status === 'published').map((p) => {
    const price = Number(p.price) || 0, sale = Number(p.sale_price) || 0;
    const cat = catById.get(p.category_id), sub = catById.get(p.subcategory_id);
    const rs = ratings[p.product_id] || [];
    const x = { price, sale_price: sale };
    return {
      id: p.product_id, title: p.title, slug: p.slug, description: p.description,
      price, salePrice: sale, onSale: sale > 0 && sale < price, finalPrice: effectivePrice(x),
      categoryId: p.category_id, subcategoryId: p.subcategory_id,
      categoryName: cat?.category_name || '', categorySlug: cat?.slug || '',
      subcategoryName: sub?.category_name || '', subcategorySlug: sub?.slug || '',
      image: p.image_url || '', gallery: list(p.gallery_urls), sizes: list(p.sizes),
      skill: p.skill_level || '', materials: list(p.materials),
      specs: list(p.specifications).map((s) => { const i = s.indexOf(':'); return i > 0 ? { k: s.slice(0, i).trim(), v: s.slice(i + 1).trim() } : { k: s, v: '' }; }),
      format: p.file_format || 'PDF', isDemo: String(p.is_demo).toUpperCase() === 'TRUE',
      rating: rs.length ? Math.round((rs.reduce((a, b) => a + b, 0) / rs.length) * 10) / 10 : 0,
      reviewCount: rs.length, createdAt: p.created_at, sales: sales[p.product_id] || 0, trending: recent[p.product_id] || 0,
    };
  });
  cache = { at: Date.now(), data: { categories, products } };
  return cache.data;
}

export const publicCategories = (cats) => {
  const out = cats.filter((c) => !c.parent_category_id).map((c) => ({
    id: c.category_id, name: c.category_name, slug: c.slug, image: c.image_url || '', children: [],
  }));
  const byId = new Map(out.map((c) => [c.id, c]));
  for (const c of cats) {
    if (c.parent_category_id && byId.has(c.parent_category_id))
      byId.get(c.parent_category_id).children.push({ id: c.category_id, name: c.category_name, slug: c.slug });
  }
  return out;
};

export async function listProducts(env, url) {
  const { products } = await loadCatalog(env);
  const q = (url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 100);
  const cat = url.searchParams.get('category'), sub = url.searchParams.get('subcategory');
  const min = Number(url.searchParams.get('min')), max = Number(url.searchParams.get('max'));
  const sort = url.searchParams.get('sort') || 'newest';
  const ids = (url.searchParams.get('ids') || '').split(',').filter(Boolean).slice(0, 50);
  const page = Math.max(1, parseInt(url.searchParams.get('page')) || 1);
  const limit = Math.min(48, Math.max(1, parseInt(url.searchParams.get('limit')) || 12));

  let r = products;
  if (ids.length) r = r.filter((p) => ids.includes(p.id));
  if (q) r = r.filter((p) => `${p.title} ${p.description} ${p.categoryName} ${p.subcategoryName}`.toLowerCase().includes(q));
  if (cat) r = r.filter((p) => p.categorySlug === cat);
  if (sub) r = r.filter((p) => p.subcategorySlug === sub);
  if (Number.isFinite(min) && url.searchParams.get('min')) r = r.filter((p) => p.finalPrice >= min);
  if (Number.isFinite(max) && url.searchParams.get('max')) r = r.filter((p) => p.finalPrice <= max);
  const sorters = {
    newest: (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    bestselling: (a, b) => b.sales - a.sales || Date.parse(b.createdAt) - Date.parse(a.createdAt),
    price_asc: (a, b) => a.finalPrice - b.finalPrice, price_desc: (a, b) => b.finalPrice - a.finalPrice,
  };
  r = [...r].sort(sorters[sort] || sorters.newest);
  const total = r.length;
  return { products: r.slice((page - 1) * limit, page * limit), total, page, pages: Math.max(1, Math.ceil(total / limit)) };
}

export async function homeData(env) {
  const { products } = await loadCatalog(env);
  const top = (fn, n = 8) => [...products].sort(fn).slice(0, n);
  return {
    latest: top((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)),
    bestsellers: top((a, b) => b.sales - a.sales).filter((p) => p.sales > 0),
    trending: top((a, b) => b.trending - a.trending).filter((p) => p.trending > 0),
  };
}

export async function productDetail(env, slug) {
  const { products } = await loadCatalog(env);
  const p = products.find((x) => x.slug === slug);
  if (!p) return null;
  const { rows } = await readSheet(env, 'Reviews');
  const reviews = rows.filter((r) => r.product_id === p.id && r.status === 'approved')
    .map((r) => ({ name: r.customer_name, rating: Number(r.rating), text: r.review_text, date: r.created_at }));
  const related = products.filter((x) => x.id !== p.id && (x.subcategoryId === p.subcategoryId || x.categoryId === p.categoryId)).slice(0, 4);
  return { product: p, reviews, related };
}
