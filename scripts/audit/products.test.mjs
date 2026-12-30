import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import { applySelection, isUnisexCategory, optionPriceRange, normalizeImageUrl, normalizeProduct, normalizeVariations, localizedText, optionLabel } from "../../src/services/products/adapter.ts"
import { createProductRepository, parseProductSource } from "../../src/services/products/repository.ts"
import { featuredOrder, merchandisingTier, offerCarousel } from "../../src/services/products/merchandising.ts"
import { parseSizeMl } from "../../src/services/products/size.ts"
import { cleanProductText } from "../../src/services/products/productText.ts"
import { createCatalogHandler } from "../../supabase/functions/company-catalog/handler.ts"
import { pairControls } from "../../src/lib/controlPairs.ts"
import { cardSale, cheapestOptionSale, highestSalePercentage, productSale } from "../../src/lib/productSale.ts"

test("sale presentation uses the trusted pair and rounds only its visual percentage", () => {
  assert.deepEqual(productSale({ price: 900, compareAtPrice: 1100 }), { before: 1100, percentage: 18 })
  const product = { price: 1100, compareAtPrice: 1500 }
  assert.equal(productSale(product).percentage, 27)
  assert.equal(product.price, 1100)
})

test("sale presentation rejects absent, invalid, zero, negative and non-discounted prices", () => {
  for (const after of [null, undefined, "", "bad", "900", NaN, Infinity, -1, 0, 1100, 1200])
    assert.equal(productSale({ price: after, compareAtPrice: 1100 }), null)
  for (const before of [null, undefined, "", "bad", "1100", NaN, Infinity, -1, 0, 900, 800])
    assert.equal(productSale({ price: 900, compareAtPrice: before }), null)
})

test("sale presentation never claims rounded zero or a free product", () => {
  assert.equal(productSale({ price: 999.99, compareAtPrice: 1000 }).percentage, undefined)
  assert.equal(productSale({ price: 0.01, compareAtPrice: 1000 }).percentage, undefined)
})

test("unselected main-price ranges never borrow a discount from the root or another option", () => {
  assert.equal(productSale({ price: 900, compareAtPrice: 1500, requiresOptionSelection: true }), null)
  assert.equal(productSale({ price: 900, compareAtPrice: 1500, requiresOptionSelection: true, selectedOptions: [] }), null)
})

test("selected option sale changes with the existing adapter's selected price pair", () => {
  const p = normalize({ price_before_discount: 1500, variations: [{ ...boxVariation, options: [
    { ...boxVariation.options[0], price_before_discount: 1100, price_after_discount: 900 },
    { ...boxVariation.options[1], price_before_discount: 1100, price_after_discount: 1100 },
  ] }] })
  assert.equal(productSale(p), null)
  assert.equal(productSale(applySelection(p, { 4800: "12203" }, "en")).percentage, 18)
  assert.equal(productSale(applySelection(p, { 4800: "12202" }, "ar")), null)
})

// Test fixtures only, shaped like the live WEBSITE responses (2026-10-16).
// They never enter application configuration or inventory.
const config = { businessId: 84116, currency: "EGP", mediaOrigin: "https://media.example.test", productTypeGender: { 1344: "men", 1382: "women" }, categoryNames: { 1382: "Perfumes for women" } }
const row = { id: 19, product_type: 1382, name: "Test Scent Eau de Parfum", description: "Company description. 100ML", price_before_discount: null, price_after_discount: 1100, image: "https://media.example.test/media/bottle.jpg", is_available: true, is_variation_available: false, is_offer: false, offer_valid_from: null, offer_valid_to: null }
const boxVariation = { id: 4800, name: "إختار", is_required: true, is_select_multiple: false, min_selection: 1, max_selection: 1, is_main_price: true, options: [
  { id: 12203, name: "بدون علبة", additional_price: null, price_before_discount: null, price_after_discount: 900 },
  { id: 12202, name: "بالعلبه", additional_price: null, price_before_discount: null, price_after_discount: 1100 },
] }
const normalize = (changes = {}, locale = "en", meta, gallery) => normalizeProduct({ ...row, ...changes }, config, locale, meta, gallery)

