import { api, qs } from './api.js';
import { getCart } from './cart.js';
import { $, esc, mountLayout, money, authForm, setMeta } from './ui.js';

let user = await mountLayout(); setMeta({ title: 'Checkout', description: 'Secure checkout with Safepay.' });
const root = $('#checkout');
async function render() {
  const ids = getCart();
  if (!ids.length) { root.innerHTML = '<div class="empty"><p>Your cart is empty.</p><a class="btn" href="/shop.html">Browse patterns</a></div>'; return; }
  if (!user) { root.innerHTML = '<p class="notice">Sign in or create an account so your downloads are saved in My Downloads.</p><div id="auth"></div>'; authForm($('#auth'), (u) => { user = u; render(); }); return; }
  const items = (await api('/products' + qs({ ids: ids.join(','), limit: 48 }), { auth: false })).products;
  if (!items.length) { root.innerHTML = '<div class="empty">The products in your cart are no longer available.</div>'; return; }
  const total = items.reduce((s, p) => s + p.finalPrice, 0);
  root.innerHTML = `<div class="two"><div class="panel"><h2>Review your order</h2><p>Signed in as <strong>${esc(user.email)}</strong></p>
  <ul>${items.map((p) => `<li>${esc(p.title)} — ${money(p.finalPrice)}</li>`).join('')}</ul>
  <div class="field"><label><input type="checkbox" id="agree" style="width:auto;min-height:0"> I agree to the <a href="/terms.html" target="_blank">Terms</a> and <a href="/refund.html" target="_blank">Refund policy</a>. Digital products are delivered instantly.</label></div>
  <p class="err" role="alert" id="err"></p></div>
  <aside class="panel"><h2>Total</h2><div class="sum total"><span>Pay</span><span>${money(total)}</span></div>
  <p class="muted">You will be redirected to Safepay to pay. We never see or store your card details. The final amount is calculated on our server.</p>
  <button class="btn" id="pay" style="width:100%">Pay with Safepay</button></aside></div>`;
  $('#pay').addEventListener('click', async (e) => {
    const err = $('#err'); err.textContent = '';
    if (!$('#agree').checked) { err.textContent = 'Please accept the terms to continue.'; return; }
    e.target.disabled = true; e.target.textContent = 'Redirecting…';
    try { const r = await api('/checkout', { method: 'POST', body: { items: ids } }); location.href = r.url; }
    catch (x) { err.textContent = x.message; e.target.disabled = false; e.target.textContent = 'Pay with Safepay'; if (x.status === 401) { user = null; render(); } }
  });
}
render();
