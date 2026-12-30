/*
 * Tests for the server's page HTML (server/seoPages.mjs, src/ssr/entry.tsx).
 * Run with `npm run test:seo`. Builds the real page renderer into a temporary
 * folder first, so the site's own components, texts and routes are tested.
 * Nothing is read from the network: the catalogue and product details are
 * made up here.
 */
import assert from "node:assert/strict"
import crypto from "node:crypto"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { after, before, describe, test } from "node:test"
import { fileURLToPath, pathToFileURL } from "node:url"
import { build } from "vite"
import { guides } from "../src/data/guides/index.ts"
import { orderPath, paths } from "../src/router/paths.ts"
import { createApp } from "./app.mjs"
import { CatalogUnavailableError } from "./catalogCache.mjs"
import { createSeoPages, loadSeoPages, ProductMissingError } from "./seoPages.mjs"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "perfumira-seo-"))
const distDir = path.join(temp, "dist")
fs.mkdirSync(distDir)

const SHELL = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Shell title</title>
    <script>window.early = 1</script>
    <style>#boot { opacity: 0 }</style>
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Perfumira" />
    <meta property="og:image" content="https://perfumira.net/social-preview.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="stylesheet" crossorigin href="/assets/index-1.css">
    <meta name="description" content="Shell description">
    <meta property="og:title" content="Shell title">
    <meta property="og:description" content="Shell description">
  </head>
  <body>
    <div id="boot" aria-hidden="true"><b>Perfumira</b><i></i></div>
    <div id="root"></div>
  </body>
</html>
`
fs.writeFileSync(path.join(distDir, "index.html"), SHELL)

const EVIL = `Evil </script><script>alert(1)</script> "quoted" & <img src=x onerror=alert(1)>`
const row = (id, over = {}) => ({
  id,
  name: `Perfume ${id} 100ml`,
  description: `Description of ${id}`,
  price_before_discount: null,
  price_after_discount: 700 + id,
  image: `/media/${id}.png`,
  is_available: true,
  is_variation_available: false,
  is_offer: false,
  product_type: 1344,
  ...over,
})
const OPTIONS = [{
  id: 5, name: "اختر", is_required: true, is_main_price: true,
  options: [
    { id: 51, name: "بالعلبة", price_after_discount: 990 },
    { id: 52, name: "بدون علبة", price_after_discount: 850 },
  ],
}]
const men = [...Array.from({ length: 14 }, (_, i) => row(100 + i)), row(150, { name: EVIL, description: EVIL })]
const women = [
  row(200, { product_type: 1382, is_variation_available: true, price_after_discount: 850 }),
  row(201, { product_type: 1382, is_offer: true }),
  row(202, { product_type: 1382, name: "Twin 50ml" }),
  row(203, { product_type: 1382, name: "Twin 50ml" }),
]
const CATALOG = { data: [{ name: "Men", products: men }, { name: "Women", products: women }] }
/** In Welp, but not in the list our server holds. */
const UNLISTED = row(900, { name: "Hidden Gem 75ml" })

let bundle
const servers = []
const logs = []
let detailReads = []

/** A renderer that has shown nothing yet, as after a restart. */
let fresh = 0
const freshBundle = () => {
  const copy = path.join(temp, `seo-${++fresh}`)
  fs.cpSync(path.join(temp, "seo"), copy, { recursive: true })
  return import(pathToFileURL(path.join(copy, "entry.js")).href)
}

async function start({ body = CATALOG, catalogError, detail, supplemental, off = false, expectedProducts = 19, waitMs, now, warm = false, bundleOverride, indexFile = path.join(distDir, "index.html") } = {}) {
  const catalog = {
    get: async () => {
      if (catalogError) throw catalogError
      return { json: typeof body === "function" ? body() : JSON.stringify(body), age: 0 }
    },
  }
  const getDetail = detail ?? (async (id) => {
    detailReads.push(id)
    if (id === 200) return { ...women[0], variations: OPTIONS }
    if (id === 900) return UNLISTED
    throw new ProductMissingError(id)
  })
  const log = (message, info) => logs.push({ message, info })
  const seoPages = off ? null : createSeoPages({
    bundle: bundleOverride ?? bundle,
    clientAssets: { ProductsPage: { css: ["/assets/ProductsPage-1.css"], js: ["/assets/ProductsPage-1.js"] } },
    indexFile,
    catalog,
    getDetail,
    loadSupplemental: supplemental ?? (async () => ({ metadata: [], gallery: [] })),
    expectedProducts,
    waitMs,
    now,
    log,
  })
  if (warm) await seoPages.warm()
  const app = createApp({
    distDir,
    transport: null,
    mail: { from: "a@example.com", to: "a@example.com" },
    catalog,
    log,
    seoPages,
  })
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s))
  })
  servers.push(server)
  const url = `http://127.0.0.1:${server.address().port}`
  return async (pathname, headers = {}) => {
    const response = await fetch(url + pathname, { redirect: "manual", headers })
    const html = await response.text()
    const one = (pattern) => html.match(pattern)?.[1]
    return {
      status: response.status,
      headers: response.headers,
      html,
      title: one(/<title>([^<]*)<\/title>/),
      titles: html.match(/<title>/g)?.length ?? 0,
      description: one(/<meta name="description" content="([^"]*)"/),
      canonical: one(/<link rel="canonical" href="([^"]*)"/),
      robots: one(/<meta name="robots" content="([^"]*)"/),
      alternates: Object.fromEntries([...html.matchAll(/<link rel="alternate" hreflang="([^"]*)" href="([^"]*)"/g)].map((m) => [m[1], m[2]])),
      lang: one(/<html lang="([^"]*)"/),
      dir: one(/<html[^>]* dir="([^"]*)"/),
      h1: [...html.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/g)].map((m) => m[1].replace(/<[^>]*>/g, "")),
      types: [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])).map((d) => d["@type"] ?? d["@graph"].map((g) => g["@type"]).join("+")),
      data: [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])),
      root: html.slice(html.indexOf('<div id="root"')),
      text: html.slice(html.indexOf('<div id="root"')).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<[^>]*>/g, ""),
    }
  }
}