test("live product maps to the frontend model with business/product identity", () => {
  const p = normalize()
  assert.equal(p.id, "19"); assert.equal(p.businessId, 84116); assert.equal(p.productId, 19); assert.equal(p.slug, "product-19")
  assert.equal(p.name, "Test Scent Eau de Parfum"); assert.equal(p.description, "Company description. 100ML")
  assert.equal(p.currency, "EGP"); assert.equal(p.category.id, 1382); assert.equal(p.category.name, "Perfumes for women")
  assert.equal(p.requiresOptionSelection, false); assert.deepEqual(p.variations, [])
})
test("gender comes from the company product type; metadata may override; unknown types stay unknown", () => {
  assert.equal(normalize().gender, "women")
  assert.equal(normalize({ product_type: 1344 }).gender, "men")
  assert.equal(normalize({ product_type: 999 }).gender, undefined)
  assert.equal(normalize({ product_type: null }).gender, undefined)
  assert.equal(normalize({}, "en", { business_id: 84116, product_id: 19, gender: "unisex" }).gender, "unisex")
})
test("Arabic: our Supabase Arabic first, otherwise company English marked as English", () => {
  const fallback = normalize({}, "ar")
  assert.equal(fallback.name, "Test Scent Eau de Parfum"); assert.equal(fallback.description, "Company description. 100ML")
  assert.deepEqual(fallback.contentLocale, { name: "en", description: "en" })
  assert.equal(fallback.translations.name.ar, null)
  const meta = { business_id: 84116, product_id: 19, name_ar: "عطر تجريبي", editorial_description_ar: "وصف عربي" }
  const ar = normalize({}, "ar", meta)
  assert.equal(ar.name, "عطر تجريبي"); assert.equal(ar.description, "وصف عربي"); assert.deepEqual(ar.contentLocale, { name: "ar", description: "ar" })
  const en = normalize({}, "en", meta)
  assert.equal(en.name, "Test Scent Eau de Parfum"); assert.equal(en.description, "Company description. 100ML")
  assert.equal(localizedText({ en: null, ar: "وصف" }, "en"), "وصف")
})
test("prices: after is current; before only when a valid higher price", () => {
  assert.equal(normalize().price, 1100); assert.equal(normalize().compareAtPrice, undefined)
  assert.deepEqual([normalize({ price_before_discount: 1500 }).price, normalize({ price_before_discount: 1500 }).compareAtPrice], [1100, 1500])
  for (const before of [1100, 900, "", "oops", -5]) assert.equal(normalize({ price_before_discount: before }).compareAtPrice, undefined)
  assert.equal(normalize({ price_after_discount: "1200" }).price, 1200); assert.equal(normalize({ price_after_discount: 0 }).price, 0)
  for (const after of [null, "", -1, NaN, "oops"]) assert.throws(() => normalize({ price_after_discount: after }))
})
test("images: absolute company URLs pass; unsafe or relative-without-origin rejected", () => {
  assert.equal(normalize().packshot.src, "https://media.example.test/media/bottle.jpg")
  assert.equal(normalize({ image: "/media/x.png" }).packshot.src, "https://media.example.test/media/x.png")
  assert.throws(() => normalizeImageUrl("/media/x"))
  for (const value of ["javascript:alert(1)", "//evil.test/x", "https://user:secret@cdn.example.test/x", ""]) assert.throws(() => normalizeImageUrl(value, config.mediaOrigin))
})
test("missing supplemental data is empty, never invented", () => {
  const p = normalize()
  assert.equal(p.brand, undefined); assert.equal(p.family, undefined); assert.equal(p.fragranceFamily, undefined)
  assert.deepEqual(p.notes, []); assert.deepEqual(p.gallery, []); assert.equal(p.ingredients, undefined)
  assert.deepEqual(p.story, { description: "Company description. 100ML", composition: { top: [], heart: [], base: [] }, character: [] })
})
test("malformed company values fail instead of becoming fake catalogue data", () => {
  for (const changes of [
    { id: Number.MAX_SAFE_INTEGER + 1 }, { id: 0 }, { id: "19" }, { is_available: "true" },
    { product_type: "men" }, { product_type: -1 }, { name: " " }, { name: { en: "x" } }, { description: 5 },
  ]) assert.throws(() => normalize(changes))
})
test("supplemental merge needs both identities and never overrides commercial data", () => {
  const meta = { business_id: 84116, product_id: 19, brand: "Fixture brand", fragrance_family: "woody", top_notes: ["Bergamot"], heart_notes: ["Rose"], base_notes: ["Cedar"], price: 1, name: "Override" }
  const p = normalize({}, "en", meta)
  assert.equal(p.brand, "Fixture brand"); assert.equal(p.family, "woody"); assert.deepEqual(p.notes, ["Bergamot", "Rose", "Cedar"])
  assert.equal(p.price, 1100); assert.equal(p.name, "Test Scent Eau de Parfum")
  assert.equal(normalize({}, "en", { ...meta, business_id: 1 }).brand, undefined)
  assert.equal(normalize({}, "en", { ...meta, product_id: 20 }).brand, undefined)
})
test("gallery joins both identities, orders deterministically and localizes alt", () => {
  const gallery = [
    { id: "b", business_id: 84116, product_id: 19, sort_order: 2, image_url: "/b", alt_en: "Back" },
    { id: "a", business_id: 84116, product_id: 19, sort_order: 1, image_url: "/a", alt_ar: "أمام" },
    { id: "c", business_id: 1, product_id: 19, sort_order: 0, image_url: "/wrong" },
  ]
  const p = normalize({}, "ar", undefined, gallery)
  assert.deepEqual(p.gallery.map((x) => x.src), ["https://media.example.test/a", "https://media.example.test/b"])
  assert.deepEqual(p.gallery.map((x) => x.alt), ["أمام", "Back"])
  assert.equal(p.packshot.src, "https://media.example.test/media/bottle.jpg", "company image stays primary")
})
test("size parser: obvious ml only, one value, no sets; text untouched", () => {
  assert.equal(parseSizeMl("X", "Saffron, Jasmine.100ML"), 100)
  assert.equal(parseSizeMl("MUSAMAM BLACK INTENSE 100 ML"), 100)
  assert.equal(parseSizeMl("X", "50ml ... 50 ml"), 50)
  assert.equal(parseSizeMl("X 75 Ml"), 75)
  assert.equal(parseSizeMl("X", "100ml and 150ml"), undefined)
  assert.equal(parseSizeMl("BLEU DE CHANEL GIFT SET", "100ml"), undefined)
  assert.equal(parseSizeMl("X", "7 x 40ml EDP"), undefined)
  assert.equal(parseSizeMl("X", "3.4 oz"), undefined)
  assert.equal(parseSizeMl("X", "1.5ml"), undefined)
  assert.equal(parseSizeMl("X", "no size"), undefined)
  const p = normalize()
  assert.equal(p.size, "100ml"); assert.equal(p.sizeSource, "parsed"); assert.equal(p.description, "Company description. 100ML")
  const curated = normalize({}, "en", { business_id: 84116, product_id: 19, size_ml: 75 })
  assert.equal(curated.size, "75ml"); assert.equal(curated.sizeSource, "metadata")
})
test("box / no-box variations keep ids, labels and prices; known labels get English", () => {
  const p = normalize({ is_variation_available: true, variations: [boxVariation] })
  assert.equal(p.requiresOptionSelection, true)
  const [v] = p.variations
  assert.equal(v.id, "4800"); assert.equal(v.required, true); assert.equal(v.replacesPrice, true)
  assert.deepEqual(v.name, { en: "Choose", ar: "إختار" })
  assert.deepEqual(v.options.map((o) => [o.id, o.name.en, o.name.ar, o.price]), [["12203", "Without box", "بدون علبة", 900], ["12202", "With box", "بالعلبه", 1100]])
  assert.deepEqual(optionLabel("Gift wrap"), { en: "Gift wrap", ar: "Gift wrap" })
  for (const bad of [[{ ...boxVariation, options: [] }], [{ ...boxVariation, id: "x" }], [{ ...boxVariation, is_select_multiple: true }], [{ ...boxVariation, options: [{ id: 0, name: "x" }] }], "nope"])
    assert.throws(() => normalizeVariations(bad))
})
test("main-price option replaces the base price and makes a distinct, safe bag line", () => {
  const p = normalize({ is_variation_available: true, variations: [boxVariation] })
  assert.throws(() => applySelection(p, {}, "en"), /required/)
  assert.throws(() => applySelection(p, { 4800: "99" }, "en"))
  assert.throws(() => applySelection(p, { 4800: "12203", 1: "2" }, "en"))
  const without = applySelection(p, { 4800: "12203" }, "en")
  const withBox = applySelection(p, { 4800: "12202" }, "ar")
  assert.equal(without.price, 900); assert.equal(without.compareAtPrice, undefined); assert.equal(withBox.price, 1100)
  assert.equal(without.id, "19~12203"); assert.notEqual(without.id, withBox.id)
  assert.equal(without.name, "Test Scent Eau de Parfum (Without box)"); assert.equal(withBox.name, "Test Scent Eau de Parfum (بالعلبه)")
  assert.deepEqual(without.selectedOptions, [{ variationId: 4800, optionId: 12203, label: { en: "Without box", ar: "بدون علبة" } }])
  assert.equal(without.productId, 19); assert.equal(without.businessId, 84116); assert.equal(without.requiresOptionSelection, false)
  const plain = normalize()
  assert.equal(applySelection(plain, {}, "en").id, "19")
})
test("From price: lowest required main-price option; none without price-changing options", () => {
  const boxed = normalize({ is_variation_available: true, variations: [boxVariation] })
  assert.deepEqual(optionPriceRange(boxed), { min: 900, max: 1100 })
  const same = normalize({ variations: [{ ...boxVariation, options: boxVariation.options.map((o) => ({ ...o, price_after_discount: 1000 })) }] })
  assert.deepEqual(optionPriceRange(same), { min: 1000, max: 1000 }, "equal options: exact price, no From")
  assert.equal(optionPriceRange(normalize()), undefined)
  assert.equal(optionPriceRange(normalize({ variations: [{ ...boxVariation, is_main_price: false, options: [{ id: 1, name: "Gift wrap", additional_price: 50 }] }] })), undefined)
  assert.equal(optionPriceRange(applySelection(boxed, { 4800: "12203" }, "en")) .min, 900)
})
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
/** The real /all-products takes ~3 s, far longer than the first page. */
const slow = (value) => new Promise((resolve) => setTimeout(() => resolve(value), 20))
const repoOptions = (changes = {}) => ({
  source: "live", config, mock: () => { throw new Error("mock used") },
  firstPage: async () => ({ products: [{ ...row, id: 21 }], total: 3 }),
  company: async () => ({ products: [row, { ...row, id: 20, is_variation_available: true }, { ...row, id: 21 }], categoryNames: { 1382: "Perfumes for women" } }),
  supplemental: async (business) => { assert.equal(business, 84116); return { metadata: [{ business_id: 84116, product_id: 19, brand: "Fixture brand" }], gallery: [] } },
  detail: async (id) => ({ ...row, id, is_variation_available: true, variations: [boxVariation] }),
  ...changes,
})
test("repository: mock makes no remote calls; live failure never falls back to mock", async () => {
  let mocks = 0
  const failing = repoOptions({ mock: () => { mocks++; return [] }, firstPage: async () => { throw new Error("offline") }, company: async () => { throw new Error("offline") } })
  const mock = createProductRepository({ ...failing, source: "mock" })
  await mock.load(); assert.deepEqual(mock.getCatalog("en"), []); assert.equal(mocks, 1); assert.equal(mock.state().complete, true)
  const live = createProductRepository(failing)
  await assert.rejects(live.load(), /offline/); assert.throws(() => live.getCatalog("en"), /unavailable/); assert.equal(mocks, 1)
  await assert.rejects(createProductRepository(repoOptions({ firstPage: async () => ({ products: [], total: 0 }), company: () => slow({ products: [], categoryNames: {} }) })).load(), /empty/)
  // A failed first page is rescued by the full catalogue when that arrives.
  const rescued = createProductRepository(repoOptions({ firstPage: async () => { throw new Error("page offline") } }))
  await rescued.load(); assert.equal(rescued.state().complete, true)
  await assert.rejects(createProductRepository(repoOptions({ company: async () => ({ products: [row, row], categoryNames: {} }) })).loadAll(), /Duplicate/)
  assert.equal(parseProductSource(), "mock"); assert.equal(parseProductSource("live"), "live")
  for (const value of ["automatic", "hybrid"]) assert.throws(() => parseProductSource(value))
})
test("repository: first page renders, full catalogue follows newest-first; a failed full load is reported", async () => {
  let changes = 0
  let full
  const repo = createProductRepository(repoOptions({ onChange: () => changes++, company: () => (full = slow(repoOptions().company()).then((p) => p)) }))
  await repo.load()
  assert.deepEqual(repo.getCatalog("en").map((p) => p.id), ["21"]); assert.deepEqual(repo.state(), { complete: false, total: 3, failed: false })
  await full; await tick()
  assert.deepEqual(repo.getCatalog("en").map((p) => p.id), ["21", "20", "19"], "same order as the company /products pages")
  assert.equal(repo.state().complete, true); assert.ok(changes >= 1)
  const broken = createProductRepository(repoOptions({ company: () => slow().then(() => { throw new Error("slow upstream") }) }))
  await broken.load(); await slow(); await tick()
  assert.deepEqual(broken.state(), { complete: false, total: 3, failed: true })
  assert.deepEqual(broken.getCatalog("en").map((p) => p.id), ["21"], "first page stays; never mock")
  // A page mounted before the first products is told when they can be shown.
  let told = 0
  let firstPage
  const waiting = createProductRepository(repoOptions({ onChange: () => told++, firstPage: () => (firstPage = slow({ products: [row], total: 3 })), company: () => new Promise(() => {}) }))
  assert.equal(waiting.available(), false)
  const loading = waiting.load()
  assert.equal(waiting.available(), false, "still nothing to show")
  await firstPage; await loading
  assert.equal(waiting.available(), true); assert.equal(told, 1)
  assert.equal(createProductRepository(repoOptions({ source: "mock" })).available(), true)
  // Retrying is pending again, not failed, until it answers; it can fail again.
  const retry = broken.loadAll()
  assert.equal(broken.state().failed, false, "a retry in progress is not reported as failed")
  await assert.rejects(retry, /slow upstream/)
  assert.equal(broken.state().failed, true)
})
test("repository: session cache shows the full catalogue at once and refreshes it", async () => {
  let saved
  let fresh = false
  const cache = { read: () => saved && { snapshot: saved, fresh }, write: (snapshot) => { saved = snapshot } }
  let firstPages = 0, fulls = 0
  const options = repoOptions({ cache, firstPage: async () => { firstPages++; return { products: [{ ...row, id: 21 }], total: 3 } }, company: async () => { fulls++; return { products: [row, { ...row, id: 21 }], categoryNames: {} } } })
  const first = createProductRepository(options)
  await first.load(); await tick()
  assert.equal(saved.products.length, 2); assert.equal(firstPages, 1)
  const second = createProductRepository(options)
  await second.load()
  assert.equal(second.state().complete, true, "cached catalogue is complete immediately"); assert.equal(firstPages, 1, "no first-page wait")
  await tick(); assert.equal(fulls, 2, "one full load per visit (in-flight load reused); the cached visit refreshes in the background")
  fresh = true
  const third = createProductRepository(options)
  await third.load(); await tick()
  assert.equal(third.state().complete, true); assert.equal(fulls, 2, "a fresh cache is not downloaded again")
})
test("repository: our optional Supabase rows failing never takes the company catalogue down", async () => {
  const quiet = console.warn
  console.warn = () => {}
  try {
    let saved
    const cache = { read: () => undefined, write: (snapshot) => { saved = snapshot } }
    const offline = async () => { throw new Error("metadata offline") }
    const repo = createProductRepository(repoOptions({ cache, supplemental: offline, company: () => slow(repoOptions().company()) }))
    await repo.load()
    assert.deepEqual(repo.getCatalog("en").map((p) => p.id), ["21"], "first page shows without our rows")
    await slow(); await tick()
    assert.deepEqual(repo.getCatalog("en").map((p) => p.id), ["21", "20", "19"]); assert.equal(repo.state().complete, true)
    assert.equal(repo.getCatalog("ar")[2].brand, undefined, "company data only, nothing invented")
    assert.equal(saved, undefined, "a catalogue without our rows is not cached, so the next load asks again")
    // Both company requests fail too: that is still an error.
    await assert.rejects(createProductRepository(repoOptions({ supplemental: offline, firstPage: async () => { throw new Error("page offline") }, company: async () => { throw new Error("offline") } })).load(), /page offline/)
    // A first page that cannot be used is rescued by the full catalogue.
    const rescued = createProductRepository(repoOptions({ firstPage: async () => ({ products: [], total: 0 }) }))
    await rescued.load(); assert.equal(rescued.state().complete, true)
  } finally {
    console.warn = quiet
  }
})
test("company client: one retry after a transient failure; never after a timeout or a client error", async (t) => {
  const { fetchWelpFirstPage, fetchWelpCatalog } = await import("../../src/services/products/welp.ts")
  const page = { count: 3, results: [row] }
  const json = (body, status = 200) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status })
  const real = globalThis.fetch
  t.after(() => { globalThis.fetch = real })
  const script = (...steps) => {
    const calls = []
    globalThis.fetch = (url, init) => {
      calls.push(url)
      const step = steps[Math.min(calls.length - 1, steps.length - 1)]
      return step(init)
    }
    return calls
  }
  const offline = () => Promise.reject(new TypeError("Load failed"))
  let calls = script(offline, async () => json(page))
  assert.equal((await fetchWelpFirstPage()).total, 3); assert.equal(calls.length, 2, "a dropped connection is tried once more")
  for (const status of [429, 500, 502, 503, 504]) {
    calls = script(async () => json({}, status), async () => json(page))
    assert.equal((await fetchWelpFirstPage()).total, 3, `HTTP ${status}`); assert.equal(calls.length, 2)
  }
  calls = script(async () => json('{"data": [{"products": ['), async () => json({ data: [{ name: "Women", products: [row] }] }))
  assert.equal((await fetchWelpCatalog()).products.length, 1, "a cut-off body is tried once more"); assert.equal(calls.length, 2)
  calls = script(offline)
  await assert.rejects(fetchWelpFirstPage()); assert.equal(calls.length, 2, "one retry only, never a loop")
  calls = script(async () => json({}, 404))
  await assert.rejects(fetchWelpFirstPage()); assert.equal(calls.length, 1, "a client error is not retried")
  // A request that never answers is aborted at the timeout and not repeated.
  t.mock.timers.enable({ apis: ["setTimeout"] })
  calls = script((init) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))))
  const stalled = assert.rejects(fetchWelpFirstPage())
  await Promise.resolve()
  t.mock.timers.tick(20000)
  await stalled; assert.equal(calls.length, 1, "no second 20-second wait")
  t.mock.timers.reset()
})
// Shaped like the live /all-products of 2026-11-09: product 14113 is listed in
// "Offers" and again in "Perfumes for women", byte-identical.
const shared = { ...row, id: 14113, name: "Olympéa Eau de Parfum", price_before_discount: 1100, price_after_discount: 599, is_offer: true, offer_valid_from: "2026-11-09", offer_valid_to: "2027-01-09" }
const menRows = Array.from({ length: 14 }, (_, i) => ({ ...row, id: 200 + i, product_type: 1344, name: `Men Fixture ${i}` }))
const womenRows = Array.from({ length: 14 }, (_, i) => ({ ...row, id: 300 + i, name: `Women Fixture ${i}` }))
const groupedCatalogue = (copy = shared) => ({ data: [
  { name: "Offers", products: [shared] },
  { name: "Perfumes For Men", products: menRows },
  { name: "Perfumes for women", products: [...womenRows.slice(0, 7), copy, ...womenRows.slice(7)] },
] })
const serveCatalogue = (t, body) => {
  const real = globalThis.fetch
  t.after(() => { globalThis.fetch = real })
  const calls = []
  globalThis.fetch = async (url) => { calls.push(String(url)); return new Response(JSON.stringify(body), { status: 200 }) }
  return calls
}

