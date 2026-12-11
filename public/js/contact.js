import { api } from './api.js';
import { $, mountLayout, setMeta } from './ui.js';
await mountLayout(); setMeta({ title: 'Contact us', description: 'Questions about a pattern or an order? Send us a message.' });
$('#contact-form').addEventListener('submit', async (e) => {
  e.preventDefault(); const f = e.target, err = $('.err', f), b = $('button', f); err.textContent = ''; b.disabled = true;
  try { await api('/contact', { method: 'POST', body: Object.fromEntries(new FormData(f)), auth: false }); f.outerHTML = '<div class="notice">Message sent. We will reply by email.</div>'; }
  catch (x) { err.textContent = x.message; b.disabled = false; }
});
