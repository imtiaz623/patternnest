/**
 * PatternNest – Google Apps Script (bound to your database Google Sheet).
 * Extensions > Apps Script > paste this file.
 *
 * 1. Run setupSheets()      once (creates any missing sheets + headers, seeds categories if empty).
 * 2. Run createAdminForm()  once (creates the admin product Google Form, links it to this sheet, installs the trigger).
 *
 * Form submissions are validated here and written to the Products sheet. Invalid ones go to "Form_Errors".
 * The Cloudflare Worker re-validates everything again when products are edited from the admin dashboard.
 */
const HEADERS = {
  "Products": [
    "product_id",
    "title",
    "slug",
    "description",
    "price",
    "sale_price",
    "category_id",
    "subcategory_id",
    "image_url",
    "pdf_file_id",
    "status",
    "created_at",
    "gallery_urls",
    "sizes",
    "skill_level",
    "materials",
    "specifications",
    "file_format",
    "is_demo"
  ],
  "Categories": [
    "category_id",
    "category_name",
    "slug",
    "parent_category_id",
    "image_url",
    "status"
  ],
  "Orders": [
    "order_id",
    "customer_name",
    "customer_email",
    "product_ids",
    "amount",
    "payment_status",
    "transaction_id",
    "created_at",
    "currency",
    "paid_at"
  ],
  "Customers": [
    "customer_id",
    "name",
    "email",
    "created_at",
    "password_hash"
  ],
  "Downloads": [
    "download_id",
    "order_id",
    "product_id",
    "customer_email",
    "download_status",
    "expiry_date",
    "download_count",
    "max_downloads",
    "created_at"
  ],
  "Reviews": [
    "review_id",
    "product_id",
    "customer_name",
    "customer_email",
    "rating",
    "review_text",
    "status",
    "created_at"
  ],
  "Subscribers": [
    "email",
    "created_at"
  ]
};
const CATEGORY_SEED = [["c01", "Women's Sewing Patterns", "womens-sewing-patterns", "", "", "active"], ["c01s01", "Dresses", "dresses", "c01", "", "active"], ["c01s02", "Tops", "tops", "c01", "", "active"], ["c01s03", "Skirts", "skirts", "c01", "", "active"], ["c01s04", "Jumpsuits", "jumpsuits", "c01", "", "active"], ["c01s05", "Trousers & Shorts", "trousers-shorts", "c01", "", "active"], ["c01s06", "Jackets & Coats", "jackets-coats", "c01", "", "active"], ["c01s07", "Special Occasion", "special-occasion", "c01", "", "active"], ["c01s08", "Swimwear", "swimwear", "c01", "", "active"], ["c01s09", "Lingerie", "lingerie", "c01", "", "active"], ["c01s10", "Pyjamas & Loungewear", "pyjamas-loungewear", "c01", "", "active"], ["c02", "Men's Sewing Patterns", "mens-sewing-patterns", "", "", "active"], ["c02s01", "Shirts", "shirts", "c02", "", "active"], ["c02s02", "Trousers", "trousers", "c02", "", "active"], ["c02s03", "Jackets", "jackets", "c02", "", "active"], ["c02s04", "Shorts", "shorts", "c02", "", "active"], ["c03", "Children's Sewing Patterns", "childrens-sewing-patterns", "", "", "active"], ["c03s01", "Baby Patterns", "baby-patterns", "c03", "", "active"], ["c03s02", "Girls Patterns", "girls-patterns", "c03", "", "active"], ["c03s03", "Boys Patterns", "boys-patterns", "c03", "", "active"], ["c03s04", "Toddler Patterns", "toddler-patterns", "c03", "", "active"], ["c04", "Accessories", "accessories", "", "", "active"], ["c04s01", "Bags", "bags", "c04", "", "active"], ["c04s02", "Purses", "purses", "c04", "", "active"], ["c04s03", "Hats", "hats", "c04", "", "active"], ["c04s04", "Scarves", "scarves", "c04", "", "active"], ["c05", "Craft Patterns", "craft-patterns", "", "", "active"], ["c05s01", "Embroidery", "embroidery", "c05", "", "active"], ["c05s02", "Quilting", "quilting", "c05", "", "active"], ["c05s03", "Sewing Crafts", "sewing-crafts", "c05", "", "active"], ["c06", "Home Decor", "home-decor", "", "", "active"], ["c06s01", "Cushion Covers", "cushion-covers", "c06", "", "active"], ["c06s02", "Curtains", "curtains", "c06", "", "active"], ["c06s03", "Table Decor", "table-decor", "c06", "", "active"], ["c07", "Pet Accessories", "pet-accessories", "", "", "active"], ["c07s01", "Dog Clothes", "dog-clothes", "c07", "", "active"], ["c07s02", "Pet Beds", "pet-beds", "c07", "", "active"], ["c07s03", "Pet Accessories", "pet-accessories-pet-accessories", "c07", "", "active"], ["c08", "Toys & Dolls", "toys-dolls", "", "", "active"], ["c08s01", "Teddy Bears", "teddy-bears", "c08", "", "active"], ["c08s02", "Dolls", "dolls", "c08", "", "active"], ["c08s03", "Soft Toys", "soft-toys", "c08", "", "active"], ["c09", "Costume Patterns", "costume-patterns", "", "", "active"], ["c09s01", "Historical", "historical", "c09", "", "active"], ["c09s02", "Fantasy", "fantasy", "c09", "", "active"], ["c09s03", "Halloween", "halloween", "c09", "", "active"], ["c10", "Digital Templates", "digital-templates", "", "", "active"], ["c10s01", "Printable Templates", "printable-templates", "c10", "", "active"], ["c10s02", "Design Templates", "design-templates", "c10", "", "active"], ["c10s03", "PDF Patterns", "pdf-patterns", "c10", "", "active"]];