test("company catalogue: a product shared by two groups is kept once, in place, with one request", async (t) => {
  const { fetchWelpCatalog } = await import("../../src/services/products/welp.ts")
  // The second copy has its keys in another order: same record, same product.
  const calls = serveCatalogue(t, groupedCatalogue(Object.fromEntries(Object.entries(shared).reverse())))
  const catalogue = await fetchWelpCatalog()
  assert.equal(calls.length, 1, "no extra catalogue request")
  const ids = catalogue.products.map((p) => p.id)
  assert.equal(ids.length, 29, "29 products from 30 group entries")
  assert.equal(new Set(ids).size, ids.length, "no id twice")
  assert.equal(ids[0], 14113, "kept at its first position; other entries keep their order")
  assert.deepEqual(ids.slice(1), [...menRows, ...womenRows].map((p) => p.id))
  assert.deepEqual(catalogue.categoryNames, { 1344: "Perfumes For Men", 1382: "Perfumes for women" }, "group names exactly as before")
})

test("company catalogue: shared product loads the full catalogue once; pages and search never repeat it", async (t) => {
  const { fetchWelpCatalog } = await import("../../src/services/products/welp.ts")
  serveCatalogue(t, groupedCatalogue())
  const repo = createProductRepository(repoOptions({ firstPage: async () => ({ products: [shared], total: 29 }), company: fetchWelpCatalog }))
  await repo.load(); await repo.loadAll()
  assert.deepEqual(repo.state(), { complete: true, total: 29, failed: false }, "the full catalogue is available again")
  for (const locale of ["en", "ar"]) {
    const all = repo.getCatalog(locale)
    assert.equal(all.length, 29)
    // Pages of 12, as /products shows them: 12 + 12 + 5, nothing repeated, nothing lost.
    const pages = [0, 1, 2].map((n) => all.slice(n * 12, n * 12 + 12).map((p) => p.productId))
    assert.deepEqual(pages.map((p) => p.length), [12, 12, 5], locale)
    assert.equal(new Set(pages.flat()).size, 29, `${locale}: no product on two pages`)
    assert.equal(all.filter((p) => p.name.toLowerCase().includes("olymp")).length, 1, `${locale}: search finds it once`)
    const olympea = all.find((p) => p.productId === 14113)
    assert.equal(olympea.price, 599); assert.equal(olympea.compareAtPrice, 1100, `${locale}: sale pair intact`)
  }
})