before(async () => {
  await build({
    root,
    logLevel: "error",
    build: { ssr: "src/ssr/entry.tsx", outDir: path.join(temp, "seo"), emptyOutDir: true },
  })
  bundle = await import(pathToFileURL(path.join(temp, "seo", "entry.js")).href)
})
after(() => {
  for (const server of servers) server.close()
  fs.rmSync(temp, { recursive: true, force: true })
})

describe("copied foundation files", () => {
  test("are exactly the version named in SOURCE.json", () => {
    const source = JSON.parse(fs.readFileSync(path.join(root, "src/foundation/SOURCE.json"), "utf8"))
    assert.match(source.commit, /^[0-9a-f]{40}$/)
    const copied = fs.readdirSync(path.join(root, "src/foundation"), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name !== "SOURCE.json")
      .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).replaceAll("\\", "/"))
    assert.deepEqual(copied.sort(), Object.keys(source.files).sort())
    for (const [file, sha256] of Object.entries(source.files)) {
      const text = fs.readFileSync(path.join(root, file), "utf8").replaceAll("\r\n", "\n")
      assert.equal(crypto.createHash("sha256").update(text).digest("hex"), sha256, file)
    }
  })
})

describe("the server's pages are the router's pages", () => {
  const PRIVATE = ["account", "accountOrders", "accountWishlist", "accountAddresses", "accountDetails", "cart", "checkout", "signIn", "signUp", "forgotPassword", "resetPassword", "wishlist"].map((key) => paths[key])
  const concrete = (pattern) => pattern
    .replace("products/:slug", "products/product-100")
    .replace("guides/:slug", `guides/${guides[0].slug}`)
    .replace(":reference", "PF-261120-K7Q2")

  test("every route in the router answers 200, in both languages", async () => {
    const get = await start()
    const patterns = bundle.routePatterns()
    assert.ok(patterns.length >= 23, `only ${patterns.length} routes found`)
    for (const pattern of patterns)
      for (const prefix of ["", "/ar"]) {
        const url = prefix + concrete(pattern) || "/"
        const page = await get(url)
        assert.equal(page.status, 200, url)
        assert.equal(page.titles, 1, url)
      }
  })

  test("every address the site links to is one of them", async () => {
    const get = await start()
    for (const url of [...Object.values(paths), orderPath("PF-261120-K7Q2"), ...guides.map((guide) => `/guides/${guide.slug}`)])
      assert.equal((await get(url)).status, 200, url)
  })

  test("private pages are 200 and noindex, with the app's own empty start", async () => {
    detailReads = []
    const get = await start({ catalogError: new CatalogUnavailableError() })
    for (const url of [...PRIVATE, orderPath("PF-261120-K7Q2"), "/order/anything"])
      for (const full of [url, `/ar${url}`]) {
        const page = await get(full)
        assert.equal(page.status, 200, full)
        assert.match(page.robots, /^noindex/, full)
        assert.equal(page.canonical !== undefined && Object.keys(page.alternates).length, 0, full)
        assert.match(page.html, /<div id="root"><\/div>/, full)
        assert.match(page.html, /<div id="boot" aria-hidden="true">/, full)
        assert.deepEqual(page.types, [], full)
      }
  })

  test("anything else is a real 404", async () => {
    const get = await start()
    for (const url of ["/nope", "/ar/nope", "/fr", "/fr/products", "/en/products", "/products/nope", "/products/some-perfume-100ml", "/products/product-0", "/products/product-1/x", "/guides", "/guides/nope", "/ar/guides/nope", "/account/nope", "/order", "/wp-login.php", "//evil.example/x"]) {
      const page = await get(url)
      assert.equal(page.status, 404, url)
      assert.match(page.robots, /^noindex/, url)
      assert.equal(page.canonical, undefined, url)
      assert.equal(page.h1.length, 1, url)
      assert.deepEqual(page.types, [], url)
    }
  })

  test("right after a restart, an address that cannot be a product is already a 404", async () => {
    for (const catalogError of [undefined, new CatalogUnavailableError()]) {
      const get = await start({ bundleOverride: await freshBundle(), catalogError })
      for (const url of ["/products/nope", "/ar/products/some-perfume-100ml"]) {
        const page = await get(url)
        assert.equal(page.status, 404, url)
        assert.match(page.robots, /^noindex/, url)
        assert.equal(page.h1.length, 1, url)
      }
    }
  })

  test("a malformed address never breaks the server", async () => {
    const get = await start()
    for (const url of ["/%E0%A4%A", "/products/%"]) assert.ok([200, 404].includes((await get(url)).status), url)
  })
})

