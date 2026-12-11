import { api } from './api.js';
import { $, esc, mountLayout, productCard, bindAddButtons, setMeta, toast } from './ui.js';

await mountLayout(); bindAddButtons();
setMeta({ title: 'PatternNest | Digital sewing patterns, instant PDF download', description: 'Download sewing patterns for women, men, children, home decor, toys and costumes. Pay securely and get your PDF instantly.' });

const row = (id, items, emptyMsg) => { $(id).innerHTML = items.length ? items.map(productCard).join('') : `<div class="empty">${emptyMsg}</div>`; };
try {
  const [cats, home] = await Promise.all([api('/categories', { auth: false }), api('/home', { auth: false })]);
  $('#cats').innerHTML = cats.length ? cats.map((c) => `<a class="cat" href="/category/${esc(c.slug)}"><strong>${esc(c.name)}</strong><span>${c.children.length} subcategories</span></a>`).join('') : '<div class="empty">Categories will appear here once added in your Google Sheet.</div>';
  row('#trending', home.trending, 'Trending patterns appear after the first sales.');
  row('#latest', home.latest, 'No patterns published yet. Add products with the admin form.');
  row('#best', home.bestsellers, 'Best sellers appear after the first sales.');
} catch (e) { ['#trending', '#latest', '#best'].forEach((s) => ($(s).innerHTML = `<div class="empty">${esc(e.message)}</div>`)); }

$('#news-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target, b = $('button', f); b.disabled = true;
  try { await api('/newsletter', { method: 'POST', body: { email: new FormData(f).get('email') }, auth: false }); f.reset(); toast('You are subscribed.'); }
  catch (x) { toast(x.message); } finally { b.disabled = false; }
});