test("company catalogue: conflicting copies of one id and malformed data are still refused", async (t) => {
  const { fetchWelpCatalog } = await import("../../src/services/products/welp.ts")
  // A different commercial value under the same id is never silently picked.
  for (const change of [{ price_after_discount: 650 }, { is_available: false }, { name: "Olympéa Intense" }]) {
    serveCatalogue(t, groupedCatalogue({ ...shared, ...change }))
    await assert.rejects(fetchWelpCatalog(), /Conflicting duplicate product identity/, JSON.stringify(change))
  }
  // A conflict reaches the page as the existing "could not be loaded" state.
  serveCatalogue(t, groupedCatalogue({ ...shared, price_after_discount: 650 }))
  const repo = createProductRepository(repoOptions({ firstPage: async () => ({ products: [shared], total: 29 }), company: fetchWelpCatalog }))
  await repo.load(); await assert.rejects(repo.loadAll(), /Conflicting/)
  assert.equal(repo.state().failed, true)
  // Rows without a usable id are not merged here; the repository still refuses duplicates.
  serveCatalogue(t, { data: [{ name: "Offers", products: [{ ...row, id: null }] }, { name: "Women", products: [{ ...row, id: null }] }] })
  const noIds = await fetchWelpCatalog()
  assert.equal(noIds.products.length, 2)
  await assert.rejects(createProductRepository(repoOptions({ company: async () => noIds })).loadAll(), /Duplicate product identity/)
  serveCatalogue(t, { data: [{ name: "Offers", products: "not a list" }] })
  await assert.rejects(fetchWelpCatalog(), /Invalid catalogue/)
})

