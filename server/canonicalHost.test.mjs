/*
 * One public address (https://perfumira.net): the www redirect
 * (server/canonicalHost.mjs), the Cloudflare preview's redirect
 * (deploy/cloudflare/previewRedirect.mjs) and Google's verification file.
 * Run with `npm run test:server`. No network.
 */
import assert from "node:assert/strict"
import fs from "node:fs"
import http from "node:http"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { after, before, describe, test } from "node:test"
import { fileURLToPath } from "node:url"
import preview from "../deploy/cloudflare/previewRedirect.mjs"
import { createApp } from "./app.mjs"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const GOOGLE_FILE = "googlecc6a1b5cc9f102a6.html"
const GOOGLE_LINE = `google-site-verification: ${GOOGLE_FILE}`
const WWW = "www.perfumira.net"
const LIVE = "perfumira.net"
const PREVIEW = "perfumeria.rana777661.workers.dev"

const distDir = fs.mkdtempSync(path.join(os.tmpdir(), "perfumira-host-"))
let server

before(async () => {
  fs.mkdirSync(path.join(distDir, "assets"))
  fs.writeFileSync(path.join(distDir, "index.html"), "<!doctype html><div id=root>")
  fs.writeFileSync(path.join(distDir, "assets", "index-abc.js"), "console.log(1)")
  fs.copyFileSync(path.join(root, "public", GOOGLE_FILE), path.join(distDir, GOOGLE_FILE))
  const app = createApp({
    distDir,
    transport: null,
    mail: { from: "a@example.com", to: "b@example.com" },
    // Stands in for the page renderer: an unknown page is a real 404.
    seoPages: async (req, res) => {
      if (req.path !== "/no-such-page") return false
      res.status(404).type("html").send("Page Not Found")
      return true
    },
    log: () => {},
  })
  server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s))
  })
})

after(() => {
  server.close()
  fs.rmSync(distDir, { recursive: true, force: true })
})

/** A request with any Host header (fetch does not allow setting it). */
const ask = (target, { host = WWW, method = "GET", headers = {}, body } = {}) =>
  new Promise((resolve, reject) => {
    const req = http.request(
      { host: "127.0.0.1", port: server.address().port, path: target, method, headers: { ...headers, Host: host } },
      (res) => {
        let text = ""
        res.setEncoding("utf8")
        res.on("data", (chunk) => (text += chunk))
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, location: res.headers.location, text }))
      },
    )
    req.on("error", reject)
    req.end(body)
  })

/** The status line and Location for a request line sent exactly as written. */
const askRaw = (target) =>
  new Promise((resolve, reject) => {
    const socket = net.connect(server.address().port, "127.0.0.1", () =>
      socket.write(`GET ${target} HTTP/1.1\r\nHost: ${WWW}\r\nConnection: close\r\n\r\n`),
    )
    let text = ""
    socket.on("data", (chunk) => (text += chunk))
    socket.on("end", () => resolve({ status: Number(text.split(" ")[1]), location: /^location: (.*)$/im.exec(text)?.[1].trim() }))
    socket.on("error", reject)
  })

describe("www.perfumira.net", () => {
  test("pages move permanently, with their path and query", async () => {
    for (const target of [
      "/",
      "/products/product-13946?utm_source=a&x=%D8%B9%20b",
      "/ar/products?type=gift-sets",
      "/ar/%D8%B9%D8%B7%D8%B1",
      "/no-such-page",
    ]) {
      for (const method of ["GET", "HEAD"]) {
        const response = await ask(target, { method })
        assert.equal(response.status, 301, `${method} ${target}`)
        assert.equal(response.location, `https://perfumira.net${target}`)
        assert.equal(response.headers["cache-control"], "no-store")
      }
    }
  })

  test("capitals and a port are still the same host", async () => {
    for (const host of ["WWW.Perfumira.NET", "www.perfumira.net:443"])
      assert.equal((await ask("/about", { host })).location, "https://perfumira.net/about")
  })

  test("the API is never redirected", async () => {
    const health = await ask("/api/health")
    assert.equal(health.status, 200)
    assert.deepEqual(JSON.parse(health.text), { ok: true })
    for (const target of ["/api", "/API/health", "/api/webhooks/payment?id=1", "/api/no-such"])
      assert.equal((await ask(target)).location, undefined, target)
    const order = await ask("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
    assert.equal(order.location, undefined)
  })

  test("only GET and HEAD are redirected", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
      assert.equal((await ask("/checkout", { method })).location, undefined, method)
  })

  test("real files are answered, missing files stay 404", async () => {
    assert.equal((await ask("/assets/index-abc.js")).status, 200)
    assert.equal((await ask("/assets/index-old.js")).status, 404)
    assert.equal((await ask("/images/no-such.webp")).status, 404)
  })

  test("the redirect cannot leave perfumira.net", async () => {
    for (const target of ["//evil.example/a", "/\\evil.example", "/@evil.example", "@evil.example/", ".evil.example/", "http://evil.example/a"]) {
      const { location } = await askRaw(target)
      if (location) assert.equal(new URL(location).origin, "https://perfumira.net", `${target} -> ${location}`)
    }
  })
})

