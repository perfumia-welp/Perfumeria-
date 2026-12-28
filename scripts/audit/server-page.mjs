/*
 * The handover from the server's HTML to the app (src/lib/serverPage.tsx,
 * src/lib/serverMain.tsx), in Chrome. From the project root, after
 * `npm run build`: node scripts/audit/server-page.mjs
 *
 * The real build and page renderer with a made-up catalogue. Every request to
 * another host is answered here or refused, so nothing reaches Welp, Meta or
 * Supabase. The catalogue answers slowly on purpose: that is when it matters.
 */
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { createApp } from "../../server/app.mjs"
import { createSeoPages } from "../../server/seoPages.mjs"
import { launch } from "./lib.mjs"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const distDir = path.join(root, "dist")
const row = (id, over = {}) => ({
  id, name: `Perfume ${id} 100ml`, description: `Description of ${id}`,
  price_before_discount: null, price_after_discount: 700 + id, image: `/media/${id}.png`,
  is_available: true, is_variation_available: false, is_offer: false, product_type: 1344, ...over,
})
const men = Array.from({ length: 30 }, (_, i) => row(100 + i, { is_offer: i < 8, price_before_discount: i < 8 ? 1500 : null }))
const women = Array.from({ length: 14 }, (_, i) => row(200 + i, { product_type: 1382 }))
const body = JSON.stringify({ data: [{ name: "Men", products: men }, { name: "Women", products: women }] })
const all = [...men, ...women]
const seoPages = createSeoPages({
  bundle: await import(pathToFileURL(path.join(root, "build/seo/entry.js")).href),
  clientAssets: JSON.parse(fs.readFileSync(path.join(root, "build/client-assets.json"), "utf8")),
  indexFile: path.join(distDir, "index.html"),
  catalog: { get: async () => ({ json: body, age: 0 }) },
  getDetail: async (id) => ({ ...all.find((item) => item.id === id), variations: [] }),
  loadSupplemental: async () => ({ metadata: [], gallery: [] }),
  expectedProducts: all.length,
  log: console.error,
})
const app = createApp({
  distDir, transport: null, mail: { from: "a@example.com", to: "a@example.com" },
  catalog: { get: async () => ({ json: body, age: 0 }) }, cspMode: "off", seoPages, log: () => {},
})
const server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)) })
const base = `http://127.0.0.1:${server.address().port}`
const browser = await launch()

let failed = 0
const check = (ok, text) => {
  if (!ok) failed++
  console.log(ok ? "PASS" : "FAIL", text)
}

/** Opens a page whose full catalogue takes `full` ms ("fail" refuses it) and first products `first` ms. */
async function open(url, { full = 2500, first = 300, detail = 300, width = 390, hold = false } = {}) {
  /** With `hold`, the app's code arrives only once the check has done its part. */
  let letIn
  const code = hold ? new Promise((resolve) => { letIn = resolve }) : undefined
  const context = await browser.newContext({ viewport: { width, height: 844 } })
  const page = await context.newPage()
  page.setDefaultTimeout(9000)
  const errors = []
  page.on("pageerror", (error) => errors.push(error.message))
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const json = (value) => ({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: value })
  await page.route("**/*", async (route) => {
    const target = new URL(route.request().url())
    try {
      if (target.pathname === "/api/catalog/all-products") {
        if (full === "fail") return await route.fulfill({ status: 503, body: "" })
        await wait(full)
        return await route.continue()
      }
      if (/\/assets\/index-[^/]*\.js$/.test(target.pathname)) await code
      if (target.origin === base) return await route.continue()
      if (/welpstar/.test(target.host)) {
        if (/\/all-products$/.test(target.pathname)) return await route.abort()
        const id = Number(target.pathname.match(/products\/(\d+)/)?.[1])
        await wait(id ? detail : first)
        return await route.fulfill(json(id
          ? JSON.stringify({ data: { ...all.find((item) => item.id === id), variations: [] } })
          : JSON.stringify({ count: all.length, results: women })))
      }
      await route.abort()
    } catch { /* The page is already closed. */ }
  })
  await page.addInitScript(() => {
    // Every frame: is there content, a skeleton, structured data twice or not at all?
    const seen = (window.__seen = { empty: 0, skeleton: 0, frames: 0, doubleData: 0, noData: 0, shift: 0 })
    new PerformanceObserver((list) => list.getEntries().forEach((entry) => { if (!entry.hadRecentInput) seen.shift += entry.value })).observe({ type: "layout-shift", buffered: true })
    const look = () => {
      if (document.querySelector("#root main, #root h1")) window.__started = true
      if (window.__started) {
        seen.frames++
        if (!document.querySelector("main h1")) seen.empty++
        if (document.querySelector("main [class*=skeleton], .page-pending")) seen.skeleton++
        const types = [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)["@type"] ?? "graph")
        if (new Set(types).size !== types.length) seen.doubleData++
        if (!types.length) seen.noData++
      }
      requestAnimationFrame(look)
    }
    requestAnimationFrame(look)
  })
  await page.goto(base + url, { waitUntil: "commit" })
  await page.waitForSelector("main h1")
  // Styled: until then the page is many times taller.
  await page.waitForFunction(() => document.readyState !== "loading" && [...document.querySelectorAll("link[rel=stylesheet]")].every((link) => link.sheet))
  return { page, errors, letIn, close: () => context.close(), seen: () => page.evaluate(() => window.__seen) }
}
const appStarted = (page) => page.waitForFunction(() => document.querySelector("#root > *") && !document.getElementById("root").hasAttribute("data-server-page"))
/** The app's own products are in <main> (React marks its elements). */
const mainReplaced = (page) => page.waitForFunction(() => { const h1 = document.querySelector("main h1"); return h1 && Object.keys(h1).some((key) => key.startsWith("__react")) })
const bag = (page) => page.locator('.header-actions a[href$="/cart"]').getAttribute("aria-label")