test("adapter: company images get a resized srcSet only when a resizer is configured", () => {
  const plain = normalizeProduct(row, config, "en")
  assert.equal(plain.packshot.srcSet, undefined)
  const resized = normalizeProduct(row, { ...config, imageResizer: "https://resizer.test/", imageWidths: [320, 640] }, "en")
  assert.equal(resized.packshot.src, "https://media.example.test/media/bottle.jpg", "the original stays the src (fallback, SEO)")
  assert.equal(
    resized.packshot.srcSet,
    "https://resizer.test/?url=https%3A%2F%2Fmedia.example.test%2Fmedia%2Fbottle.jpg&w=320&we&output=webp&q=82 320w, https://resizer.test/?url=https%3A%2F%2Fmedia.example.test%2Fmedia%2Fbottle.jpg&w=640&we&output=webp&q=82 640w",
  )
})
test("repository: merges empty or partial Supabase data, skips malformed rows, details on demand once", async () => {
  let details = 0
  const repo = createProductRepository(repoOptions({
    company: async () => ({ products: [row, { ...row, id: 20 }, { ...row, id: 22, price_after_discount: "bad" }], categoryNames: {} }),
    detail: async (id) => { details++; return { ...row, id, is_variation_available: true, variations: [boxVariation] } },
  }))
  await repo.load(); await tick()
  assert.deepEqual(repo.getCatalog("en").map((p) => p.id), ["20", "19"]); assert.equal(repo.skipped, 1)
  assert.equal(repo.getCatalog("ar")[1].brand, "Fixture brand"); assert.equal(repo.getCatalog("en")[0].brand, undefined)
  assert.equal(repo.getDetail(20, "en"), undefined)
  await Promise.all([repo.loadDetail(20), repo.loadDetail(20)]); await repo.loadDetail(20)
  assert.equal(details, 1); assert.equal(repo.getDetail(20, "ar").variations[0].options[0].name.ar, "بدون علبة")
})
test("repository: priming the same catalogue again only takes in the details that changed", () => {
  let built = 0
  const counted = new Proxy({ ...row }, { get: (target, key) => (key === "name" && built++, target[key]) })
  const snapshot = { products: [counted, { ...row, id: 20 }], categoryNames: {}, metadata: [], gallery: [] }
  const repo = createProductRepository(repoOptions())
  const detail = { ...row, id: 20, is_variation_available: true, variations: [boxVariation] }
  repo.prime(snapshot, [])
  const first = repo.getCatalog("en")
  const reads = built
  assert.ok(reads > 0)
  assert.equal(repo.getDetail(20, "en"), undefined)
  repo.prime(snapshot, [detail])
  assert.equal(repo.getCatalog("en"), first); assert.equal(built, reads)
  const shown = repo.getDetail(20, "en")
  assert.equal(shown.variations.length, 1)
  repo.prime(snapshot, [detail])
  assert.equal(repo.getDetail(20, "en"), shown)
  repo.prime(snapshot, [])
  assert.equal(repo.getDetail(20, "en"), undefined, "a detail no longer given is no longer shown")
  repo.prime({ ...snapshot, products: [{ ...row, name: "Renamed 50ml" }] }, [])
  assert.equal(repo.getCatalog("en").length, 1); assert.match(repo.getCatalog("en")[0].name, /Renamed/)
})
test("handover: a control pressed on the server's page is found again in the app's, whatever was added around it", () => {
  const server = ["menu", "add A", "add B", "previous", "next", "chat"]
  // The Offers rail loops once measured: a pause button appears (its hidden copies are left out before).
  assert.deepEqual(pairControls(server, ["menu", "add A", "add B", "pause", "previous", "next", "chat"]), [0, 1, 2, 4, 5, 6])
  // A control that changed (already in the wishlist) has no counterpart; the others keep theirs.
  assert.deepEqual(pairControls(["wish /p-1", "wish /p-2"], ["remove /p-1", "wish /p-2"]), [undefined, 1])
  // Identical controls pair in order.
  assert.deepEqual(pairControls(["x", "x"], ["x", "x"]), [0, 1])
  assert.deepEqual(pairControls(["x", "x"], ["x"]), [undefined, undefined], "never a guess between identical ones")
})
// The public API needs no token; one is still never leaked if a future upstream requires it.
const server = { ...config, baseUrl: "https://company.example.test", token: "TEST_SECRET", allowedOrigin: "https://shop.example.test" }
const request = (query = "operation=list-products", method = "GET") => new Request(`https://edge.example.test/company-catalog?${query}`, { method })
test("unused proxy still rejects writes and client-controlled paths, methods, duplicate params, invalid IDs", async () => {
  let calls = 0
  const handler = createCatalogHandler(server, async () => { calls++; return [row] })
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "HEAD"]) assert.equal((await handler(request(undefined, method))).status, 405)
  for (const query of ["operation=orders", "operation=list-products&path=/orders", "operation=list-products&method=POST", "operation=get-product&productId=../1", "operation=list-products&operation=get-product", "operation=list-products&productId=1"]) assert.equal((await handler(request(query))).status, 400)
  assert.equal(calls, 0)
})
test("unused proxy: unavailable without reader; sanitized allowlist responses and errors", async () => {
  assert.equal((await createCatalogHandler(null)(request())).status, 503)
  assert.equal((await createCatalogHandler(server)(request())).status, 503)
  const response = await createCatalogHandler(server, async () => [{ ...row, token: server.token, internal: { owner: "secret" } }])(request())
  assert.equal(response.status, 200)
  const body = await response.text(); assert.ok(!body.includes(server.token)); assert.ok(!body.includes("internal")); assert.ok(!body.includes(server.baseUrl))
  const failure = await createCatalogHandler(server, async () => { throw new Error(server.token) })(request())
  assert.equal(failure.status, 502); assert.ok(!(await failure.text()).includes(server.token))
  assert.equal((await createCatalogHandler(server)(new Request("https://edge.example.test?operation=list-products", { headers: { Origin: "https://wrong.example.test" } }))).status, 403)
})
test("unused proxy: detail (with sanitized options), categories and OPTIONS", async () => {
  const handler = createCatalogHandler(server, async (op) => op.kind === "get-product" ? { ...row, variations: [{ ...boxVariation, secret: "x" }] } : [{ id: 2, name_en: "Perfume", secret: "hidden" }])
  const detail = await handler(request("operation=get-product&productId=19"))
  assert.equal(detail.status, 200); assert.ok(!(await detail.text()).includes("secret"))
  assert.equal((await handler(request("operation=get-product&productId=20"))).status, 502)
  const categories = await (await handler(request("operation=list-categories"))).json()
  assert.deepEqual(categories.categories, [{ id: 2, name_en: "Perfume" }])
  assert.equal((await handler(request(undefined, "OPTIONS"))).status, 204)
})
test("adapter: Arabic name and description — Supabase first, then approved site wording, never drafts or English pages", async () => {
  const { LIVE_PRODUCT_ARABIC, approvedProductArabic } = await import("../../src/config/productArabic.ts")
  const hero = { ...row, id: 14097, name: "Yves Saint Laurent Mon Paris Eau de Parfum" }
  const en = normalizeProduct(hero, config, "en")
  assert.equal(en.name, "Yves Saint Laurent Mon Paris Eau de Parfum", "English stays the company name")
  assert.ok(LIVE_PRODUCT_ARABIC[14097]?.name, "the draft wording is kept for the owner's review")
  assert.equal(approvedProductArabic(14097), undefined, "an unapproved draft is never used")
  const ar = normalizeProduct(hero, config, "ar")
  assert.equal(ar.name, hero.name, "unapproved draft: the company English on the Arabic page")
  assert.deepEqual(ar.contentLocale, { name: "en", description: "en" })
  const meta = { business_id: 84116, product_id: 14097, name_ar: "اسم من Supabase", editorial_description_ar: "وصف من Supabase" }
  const fromDb = normalizeProduct(hero, config, "ar", meta)
  assert.equal(fromDb.name, "اسم من Supabase"); assert.equal(fromDb.description, "وصف من Supabase")
  const other = normalizeProduct(row, config, "ar")
  assert.equal(other.name, row.name, "no Arabic anywhere: the company English, marked as such")
  assert.equal(other.contentLocale.name, "en")
})

test("the homepage image preload names the same file, widths and sizes as the first hero slide", async () => {
  const { readFile } = await import("node:fs/promises")
  const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), "utf8")
  const [html, home, hero] = await Promise.all([read("index.html"), read("src/data/home.ts"), read("src/components/home/HeroCampaign.tsx")])
  const preload = /imageSrcset = \[([^\]]+)\][\s\S]*?photo-([\w-]+)\?auto=format&fit=crop&w=" \+ width \+ "&q=(\d+)[\s\S]*?imageSizes = "([^"]+)"/.exec(html)
  assert.ok(preload, "preload script found")
  const [, widths, photo, quality, sizes] = preload
  const heroImage = /const heroImage = \(photoId: string\) =>\s*unsplashImage\(photoId, "", \{\s*width: \d+,\s*quality: (\d+),\s*widths: \[([^\]]+)\]/.exec(home)
  assert.ok(heroImage, "heroImage helper found")
  assert.equal(quality, heroImage[1])
  assert.equal(widths, heroImage[2])
  assert.match(home, new RegExp(`const heroSlides[\\s\\S]*?image: heroImage\\("${photo}"\\)`))
  assert.ok(hero.includes(`sizes="${sizes}"`), "same sizes as the hero <img>")
})

test("the order server translates option labels exactly like the storefront", async () => {
  const { englishOptionLabel } = await import("../../server/orders.mjs")
  for (const label of ["بالعلبة", "بالعلبه", "بدون علبة", "بدون  علبه", "اختر", "اختار", "إختار", "حجم خاص", "With box"])
    assert.equal(englishOptionLabel(label), optionLabel(label).en, label)
})

