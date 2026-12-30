/*
 * Real HTML for every page: title, description, canonical, hreflang,
 * structured data and the page's own content, with real status codes.
 *
 *   200  the page (private pages: noindex and the app's empty start)
 *   404  no such page, guide or product
 *   503  a page that needs the catalogue while it cannot be read or looks
 *        incomplete. Never a 404: search engines drop a 404, but come back
 *        after a 503. The body is the ordinary app, so visitors are not affected.
 *
 * The page itself is rendered by build/seo/entry.js (src/ssr/entry.tsx, built
 * by `npm run build`): the site's own routes and components. This file decides
 * what data it gets and puts the result into dist/index.html.
 *
 * SEO_HTML=off (server env, then a restart) switches all of this off: every
 * address answers dist/index.html with 200, as before. The same happens by
 * itself when the build has no renderer, or a page fails to render.
 */
import fs from "node:fs"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { OrderError, fetchProduct } from "./orders.mjs"
import { inlineHashes } from "./securityHeaders.mjs"

/** How long a page waits for data it needs. After this: 503, or the page without the extra data. */
const WAIT_MS = 8000
/** How long the server's start waits for the page renderer. After this it starts without it. */
const LOAD_WAIT_MS = 10_000
/** Box / no-box prices make a product page better but are not needed to show it. */
const OPTIONS_WAIT_MS = 4000
const DETAIL_FRESH_MS = 2 * 60 * 1000
const DETAIL_MAX_STALE_MS = 10 * 60 * 1000
/** Option prices behind the Home offer's figure are re-read at this age, before they are too old to use. */
const SALE_REFRESH_MS = 8 * 60 * 1000
/** After a failed detail request that product is not asked for again this long: orders use the same company API. */
const DETAIL_RETRY_MS = 30 * 1000
const DETAIL_ENTRIES = 1000
/** Company detail requests running at once, whatever the traffic. */
const DETAIL_REQUESTS = 3
const SUPPLEMENTAL_FRESH_MS = 5 * 60 * 1000
const SUPPLEMENTAL_RETRY_MS = 30 * 1000
/** Checks with the company for products missing from the list: at most this many a minute. */
const UNLISTED_PER_MINUTE = 60
const RETRY_AFTER_S = 120

/** A catalogue under this share of the usual number of products looks incomplete (one category is ~40%). */
const COMPLETE_SHARE = 0.8
/** A smaller catalogue that stays this long is the merchant's own change, and becomes the usual one. */
const ACCEPT_SMALLER_MS = 60 * 60 * 1000

/** The company says there is no such product. */
export class ProductMissingError extends Error {}

/** One product's company detail (GET only, public), as orders read it. */
async function readDetail(productId) {
  try {
    return await fetchProduct(productId)
  } catch (error) {
    if (error instanceof OrderError && error.code === "invalid_product") throw new ProductMissingError()
    throw error
  }
}

const TIMED_OUT = Symbol("timed out")
function within(promise, ms) {
  let timer
  return Promise.race([
    promise,
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(TIMED_OUT), ms)
    }),
  ]).finally(() => clearTimeout(timer))
}

