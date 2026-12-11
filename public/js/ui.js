import { api, qs, me, setToken } from './api.js';
import { SITE_NAME, CURRENCY } from './config.js';
import { getCart, addToCart } from './cart.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = new Intl.NumberFormat('en-PK', { style: 'currency', currency: CURRENCY, maximumFractionDigits: 0 });
export const money = (n) => fmt.format(Number(n) || 0);
export const dateStr = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

export function toast(msg) {
  const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), 2800);
}
export function setMeta({ title, description, canonical, image }) {
  document.title = title.includes(SITE_NAME) ? title : `${title} | ${SITE_NAME}`;
  const set = (sel, attr, val, create) => { let el = $(sel); if (!el && create) { el = document.createElement(create.tag); Object.entries(create.attrs).forEach(([k, v]) => el.setAttribute(k, v)); document.head.appendChild(el); } if (el && val) el.setAttribute(attr, val); };
  set('meta[name=description]', 'content', description, { tag: 'meta', attrs: { name: 'description' } });
  set('meta[property="og:title"]', 'content', document.title, { tag: 'meta', attrs: { property: 'og:title' } });
  set('meta[property="og:description"]', 'content', description, { tag: 'meta', attrs: { property: 'og:description' } });
  if (image) set('meta[property="og:image"]', 'content', image, { tag: 'meta', attrs: { property: 'og:image' } });
  set('link[rel=canonical]', 'href', canonical || location.origin + location.pathname, { tag: 'link', attrs: { rel: 'canonical' } });
}
export function jsonLd(obj) { const s = document.createElement('script'); s.type = 'application/ld+json'; s.textContent = JSON.stringify(obj); document.head.appendChild(s); }

export const stars = (r, count) => {
  const full = Math.round(r);
  return `<span class="stars" role="img" aria-label="${r ? r + ' out of 5' : 'No ratings yet'}">${'★'.repeat(full)}${'☆'.repeat(5 - full)}<small>${count ? `(${count})` : 'No reviews yet'}</small></span>`;
};
const PIECE_ICON = '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="4 3" aria-hidden="true"><path d="M10 8h12l2 4 2-4h12l-4 14 4 18H10l4-18z"/></svg>';
export const img = (src, alt) => (src ? `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" width="400" height="500">` : `<div class="ph" role="img" aria-label="${esc(alt)}">${PIECE_ICON}</div>`);

export function productCard(p) {
  const price = p.onSale ? `<span class="now">${money(p.salePrice)}</span><s>${money(p.price)}</s>` : money(p.price);
  return `<article class="card">
    <a class="media" href="/product/${esc(p.slug)}" tabindex="-1" aria-hidden="true">${img(p.image, `${p.title} sewing pattern`)}
      <span class="tag">${esc(p.format)} download</span>${p.onSale ? '<span class="tag sale">Sale</span>' : ''}${p.isDemo ? '<span class="tag demo">Demo</span>' : ''}</a>
    <div class="body"><span class="cat-name">${esc(p.categoryName)}${p.subcategoryName ? ' · ' + esc(p.subcategoryName) : ''}</span>
      <h3><a href="/product/${esc(p.slug)}">${esc(p.title)}</a></h3>${stars(p.rating, p.reviewCount)}
      <div class="price">${price}</div>
      <div class="acts"><a class="btn ghost sm" href="/product/${esc(p.slug)}">View details</a>
      <button class="btn sm" data-add="${esc(p.id)}" ${p.isDemo ? 'disabled title="Demo product"' : ''}>Add to cart</button></div></div></article>`;
}
export function bindAddButtons(root = document) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]'); if (!b) return;
    toast(addToCart(b.dataset.add) ? 'Added to your cart' : 'Already in your cart');
  });
}

export function authForm(container, onSuccess, startTab = 'login') {
  let tab = startTab;
  const render = () => {
    container.innerHTML = `<div class="panel authbox"><div class="tabs" role="tablist"><a href="#" data-t="login" class="${tab === 'login' ? 'on' : ''}">Sign in</a><a href="#" data-t="register" class="${tab === 'register' ? 'on' : ''}">Create account</a></div>
    <form novalidate>${tab === 'register' ? '<div class="field"><label for="a-name">Full name</label><input id="a-name" name="name" autocomplete="name" required></div>' : ''}
    <div class="field"><label for="a-email">Email</label><input id="a-email" name="email" type="email" autocomplete="email" required></div>
    <div class="field"><label for="a-pw">Password${tab === 'register' ? ' (8+ characters)' : ''}</label><input id="a-pw" name="password" type="password" autocomplete="${tab === 'login' ? 'current-password' : 'new-password'}" required minlength="8"></div>
    <p class="err" role="alert"></p><button class="btn" style="width:100%">${tab === 'login' ? 'Sign in' : 'Create account'}</button></form></div>`;
    $$('[data-t]', container).forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); tab = a.dataset.t; render(); }));
    $('form', container).addEventListener('submit', async (e) => {
      e.preventDefault(); const f = e.target, err = $('.err', f), btn = $('button', f); err.textContent = ''; btn.disabled = true;
      try {
        const body = Object.fromEntries(new FormData(f));
        const r = await api(`/auth/${tab}`, { method: 'POST', body, auth: false });
        setToken(r.token); onSuccess(r.user);
      } catch (x) { err.textContent = x.message; btn.disabled = false; }
    });
  };
  render();
}

