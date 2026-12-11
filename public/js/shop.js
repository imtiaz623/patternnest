import { api, qs } from './api.js';
import { PAGE_SIZE } from './config.js';
import { $, $$, esc, mountLayout, productCard, bindAddButtons, setMeta } from './ui.js';

await mountLayout(); bindAddButtons();
// Pretty URLs: /category/{cat}[/{sub}] are rewritten to shop.html (see _redirects)
const parts = location.pathname.split('/').filter(Boolean);
const state = { category: '', subcategory: '', ...Object.fromEntries(new URLSearchParams(location.search)) };
if (parts[0] === 'category') { state.category = parts[1] || ''; state.subcategory = parts[2] || ''; }
state.page = Number(state.page) || 1; state.sort ||= 'newest';

const cats = await api('/categories', { auth: false }).catch(() => []);
const cat = cats.find((c) => c.slug === state.category), sub = cat?.children.find((s) => s.slug === state.subcategory);
const basePath = () => (state.category ? `/category/${state.category}${state.subcategory ? '/' + state.subcategory : ''}` : '/shop.html');

$('#cat-tree').innerHTML = `<li><a href="/shop.html" class="${!state.category ? 'on' : ''}">All patterns</a></li>` + cats.map((c) => `<li><a href="/category/${esc(c.slug)}" class="${state.category === c.slug && !state.subcategory ? 'on' : ''}">${esc(c.name)}</a>${state.category === c.slug ? `<ul>${c.children.map((s) => `<li><a href="/category/${esc(c.slug)}/${esc(s.slug)}" class="${state.subcategory === s.slug ? 'on' : ''}">${esc(s.name)}</a></li>`).join('')}</ul>` : ''}</li>`).join('');
$('#crumbs').innerHTML = `<a href="/">Home</a> / <a href="/shop.html">Shop</a>${cat ? ` / <a href="/category/${esc(cat.slug)}">${esc(cat.name)}</a>` : ''}${sub ? ` / ${esc(sub.name)}` : ''}`;
const heading = sub?.name || cat?.name || (state.q ? `Results for “${state.q}”` : 'All patterns');
$('#title').textContent = heading;
setMeta({ title: `${heading} – Sewing Patterns`, description: `Browse ${heading.toLowerCase()} on PatternNest. Instant PDF download after secure payment.` });

for (const k of ['q', 'min', 'max']) if (state[k]) $(`#filters [name=${k}]`).value = state[k];
$('[name=sort]').value = state.sort;

async function load() {
  const grid = $('#grid'); grid.setAttribute('aria-busy', 'true');
  try {
    const r = await api('/products' + qs({ q: state.q, category: state.category, subcategory: state.subcategory, min: state.min, max: state.max, sort: state.sort, page: state.page, limit: PAGE_SIZE }), { auth: false });
    grid.innerHTML = r.products.length ? r.products.map(productCard).join('') : '<div class="empty" style="grid-column:1/-1">No patterns match these filters. Try clearing the price range or search.</div>';
    $('#count').textContent = `${r.total} pattern${r.total === 1 ? '' : 's'}`;
    const pg = $('#pager'); pg.innerHTML = '';
    if (r.pages > 1) for (let i = 1; i <= r.pages; i++) pg.insertAdjacentHTML('beforeend', `<button class="btn sm ${i === r.page ? '' : 'ghost'}" data-p="${i}" ${i === r.page ? 'aria-current="page"' : ''}>${i}</button>`);
  } catch (e) { grid.innerHTML = `<div class="empty" style="grid-column:1/-1">${esc(e.message)}</div>`; }
  grid.removeAttribute('aria-busy');
}
const push = () => { const q = qs({ q: state.q, min: state.min, max: state.max, sort: state.sort !== 'newest' ? state.sort : '', page: state.page > 1 ? state.page : '' }); history.replaceState(null, '', basePath() + q); };
$('#filters').addEventListener('submit', (e) => { e.preventDefault(); const f = new FormData(e.target); ['q', 'min', 'max'].forEach((k) => (state[k] = String(f.get(k) || '').trim())); state.page = 1; push(); load(); });
$('[name=sort]').addEventListener('change', (e) => { state.sort = e.target.value; state.page = 1; push(); load(); });
$('#clear').addEventListener('click', () => { location.href = basePath(); });
$('#pager').addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (!b) return; state.page = Number(b.dataset.p); push(); load(); window.scrollTo({ top: 0 }); });
load();