describe("every other host", () => {
  test("is answered here", async () => {
    for (const host of [
      LIVE,
      "localhost",
      "localhost:3000",
      "127.0.0.1:3000",
      "[::1]:3000",
      PREVIEW,
      "shop.perfumira.net",
      "www.perfumira.net.evil.example",
      "evilwww.perfumira.net",
      "wwwxperfumira.net",
    ]) {
      const response = await ask("/products?x=1", { host })
      assert.equal(response.status, 200, host)
      assert.equal(response.location, undefined, host)
    }
  })

  test("perfumira.net never redirects to itself, whatever a visitor claims", async () => {
    const response = await ask("/", { host: LIVE, headers: { "X-Forwarded-Host": WWW } })
    assert.equal(response.status, 200)
  })

  test("a proxy that calls the app by a local name is understood", async () => {
    const behind = (forwarded) => ask("/about?a=1", { host: "127.0.0.1:3000", headers: { "X-Forwarded-Host": forwarded } })
    assert.equal((await behind(WWW)).location, "https://perfumira.net/about?a=1")
    assert.equal((await behind(LIVE)).location, undefined)
    assert.equal((await behind(`${WWW}, ${LIVE}`)).location, undefined)
  })
})

describe("Google Search Console file", () => {
  test("is exactly Google's line, as HTML", async () => {
    assert.equal(fs.readFileSync(path.join(root, "public", GOOGLE_FILE), "utf8"), GOOGLE_LINE)
    const response = await ask(`/${GOOGLE_FILE}`, { host: LIVE })
    assert.equal(response.status, 200)
    assert.match(response.headers["content-type"], /^text\/html/)
    assert.equal(response.text, GOOGLE_LINE)
  })

  test("is not in the sitemap", () => {
    assert.doesNotMatch(fs.readFileSync(path.join(root, "public/sitemap.xml"), "utf8"), /googlecc6a1b5cc9f102a6/)
  })
})

describe("Cloudflare preview", () => {
  const ASSETS = { fetch: async () => new Response("the built site") }
  const visit = (url, init) => preview.fetch(new Request(url, init), { ASSETS })

  test("every address goes to the same one on the live site, 302 and noindex", async () => {
    for (const target of ["/", "/products/product-13946?a=1&b=%D8%B9", "/ar/products", "/robots.txt", "/assets/index-abc.js", "/no-such-page", "//evil.example/a", "/@evil.example"]) {
      for (const origin of [`https://${PREVIEW}`, `http://${PREVIEW}`, `https://1a2b3c4d-${PREVIEW}`]) {
        const response = await visit(origin + target)
        assert.equal(response.status, 302, target)
        assert.equal(response.headers.get("location"), `https://perfumira.net${target}`)
        assert.equal(response.headers.get("x-robots-tag"), "noindex, nofollow")
      }
    }
  })

  test("the Worker on any other host serves the site instead of looping", async () => {
    for (const host of [LIVE, WWW, "localhost:8787", "workers.dev.evil.example"])
      assert.equal(await (await visit(`https://${host}/`)).text(), "the built site", host)
  })

  test("preview, www and live site end on the live site", async () => {
    const chain = async (start) => {
      const hops = []
      let url = new URL(start)
      for (;;) {
        const answer =
          url.hostname === PREVIEW
            ? await visit(url).then((r) => ({ status: r.status, location: r.headers.get("location") }))
            : await ask(url.pathname + url.search, { host: url.hostname })
        hops.push(answer.status)
        if (!answer.location) return { hops, end: url.href }
        assert.ok(hops.length < 4, `loop: ${start}`)
        url = new URL(answer.location)
      }
    }
    assert.deepEqual(await chain(`https://${PREVIEW}/faq?a=1`), { hops: [302, 200], end: "https://perfumira.net/faq?a=1" })
    assert.deepEqual(await chain(`https://${WWW}/faq?a=1`), { hops: [301, 200], end: "https://perfumira.net/faq?a=1" })
    assert.deepEqual(await chain(`https://${WWW}/no-such-page`), { hops: [301, 404], end: "https://perfumira.net/no-such-page" })
    assert.deepEqual(await chain(`https://${LIVE}/faq`), { hops: [200], end: "https://perfumira.net/faq" })
  })

  test("the Hostinger site cannot pick it up", () => {
    // Only Cloudflare's configuration names the Worker. The server, the build
    // and the browser code do not, and public/ has no redirect rules.
    const sources = (dir) =>
      fs.readdirSync(path.join(root, dir), { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile() && /\.(mjs|ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name))
        .map((entry) => path.join(entry.parentPath, entry.name))
    const files = [...["server", "shared", "src", "scripts/seo"].flatMap(sources), ...["server.mjs", "vite.config.ts", "package.json", "public/.htaccess"].map((f) => path.join(root, f))]
    assert.ok(files.length > 50)
    for (const file of files) assert.doesNotMatch(fs.readFileSync(file, "utf8"), /previewRedirect/, file)
    assert.equal(fs.existsSync(path.join(root, "public/_redirects")), false)
    assert.match(fs.readFileSync(path.join(root, "wrangler.jsonc"), "utf8"), /"main": "deploy\/cloudflare\/previewRedirect\.mjs"/)
  })
})