function setupSheets() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(HEADERS).concat(['Form_Errors']).forEach(function (name) {
    let sh = ss.getSheetByName(name) || ss.insertSheet(name);
    const h = name === 'Form_Errors' ? ['time', 'reason', 'submitted_values'] : HEADERS[name];
    if (sh.getLastRow() === 0) { sh.getRange(1, 1, 1, h.length).setValues([h]).setFontWeight('bold'); sh.setFrozenRows(1); }
  });
  const cat = ss.getSheetByName('Categories');
  if (cat.getLastRow() <= 1) cat.getRange(2, 1, CATEGORY_SEED.length, 6).setValues(CATEGORY_SEED);
  SpreadsheetApp.getUi().alert('Sheets are ready.');
}

function categoryLists_() {
  const rows = SpreadsheetApp.getActive().getSheetByName('Categories').getDataRange().getValues().slice(1)
    .filter(function (r) { return r[0] && r[5] !== 'deleted'; });
  const parents = rows.filter(function (r) { return !r[3]; });
  const subs = [];
  parents.forEach(function (p) { rows.filter(function (r) { return r[3] === p[0]; }).forEach(function (s) { subs.push(p[1] + ' / ' + s[1]); }); });
  return { rows: rows, parents: parents.map(function (p) { return p[1]; }), subs: subs };
}

/** Creates the admin form. Re-run refreshCategoryChoices() after adding categories. */
function createAdminForm() {
  const ss = SpreadsheetApp.getActive(), lists = categoryLists_();
  const form = FormApp.create('PatternNest – Add product');
  form.setDescription('Admin only. Products are validated before they appear in the shop. Do not share this form link.');
  form.addTextItem().setTitle('Product title').setRequired(true);
  form.addParagraphTextItem().setTitle('Description').setRequired(true);
  form.addTextItem().setTitle('Price').setHelpText('Numbers only, e.g. 1500').setRequired(true)
    .setValidation(FormApp.createTextValidation().requireNumberGreaterThan(0).build());
  form.addTextItem().setTitle('Sale price').setHelpText('Optional. Must be lower than price.');
  form.addListItem().setTitle('Main category').setChoiceValues(lists.parents).setRequired(true);
  form.addListItem().setTitle('Subcategory').setHelpText('Choose a subcategory that belongs to the main category.').setChoiceValues(lists.subs).setRequired(true);
  form.addTextItem().setTitle('Product image URL').setHelpText('https:// link to the main image').setRequired(true);
  form.addTextItem().setTitle('PDF file ID').setHelpText('Google Drive file ID of the PDF. Share the file with the service account email (Viewer).').setRequired(true);
  form.addMultipleChoiceItem().setTitle('Product status').setChoiceValues(['Draft', 'Published']).setRequired(true);
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());
  ScriptApp.newTrigger('onFormSubmit').forSpreadsheet(ss).onFormSubmit().create();
  PropertiesService.getScriptProperties().setProperty('FORM_ID', form.getId());
  Logger.log('Edit URL: ' + form.getEditUrl()); Logger.log('Share URL: ' + form.getPublishedUrl());
  SpreadsheetApp.getUi().alert('Form created. See View > Logs for the links. Restrict responses to your organisation or specific people in Form settings.');
}

