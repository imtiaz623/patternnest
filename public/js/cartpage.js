import { api, qs } from './api.js';
import { getCart, removeFromCart } from './cart.js';
import { $, esc, mountLayout, money, img, setMeta } from './ui.js';

await mountLayout(); setMeta({ title: 'Your cart', description: 'Review the sewing patterns in your cart.' });
if (new URLSearchParams(location.search).get('cancelled')) $('#msg').innerHTML = '<div class="notice warn">Payment was cancelled. Your cart is unchanged.</div>';
async function render() {
  const ids = getCart(); const el = $('#cart');
  if (!ids.length) { el.innerHTML = '<div class="empty"><p>Your cart is empty.</p><a class="btn" href="/shop.html">Browse patterns</a></div>'; return; }
  let items = [];
  try { items = (await api('/products' + qs({ ids: ids.join(','), limit: 48 }), { auth: false })).products; } catch (e) { el.innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
  ids.filter((id) => !items.some((p) => p.id === id)).forEach(removeFromCart); // drop unavailable products
  if (!items.length) return render();
  const total = items.reduce((s, p) => s + p.finalPrice, 0);
  el.innerHTML = `<div class="two"><div class="lines">${items.map((p) => `<div class="line">${img(p.image, p.title)}<div><a href="/product/${esc(p.slug)}"><strong>${esc(p.title)}</strong></a><br><span class="muted">${esc(p.format)} · Instant download</span></div><strong>${money(p.finalPrice)}</strong><button class="btn ghost sm" data-rm="${esc(p.id)}" aria-label="Remove ${esc(p.title)}">Remove</button></div>`).join('')}</div>
  <aside class="panel"><h2>Summary</h2><div class="sum"><span>Items</span><span>${items.length}</span></div><div class="sum total"><span>Total</span><span>${money(total)}</span></div><a class="btn" style="width:100%;margin-top:14px" href="/checkout.html">Proceed to checkout</a></aside></div>`;
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (b) { removeFromCart(b.dataset.rm); render(); } });
render();