async function listing(url, width) {
  const { page, errors, close, seen, letIn } = await open(url, { width, hold: true })
  // As far down as the products go: further than the page without them is tall.
  // Compared by what is on screen (where the footer starts), not by scrollY:
  // the browser adjusts that itself when something above changes height.
  const onScreen = () => page.evaluate(() => Math.round(document.querySelector(".site-footer").getBoundingClientRect().top))
  await page.evaluate(() => window.scrollTo({ top: document.querySelector(".site-footer").offsetTop - window.innerHeight, behavior: "instant" }))
  const scrolled = await onScreen()
  check(await page.evaluate(() => document.getElementById("root").hasAttribute("data-server-page")), `${url} ${width}: scrolled down before the app runs`)
  letIn()
  await appStarted(page)
  const kept = await onScreen()
  check(kept === scrolled, `${url} ${width}: scroll position kept when the app starts (${kept})`)
  const early = await page.evaluate(() => ({ cards: document.querySelectorAll('main a[href*="/products/product-"]').length, react: Object.keys(document.querySelector("main h1")).some((key) => key.startsWith("__react")) }))
  check(early.cards > 0 && !early.react, `${url} ${width}: the app runs before the catalogue, with the server's products still shown (${early.cards} links)`)
  if (width === 390) {
    // Not page.click(), which scrolls up to reach the button.
    await page.evaluate(() => document.querySelector(".menu-toggle").click())
    await page.waitForTimeout(100)
    check((await page.locator(".menu-toggle").getAttribute("aria-expanded")) === "true", `${url} ${width}: the menu opens before the catalogue`)
    await page.keyboard.press("Escape")
    check((await onScreen()) === scrolled, `${url} ${width}: and leaves the scroll position`)
  }
  await mainReplaced(page)
  await page.waitForTimeout(400)
  const now = await seen()
  check(now.empty === 0 && now.skeleton === 0, `${url} ${width}: never empty or a placeholder (${now.empty}/${now.skeleton} of ${now.frames} frames)`)
  check(now.doubleData === 0 && now.noData <= 1, `${url} ${width}: structured data once, all the time (double ${now.doubleData}, none ${now.noData})`)
  const last = await onScreen()
  check(last === scrolled, `${url} ${width}: and when its products replace the server's (${last})`)
  check(now.shift < 0.1, `${url} ${width}: layout shift ${now.shift.toFixed(3)}`)
  check(errors.length === 0, `${url} ${width}: no errors ${errors.join("; ")}`)
  await close()
}

async function earlyPresses() {
  const { page, close } = await open("/men-perfumes")
  await appStarted(page)
  await page.locator('main button[aria-label^="Add to bag"]').first().click()
  await page.locator(".menu-toggle").click()
  await page.keyboard.press("Escape")
  await mainReplaced(page)
  await page.waitForTimeout(500)
  check(/1/.test(await bag(page)), `Add to bag pressed before the catalogue is added once (${await bag(page)})`)
  await close()
}

async function leaveEarly() {
  const { page, close, errors } = await open("/men-perfumes", { full: 4000 })
  await appStarted(page)
  await page.locator('main button[aria-label^="Add to bag"]').first().click()
  await page.locator('.site-footer a[href="/faq"]').first().click()
  await page.waitForURL(/\/faq$/)
  await page.waitForFunction(() => /FAQ|question/i.test(document.querySelector("main h1")?.textContent ?? ""))
  const left = await page.evaluate(() => ({ links: document.querySelectorAll("main article").length, server: document.querySelectorAll("script[data-server]").length }))
  check(left.links === 0 && left.server === 0, "leaving before the catalogue shows only the new page")
  await page.waitForTimeout(4000)
  check(/0/.test(await bag(page)) && errors.length === 0, `and repeats nothing there (${await bag(page)}) ${errors.join("; ")}`)
  await close()
}

async function textPage() {
  const { page, close } = await open("/contact", { full: 5000 })
  const from = Date.now()
  await appStarted(page)
  check(Date.now() - from < 2500, `/contact reacts with the first products, not the whole catalogue (${Date.now() - from} ms)`)
  await close()
}

async function slowProduct() {
  const { page, close, seen } = await open("/products/product-105", { full: 8000, detail: 3000 })
  await appStarted(page)
  await page.waitForTimeout(600)
  const now = await seen()
  check(now.empty === 0 && now.skeleton === 0, `a slow product page never turns into a placeholder (${now.empty}/${now.skeleton} of ${now.frames})`)
  await close()
}

async function failedCatalogue() {
  const { page, close, seen } = await open("/returns", { full: "fail", first: 1500 })
  await appStarted(page)
  const now = await seen()
  check(now.empty === 0, `/returns stays readable when the full catalogue fails (${now.empty} of ${now.frames} frames empty)`)
  await close()
}

const jobs = [() => listing("/", 390), () => listing("/men-perfumes", 390), () => listing("/ar/products", 1440), earlyPresses, leaveEarly, textPage, slowProduct, failedCatalogue]
try {
  await Promise.all([0, 1, 2].map(async () => {
    while (jobs.length) {
      const job = jobs.shift()
      await job().catch((error) => check(false, `${job.name || "listing"}: ${error.message.split("\n")[0]}`))
    }
  }))
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}
console.log(failed ? `${failed} failed` : "All passed")
process.exit(failed ? 1 : 0)