describe("page content", () => {
  const site = "https://perfumira.net"
  const PAGES = {
    "/": { title: "Perfumira | Shop Perfumes Online in Egypt", types: ["Organization+WebSite"], translated: true },
    "/products": { title: "All Perfumes: Men&#39;s &amp; Women&#39;s Fragrances | Perfumira", types: ["BreadcrumbList"], translated: true },
    "/men-perfumes": { title: "Men&#39;s Perfumes in Egypt | Perfumira", types: ["BreadcrumbList"], translated: true },
    "/women-perfumes": { title: "Women&#39;s Perfumes in Egypt | Perfumira", types: ["BreadcrumbList"], translated: true },
    "/returns": { types: ["BreadcrumbList"], translated: true },
    "/contact": { types: [], translated: true },
    "/faq": { types: ["FAQPage"], translated: false },
    "/about": { types: [], translated: false },
    "/guides/perfume-concentration": { types: ["Article", "BreadcrumbList"], translated: false },
    "/products/product-100": { title: "Perfume 100 100ml 100 ml – Price &amp; Details | Perfumira", types: ["BreadcrumbList", "Product"], translated: false },
  }

  for (const [url, expected] of Object.entries(PAGES)) {
    test(`${url} in English`, async () => {
      const page = await (await start())(url)
      assert.equal(page.status, 200)
      assert.equal(page.headers.get("cache-control"), "no-cache")
      if (expected.title) assert.equal(page.title, expected.title)
      assert.equal(page.titles, 1)
      assert.ok(page.description.length > 20)
      assert.equal(page.canonical, site + url)
      assert.match(page.robots, /^index, follow/)
      assert.equal(page.h1.length, 1)
      assert.ok(page.h1[0].trim())
      assert.equal(page.lang, "en")
      assert.equal(page.dir, "ltr")
      assert.deepEqual(page.types.sort(), expected.types)
      const arabic = site + (url === "/" ? "/ar" : `/ar${url}`)
      assert.deepEqual(page.alternates, expected.translated ? { en: site + url, ar: arabic, "x-default": site + url } : {})
      for (const tag of ['name="description"', 'name="robots"', 'property="og:title"', 'property="og:image"', 'name="twitter:card"', 'property="og:site_name"'])
        assert.equal(page.html.split(tag).length - 1, 1, tag)
      assert.doesNotMatch(page.html, /Shell/)
    })
  }

  test("Arabic pages are Arabic, right to left, with their own canonical", async () => {
    const get = await start()
    for (const url of ["/ar", "/ar/products", "/ar/men-perfumes", "/ar/returns", "/ar/contact"]) {
      const page = await get(url)
      assert.equal(page.status, 200, url)
      assert.equal(page.lang, "ar", url)
      assert.equal(page.dir, "rtl", url)
      assert.equal(page.canonical, site + url, url)
      assert.equal(Object.keys(page.alternates).length, 3, url)
      assert.match(page.title, /[؀-ۿ]/, url)
      assert.equal(page.h1.length, 1, url)
      assert.match(page.h1[0], /[؀-ۿ]/, url)
    }
  })

  test("Arabic pages without an approved translation keep today's rules", async () => {
    const get = await start()
    assert.equal((await get("/ar/faq")).canonical, `${site}/faq`)
    assert.equal((await get("/ar/guides/perfume-concentration")).canonical, `${site}/guides/perfume-concentration`)
    assert.match((await get("/ar/about")).robots, /^noindex/)
    assert.match((await get("/ar/products/product-100")).robots, /^noindex/)
    assert.deepEqual((await get("/ar/faq")).types, [])
  })

  test("our own Arabic product text makes the Arabic page indexable", async () => {
    const get = await start({ supplemental: async () => ({ metadata: [{ business_id: 84116, product_id: 100, name_ar: "عطر مئة", editorial_description_ar: "وصف" }], gallery: [] }) })
    const page = await get("/ar/products/product-100")
    assert.match(page.robots, /^index/)
    assert.equal(page.h1[0], "عطر مئة")
    assert.equal(Object.keys(page.alternates).length, 3)
  })

  test("listings show the same first products, links and count as the site", async () => {
    const get = await start()
    const links = (page) => new Set([...page.root.matchAll(/href="(\/products\/product-\d+)"/g)].map((m) => m[1])).size
    assert.equal(links(await get("/men-perfumes")), 12)
    assert.equal(links(await get("/men-perfumes?page=2")), 15)
    assert.equal(links(await get("/women-perfumes")), 4)
    const listing = await get("/men-perfumes")
    assert.match(listing.html, /<link rel="stylesheet" crossorigin(="")? href="\/assets\/ProductsPage-1\.css"/)
    assert.match(listing.html, /<link rel="modulepreload" crossorigin(="")? href="\/assets\/ProductsPage-1\.js"/)
  })

  test("a listing opened far down sends a limited part of it, whatever the address asks for", async () => {
    const many = { data: [{ name: "Men", products: Array.from({ length: 200 }, (_, i) => row(3000 + i)) }] }
    const get = await start({ body: many, expectedProducts: 200 })
    const links = (page) => new Set([...page.root.matchAll(/href="(\/products\/product-\d+)"/g)].map((m) => m[1])).size
    for (const url of ["/men-perfumes?page=9999", "/products?q=perfume&page=17"]) {
      const page = await get(url)
      assert.equal(page.status, 200, url)
      assert.equal(links(page), 60, url)
    }
    const page = await get("/men-perfumes?page=9999")
    assert.equal(page.canonical, `${site}/men-perfumes`)
    assert.equal(links(await get("/men-perfumes?page=5")), 60)
    assert.equal(links(await get("/men-perfumes?page=4")), 48)
  })

  test("filtered and search views keep today's canonical rules", async () => {
    const get = await start()
    assert.equal((await get("/products?gender=men")).canonical, `${site}/men-perfumes`)
    assert.equal((await get("/products?sort=name")).canonical, `${site}/products`)
    assert.match((await get("/products?q=twin")).robots, /^noindex/)
    assert.equal((await get("/products/")).canonical, `${site}/products`)
  })

  test("same-named products keep different titles", async () => {
    const get = await start()
    assert.match((await get("/products/product-202")).title, /Ref\. 202/)
    assert.match((await get("/products/product-203")).title, /Ref\. 203/)
  })

  test("a box / no-box product states its real price range", async () => {
    detailReads = []
    const get = await start()
    const page = await get("/products/product-200")
    assert.deepEqual(detailReads, [200])
    assert.match(page.description, /From /)
    const product = page.data.find((d) => d["@type"] === "Product")
    assert.deepEqual([product.offers["@type"], product.offers.lowPrice, product.offers.highPrice], ["AggregateOffer", 850, 990])
    assert.match(page.root, /Without box/)
  })

  test("a product without options needs no extra catalogue read", async () => {
    detailReads = []
    await (await start())("/products/product-100")
    assert.deepEqual(detailReads, [])
  })

  test("cards of box / no-box products show the price the site shows, once it is known", async () => {
    detailReads = []
    const get = await start({ warm: true })
    const page = await get("/women-perfumes")
    assert.deepEqual(detailReads, [200], "only products with options are read")
    assert.match(page.text, /From EGP(&nbsp;|\s)850/)
    const sent = JSON.parse(page.html.match(/<script type="application\/json" id="server-details">([\s\S]*?)<\/script>/)[1])
    assert.deepEqual(sent.map((item) => item.id), [200])
    assert.equal(sent[0].variations[0].options.length, 2)
  })

  test("a product page sends its product, so the app starts without waiting for the company", async () => {
    const page = await (await start())("/products/product-150")
    const sent = JSON.parse(page.html.match(/<script type="application\/json" id="server-details">([\s\S]*?)<\/script>/)[1])
    assert.deepEqual(sent.map((item) => item.id), [150])
    assert.equal(sent[0].name, EVIL)
    assert.doesNotMatch(page.html, /<script>alert/)
  })

  test("a changed price drops the old options instead of showing them", async () => {
    let body = CATALOG
    let clock = Date.now()
    let fail = false
    const get = await start({ warm: true, now: () => clock, body: () => JSON.stringify(body), detail: async (id) => {
      if (fail) throw new Error("network")
      return { ...women[0], variations: OPTIONS }
    } })
    assert.match((await get("/women-perfumes")).text, /From EGP(&nbsp;|\s)850/)
    body = { data: [CATALOG.data[0], { name: "Women", products: [{ ...women[0], price_after_discount: 600 }, ...women.slice(1)] }] }
    fail = true
    assert.doesNotMatch((await get("/women-perfumes")).text, /850/)
  })

  test("options that cannot be read in time never state a single misleading price", async () => {
    const get = await start({ waitMs: 50, detail: () => new Promise(() => {}) })
    const page = await get("/products/product-200")
    assert.equal(page.status, 200)
    assert.deepEqual(page.types, ["BreadcrumbList"])
  })
})