// Cards: a product priced by a required box choice shows its cheapest option's own sale.
const boxChoice = (options, extra = {}) => ({ variations: [{ id: "1", required: true, replacesPrice: true, name: { en: "Choose", ar: "اختر" }, options, ...extra }] })
test("cheapestOptionSale: 14113 shape uses the cheapest option's own before and after", () => {
  // Real Welp 14113: without box 1200 -> 599, with box 1420 -> 710.
  assert.deepEqual(cheapestOptionSale(boxChoice([{ id: "12301", price: 599, compareAtPrice: 1200 }, { id: "12300", price: 710, compareAtPrice: 1420 }])), { before: 1200, percentage: 50, price: 599 })
  assert.deepEqual(cheapestOptionSale(boxChoice([{ id: "b", price: 750, compareAtPrice: 1500 }, { id: "a", price: 649, compareAtPrice: 1300 }])), { before: 1300, percentage: 50, price: 649 })
})
test("cheapestOptionSale: no sale unless the cheapest option itself is discounted", () => {
  // The dearer option is discounted, the cheapest is not: no badge, never mixed.
  assert.equal(cheapestOptionSale(boxChoice([{ id: "a", price: 900 }, { id: "b", price: 1000, compareAtPrice: 1400 }])), undefined)
  assert.equal(cheapestOptionSale(boxChoice([{ id: "a", price: 900, compareAtPrice: 900 }, { id: "b", price: 1100 }])), undefined)
  assert.equal(cheapestOptionSale(boxChoice([{ id: "a", price: 900, compareAtPrice: 800 }])), undefined)
  // A tie keeps the first cheapest option; its own data decides.
  assert.equal(cheapestOptionSale(boxChoice([{ id: "a", price: 900 }, { id: "b", price: 900, compareAtPrice: 1200 }])), undefined)
})
test("cheapestOptionSale: unknown or ambiguous pricing shows no sale", () => {
  assert.equal(cheapestOptionSale({}), undefined)
  assert.equal(cheapestOptionSale({ variations: [] }), undefined)
  assert.equal(cheapestOptionSale(boxChoice([{ id: "a" }, { id: "b" }])), undefined)
  // Additive (not price-replacing) or optional choices: no single payable option.
  assert.equal(cheapestOptionSale(boxChoice([{ id: "a", price: 599, compareAtPrice: 1200 }], { replacesPrice: false })), undefined)
  assert.equal(cheapestOptionSale(boxChoice([{ id: "a", price: 599, compareAtPrice: 1200 }], { required: false })), undefined)
  const two = boxChoice([{ id: "a", price: 599, compareAtPrice: 1200 }])
  two.variations.push({ ...two.variations[0], id: "2" })
  assert.equal(cheapestOptionSale(two), undefined)
})
test("cheapestOptionSale ignores the product-level before price", () => {
  const product = { price: 599, compareAtPrice: 1200, ...boxChoice([{ id: "a", price: 900 }, { id: "b", price: 1100 }]) }
  assert.equal(cheapestOptionSale(product), undefined)
})

// Homepage sale highlight: the same card sale, and only its real percentages.
test("cardSale matches the card: own pair, or the cheapest option's own pair, never the listing's for options", () => {
  assert.deepEqual(cardSale({ price: 1100, compareAtPrice: 1500 }), { before: 1500, percentage: 27 })
  // Option product with only its listing: its listing pair is never used.
  const listed = { price: 599, compareAtPrice: 1200, requiresOptionSelection: true }
  assert.equal(cardSale(listed), undefined)
  const detail = boxChoice([{ id: "12301", price: 599, compareAtPrice: 1200 }, { id: "12300", price: 710, compareAtPrice: 1420 }])
  assert.deepEqual(cardSale(listed, detail), { before: 1200, percentage: 50, price: 599 })
  // A dearer option's deeper discount is not the card's sale.
  assert.equal(cardSale(listed, boxChoice([{ id: "a", price: 599, compareAtPrice: 1200 }, { id: "b", price: 699, compareAtPrice: 1450 }])).percentage, 50)
})
test("highestSalePercentage takes the highest real percentage and claims nothing without one", () => {
  assert.equal(highestSalePercentage([{ percentage: 27 }, undefined, null, { percentage: 50 }, { percentage: 48 }]), 50)
  assert.equal(highestSalePercentage([{ percentage: 27 }, { percentage: 40 }]), 40)
  assert.equal(highestSalePercentage([undefined, null, { before: 1000 }]), undefined)
  assert.equal(highestSalePercentage([]), undefined)
})

test("minimum order: one source (Welp via /api/order-rules), no fixed number on either side", async () => {
  const fs = await import("node:fs")
  const { minimumOrderShortfall } = await import("../../src/lib/minimumOrder.ts")
  const orders = await import("../../server/orders.mjs")
  assert.equal(fs.existsSync(new URL("../../shared/orderRules.json", import.meta.url)), false)
  assert.equal("MINIMUM_ORDER_SUBTOTAL" in orders, false)
  // Remaining amounts the bag shows after a Checkout attempt, for any Welp value.
  for (const [subtotal, minimum, remaining] of [
    [500, 598, 98], [597, 598, 1], [598, 598, 0], [900, 1250, 350], [999, 1000, 1], [999.99, 1000, 0.01], [1000, 1000, 0],
    [1499, 1500, 1], [1500, 1500, 0], [0.1 + 0.2 + 999.7, 1000, 0], [10, 0, 0],
  ]) assert.equal(minimumOrderShortfall(subtotal, minimum), remaining, `${subtotal} vs ${minimum}`)
  // The storefront takes the minimum only from the rules endpoint, never a constant.
  const hook = fs.readFileSync(new URL("../../src/hooks/useOrderRules.ts", import.meta.url), "utf8")
  assert.match(hook, /fetchOrderRules/)
  assert.match(fs.readFileSync(new URL("../../src/services/orderRules.ts", import.meta.url), "utf8"), /api\/order-rules/)
  for (const file of ["../../src/pages/CartPage.tsx", "../../src/pages/CheckoutPage.tsx"])
    assert.match(fs.readFileSync(new URL(file, import.meta.url), "utf8"), /useOrderRules\(\)/, `${file} reads the live rules`)
  // No copy of a minimum in the code that applies or shows it.
  for (const file of ["../../server/orders.mjs", "../../server/orderRules.mjs", "../../server/app.mjs", "../../src/lib/minimumOrder.ts", "../../src/hooks/useOrderRules.ts",
    "../../src/services/orderRules.ts", "../../src/pages/CartPage.tsx", "../../src/pages/CheckoutPage.tsx", "../../src/components/cart/OrderSummary.tsx", "../../vite.config.ts"]) {
    const lines = fs.readFileSync(new URL(file, import.meta.url), "utf8").split("\n").filter((line) => /minimum|shortfall/i.test(line))
    for (const line of lines) assert.doesNotMatch(line, /\b(?:1[,_]?000|598|1[,_]?500)\b|orderRules\.json/, `${file} hardcodes a minimum: ${line.trim()}`)
  }
})

test("storefront and /api/orders compute the same Buy 3, Get the 4th Free promotion (shared/buy4Promotion.mjs)", async () => {
  const fs = await import("node:fs")
  const { bagPromotion } = await import("../../src/lib/buy4Promotion.ts")
  const { verifyOrder } = await import("../../server/orders.mjs")
  const plain = (id, price) => ({ id, name: `P${id}`, price_after_discount: price, image: "https://example.test/p.png", is_available: true, variations: [] })
  const prices = { 1: "599.00", 2: "710.00", 3: "750.00", 4: "710.00", 5: "450.50", 6: "900.00" }
  const lookup = async (id) => plain(id, prices[id])
  const cases = [
    // [lines, expected free units]
    [[[1, 1]], 0],
    [[[2, 1], [1, 1]], 0],
    [[[2, 1], [1, 1], [3, 1]], 0], // 3 units: the old Buy 3 trigger, no longer free
    [[[2, 3]], 0],
    [[[2, 1], [1, 1], [3, 1], [6, 1]], 1],
    [[[2, 4]], 1],
    [[[1, 4], [2, 1]], 1],
    [[[3, 2], [4, 1], [2, 1], [6, 3]], 1], // 7 units
    [[[1, 4], [2, 4]], 2], // 8 units
    [[[5, 1], [1, 2], [3, 3], [4, 1], [6, 1]], 2], // 8 units over five lines
    [[[2, 9]], 2],
  ]
  for (const [lines, freeUnits] of cases) {
    const bag = bagPromotion(lines.map(([id, quantity]) => ({ id: String(id), unitPrice: Number(prices[id]), quantity })))
    assert.equal(bag.freeUnits, freeUnits, JSON.stringify(lines))
    const request = { reference: "PF-261113-AGRE", locale: "en", currency: "EGP", displayedTotal: bag.total,
      customer: { fullName: "A", phone: "+201001234567", email: "a@example.com" }, delivery: { address: "x", cityArea: "y" },
      lines: lines.map(([id, quantity]) => ({ welpProductId: id, productId: String(id), name: "x", options: [], unitPrice: Number(prices[id]), quantity })) }
    // A Welp minimum of 0 (no minimum): this test is about the promotion only.
    const order = await verifyOrder(request, { id: "u" }, lookup, undefined, async () => ({ minimumOrderSubtotal: 0 }))
    assert.equal(order.displayedTotal, bag.total, JSON.stringify(lines))
    assert.equal(order.subtotal, bag.subtotal)
    assert.equal(order.promotion?.discount ?? 0, bag.discount)
    assert.equal(order.promotion?.freeUnits ?? 0, freeUnits)
    assert.deepEqual(Object.fromEntries(order.lines.filter((l) => l.freeQuantity).map((l) => [l.productId, l.freeQuantity])), Object.fromEntries(bag.freeByLine))
  }
  // The bag's progress line counts down from 3 (1 unit) to 1 (3 units).
  for (const [units, toNext] of [[1, 3], [2, 2], [3, 1]])
    assert.equal(bagPromotion([{ id: "a", unitPrice: 500, quantity: units }]).unitsToNextFree, toNext)
  // The rule lives once: no component or service re-implements the grouping.
  for (const file of ["../../server/orders.mjs", "../../src/lib/buy4Promotion.ts", "../../src/cart/BagProvider.tsx", "../../src/lib/orderRequest.ts", "../../src/pages/CartPage.tsx", "../../src/pages/CheckoutPage.tsx", "../../src/components/cart/OrderSummary.tsx", "../../src/components/checkout/CheckoutSummary.tsx"]) {
    const source = fs.readFileSync(new URL(file, import.meta.url), "utf8")
    assert.doesNotMatch(source, /\/\s*[34]\b|%\s*[34]\b/, `${file} re-implements the promotion grouping`)
  }
})

