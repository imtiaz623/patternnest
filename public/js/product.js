import { api } from './api.js';
import { CURRENCY, SITE_NAME } from './config.js';
import { addToCart } from './cart.js';
import { $, $$, esc, mountLayout, productCard, bindAddButtons, setMeta, jsonLd, stars, money, img, toast, dateStr } from './ui.js';

const user = await mountLayout(); bindAddButtons();
const slug = decodeURIComponent(location.pathname.split('/').filter(Boolean).pop() || '');
const root = $('#product');
let data;
try { data = await api('/products/' + encodeURIComponent(slug), { auth: false }); }
catch (e) { setMeta({ title: 'Pattern not found', description: 'This pattern is not available.' }); root.innerHTML = `<div class="empty"><h1>Pattern not found</h1><p>${esc(e.message)}</p><a class="btn" href="/shop.html">Browse all patterns</a></div>`; throw e; }

const p = data.product, pics = [p.image, ...p.gallery].filter(Boolean);
setMeta({ title: p.title, description: (p.description || `${p.title} sewing pattern`).slice(0, 155), image: pics[0] });
const offer = { '@type': 'Offer', priceCurrency: CURRENCY, price: String(p.finalPrice), availability: 'https://schema.org/InStock', url: location.href };
jsonLd({ '@context': 'https://schema.org', '@type': 'Product', name: p.title, description: p.description, image: pics, sku: p.id, category: p.categoryName,
  offers: offer, ...(p.reviewCount ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.rating, reviewCount: p.reviewCount } } : {}) });

const price = p.onSale ? `<span class="now">${money(p.salePrice)}</span> <s>${money(p.price)}</s>` : money(p.price);
const specs = [['Format', p.format], p.skill && ['Skill level', p.skill], ...p.specs.map((s) => [s.k, s.v]), ['Delivery', 'Instant download after payment']].filter(Boolean);
root.innerHTML = `<div class="crumbs"><a href="/">Home</a> / <a href="/category/${esc(p.categorySlug)}">${esc(p.categoryName)}</a>${p.subcategoryName ? ` / <a href="/category/${esc(p.categorySlug)}/${esc(p.subcategorySlug)}">${esc(p.subcategoryName)}</a>` : ''}</div>
<div class="pd"><div class="gallery"><div class="main" id="main-pic">${img(pics[0], `${p.title} sewing pattern`)}</div>
  ${pics.length > 1 ? `<div class="thumbs">${pics.map((s, i) => `<button data-i="${i}" aria-label="Show image ${i + 1}" aria-current="${i === 0}"><img src="${esc(s)}" alt="${esc(p.title)} view ${i + 1}" loading="lazy"></button>`).join('')}</div>` : ''}</div>
<div><h1>${esc(p.title)}</h1>${stars(p.rating, p.reviewCount)}<div class="price">${price}</div>
  ${p.isDemo ? '<div class="notice warn"><strong>Demo product.</strong> It cannot be purchased.</div>' : ''}
  <p>${esc(p.description).replace(/\n/g, '<br>')}</p>
  <div class="instant"><strong>Instant download.</strong><span>After payment is confirmed you receive a secure ${esc(p.format)} link by email and in My Downloads. Links expire and are limited to a few downloads.</span></div>
  ${p.sizes.length ? `<h3>Available sizes</h3><div class="chips">${p.sizes.map((s) => `<span class="chip">${esc(s)}</span>`).join('')}</div>` : ''}
  ${p.materials.length ? `<h3 style="margin-top:1rem">Materials required</h3><ul>${p.materials.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
  <h3 style="margin-top:1rem">Specifications</h3><table class="spec">${specs.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join('')}</table>
  <div class="buyrow"><button class="btn" id="add" ${p.isDemo ? 'disabled' : ''}>Add to cart</button><button class="btn ghost" id="buy" ${p.isDemo ? 'disabled' : ''}>Buy now</button></div></div></div>
<hr class="stitch"><section style="padding:30px 0"><h2>Reviews</h2>
  ${data.reviews.length ? data.reviews.map((r) => `<div class="review"><div class="stars">${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</div><strong>${esc(r.name)}</strong> <span class="muted">${dateStr(r.date)}</span><p>${esc(r.text)}</p></div>`).join('') : '<p class="muted">No reviews yet.</p>'}
  <div id="review-box" style="margin-top:20px"></div></section>
${data.related.length ? `<hr class="stitch"><section style="padding:30px 0"><h2>Related patterns</h2><div class="grid">${data.related.map(productCard).join('')}</div></section>` : ''}`;

$$('.thumbs button').forEach((b) => b.addEventListener('click', () => { const i = Number(b.dataset.i); $('#main-pic').innerHTML = img(pics[i], `${p.title} view ${i + 1}`); $$('.thumbs button').forEach((x) => x.setAttribute('aria-current', x === b)); }));
$('#add').addEventListener('click', () => toast(addToCart(p.id) ? 'Added to your cart' : 'Already in your cart'));
$('#buy').addEventListener('click', () => { addToCart(p.id); location.href = '/checkout.html'; });

const box = $('#review-box');
if (!user) box.innerHTML = '<p class="muted"><a href="/account.html">Sign in</a> to review patterns you have purchased.</p>';
else {
  box.innerHTML = `<h3>Write a review</h3><p class="muted">Only verified buyers can review. Reviews appear after approval.</p><form novalidate><div class="field"><label for="rt">Rating</label><select id="rt" name="rating"><option>5</option><option>4</option><option>3</option><option>2</option><option>1</option></select></div><div class="field"><label for="rx">Your review</label><textarea id="rx" name="review_text" rows="3" maxlength="1000" required></textarea></div><p class="err" role="alert"></p><button class="btn">Submit review</button></form>`;
  $('form', box).addEventListener('submit', async (e) => {
    e.preventDefault(); const f = e.target, err = $('.err', f); err.textContent = '';
    try { const r = await api('/reviews', { method: 'POST', body: { product_id: p.id, rating: f.rating.value, review_text: f.review_text.value } }); box.innerHTML = `<div class="notice">${esc(r.message)}</div>`; }
    catch (x) { err.textContent = x.message; }
  });
}