const ICON = {
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>',
  user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>',
  cart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 4h3l2.5 11h9L20 7H7"/><circle cx="9" cy="20" r="1.5"/><circle cx="17" cy="20" r="1.5"/></svg>',
};
const LOGO = '<svg viewBox="0 0 32 32" fill="none" stroke="#0f6b66" stroke-width="2.2" stroke-dasharray="4 3" aria-hidden="true"><path d="M5 4h8l3 4 3-4h8l-3 10 3 14H5l3-14z"/></svg>';

export async function mountLayout() {
  const user = await me();
  $('#site-header').innerHTML = `<div class="topbar">Instant PDF download after payment</div>
  <header class="site"><div class="hd"><a class="logo" href="/">${LOGO}${SITE_NAME}</a>
    <form class="search" role="search" action="/shop.html">${ICON.search}<label class="sr" for="q">Search patterns</label>
      <input id="q" name="q" type="search" placeholder="Search patterns" autocomplete="off" aria-controls="suggest"><div class="suggest" id="suggest" hidden></div></form>
    <div class="hd-actions"><a href="/account.html">${ICON.user}<span class="lbl">${user ? esc(user.name.split(' ')[0]) : 'Account'}</span></a>
      <a href="/cart.html" aria-label="Shopping cart">${ICON.cart}<span class="lbl">Cart</span><span class="badge" id="cart-count">0</span></a>
      <button class="menu-btn" aria-expanded="false" aria-controls="nav">Menu</button></div></div>
    <nav class="main" id="nav" aria-label="Main"><ul id="nav-list"><li><a href="/shop.html">All patterns</a></li></ul></nav></header>`;
  $('#site-footer').innerHTML = `<footer class="site"><div class="wrap"><div class="fgrid">
    <div><h3>${SITE_NAME}</h3><p>Digital sewing patterns and craft templates. Pay once, download instantly.</p></div>
    <div><h3>Shop</h3><ul><li><a href="/shop.html">All patterns</a></li><li><a href="/categories.html">Categories</a></li><li><a href="/account.html#downloads">My downloads</a></li></ul></div>
    <div><h3>Company</h3><ul><li><a href="/about.html">About us</a></li><li><a href="/contact.html">Contact us</a></li></ul></div>
    <div><h3>Policies</h3><ul><li><a href="/privacy.html">Privacy policy</a></li><li><a href="/terms.html">Terms &amp; conditions</a></li><li><a href="/refund.html">Refund policy</a></li></ul></div>
  </div><div class="copy">© ${new Date().getFullYear()} ${SITE_NAME}. All rights reserved.</div></div></footer>`;

  const count = () => { const n = getCart().length; const b = $('#cart-count'); b.textContent = n; b.hidden = !n; };
  count(); document.addEventListener('cart:change', count);
  $('.menu-btn').addEventListener('click', (e) => { const o = $('#nav').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', o); });

  // dynamic category dropdowns
  api('/categories', { auth: false }).then((cats) => {
    $('#nav-list').insertAdjacentHTML('beforeend', cats.map((c) => `<li><a href="/category/${esc(c.slug)}">${esc(c.name)}</a>${c.children.length ? `<div class="drop">${c.children.map((s) => `<a href="/category/${esc(c.slug)}/${esc(s.slug)}">${esc(s.name)}</a>`).join('')}</div>` : ''}</li>`).join(''));
  }).catch(() => {});

  // live search
  const input = $('#q'), box = $('#suggest'); let timer, last = '';
  input.addEventListener('input', () => {
    clearTimeout(timer); const v = input.value.trim(); if (v.length < 2) { box.hidden = true; return; }
    timer = setTimeout(async () => {
      try {
        const r = await api('/products' + qs({ q: v, limit: 5 }), { auth: false }); if (v === last && !box.hidden) return; last = v;
        box.innerHTML = r.products.length ? r.products.map((p) => `<a href="/product/${esc(p.slug)}">${p.image ? `<img src="${esc(p.image)}" alt="">` : '<div class="ph"></div>'}<span>${esc(p.title)}<br><small class="muted">${money(p.finalPrice)}</small></span></a>`).join('') : '<div style="padding:12px" class="muted">No patterns match your search.</div>';
        box.hidden = false;
      } catch {}
    }, 250);
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.search')) box.hidden = true; });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape') box.hidden = true; });
  return user;
}
