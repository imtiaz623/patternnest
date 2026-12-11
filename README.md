# PatternNest – digital sewing pattern marketplace

Static frontend (Cloudflare Pages) + API (Cloudflare Worker) + Google Sheets database + Google Drive PDF storage + Safepay payments.

```
public/          Frontend (HTML/CSS/vanilla JS modules) → Cloudflare Pages
worker/          API Worker (auth, catalog, checkout, Safepay, secure downloads, admin) + offline test
apps-script/     Code.gs: creates sheets + the admin Google Form and validates form submissions
sheets-template/ Database template (.xlsx, categories pre-filled) + optional DEMO products CSV
docs/TESTING.md  Full test checklist
```

## What has and has not been tested
| Area | Status |
|---|---|
| Worker logic (auth, catalog, price recalculation, order → webhook → paid → download, replay protection, expiry, limits, admin, reviews, sitemap) | **Passed 27 offline checks** with in-memory fakes: `cd worker && node test/flow.test.mjs` |
| Frontend JS | Syntax-checked only. **Not run in a browser** (no browser was available when building). Do the UI checks in docs/TESTING.md |
| Live Google Sheets / Drive / Resend | **Not tested.** Needs your credentials |
| Safepay sandbox | **Not tested.** Endpoints and signature rules follow Safepay's public SDK docs; three details must be confirmed in sandbox (see "Safepay") |
| Apps Script / Google Form | **Not run.** Parsed for syntax only |

Do not go live until docs/TESTING.md passes in sandbox.

## 1. Google setup (≈15 min)
1. Create a Google Cloud project → enable **Google Sheets API** and **Google Drive API**.
2. Create a **service account** → Keys → add JSON key. You need its `client_email` and `private_key`.
3. Google Sheets → File → Import `sheets-template/PatternNest-database-template.xlsx` ("Create new spreadsheet"). Copy the sheet ID from the URL.
   Share the spreadsheet with the service account email as **Editor**.
4. Put your PDFs in a private Drive folder. Share the folder with the service account email as **Viewer**. The PDF's file ID (from its URL) goes in `pdf_file_id`. PDFs are never public.
5. (Optional) import `OPTIONAL-demo-products.csv` into Products to preview the shop. Demo rows are flagged `is_demo=TRUE` and **cannot be purchased**; delete them before launch.

## 2. Google Form for adding products
1. In the spreadsheet: Extensions → Apps Script → paste `apps-script/Code.gs`.
2. Run `setupSheets()` (authorise), then `createAdminForm()`. Logs show the form links.
3. Keep the form private (restrict to your account/organisation). Submissions are validated and written to **Products**; rejected ones are listed in **Form_Errors**.
4. After adding categories, run `refreshCategoryChoices()` to update the dropdowns.

## 3. Deploy the Worker
```bash
cd worker && npm install
npx wrangler login
npx wrangler secret put SHEET_ID                      # repeat for each secret below
npx wrangler deploy
```
Edit `wrangler.toml`: set `SITE_URL`, `API_ORIGIN`, `ADMIN_EMAILS`, `MAIL_FROM`, and uncomment `routes` so the Worker serves `yourdomain.com/api/*` and `/sitemap.xml` (same origin as the site → no CORS needed).
Email: create a free Resend account, verify your sending domain, set `RESEND_API_KEY`.

## 4. Deploy the frontend (Cloudflare Pages)
Dashboard → Workers & Pages → Create → Pages → upload the `public/` folder (or connect a Git repo with build output directory `public`, no build command). Add your custom domain. `_redirects` provides `/product/<slug>` and `/category/<cat>/<sub>` URLs. Replace `YOUR-DOMAIN.com` in `public/robots.txt`.
Local preview: `npx wrangler dev` in `worker/` (port 8787) and `npx wrangler pages dev public` (port 8788), with `<script>window.PN_API='http://localhost:8787/api'</script>` and `ALLOWED_ORIGIN=http://localhost:8788`.