/** Tags the page supplies itself, removed from the shell. */
const SHELL_TAGS = [
  /\s*<title\b[^>]*>[\s\S]*?<\/title>/i,
  /\s*<meta\s[^>]*name=["'](?:description|robots|twitter:[a-z:]+)["'][^>]*>/gi,
  /\s*<meta\s[^>]*property=["']og:[a-z:_]+["'][^>]*>/gi,
]
const SALE_UNKNOWN = { status: "unknown" }
const EMPTY_ROOT = '<div id="root"></div>'
const BOOT = '<div id="boot"'

/** dist/index.html, re-read when a deploy replaces it. */
function shellReader(indexFile) {
  let stamp, shell
  return () => {
    const stat = fs.statSync(indexFile)
    const next = `${stat.mtimeMs}:${stat.size}`
    if (next !== stamp) {
      const raw = fs.readFileSync(indexFile, "utf8")
      const bare = SHELL_TAGS.reduce((html, tag) => html.replace(tag, ""), raw)
      if (!bare.includes(EMPTY_ROOT) || !bare.includes("</head>") || !/<html[^>]*>/i.test(bare))
        throw new Error("dist/index.html does not look like the app")
      // Staging builds (.figma/make/site.json, robots.index false) stay out of search on every page.
      const unlisted = /<meta\s[^>]*name=["']robots["'][^>]*noindex[^>]*>/i.exec(raw)?.[0]
      shell = { raw, bare, unlisted }
      stamp = next
    }
    return shell
  }
}

/** build/client-assets.json, re-read when a deploy replaces it; the last good one while it cannot be read. */
function assetsReader(file) {
  let stamp
  let assets = JSON.parse(fs.readFileSync(file, "utf8"))
  return () => {
    try {
      const stat = fs.statSync(file)
      const next = `${stat.mtimeMs}:${stat.size}`
      if (next !== stamp) {
        assets = JSON.parse(fs.readFileSync(file, "utf8"))
        stamp = next
      }
    } catch {
      // Being replaced: tried again on the next page.
    }
    return assets
  }
}

/** Puts a rendered page into the shell. `page` is escaped by the renderer. */
function compose({ bare: shell, unlisted }, page, assets, details, sale) {
  const known = (href) => !shell.includes(`"${href}"`)
  const head = unlisted ? page.head.replace(/<meta name="robots"[^>]*>/, () => unlisted) : page.head
  const links = [
    ...assets.css.filter(known).map((href) => `<link rel="stylesheet" crossorigin href="${href}">`),
    ...assets.js.filter(known).map((href) => `<link rel="modulepreload" crossorigin href="${href}">`),
    ...(page.css ? [`<style data-server>${page.css}</style>`] : []),
  ]
  const html = shell
    .replace(/<html[^>]*>/i, () => `<html lang="${page.locale}" dir="${page.dir}">`)
    .replace("</head>", () => `  ${[head, ...links].join("\n    ")}\n  </head>`)
  if (!page.body) return html
  return html
    .replace(BOOT, () => '<div id="boot" class="is-done"')
    .replace(EMPTY_ROOT, () => `<div id="root" data-server-page>${page.body}</div>${
      details.length
        ? `\n    <script type="application/json" id="server-details">${JSON.stringify(details).replace(/</g, "\\u003c")}</script>`
        : ""
    }${
      sale && sale.status !== "unknown"
        ? `\n    <script type="application/json" id="server-sale">${JSON.stringify(sale)}</script>`
        : ""
    }`)
}

const DETAIL_FIELDS = ["id", "product_type", "name", "description", "price_before_discount", "price_after_discount", "image", "is_available", "is_variation_available", "is_offer", "variations"]
/** Only what the app reads (src/services/products/adapter.ts WelpProduct). */
const forBrowser = (row) => Object.fromEntries(DETAIL_FIELDS.filter((key) => row[key] !== undefined).map((key) => [key, row[key]]))

/** Whether a detail read earlier still tells the same price and availability as the current list. */
const agrees = (detail, listed) =>
  ["price_before_discount", "price_after_discount", "is_available", "is_variation_available"].every((key) => String(detail[key]) === String(listed[key]))

/** Runs at most `limit` tasks at once; an urgent one goes to the front of the queue. */
function taskQueue(limit) {
  const waiting = []
  let running = 0
  const next = () => {
    while (running < limit && waiting.length) {
      const { task, resolve, reject } = waiting.shift()
      running++
      task().then(resolve, reject).finally(() => {
        running--
        next()
      })
    }
  }
  return (task, urgent) =>
    new Promise((resolve, reject) => {
      waiting[urgent ? "unshift" : "push"]({ task, resolve, reject })
      next()
    })
}

/**
 * Tells a complete catalogue from one that lost products. `expected` is the
 * number of products at build time (the sitemap); afterwards the largest
 * complete catalogue seen counts.
 */
function completeness(expected, now) {
  let usual = expected
  let smallerSince
  return (count) => {
    if (count >= usual * COMPLETE_SHARE) {
      usual = Math.max(usual, count)
      smallerSince = undefined
      return true
    }
    smallerSince ??= now()
    if (now() - smallerSince < ACCEPT_SMALLER_MS) return false
    usual = count
    smallerSince = undefined
    return true
  }
}

/**
 * @param {object} options
 * @param {object} options.bundle        build/seo/entry.js
 * @param {Record<string, { css: string[], js: string[] }> | (() => Record<string, { css: string[], js: string[] }>)} options.clientAssets
 *        Files of each page loaded on demand (build/client-assets.json), or a function that reads them.
 * @param {string} options.indexFile     dist/index.html
 * @param {{ get(): Promise<{ json: string }> }} options.catalog  The server's catalogue copy.
 * @param {(productId: number) => Promise<object>} [options.getDetail]
 *        Throws ProductMissingError when the company has no such product.
 * @param {() => Promise<object>} [options.loadSupplemental]  Our own public product text (Supabase, read only).
 * @param {{ get(): Promise<object> }} [options.siteContact]
 * @param {number} [options.expectedProducts]
 * @param {number} [options.waitMs]
 * @returns {((req: object, res: object) => Promise<boolean>) & { warm(): Promise<void>, saleHighlight(): Promise<object>, refreshSale(): Promise<void> }}
 *        Whether it answered. `warm()` reads the box / no-box prices once, so
 *        the first visitors' product cards already have them. `saleHighlight()`
 *        is the Home offer's figure; `refreshSale()`, run every minute, keeps it
 *        ready.
 */
export function createSeoPages({
  bundle,
  clientAssets,
  indexFile,
  catalog,
  getDetail = readDetail,
  loadSupplemental = bundle.loadSupplemental,
  siteContact,
  expectedProducts = 0,
  waitMs = WAIT_MS,
  now = Date.now,
  log = () => {},
}) {
  const live = bundle.catalogSource === "live"
  const readShell = shellReader(indexFile)
  const readAssets = typeof clientAssets === "function" ? clientAssets : () => clientAssets
  const isComplete = completeness(expectedProducts, now)

  /* Our own Arabic names and photos. Optional, as in the browser: the last good copy, else none. */
  let supplemental = { rows: { metadata: [], gallery: [] }, nextRead: 0, pending: null, read: false }
  const readSupplemental = async () => {
    if (now() >= supplemental.nextRead)
      supplemental.pending ??= loadSupplemental()
        .then(
          (rows) => {
            supplemental.rows = rows
            supplemental.nextRead = now() + SUPPLEMENTAL_FRESH_MS
          },
          () => {
            supplemental.nextRead = now() + SUPPLEMENTAL_RETRY_MS
          },
        )
        .finally(() => {
          supplemental.read = true
          supplemental.pending = null
        })
    // Only the first page after a start waits for it.
    if (!supplemental.read) await within(supplemental.pending, Math.min(waitMs, 3000))
    return supplemental.rows
  }

  /* The catalogue as the browser would hold it, parsed once per copy. */
  let parsed
  let complete
  let snapshot
  const readCatalog = async () => {
    if (!live) return { rows: new Map(), complete: true }
    const copy = await within(catalog.get(), waitMs)
    if (copy === TIMED_OUT) throw new Error("timeout")
    if (parsed?.json !== copy.json) {
      const value = bundle.parseWelpCatalog(JSON.parse(copy.json))
      parsed = { json: copy.json, value, rows: new Map(value.products.map((row) => [row.id, row])) }
    }
    const wasComplete = complete
    complete = isComplete(parsed.rows.size)
    if (complete !== wasComplete && (wasComplete !== undefined || !complete))
      log(complete ? "Catalogue complete again" : "Catalogue looks incomplete: its pages answer 503", { category: "seo_html", products: parsed.rows.size })
    const { value, rows } = parsed
    const extra = await readSupplemental()
    // The same object until something changes, so the renderer can keep its work.
    if (snapshot?.value !== value || snapshot.extra !== extra) snapshot = { value, extra, data: { ...value, ...extra } }
    return { rows, complete, snapshot: snapshot.data }
  }

  /* Product details, shared by every request; a missing product is remembered too. */
  const details = new Map() // id -> { row | null, at }
  const queue = taskQueue(DETAIL_REQUESTS)
  let detailVersion = 0
  const pending = new Map()
  const failures = new Map() // id -> { error, at }
  const recentFailure = (id) => {
    const failure = failures.get(id)
    return failure && now() - failure.at < DETAIL_RETRY_MS ? failure : undefined
  }
  let unlisted = { minute: 0, count: 0 }
  const refreshDetail = (id, urgent = false) => {
    let request = pending.get(id)
    const failure = !request && recentFailure(id)
    if (failure) {
      request = Promise.reject(failure.error)
      request.catch(() => {})
      return request
    }
    if (!request) {
      request = queue(() => getDetail(id), urgent)
        .catch((error) => {
          if (error instanceof ProductMissingError) return null
          throw error
        })
        .then(
          (row) => {
            failures.delete(id)
            details.delete(id)
            details.set(id, { row, at: now() })
            detailVersion++
            if (details.size > DETAIL_ENTRIES) details.delete(details.keys().next().value)
            return row
          },
          (error) => {
            failures.delete(id)
            failures.set(id, { error, at: now() })
            if (failures.size > DETAIL_ENTRIES) failures.delete(failures.keys().next().value)
            throw error
          },
        )
        .finally(() => pending.delete(id))
      request.catch(() => {})
      pending.set(id, request)
    }
    return request
  }
  /** The detail, or null when the company has no such product. Throws when that cannot be known now. */
  const detailOf = async (id, listed) => {
    const held = details.get(id)
    const age = held && (!listed || !held.row || agrees(held.row, listed)) ? now() - held.at : Infinity
    if (age < DETAIL_MAX_STALE_MS) {
      if (age >= DETAIL_FRESH_MS) void refreshDetail(id)
      return held.row
    }
    if (!listed && !pending.has(id) && !recentFailure(id)) {
      const minute = Math.floor(now() / 60000)
      if (unlisted.minute !== minute) unlisted = { minute, count: 0 }
      if (++unlisted.count > UNLISTED_PER_MINUTE) throw new Error("too many unlisted products")
    }
    const row = await within(refreshDetail(id, true), listed ? Math.min(waitMs, OPTIONS_WAIT_MS) : waitMs)
    if (row === TIMED_OUT) throw new Error("timeout")
    return row
  }

  /**
   * Every detail that can be shown now, as one array that stays the same until
   * something changes. A product without options needs none: the list says it
   * all. One with options is left out while its detail is unknown or disagrees
   * with the current list, and its card then shows no price yet, as in the browser.
   */
  let shown
  const knownDetails = (rows) => {
    if (shown?.rows !== rows || shown.version !== detailVersion) {
      const list = []
      for (const row of rows.values()) {
        const held = row.is_variation_available ? details.get(row.id)?.row : row
        if (held && (held === row || agrees(held, row))) list.push(held)
      }
      shown = { rows, version: detailVersion, list }
    }
    return shown.list
  }
  /** Option prices of the products just shown: read in the background when missing or old. */
  const refreshShown = (ids, rows) => {
    for (const id of ids) {
      if (!rows.get(id)?.is_variation_available) continue
      const held = details.get(id)
      if (!held?.row || now() - held.at >= DETAIL_FRESH_MS || !agrees(held.row, rows.get(id))) void refreshDetail(id)
    }
  }

  /*
   * The highest discount a product card shows, for the Home offer panel and
   * popup. Never guessed and never old: it needs every discounted box / no-box
   * price, each read within DETAIL_MAX_STALE_MS and agreeing with the list;
   * the product that sets the figure is checked again after DETAIL_FRESH_MS.
   * Waits for no company request: missing prices are read in the background.
   */
  const saleFrom = ({ rows, complete, snapshot }) => {
    if (!complete) return SALE_UNKNOWN
    const data = { snapshot, details: knownDetails(rows) }
    const ageOf = (id) => {
      const held = details.get(id)
      return held && (!held.row || agrees(held.row, rows.get(id))) ? now() - held.at : Infinity
    }
    // A detail just read that still disagrees with the list is not asked for
    // again at once: this runs for every visitor, and orders use the same API.
    const reread = (id) => {
      const held = details.get(id)
      if (!held || now() - held.at >= DETAIL_RETRY_MS) void refreshDetail(id).catch(() => {})
    }
    let waiting = false
    for (const id of bundle.saleCandidates(data)) {
      const age = ageOf(id)
      if (age >= SALE_REFRESH_MS) reread(id)
      if (age >= DETAIL_MAX_STALE_MS) waiting = true
    }
    if (waiting) return SALE_UNKNOWN
    const { percentage, ids } = bundle.highestSale(data)
    for (const id of ids) if (rows.get(id)?.is_variation_available && ageOf(id) >= DETAIL_FRESH_MS) reread(id)
    // An option can be discounted where the list shows no discount, so it is not
    // a candidate above: its old price must not set the figure either.
    if (ids.length && ids.every((id) => rows.get(id)?.is_variation_available && ageOf(id) >= DETAIL_MAX_STALE_MS))
      return SALE_UNKNOWN
    return percentage === undefined ? { status: "none" } : { status: "ready", percentage }
  }
  const saleHighlight = async () => {
    if (!live) return { status: "none" }
    try {
      return saleFrom(await readCatalog())
    } catch (error) {
      log("Offer figure unavailable", { category: "sale_highlight", name: error?.name, message: String(error?.message).slice(0, 200) })
      return SALE_UNKNOWN
    }
  }

  /** The data a page needs, or null when the catalogue cannot give it now. */
  const dataFor = async ({ kind, productId }) => {
    if (kind === "static") {
      const contact = siteContact && (await within(siteContact.get(), Math.min(waitMs, 3000)))
      return contact && contact !== TIMED_OUT ? { contact } : {}
    }
    // An address that cannot be a live product is a 404 whatever the catalogue says.
    if ((kind !== "catalog" && kind !== "product") || (kind === "product" && live && !productId)) return {}
    let current
    try {
      current = await readCatalog()
    } catch {
      return null
    }
    const { rows, snapshot } = current
    if (kind === "catalog") {
      if (!current.complete) return null
      // A figure that fails must never take the page with it.
      let sale = SALE_UNKNOWN
      try {
        if (live) sale = saleFrom(current)
      } catch (error) {
        log("Offer figure unavailable", { category: "sale_highlight", name: error?.name, message: String(error?.message).slice(0, 200) })
      }
      return { rows, snapshot, details: knownDetails(rows), sale }
    }
    if (!live) return {}
    const listed = rows.get(productId)
    // Without options the detail holds nothing the list does not.
    if (listed && !listed.is_variation_available) return { rows, snapshot, details: knownDetails(rows), own: listed }
    try {
      const own = await detailOf(productId, listed)
      const known = knownDetails(rows)
      if (own) return { rows, snapshot, details: known.includes(own) ? known : [...known, own], own }
      return listed || current.complete ? { rows, snapshot, details: known } : null
    } catch {
      return listed ? { rows, snapshot, details: knownDetails(rows) } : null
    }
  }

  /** The details a page showed, for the app to start with. */
  const detailsFor = ({ rows, details: known, own }, ids) => {
    if (!rows) return []
    const shownIds = new Set(ids)
    const options = known.filter((row) => row !== own && row.variations?.length && shownIds.has(row.id))
    return (own ? [own, ...options] : options).map(forBrowser)
  }

  const seoPages = async (req, res) => {
    let shell
    try {
      shell = readShell()
      const page = bundle.describePage(req.originalUrl)
      const data = await dataFor(page)
      if (!data) {
        res.status(503).set("Retry-After", String(RETRY_AFTER_S))
        res.setHeader("Cache-Control", "no-store")
        res.type("html").send(shell.raw)
        return true
      }
      const rendered = await bundle.renderPage(req.originalUrl, data)
      const html = compose(shell, rendered, readAssets()[page.chunk] ?? { css: [], js: [] }, detailsFor(data, rendered.productIds), data.sale)
      if (data.rows) refreshShown(rendered.productIds, data.rows)
      if (rendered.css) allowStyle(res, rendered.css)
      res.setHeader("Cache-Control", "no-cache")
      res.status(rendered.found ? 200 : 404).type("html").send(html)
      return true
    } catch (error) {
      if (res.headersSent) return true
      log("Page HTML could not be rendered; sending the app instead", { category: "seo_html", name: error?.name, message: String(error?.message).slice(0, 200) })
      return false
    }
  }
  seoPages.warm = async () => {
    if (!live) return
    const { rows } = await readCatalog()
    await Promise.all([...rows.values()].filter((row) => row.is_variation_available).map((row) => refreshDetail(row.id).catch(() => {})))
  }
  seoPages.saleHighlight = saleHighlight
  seoPages.refreshSale = async () => void (await saleHighlight())
  return seoPages
}

/** Adds this page's own <style> to the response's Content-Security-Policy, by hash. */
function allowStyle(res, css) {
  const [hash] = inlineHashes(`<style>${css}</style>`).styles
  for (const name of ["Content-Security-Policy", "Content-Security-Policy-Report-Only"]) {
    const policy = res.getHeader(name)
    if (policy) res.setHeader(name, String(policy).replace("style-src 'self'", `style-src 'self' ${hash}`))
  }
}

/** Products listed in the sitemap written at build time. */
function sitemapProducts(distDir) {
  try {
    const xml = fs.readFileSync(path.join(distDir, "sitemap.xml"), "utf8")
    return xml.match(/<loc>[^<]*?\/\/[^/<]+\/products\/product-\d+<\/loc>/g)?.length ?? 0
  } catch {
    return 0
  }
}

/** The page renderer of this build, or null (logged) when it is missing, broken or does not finish loading. */
export async function loadSeoPages({ root, distDir, catalog, siteContact, log, loadWaitMs = LOAD_WAIT_MS }) {
  try {
    const folder = path.join(root, "build")
    const bundle = await within(import(pathToFileURL(path.join(folder, "seo", "entry.js")).href), loadWaitMs)
    if (bundle === TIMED_OUT) throw new Error("the page renderer did not finish loading")
    const clientAssets = assetsReader(path.join(folder, "client-assets.json"))
    return createSeoPages({
      bundle,
      clientAssets,
      indexFile: path.join(distDir, "index.html"),
      catalog,
      siteContact,
      expectedProducts: sitemapProducts(distDir),
      log,
    })
  } catch (error) {
    log("Page HTML is off: this build has no working page renderer", { category: "seo_html", code: error?.code, message: String(error?.message).slice(0, 200) })
    return null
  }
}