function refreshCategoryChoices() {
  const form = FormApp.openById(PropertiesService.getScriptProperties().getProperty('FORM_ID')), lists = categoryLists_();
  form.getItems(FormApp.ItemType.LIST).forEach(function (it) {
    const li = it.asListItem();
    if (li.getTitle() === 'Main category') li.setChoiceValues(lists.parents);
    if (li.getTitle() === 'Subcategory') li.setChoiceValues(lists.subs);
  });
}

function fail_(reason, values) {
  const sh = SpreadsheetApp.getActive().getSheetByName('Form_Errors') || SpreadsheetApp.getActive().insertSheet('Form_Errors');
  sh.appendRow([new Date().toISOString(), reason, JSON.stringify(values)]);
}
const first_ = function (e, k) { return String((e.namedValues[k] || [''])[0]).trim(); };
function slugify_(s) { return s.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 80); }

/** Trigger: runs on every form submission. */
function onFormSubmit(e) {
  const ss = SpreadsheetApp.getActive();
  const title = first_(e, 'Product title'), desc = first_(e, 'Description'), price = Number(first_(e, 'Price'));
  const saleRaw = first_(e, 'Sale price'), sale = saleRaw === '' ? '' : Number(saleRaw);
  const mainName = first_(e, 'Main category'), subLabel = first_(e, 'Subcategory');
  const image = first_(e, 'Product image URL'), pdf = first_(e, 'PDF file ID'), statusRaw = first_(e, 'Product status');
  const err = [];
  if (title.length < 3 || title.length > 150) err.push('Title must be 3-150 characters');
  if (!isFinite(price) || price <= 0) err.push('Price must be a positive number');
  if (sale !== '' && (!isFinite(sale) || sale <= 0 || sale >= price)) err.push('Sale price must be lower than price');
  if (!/^https:\/\/\S+$/.test(image)) err.push('Image URL must start with https://');
  if (!/^[\w-]{10,120}$/.test(pdf)) err.push('PDF file ID looks invalid');
  const lists = categoryLists_();
  const main = lists.rows.filter(function (r) { return !r[3] && r[1] === mainName; })[0];
  const subName = subLabel.indexOf(' / ') > -1 ? subLabel.split(' / ').slice(1).join(' / ') : subLabel;
  const sub = main && lists.rows.filter(function (r) { return r[3] === main[0] && r[1] === subName; })[0];
  if (!main) err.push('Unknown main category');
  else if (!sub) err.push('Subcategory does not belong to the main category');
  if (err.length) return fail_(err.join('; '), e.namedValues);

  const sh = ss.getSheetByName('Products'), head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0];
  const existing = sh.getDataRange().getValues().slice(1).map(function (r) { return r[head.indexOf('slug')]; });
  let slug = slugify_(title) || 'product'; if (existing.indexOf(slug) > -1) slug += '-' + Utilities.getUuid().slice(0, 4);
  const rec = { product_id: 'prd_' + Utilities.getUuid().replace(/-/g, '').slice(0, 14), title: title, slug: slug, description: desc,
    price: price, sale_price: sale, category_id: main[0], subcategory_id: sub[0], image_url: image, pdf_file_id: pdf,
    status: statusRaw === 'Published' ? 'published' : 'draft', created_at: new Date().toISOString(), file_format: 'PDF', is_demo: 'FALSE' };
  sh.appendRow(head.map(function (h) { return rec[h] === undefined ? '' : rec[h]; }));
}