## 5. Safepay
**Sandbox first.** Create a sandbox account at https://sandbox.api.getsafepay.com and set `SAFEPAY_ENV=sandbox`.
- `SAFEPAY_API_KEY`: sandbox API key (used as `client` when creating the tracker, server side only).
- `SAFEPAY_SECRET_KEY`: shared secret that verifies the redirect signature.
- `SAFEPAY_WEBHOOK_SECRET`: from Dashboard → Developer → Webhooks. Add endpoint `https://yourdomain.com/api/payment/webhook`.

Flow: `POST /api/checkout` (server recalculates price) → Safepay tracker → hosted checkout → customer returns to `/api/payment/return` (signature checked) and/or Safepay calls the webhook (HMAC-SHA512 checked). Orders become **paid only after one of those verifications**, and processing is idempotent.

**Confirm in sandbox (documentation was ambiguous):**
1. `SAFEPAY_AMOUNT_UNIT`: `major` (1000.00 = Rs 1,000) or `minor` (100000). Place a Rs 100 test order; if the checkout shows the wrong amount, flip it.
2. Webhook payload shape: `parseWebhook()` in `worker/src/safepay.js` looks for `tracker` and a paid state. Trigger a test payment and compare with the real payload.
3. Redirect parameters (`tracker`, `sig`): if your account's redirect differs, the webhook still completes the order.

**Production:** create a production Safepay account, set `SAFEPAY_ENV=production`, replace the three Safepay secrets with production values, re-register the production webhook, and run one real low-value order.

## Environment variables
| Name | Type | Purpose |
|---|---|---|
| SHEET_ID | secret | Spreadsheet ID |
| GOOGLE_SERVICE_ACCOUNT_EMAIL / GOOGLE_PRIVATE_KEY | secret | Service account for Sheets + Drive |
| SAFEPAY_API_KEY / SAFEPAY_SECRET_KEY / SAFEPAY_WEBHOOK_SECRET | secret | Payments |
| JWT_SECRET | secret | Signs login sessions (random 32+ chars) |
| DOWNLOAD_SECRET | secret | Signs download links (random 32+ chars) |
| RESEND_API_KEY | secret | Transactional email |
| SITE_URL, API_ORIGIN, ALLOWED_ORIGIN | var | URLs |
| SAFEPAY_ENV, SAFEPAY_AMOUNT_UNIT, CURRENCY | var | Payment config |
| DOWNLOAD_EXPIRY_DAYS, MAX_DOWNLOADS | var | Download rules (defaults 30 / 5) |
| MAIL_FROM, ADMIN_EMAILS | var | Sender and admin allowlist (comma separated) |

Admins are normal accounts whose email is in `ADMIN_EMAILS`; register that account, then open `/admin.html`.

## Security notes
- Secrets only in Worker secrets; the browser never sees Safepay or Google keys.
- Prices are recomputed server-side; client prices are ignored. Demo products cannot be bought.
- PDFs stream through the Worker from private Drive. Links are HMAC-signed, expire, are download-limited and require a paid order.
- Passwords: PBKDF2-SHA256 (100k iterations, per-user salt). Sessions: 7-day signed tokens.
- All user output is HTML-escaped; inputs validated server-side.

## Known limitations (read before launch)
- **Google Sheets is not a transactional database.** There is no row locking; two simultaneous webhook + redirect calls could in rare cases both pass the "already paid" check. Fine for a small shop; move orders/downloads to Cloudflare D1 when volume grows. Sheets API also has quota (~60 reads/min/user); catalog reads are cached 30 s per Worker instance.
- No password-reset flow yet (admin can set a new hash manually or you can add a Resend-based reset). Add Cloudflare WAF rate-limiting rules for `/api/auth/*`.
- Product meta tags and JSON-LD are written by JavaScript (Googlebot runs it; some social previews won't). For server-rendered tags use Worker `HTMLRewriter` on `/product/*`.
- Product delete is a soft delete (status `deleted`) so order history stays intact.
- Policy pages contain template text only. Have them reviewed.