test("the old Buy 3 promotion is gone from the rule, the server and every customer-facing string", async () => {
  const fs = await import("node:fs")
  const path = await import("node:path")
  const { BUY4_GROUP_SIZE, BUY4_PROMOTION_ID } = await import("../../shared/buy4Promotion.mjs")
  assert.equal(BUY4_GROUP_SIZE, 4)
  assert.equal(BUY4_PROMOTION_ID, "buy4-cheapest-free")
  assert.equal(fs.existsSync(new URL("../../shared/buy3Promotion.mjs", import.meta.url)), false)
  assert.equal(fs.existsSync(new URL("../../src/lib/buy3Promotion.ts", import.meta.url)), false)
  const root = new URL("../../", import.meta.url)
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : /\.(ts|tsx|mjs)$/.test(e.name) && !/\.test\.mjs$/.test(e.name) ? [path.join(dir, e.name)] : [])
  const files = [...walk(new URL("src", root).pathname.replace(/^\/([A-Za-z]:)/, "$1")), ...walk(new URL("server", root).pathname.replace(/^\/([A-Za-z]:)/, "$1"))]
  // Strings only (comments may describe history): quoted or template text.
  const strings = (source) => source.split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*|\{\/\*)/.test(l)).join("\n")
  for (const file of files) {
    const source = strings(fs.readFileSync(file, "utf8"))
    for (const old of [/Cheapest Item Free/i, /cheapest item free/i, /Choose 3\./, /Pay for /, /"Buy 3 Offer"/, /Buy 3 offer:/, /Buy 3 promotion:/, /buy3-cheapest-free/, /اختر 3\./, /وادفع ثمن/, /"عرض اشترِ 3"/, /عرض اشترِ 3:/, /الأقل سعرًا مجانًا"/])
      assert.doesNotMatch(source, old, `${path.basename(file)} still has the old promotion: ${old}`)
  }
  const read = (file) => fs.readFileSync(new URL(file, root), "utf8")
  for (const [file, name] of [["src/i18n/en/cart.ts", "Buy 3, Get the 4th Free"], ["src/i18n/en/checkout.ts", "Buy 3, Get the 4th Free"], ["src/i18n/ar/cart.ts", "اشترِ 3 واحصل على الرابع مجانًا"], ["src/i18n/ar/checkout.ts", "اشترِ 3 واحصل على الرابع مجانًا"], ["server/orders.mjs", "Buy 3, Get the 4th Free"]])
    assert.ok(read(file).includes(`"${name}"`), `${file} names the promotion "${name}"`)
  assert.match(read("src/i18n/en/home.ts"), /numeral: "04",\r?\n\s*\/\/ Second line, then its emphasised end\.\r?\n\s*headline: \["Buy 3\.", "Get the 4th ", "free\."\]/)
  assert.match(read("src/i18n/ar/home.ts"), /numeral: "04",\r?\n\s*headline: \["اشترِ 3\.", "واحصل على الرابع ", "مجانًا\."\]/)
})

test("Perfume Boxes: the customer-facing name of ?type=gift-sets in English and Arabic", async () => {
  const fs = await import("node:fs")
  const read = (file) => fs.readFileSync(new URL(`../../${file}`, import.meta.url), "utf8")
  // Filters (desktop sidebar, mobile sheet, toolbar chips all read catalog.kinds).
  assert.match(read("src/i18n/en/catalog.ts"), /"gift-sets": "Perfume Boxes",/)
  assert.match(read("src/i18n/ar/catalog.ts"), /"gift-sets": "بوكسات العطور",/)
  // Home category tile.
  assert.match(read("src/i18n/en/home.ts"), /giftSets: \{ name: "Perfume Boxes", imageAlt: "Boxed perfume collection" \}/)
  assert.match(read("src/i18n/ar/home.ts"), /giftSets: \{ name: "بوكسات العطور", imageAlt: "مجموعة من بوكسات العطور" \}/)
  // Product card type fact.
  assert.match(read("src/i18n/en/product.ts"), /giftSet: "Perfume Box",/)
  assert.match(read("src/i18n/ar/product.ts"), /giftSet: "بوكس عطور",/)
  // The route and internal type are unchanged.
  assert.match(read("src/data/home.ts"), /href: productsWith\("type", "gift-sets"\)/)
  assert.match(read("src/types/catalog.ts"), /export type ProductKind = "gift-sets"/)
  // No customer-facing Gift Sets wording is left in any locale file.
  for (const locale of ["en", "ar"])
    for (const file of fs.readdirSync(new URL(`../../src/i18n/${locale}/`, import.meta.url)))
      assert.doesNotMatch(read(`src/i18n/${locale}/${file}`).split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n"), /Gift Sets?"|gift set collection|مجموعات الهدايا|مجموعة هدايا/i, `${locale}/${file}`)
})

test("Perfume Boxes (type 1684): Perfume Set name and description on display, company text kept for search", async () => {
  const { LIVE_CATALOG } = await import("../../src/config/catalog.ts")
  const { PERFUME_SET_PRODUCT_TYPES } = await import("../../shared/perfumeSetName.mjs")
  assert.equal(LIVE_CATALOG.giftSetProductTypes, PERFUME_SET_PRODUCT_TYPES)
  const boxConfig = { ...config, giftSetProductTypes: [1684] }
  const boxRow = { ...row, id: 14133, product_type: 1684, name: "Yves Saint Laurent Gift Set", description: "Yves Saint Laurent Gift Set – 4 × 30ml. Presented in an elegant gift box." }
  for (const locale of ["en", "ar"]) {
    const p = normalizeProduct(boxRow, boxConfig, locale)
    assert.equal(p.giftSet, true)
    assert.equal(p.name, "Yves Saint Laurent Perfume Set")
    assert.equal(p.packshot.alt, "Yves Saint Laurent Perfume Set")
    assert.equal(p.description, "Yves Saint Laurent Perfume Set – 4 × 30ml. Presented in an elegant gift box.")
    assert.equal(p.story.description, p.description)
    assert.equal(p.translations.name.en, "Yves Saint Laurent Gift Set")
    assert.equal(p.translations.description.en, boxRow.description)
    assert.equal(p.id, "14133")
    assert.equal(p.slug, "product-14133")
  }
  // Same name on another type (13160 BLEU DE CHANEL GIFT SET, men): untouched.
  const men = normalizeProduct({ ...row, id: 13160, product_type: 1344, name: "BLEU DE CHANEL GIFT SET", description: "2-Piece Gift Set" }, boxConfig, "en")
  assert.equal(men.giftSet, false)
  assert.equal(men.name, "BLEU DE CHANEL GIFT SET")
  assert.equal(men.description, "2-Piece Gift Set")
})

