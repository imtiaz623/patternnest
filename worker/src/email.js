const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function sendEmail(env, { to, subject, html, replyTo }) {
  if (!env.RESEND_API_KEY) { console.warn('RESEND_API_KEY not set; email not sent to', to); return false; }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, html, reply_to: replyTo }),
  });
  if (!res.ok) console.error('Email failed', res.status, await res.text());
  return res.ok;
}

export function orderEmail(env, { name, orderId, items, total, currency, expiryDays }) {
  const rows = items.map((i) => `<li><strong>${esc(i.title)}</strong><br><a href="${esc(i.url)}">Download PDF</a></li>`).join('');
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto">
  <h2>Thank you, ${esc(name)}!</h2>
  <p>Your payment for order <strong>${esc(orderId)}</strong> (${esc(currency)} ${esc(total)}) was confirmed.</p>
  <ul>${rows}</ul>
  <p>Links expire in ${esc(expiryDays)} days and have a limited number of downloads.
  You can also find them any time under <a href="${esc(env.SITE_URL)}/account.html#downloads">My Downloads</a>.</p></div>`;
}
