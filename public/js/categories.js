import { api } from './api.js';
import { $, esc, mountLayout, setMeta } from './ui.js';
await mountLayout(); setMeta({ title: 'All categories', description: 'Every sewing pattern category and subcategory on PatternNest.' });
try {
  const cats = await api('/categories', { auth: false });
  $('#all').innerHTML = cats.length ? cats.map((c) => `<section style="margin:26px 0"><h2><a href="/category/${esc(c.slug)}">${esc(c.name)}</a></h2><div class="chips">${c.children.map((s) => `<a class="chip" href="/category/${esc(c.slug)}/${esc(s.slug)}">${esc(s.name)}</a>`).join('')}</div><hr class="stitch" style="margin-top:22px"></section>`).join('') : '<div class="empty">No categories yet.</div>';
} catch (e) { $('#all').innerHTML = `<div class="empty">${esc(e.message)}</div>`; }
