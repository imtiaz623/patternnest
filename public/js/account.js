import { api, setToken } from './api.js';
import { clearCart } from './cart.js';
import { $, $$, esc, mountLayout, money, dateStr, authForm, setMeta } from './ui.js';

let user = await mountLayout(); setMeta({ title: 'My account', description: 'Your orders and downloads.' });
const root = $('#account'), params = new URLSearchParams(location.search);

async function ordersTab(el) {
  const status = params.get('status');
  let banner = '';
  if (status === 'paid') { clearCart(); banner = '<div class="notice"><strong>Payment confirmed.</strong> Your downloads are ready under <a href="#downloads">My Downloads</a>.</div>'; }
  if (status === 'pending') banner = '<div class="notice warn" id="pend">We are waiting for Safepay to confirm your payment. This page will update automatically.</div>';
  const load = async () => {
    const list = await api('/orders');
    el.innerHTML = banner + (list.length ? `<div class="tablewrap"><table class="data"><thead><tr><th>Order</th><th>Date</th><th>Items</th><th>Total</th><th>Status</th></tr></thead><tbody>${list.map((o) => `<tr><td>${esc(o.id)}</td><td>${dateStr(o.date)}</td><td>${o.items.map(esc).join('<br>')}</td><td>${money(o.amount)}</td><td><span class="status ${esc(o.status)}">${esc(o.status)}</span></td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">You have no orders yet.</div>');
    return list;
  };
  const list = await load();
  if (status === 'pending') { let n = 0; const t = setInterval(async () => { if (++n > 10 || location.hash !== '#orders' && location.hash) return clearInterval(t); const l = await load().catch(() => list); if (l.find((o) => o.id === params.get('order'))?.status === 'paid') { clearInterval(t); clearCart(); } }, 5000); }
}
async function downloadsTab(el) {
  const list = await api('/downloads');
  el.innerHTML = list.length ? `<div class="tablewrap"><table class="data"><thead><tr><th>Pattern</th><th>Expires</th><th>Downloads left</th><th></th></tr></thead><tbody>${list.map((d) => `<tr><td>${esc(d.title)}</td><td>${dateStr(d.expires)}</td><td>${d.remaining}</td><td>${d.active ? `<a class="btn sm" href="${esc(d.url)}">Download PDF</a>` : '<span class="status cancelled">Unavailable</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="empty">Purchased patterns will appear here after payment is confirmed.</div>';
}
function profileTab(el) {
  el.innerHTML = `<div class="panel" style="max-width:480px"><p><strong>${esc(user.name)}</strong><br>${esc(user.email)}</p>${user.isAdmin ? '<p><a href="/admin.html">Open admin dashboard</a></p>' : ''}<button class="btn ghost" id="out">Sign out</button></div>`;
  $('#out').addEventListener('click', () => { setToken(''); location.href = '/'; });
}
function show() {
  const tab = ['orders', 'downloads', 'profile'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'orders';
  root.innerHTML = `<div class="tabs">${['orders', 'downloads', 'profile'].map((t) => `<a href="#${t}" class="${t === tab ? 'on' : ''}">${{ orders: 'My orders', downloads: 'My downloads', profile: 'Profile' }[t]}</a>`).join('')}</div><div id="tab" aria-live="polite">Loading…</div>`;
  const el = $('#tab'); const run = { orders: ordersTab, downloads: downloadsTab, profile: profileTab }[tab];
  Promise.resolve(run(el)).catch((e) => { el.innerHTML = `<div class="empty">${esc(e.message)}</div>`; if (e.status === 401) { setToken(''); location.reload(); } });
}
if (!user) authForm(root, (u) => { user = u; location.reload(); }); else { window.addEventListener('hashchange', show); show(); }