describe("safety", () => {
  test("catalogue text can never become markup, in HTML or JSON-LD", async () => {
    const get = await start()
    for (const url of ["/products/product-150", "/men-perfumes", "/products?q=evil", "/ar/products/product-150"]) {
      const page = await get(url)
      assert.equal(page.status, 200, url)
      assert.doesNotMatch(page.html, /<script>alert/, url)
      assert.doesNotMatch(page.html, /<img src=x/, url)
    }
    const page = await get("/products/product-150")
    const product = page.data.find((d) => d["@type"] === "Product")
    assert.equal(product.name, EVIL)
    assert.match(page.title, /&lt;\/script&gt;/)
  })

  test("a search term can never become markup", async () => {
    const page = await (await start())(`/products?q=${encodeURIComponent('"><script>alert(1)</script>')}`)
    assert.doesNotMatch(page.html, /<script>alert/)
  })

  test("forms do nothing until the app runs, so no address or message can end up in a URL", async () => {
    const get = await start()
    for (const url of ["/contact", "/", "/products"]) {
      const forms = (await get(url)).html.match(/<form\b[^>]*>/g) ?? []
      assert.ok(forms.length > 0, url)
      for (const form of forms) assert.match(form, /^<form inert(="")? /, url)
    }
  })

  test("no inline style attributes; the page's own styles are allowed by hash", async () => {
    const page = await (await start())("/")
    assert.doesNotMatch(page.root, / style="/)
    const css = page.html.match(/<style data-server>([\s\S]*?)<\/style>/)[1]
    const hash = `'sha256-${crypto.createHash("sha256").update(css).digest("base64")}'`
    const policy = page.headers.get("content-security-policy")
    assert.ok(policy.match(/style-src [^;]*/)[0].includes(hash))
    assert.doesNotMatch(policy, /unsafe-inline/)
  })
})

describe("one visitor's data never reaches another", () => {
  const PAGES = ["/", "/ar", "/products", "/men-perfumes", "/products/product-100", "/ar/products/product-101", "/faq", "/cart", "/checkout", "/account", "/account/orders", "/sign-in", "/wishlist", "/order/PF-261120-K7Q2", "/nope"]
  const SIGNED_IN = {
    cookie: "sb-access-token=SECRET-session; bag=SECRET-bag",
    authorization: "Bearer SECRET-token",
    "x-forwarded-for": "203.0.113.77",
    "user-agent": "SECRET-agent",
  }

  test("the HTML is the same bytes whoever asks, and sets no cookie", async () => {
    const get = await start({ warm: true })
    for (const url of PAGES) {
      const signedIn = await get(url, SIGNED_IN)
      const visitor = await get(url)
      assert.equal(signedIn.html, visitor.html, url)
      assert.doesNotMatch(signedIn.html, /SECRET|203\.0\.113/, url)
      assert.equal(signedIn.headers.get("set-cookie"), null, url)
      assert.match(signedIn.headers.get("cache-control"), /no-cache|no-store/, url)
    }
  })

  test("codes in a private address are not repeated in the HTML", async () => {
    const get = await start({ warm: true })
    for (const url of ["/reset-password?code=SECRET", "/sign-in?next=SECRET&token=SECRET", "/account?email=SECRET%40example.com"])
      assert.doesNotMatch((await get(url)).html, /SECRET/, url)
  })

  test("a search is in its own answer only", async () => {
    const get = await start({ warm: true })
    const before = (await get("/products")).html
    assert.match((await get("/products?search=SECRETWORD")).html, /SECRETWORD/)
    assert.equal((await get("/products")).html, before)
  })

  test("50 different pages at once are each the page they are on their own", async () => {
    const get = await start({ warm: true })
    const urls = Array.from({ length: 50 }, (_, i) => [...PAGES, "/products?search=twin", "/ar/products?search=rose"][i % (PAGES.length + 2)])
    const alone = new Map()
    for (const url of new Set(urls)) alone.set(url, (await get(url)).html)
    const together = await Promise.all(urls.map((url) => get(url)))
    together.forEach((page, i) => assert.equal(page.html, alone.get(urls[i]), urls[i]))
  })
})

describe("catalogue trouble is 503, never 404", () => {
  const CATALOG_PAGES = ["/", "/ar", "/products", "/men-perfumes", "/ar/women-perfumes", "/products/product-100", "/products/product-999"]
  const expect503 = async (get, url) => {
    const page = await get(url)
    assert.equal(page.status, 503, url)
    assert.ok(Number(page.headers.get("retry-after")) > 0, url)
    assert.equal(page.headers.get("cache-control"), "no-store", url)
    assert.match(page.html, /<div id="root"><\/div>/, "the app still starts in the browser")
  }

  test("catalogue unavailable", async () => {
    const get = await start({ catalogError: new CatalogUnavailableError() })
    for (const url of CATALOG_PAGES) await expect503(get, url)
    assert.equal((await get("/nope")).status, 404)
    assert.equal((await get("/returns")).status, 200)
    assert.equal((await get("/returns")).h1.length, 1)
  })

  test("catalogue slower than the wait limit", async () => {
    const get = await start({ waitMs: 50, body: undefined, catalogError: undefined, bundleOverride: undefined })
    assert.equal((await get("/products")).status, 200)
    const slow = createSeoPages({ bundle, clientAssets: {}, indexFile: path.join(distDir, "index.html"), catalog: { get: () => new Promise(() => {}) }, waitMs: 50, log: () => {} })
    const response = { statusCode: 0, headers: {}, status(code) { this.statusCode = code; return this }, set(name, value) { this.headers[name] = value; return this }, setHeader(name, value) { this.headers[name] = value }, getHeader() {}, type() { return this }, send() { return this } }
    assert.equal(await slow({ originalUrl: "/products", method: "GET" }, response), true)
    assert.equal(response.statusCode, 503)
  })

  test("a catalogue that lost a category looks incomplete", async () => {
    const get = await start({ body: { data: [CATALOG.data[0]] }, expectedProducts: 40 })
    for (const url of ["/", "/products", "/men-perfumes", "/products/product-999"]) await expect503(get, url)
    assert.equal((await get("/products/product-100")).status, 200, "a product that is there is still shown")
    assert.equal((await get("/products/product-200")).status, 200, "so is one the list lost but the company still has")
  })

  test("a sudden drop while running looks incomplete", async () => {
    let body = CATALOG
    const get = await start({ body: () => JSON.stringify(body), expectedProducts: 0 })
    assert.equal((await get("/products")).status, 200)
    body = { data: [{ name: "Men", products: men.slice(0, 3) }] }
    await expect503(get, "/products")
  })

  test("conflicting copies of one product are refused, as in the browser", async () => {
    const get = await start({ body: { data: [...CATALOG.data, { name: "Offers", products: [row(100, { price_after_discount: 1 })] }] } })
    await expect503(get, "/products")
  })

  test("a product missing from the list is checked with the company first", async () => {
    detailReads = []
    const get = await start()
    const found = await get("/products/product-900")
    assert.equal(found.status, 200)
    assert.match(found.h1[0], /Hidden Gem/)
    assert.equal((await get("/products/product-901")).status, 404)
    await get("/products/product-901")
    assert.deepEqual(detailReads, [900, 901], "the answer is remembered")
    const failing = await start({ detail: async () => { throw new Error("network") } })
    await expect503(failing, "/products/product-901")
  })
})

describe("switched off or broken", () => {
  test("SEO_HTML=off sends today's page for every address", async () => {
    const get = await start({ off: true })
    for (const url of ["/", "/products", "/nope", "/products/nope", "/cart"]) {
      const page = await get(url)
      assert.equal(page.status, 200, url)
      assert.equal(page.html, SHELL, url)
      assert.equal(page.headers.get("cache-control"), "no-cache", url)
    }
  })

  test("a build that must not be indexed (site.json robots.index false) says so on every page", async () => {
    const indexFile = path.join(temp, "staging.html")
    fs.writeFileSync(indexFile, SHELL.replace("</head>", '  <meta name="robots" content="noindex, nofollow">\n  </head>'))
    const get = await start({ indexFile })
    for (const url of ["/", "/returns", "/products/product-100", "/cart"]) {
      const page = await get(url)
      assert.equal(page.status, 200, url)
      assert.deepEqual([...page.html.matchAll(/<meta name="robots" content="([^"]*)"/g)].map((m) => m[1]), ["noindex, nofollow"], url)
    }
  })

  test("a company that refuses product details is asked again only after a pause", async () => {
    let clock = Date.now()
    let reads = 0
    let fail = true
    const get = await start({ now: () => clock, detail: async () => {
      reads++
      if (fail) throw new Error("429")
      return { ...women[0], variations: OPTIONS }
    } })
    for (let i = 0; i < 5; i++) {
      assert.equal((await get("/women-perfumes")).status, 200)
      assert.equal((await get("/products/product-200")).status, 200)
    }
    assert.equal(reads, 1)
    fail = false
    clock += 31_000
    assert.match((await get("/products/product-200")).description, /From /)
    assert.equal(reads, 2)
  })

  test("a redeploy under a running server links the new build's styles", async () => {
    const site = path.join(temp, "redeploy")
    const assets = path.join(site, "build", "client-assets.json")
    const index = path.join(site, "dist", "index.html")
    fs.mkdirSync(path.dirname(index), { recursive: true })
    fs.cpSync(path.join(temp, "seo"), path.join(site, "build", "seo"), { recursive: true })
    fs.writeFileSync(index, SHELL)
    fs.writeFileSync(assets, JSON.stringify({ FaqPage: { css: ["/assets/FaqPage-old.css"], js: [] } }))
    const pages = await loadSeoPages({ root: site, distDir: path.dirname(index), catalog: {}, log: () => {} })
    const html = async () => {
      let sent
      const response = { status() { return this }, setHeader() {}, getHeader() {}, type() { return this }, send(body) { sent = body } }
      assert.equal(await pages({ originalUrl: "/faq" }, response), true)
      return sent
    }
    assert.match(await html(), /FaqPage-old\.css/)
    fs.writeFileSync(assets, "{ half written")
    assert.match(await html(), /FaqPage-old\.css/, "a file still being written keeps the last good one")
    fs.writeFileSync(assets, JSON.stringify({ FaqPage: { css: ["/assets/FaqPage-newer.css"], js: [] } }))
    assert.match(await html(), /FaqPage-newer\.css/)
  })

  test("a missing, broken or stuck page renderer never keeps the server from starting", { timeout: 10_000 }, async () => {
    const damage = {
      missing: null,
      throws: 'throw new Error("broken build")',
      "half written": "export const describePage = (",
      stuck: "await new Promise(() => {})",
    }
    for (const [name, code] of Object.entries(damage)) {
      const site = path.join(temp, `damaged-${name.replace(" ", "-")}`)
      fs.mkdirSync(path.join(site, "build", "seo"), { recursive: true })
      fs.writeFileSync(path.join(site, "build", "client-assets.json"), "{}")
      if (code) fs.writeFileSync(path.join(site, "build", "seo", "entry.js"), code)
      const messages = []
      const pages = await loadSeoPages({ root: site, distDir, catalog: {}, log: (message) => messages.push(message), loadWaitMs: 200 })
      assert.equal(pages, null, name)
      assert.match(messages.join(), /Page HTML is off/, name)
    }
  })

  test("a rendering error falls back to today's page", async () => {
    const get = await start({ bundleOverride: { ...bundle, renderPage: async () => { throw new Error("boom") } } })
    const page = await get("/returns")
    assert.equal(page.status, 200)
    assert.equal(page.html, SHELL)
    assert.ok(logs.some((entry) => /page html/i.test(entry.message)))
  })
})

describe("the highest discount for the Home offer panel", () => {
  const MINUTE = 60_000
  const before10 = row(300, { price_before_discount: 1000, price_after_discount: 900 })
  // Box / no box: the card shows the cheaper option's own discount (35%), not the list's.
  const boxed = row(310, { product_type: 1382, is_variation_available: true, price_before_discount: 1000, price_after_discount: 650 })
  const boxOptions = (before = 1000, after = 650) => [{
    id: 7, name: "اختر", is_required: true, is_main_price: true,
    options: [
      { id: 71, name: "بالعلبة", price_before_discount: 1100, price_after_discount: 990 },
      { id: 72, name: "بدون علبة", price_before_discount: before, price_after_discount: after },
    ],
  }]
  const saleCatalog = (rows = [before10, boxed]) => ({ data: [{ name: "Men", products: [...men, ...rows] }, { name: "Women", products: women }] })
  const reader = (options = () => boxOptions()) => async (id) => {
    detailReads.push(id)
    if (id === 310) return { ...boxed, variations: options() }
    if (id === 200) return { ...women[0], variations: OPTIONS }
    throw new ProductMissingError(id)
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
  const sale = async (get) => {
    const answer = await get("/api/sale-highlight")
    assert.equal(answer.status, 200)
    assert.equal(answer.headers.get("cache-control"), "no-store")
    return JSON.parse(answer.html)
  }

  test("is the highest card discount, box / no-box prices included", async () => {
    const get = await start({ body: saleCatalog(), detail: reader(), warm: true })
    assert.deepEqual(await sale(get), { status: "ready", percentage: 35 })
  })

  test("is unknown, not guessed, until every option price has been read", async () => {
    let release
    const gate = new Promise((resolve) => (release = resolve))
    const read = reader()
    const get = await start({ body: saleCatalog(), detail: async (id) => (await gate, read(id)) })
    assert.deepEqual(await sale(get), { status: "unknown" }, "10% is known, 35% is not yet")
    release()
    await settle()
    assert.deepEqual(await sale(get), { status: "ready", percentage: 35 })
  })

  test("follows the company when the winning option's discount ends", async () => {
    let clock = Date.now()
    let options = boxOptions()
    const get = await start({ body: saleCatalog(), detail: reader(() => options), now: () => clock, warm: true })
    assert.equal((await sale(get)).percentage, 35)
    options = boxOptions(null, 650)
    clock += 3 * MINUTE
    await sale(get)
    await settle()
    assert.deepEqual(await sale(get), { status: "ready", percentage: 10 })
  })

  test("is not shown from prices older than ten minutes", async () => {
    let clock = Date.now()
    let failing = false
    const read = reader()
    const get = await start({ body: saleCatalog(), now: () => clock, warm: true, detail: async (id) => {
      if (failing) throw new Error("network")
      return read(id)
    } })
    assert.equal((await sale(get)).percentage, 35)
    failing = true
    clock += 11 * MINUTE
    assert.deepEqual(await sale(get), { status: "unknown" })
  })

  test("is not shown from an old price of an option product the list does not mark as discounted", async () => {
    let clock = Date.now()
    let failing = false
    // The list shows one price; only the option's own pair says it is discounted.
    const unmarked = { ...boxed, price_before_discount: null }
    const get = await start({ body: saleCatalog([before10, unmarked]), now: () => clock, warm: true, detail: async (id) => {
      if (failing) throw new Error("network")
      return id === 310 ? { ...unmarked, variations: boxOptions() } : reader()(id)
    } })
    assert.equal((await sale(get)).percentage, 35)
    failing = true
    clock += 11 * MINUTE
    assert.deepEqual(await sale(get), { status: "unknown" })
  })

  test("is withdrawn at once when the listed price changes", async () => {
    let body = saleCatalog()
    let release
    let gate = Promise.resolve()
    const read = reader()
    const get = await start({ body: () => JSON.stringify(body), warm: true, detail: async (id) => (await gate, read(id)) })
    assert.equal((await sale(get)).percentage, 35)
    gate = new Promise((resolve) => (release = resolve))
    body = saleCatalog([before10, { ...boxed, price_after_discount: 700 }])
    assert.deepEqual(await sale(get), { status: "unknown" })
    release()
  })

  test("does not ask again at once for a detail that disagrees with the list", async () => {
    let clock = Date.now()
    const read = reader()
    const get = await start({ body: saleCatalog(), now: () => clock, warm: true, detail: async (id) => {
      const row = await read(id)
      return id === 310 ? { ...row, price_after_discount: 1 } : row
    } })
    detailReads = []
    assert.deepEqual(await sale(get), { status: "unknown" })
    await settle()
    assert.deepEqual(detailReads, [])
    clock += MINUTE
    await sale(get)
    await settle()
    assert.deepEqual(detailReads, [310])
  })

  test("is none when nothing is discounted", async () => {
    const get = await start({ warm: true })
    assert.deepEqual(await sale(get), { status: "none" })
    assert.doesNotMatch((await get("/")).root, /class="sale-highlight/)
  })

  test("is unknown while the catalogue cannot be read", async () => {
    const get = await start({ catalogError: new CatalogUnavailableError() })
    assert.deepEqual(await sale(get), { status: "unknown" })
  })

  test("is unknown when page HTML is switched off", async () => {
    const get = await start({ off: true })
    assert.deepEqual(await sale(get), { status: "unknown" })
  })

  test("is re-read in the background only as it ages", async () => {
    let clock = Date.now()
    const catalog = { get: async () => ({ json: JSON.stringify(saleCatalog()), age: 0 }) }
    const seoPages = createSeoPages({ bundle, clientAssets: {}, indexFile: path.join(distDir, "index.html"), catalog, getDetail: reader(), loadSupplemental: async () => ({ metadata: [], gallery: [] }), now: () => clock })
    detailReads = []
    await seoPages.refreshSale()
    await settle()
    assert.ok(detailReads.includes(310))
    detailReads = []
    clock += MINUTE
    await seoPages.refreshSale()
    await settle()
    assert.deepEqual(detailReads, [], "still recent")
    clock += 8 * MINUTE
    await seoPages.refreshSale()
    await settle()
    assert.ok(detailReads.includes(310))
  })

  test("is in the Home page's HTML, in both languages", async () => {
    const get = await start({ body: saleCatalog(), detail: reader(), warm: true })
    for (const [url, text] of [["/", /Up to 35% Off/], ["/ar", /خصومات تصل إلى\s+35%/]]) {
      const page = await get(url)
      assert.match(page.text, text, url)
      assert.match(page.root, /<script type="application\/json" id="server-sale">\{"status":"ready","percentage":35\}<\/script>/, url)
    }
  })

  test("leaves the panel readable, with no figure, while unknown", async () => {
    const get = await start({ body: saleCatalog(), detail: () => new Promise(() => {}), waitMs: 50 })
    const page = await get("/")
    assert.equal(page.status, 200)
    const panel = page.root.slice(page.root.indexOf('class="sale-highlight'))
    const shown = panel.slice(0, panel.indexOf("</section>")).replace(/<[^>]*>/g, "")
    assert.match(shown, /Selected\s+Offers/)
    assert.match(shown, /Shop the Offers/)
    assert.doesNotMatch(shown, /%/)
    assert.doesNotMatch(page.html, /is-pending/)
    assert.doesNotMatch(page.html, /id="server-sale"/)
  })
})

describe("nothing unfinished is shown", () => {
  test("the guide leaves out what the owner has not confirmed, and keeps what is confirmed", async () => {
    const get = await start()
    for (const url of ["/guides/perfume-concentration", "/ar/guides/perfume-concentration"]) {
      const page = await get(url)
      assert.doesNotMatch(page.html, /To be confirmed/, url)
      for (const fact of ["20%–30%", "15%–20%", "5%–15%", "Average 6–10 hours", "Average 2–6 hours"])
        assert.ok(page.text.includes(fact), `${url} ${fact}`)
      // Extrait's section has no longevity row at all; the other two do.
      const terms = [...page.root.matchAll(/<dt[^>]*>([^<]*)<\/dt>/g)].map((m) => m[1])
      assert.equal(terms.filter((term) => term === "Oil concentration").length, 3, url)
      assert.equal(terms.filter((term) => term === "Longevity").length, 2, url)
    }
  })

  test("the footer lists only pages that exist", async () => {
    const get = await start()
    for (const url of ["/", "/ar"]) {
      const page = await get(url)
      const footer = page.root.slice(page.root.indexOf('<footer class="site-footer"'))
      assert.doesNotMatch(footer, /site-footer__placeholder/, url)
      assert.doesNotMatch(footer.replace(/<[^>]*>/g, "|"), /\|(Ingredients|Stockists|Privacy|Terms|المكوّنات|المكونات|نقاط البيع|الموزعون|الخصوصية|الشروط|الشروط والأحكام)\|/, url)
      assert.match(footer, /href="(\/ar)?\/guides\/perfume-concentration"/, url)
    }
  })
})

describe("search by the Arabic brand name", () => {
  const names = ["Dior Sauvage Eau de Parfum", "Chanel No. 5 Eau de Parfum", "Lattafa Asad", "Yara Eau de Parfum", "VERSACE CRYSTAL NOIR", "Paco Rabanne 1 Million Parfum", "Olympéa Eau de Parfum", "Yves Saint Laurent Libre", "Emporio Armani In Love With You", "Armaf Odyssey Limoni"]
  const body = { data: [{ name: "Men", products: [...men.slice(0, 14), ...names.map((name, i) => row(400 + i, { name }))] }] }
  const FINDS = {
    ديور: ["Dior Sauvage"],
    شانيل: ["Chanel No. 5"],
    شانل: ["Chanel No. 5"],
    لطافة: ["Lattafa Asad", "Yara Eau de Parfum"],
    لطافه: ["Lattafa Asad", "Yara Eau de Parfum"],
    "فيرساتشى": ["VERSACE CRYSTAL"],
    "فرزاتشي": ["VERSACE CRYSTAL"],
    "باكو رابان": ["1 Million", "Olympéa"],
    "ايف سان لوران": ["Yves Saint Laurent"],
    "إيف سان لوران": ["Yves Saint Laurent"],
    ارماني: ["Emporio Armani"],
    أرماني: ["Emporio Armani"],
    ارماف: ["Armaf Odyssey"],
  }
  test("finds that brand's products and no others, whatever the spelling", async () => {
    const get = await start({ body })
    for (const [query, expected] of Object.entries(FINDS)) {
      const page = await get(`/ar/products?q=${encodeURIComponent(query)}`)
      for (const name of names) {
        const shouldShow = expected.some((part) => name.includes(part))
        assert.equal(page.text.includes(name), shouldShow, `${query}: ${name}`)
      }
    }
  })
  test("still finds by the English name, in both languages", async () => {
    const get = await start({ body })
    for (const url of ["/products?q=dior", "/ar/products?q=dior"]) assert.match((await get(url)).text, /Dior Sauvage/, url)
  })
})

describe("a box / no-box product's page before an option is picked", () => {
  const boxed = row(310, { product_type: 1382, is_variation_available: true, price_before_discount: 1200, price_after_discount: 650 })
  const body = { data: [{ name: "Men", products: men }, { name: "Women", products: [...women, boxed] }] }
  const options = (before, after) => [{
    id: 7, name: "اختر", is_required: true, is_main_price: true,
    options: [
      { id: 71, name: "بالعلبة", price_before_discount: 1200, price_after_discount: 990 },
      { id: 72, name: "بدون علبة", price_before_discount: before, price_after_discount: after },
    ],
  }]
  const priceOf = async (variations) => {
    const get = await start({ body, detail: async (id) => (id === 310 ? { ...boxed, variations } : { ...women[0], variations: OPTIONS }) })
    const page = await get("/products/product-310")
    const block = /<p class="pdp__price[^"]*">([\s\S]*?)<\/p>/.exec(page.root)?.[1] ?? ""
    return block.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
  }

  test("shows the cheapest option's own discount and old price, as its card does", async () => {
    const price = await priceOf(options(1000, 650))
    assert.match(price, /−35%/)
    assert.match(price, /From\s+EGP\s650/)
    assert.match(price, /Original price:?\s*EGP\s1,000/)
  })

  test("shows no discount when the cheapest option has none", async () => {
    const price = await priceOf(options(null, 650))
    assert.doesNotMatch(price, /%|1,000|1,200/)
    assert.match(price, /From\s+EGP\s650/)
  })
})

describe("numbers keep their order on Arabic pages", () => {
  test("the phone number on Contact reads left to right, also as a link", async () => {
    const page = await (await start())("/ar/contact")
    assert.match(page.root, /<a[^>]*href="tel:\+\d+"[^>]*><bdi dir="ltr">\+20[\d ]+<\/bdi><\/a>/)
  })

  test("a percentage inside an Arabic sentence is not flipped to %35", async () => {
    const boxed = row(310, { price_before_discount: 1000, price_after_discount: 650 })
    const get = await start({ body: { data: [{ name: "Men", products: [...men, boxed] }, { name: "Women", products: women }] }, warm: true })
    const page = await get("/ar")
    const panel = page.root.slice(page.root.indexOf('class="sale-highlight__terms"'))
    assert.match(panel.slice(0, 200), /⁦35%⁩/)
  })
})

describe("nothing is laid over photos, controls or text", () => {
  const boxed = row(310, { price_before_discount: 1000, price_after_discount: 650, is_offer: true })
  const body = { data: [{ name: "Men", products: [...men, boxed] }, { name: "Women", products: women }] }
  const between = (html, from, to) => html.slice(html.indexOf(from), html.indexOf(to, html.indexOf(from) + from.length))

  test("the contact actions sit in the page, at the end of the content, never floating over it", async () => {
    const get = await start({ body })
    for (const url of ["/", "/ar", "/products", "/ar/contact", "/products/product-100"]) {
      const page = await get(url)
      const dock = between(page.root, "</main>", "<footer")
      assert.match(dock, /class="contact-dock"/, url)
      assert.match(dock, /class="contact-launcher"/, url)
      assert.equal(page.root.split('class="contact-launcher"').length, 2, url)
    }
  })

  test("the header keeps WhatsApp one tap away, and holds the bag message", async () => {
    const get = await start({ body })
    for (const url of ["/", "/ar/products"]) {
      const header = between((await get(url)).root, "<header", "</header>")
      assert.match(header, /<a[^>]*class="[^"]*header-chat[^"]*"[^>]*href="https:\/\/wa\.me\/\d+"|<a[^>]*href="https:\/\/wa\.me\/\d+"[^>]*class="[^"]*header-chat/, url)
      assert.match(header, /<div class="bag-notice" role="status"><\/div>/, url)
    }
  })

  test("a card's Add to Bag is below the photo, not on it", async () => {
    const page = await (await start({ body }))("/")
    const media = between(page.root, 'class="product-card__media"', 'class="product-card__details"')
    assert.ok(media.length > 0)
    assert.doesNotMatch(media, /product-card__add\b/)
    assert.match(page.root, /class="product-card__add"/)
  })
})
