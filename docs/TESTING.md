# Testing checklist
Mark each item only after you see it work. Use Safepay **sandbox** and a throw-away Google Sheet.

## A. Automated (offline)
- [ ] `cd worker && node test/flow.test.mjs` prints "All 27 checks passed"

## B. Setup
- [ ] `GET /api/health` returns `{"ok":true}`
- [ ] `GET /api/categories` returns the 10 categories with subcategories from the sheet
- [ ] Renaming a category in the sheet appears on the site within ~1 minute (no code change)
- [ ] Apps Script `setupSheets()` and `createAdminForm()` run without errors

## C. Google Form → shop
- [ ] Valid submission appears in Products as `draft`/`published` with a generated ID and unique slug
- [ ] Submission with sale price ≥ price, non-https image or wrong subcategory lands in Form_Errors, not Products
- [ ] Published product appears in Shop, its category page and search

## D. Browse (desktop + phone width 375px)
- [ ] Home: hero, categories, trending, latest, best sellers (empty states show, no fake data), newsletter subscribe adds a row to Subscribers
- [ ] Header dropdown lists all categories/subcategories; mobile Menu button works
- [ ] Live search shows suggestions after 2 characters; Enter opens results
- [ ] Shop filters: category, subcategory, price range, sort (newest, best selling, price asc/desc), pagination, URL updates and survives refresh
- [ ] Product page: gallery thumbs, sizes, skill level, materials, specs, instant download box, related products, Add to cart, Buy now
- [ ] Demo products show a Demo badge and cannot be added or bought
- [ ] View-source shows no PDF file ID anywhere; `/api/products` JSON has no `pdf_file_id`

## E. Accounts
- [ ] Register, sign out, sign in; wrong password shows a generic error
- [ ] Cart persists after refresh; remove works; unavailable products disappear
- [ ] Checkout requires sign-in and accepting terms

## F. Payment (Safepay sandbox)
- [ ] Rs 100 test order shows Rs 100 on the Safepay page (else flip `SAFEPAY_AMOUNT_UNIT`)
- [ ] Cancel on Safepay returns to cart; order row becomes `cancelled`
- [ ] Successful sandbox payment: order row `paid`, `paid_at` set, Downloads rows created, email received
- [ ] Order shows `paid` under My Orders; PDF downloads from My Downloads and from the email link
- [ ] Open the redirect URL again and re-send the webhook: no duplicate Downloads rows or emails
- [ ] Webhook with wrong signature returns 401 (use curl)
- [ ] Editing the amount/ID in the browser cannot change the price charged

## G. Download security
- [ ] Changing one character of the download link → 403
- [ ] Set `expiry_date` in the past → 410; set `download_count` = `max_downloads` → 429
- [ ] Setting the order to `pending` blocks the download
- [ ] PDF Drive file is not publicly shared (open it in a private window)

## H. Admin
- [ ] Non-admin account sees "Access denied" and API returns 403
- [ ] Dashboard numbers match the sheet
- [ ] Add / edit / delete product; add / edit / delete category and subcategory (delete blocked while in use)
- [ ] Approve and reject reviews; only approved appear on the product page
- [ ] Customers and orders lists show no password hashes

## I. Reviews
- [ ] Only a verified buyer can post; second review on same product is rejected; pending until approved

## J. SEO
- [ ] `/sitemap.xml` lists pages, categories, products; `robots.txt` has your domain
- [ ] Product page has unique title/meta description, JSON-LD (validate in Google Rich Results Test), image alt text
- [ ] Lighthouse mobile: accessibility ≥ 90

## K. Go-live
- [ ] Switch to production Safepay keys + webhook, place one real low-value order and refund it
- [ ] Review the policy pages, remove demo products, set Cloudflare rate limiting for `/api/auth/*`