// Shaped like the live /all-products of 2026-11-24: an "Offers" group first
// (is_offer, the merchant's own order, one of them a set), then the product
// type groups, then "Boxes" (type 1684).
test("merchandising: Sale (is_offer, merchant order) -> regular -> Perfume Sets; sorts and filters stay intact", async () => {
  const setConfig = { ...config, giftSetProductTypes: [1684] }
  const offerA = { ...row, id: 13946, is_offer: true }
  const offerSet = { ...row, id: 14133, product_type: 1684, is_offer: true, name: "YSL Gift Set" }
  const offerB = { ...row, id: 13969, product_type: 1344, is_offer: true }
  const men = { ...row, id: 500, product_type: 1344, price_after_discount: 400 }
  const women = { ...row, id: 600, price_after_discount: 2000 }
  const box = { ...row, id: 14120, product_type: 1684, name: "Box Gift Set", price_after_discount: 300 }
  // Company order, as fetchWelpCatalog keeps it: Offers group first.
  const companyRows = [offerA, offerSet, offerB, men, women, box]
  const repo = createProductRepository(repoOptions({ config: setConfig, company: async () => ({ products: companyRows, categoryNames: {} }) }))
  await repo.loadAll()
  const catalog = repo.getCatalog("en")
  const ids = (list) => list.map((product) => product.productId)

  assert.deepEqual(ids(catalog.filter((p) => p.onOffer)), [14133, 13969, 13946], "catalogue itself stays newest first")
  assert.deepEqual([offerA, offerSet, offerB].map((r) => catalog.find((p) => p.productId === r.id).offerRank), [0, 1, 2])
  assert.equal(catalog.find((p) => p.productId === 500).onOffer, undefined, "a crossed-out price alone is not Sale")

  const featured = [...catalog].sort(featuredOrder)
  assert.deepEqual(ids(featured), [13946, 14133, 13969, 600, 500, 14120], "offers in merchant order, then regular newest first, then sets")
  assert.deepEqual(featured.map(merchandisingTier), [0, 0, 0, 1, 1, 2])
  assert.deepEqual(ids(offerCarousel(catalog)), [13946, 14133, 13969, 14120], "carousel: offers then sets, no regular perfumes, set on offer once")

  // Perfume Sets alone: only sets, the one on offer first.
  assert.deepEqual(ids(catalog.filter((p) => p.giftSet).sort(featuredOrder)), [14133, 14120])
  // An explicit price sort ignores the tiers entirely.
  assert.deepEqual(ids([...catalog].sort((a, b) => a.price - b.price)).slice(0, 2), [14120, 500])
  // Arabic carries the same order data.
  assert.deepEqual(repo.getCatalog("ar").filter((p) => p.onOffer).map((p) => p.offerRank), [1, 2, 0])
})

test("unisex: only from a classification (metadata, audited list, or a Welp type named unisex), never product names", () => {
  assert.equal(isUnisexCategory("Unisex"), true)
  assert.equal(isUnisexCategory("بيرفيوم يونيسكس"), true)
  assert.equal(isUnisexCategory("عطور للجنسين"), true)
  assert.equal(isUnisexCategory("بيرفيوم حريمي"), false)
  assert.equal(isUnisexCategory("Offers"), false)
  assert.equal(isUnisexCategory(undefined), false)
  const unisexType = { ...config, categoryNames: { 1999: "Unisex Perfumes" } }
  assert.equal(normalizeProduct({ ...row, product_type: 1999 }, unisexType, "en").gender, "unisex")
  // The men/women type still wins over a description that says "unisex".
  assert.equal(normalizeProduct({ ...row, description: "A unisex fragrance" }, config, "en").gender, "women")
  assert.equal(normalizeProduct({ ...row, name: "Unisex Oud" }, config, "en").gender, "women")
  // Our Supabase metadata (owner-controlled) can classify a product as unisex.
  assert.equal(normalizeProduct(row, config, "en", { business_id: 84116, product_id: 19, gender: "unisex" }).gender, "unisex")
})

test("shown descriptions lose item codes and stray asterisks, and nothing else", () => {
  const cases = [
    // Real shapes from the company catalogue.
    ["*Bottle Size*: 100ml / 3.4 fl. ozitem26336💛Available now at Perfumira", "Bottle Size: 100ml / 3.4 fl. oz💛Available now at Perfumira"],
    ["Tagline: Power. Elegance. Divine Allure.\nitem 2699", "Tagline: Power. Elegance. Divine Allure."],
    ["Perfumira\r\nitem26178\r\n💛 Shop now", "Perfumira\r\n💛 Shop now"],
    ["ITEM 261", ""],
    ["🌿 *Fragrance Notes:*- *Top Notes*: Lavender", "🌿 Fragrance Notes:- Top Notes: Lavender"],
    ["* ELEGANT • MAGNETIC\r\n* BOLD • SMOOTH", "• ELEGANT • MAGNETIC\r\n• BOLD • SMOOTH"],
    ["Discover *Kayali Lovefest Burning Cherry | 48* - juicy", "Discover Kayali Lovefest Burning Cherry | 48 - juicy"],
    ["100ml* \uFEFF\uFEFFMusk", "100ml Musk"],
    ["🖤*Available now at Perfumira", "🖤Available now at Perfumira"],
    // A word that begins like a unit is not one.
    ["item26336 Gift ready", "Gift ready"],
  ]
  for (const [before, after] of cases) assert.equal(cleanProductText(before), after, JSON.stringify(before))
})

test("numbers and words that only look like codes or markers are kept", () => {
  for (const text of [
    "Set of 4*30ml",
    "Set of 4 * 30ml",
    "مجموعة ٤*٣٠ مل",
    "Creed Millésime 1849, L'Imperatrice 3",
    "Every item 100ml in this box",
    "One item 2 for gifting",
    "Plain company text.\nSecond line.",
    "عطر فاخر بحجم 100 مل",
  ])
    assert.equal(cleanProductText(text), text)
})

test("the cleaned text is what the product shows; the company's own text is left as it is", () => {
  const description = "*Warm* amber.\nitem26336"
  const p = normalize({ description })
  assert.equal(p.description, "Warm amber.")
  assert.equal(p.story.description, "Warm amber.")
  assert.equal(p.translations.description.en, description)
  const set = normalizeProduct({ ...row, product_type: 1684, description: "A *gift set* for her. item 2699" }, { ...config, giftSetProductTypes: [1684] }, "en")
  assert.equal(set.description, "A perfume set for her.")
})

test("the Arabic interface addresses everyone and agrees with what it describes", () => {
  const folder = new URL("../../src/i18n/ar/", import.meta.url)
  const text = fs.readdirSync(folder).map((file) => fs.readFileSync(new URL(file, folder), "utf8")).join("\n")
  // Imperatives and pronouns that speak to a woman only.
  const feminine = text.match(/(?<![ء-ي])(اختاري|أضيفي|اكتشفي|تسوقي|تسوّقي|اضغطي|أدخلي|سجلي|سجّلي|تأكدي|تأكّدي|جرّبي|جربي|احصلي|استمتعي|اطلبي|تواصلي|راجعي|حاولي|احذفي|عزيزتي)(?![ء-ي])|كِ(?![ء-ي])|أنتِ/g)
  assert.deepEqual(feminine ?? [], [])
  // "الشحن" (shipping) is masculine.
  assert.match(text, /calculatedAtCheckout: "يُحتسب عند إتمام الطلب"/)
})
