import type { ReactNode } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import {
  createStaticHandler,
  createStaticRouter,
  matchRoutes,
  StaticRouterProvider,
  type RouteObject,
} from "react-router"
import { AuthContext, type AuthContextValue } from "@/auth/authContext"
import { BagContext, type BagContextValue } from "@/cart/bagContext"
import { SEO } from "@/config/site"
import { renderHead, serializeJsonLd } from "@/foundation/seo/head"
import { primeSiteContact } from "@/hooks/useSiteContact"
import { I18nContext, createI18nValue } from "@/i18n/i18nContext"
import {
  localeDirection,
  localeFromParam,
  ogLocale,
  type Locale,
} from "@/i18n/locales"
import { getMessages, loadMessages } from "@/i18n/messages"
import { bagPromotion } from "@/lib/buy4Promotion"
import { cardSale, highestSalePercentage } from "@/lib/productSale"
import {
  absoluteUrl,
  alternateLinks,
  robotsContent,
  siteOrigin,
  socialImage,
} from "@/lib/documentMeta"
import {
  matchedPage,
  pageSeo,
  seoDocumentMeta,
  type PageSeo,
} from "@/lib/pageSeo"
import { collectStructuredData } from "@/lib/structuredData"
import { basename, routes } from "@/router/routes"
import {
  getCatalog,
  getCatalogState,
  getProductDetail,
  isCatalogAvailable,
  needsOptionChoice,
  PAGE_SIZE,
  primeCatalog,
  productIdFromSlug,
  productSource,
} from "@/services/catalog"
import type { WelpProduct } from "@/services/products/adapter"
import type { CatalogSnapshot } from "@/services/products/repository"
import { saleStore, type HighestSale } from "@/services/saleHighlight"
import { loadSupplemental as readSupplemental } from "@/services/products/supplemental"
import { parseWelpCatalog } from "@/services/products/welp"
import type { SiteContact } from "@/services/siteContact"
import { LIVE_CATALOG } from "@/config/catalog"
import { WishlistContext, type WishlistContextValue } from "@/wishlist/wishlistContext"

/*
 * The page renderer the Node server uses (server/seoPages.mjs), built by
 * `npm run build` into build/seo/. It renders the site's own routes and
 * components, as a first-time visitor sees them, so the HTML a crawler reads
 * is what React shows for the same address. There is no second list of pages
 * and no second copy of their text.
 *
 * The browser app does not hydrate this HTML: once it is ready it replaces it
 * with the same page (lib/serverPage.tsx).
 *
 * No request data other than the address is used, and nothing here is
 * personal: signed out, empty bag, empty wishlist.
 */

export { parseWelpCatalog }
export const catalogSource = productSource
export const loadSupplemental = () => readSupplemental(LIVE_CATALOG.businessId)

export type PageKind =
  /** No such page. */
  | "notFound"
  /** For one visitor (bag, account, sign-in): `noindex`, rendered by the browser only. */
  | "private"
  /** Needs the catalogue. */
  | "catalog"
  /** Needs the catalogue and one product. */
  | "product"
  /** Text pages. */
  | "static"

/**
 * View More batches a listing's HTML holds at most (?page=N shows N batches).
 * The app shows the rest. Without a limit one address could make the server
 * render the whole catalogue, and nobody else is answered meanwhile.
 */
const MAX_BATCHES = 60 / PAGE_SIZE

const LISTS_PRODUCTS = ["home", "products", "menPerfumes", "womenPerfumes"]

/** Never the address's own host: "//other.example/x" stays a path of this site. */
const siteUrl = (href: string) => new URL(siteOrigin + href)

/** The address to render: a listing opened far down is cut at MAX_BATCHES. */
function renderedUrl(href: string) {
  const url = siteUrl(href)
  if (Number(url.searchParams.get("page")) > MAX_BATCHES)
    url.searchParams.set("page", String(MAX_BATCHES))
  return url
}

function match(href: string) {
  const { pathname, search } = siteUrl(href)
  const matches = (matchRoutes(routes, { pathname }, basename) ?? []).map(
    ({ params, route }) => ({ params, handle: route.handle as unknown }),
  )
  return { pathname, search, ...matchedPage(matches) }
}

/** What an address is, from the site's own routes, before any data is read. */
export function describePage(href: string) {
  const { handle, params } = match(href)
  const kind: PageKind = handle?.product
    ? "product"
    : !handle || handle.page === "notFound"
      ? "notFound"
      : handle.noindex
        ? "private"
        : handle.page && LISTS_PRODUCTS.includes(handle.page)
          ? "catalog"
          : "static"
  return {
    kind,
    chunk: handle?.chunk,
    /** The company id in a live product address; undefined when it cannot be a product. */
    productId: handle?.product ? productIdFromSlug(params.slug ?? "") : undefined,
  }
}

/** Every page address in the router, as patterns without the language ("/products/:slug"). */
export function routePatterns() {
  const walk = (list: RouteObject[], base: string): string[] =>
    list.flatMap((route) => {
      const path = [base, route.path?.replace(/^:lang\?$/, "")].filter(Boolean).join("/")
      if (route.children) return walk(route.children, path)
      return route.path === "*" ? [] : [`/${path}`.replace(/\/$/, "")]
    })
  return walk(routes, "")
}

export interface PageData {
  snapshot?: CatalogSnapshot
  /** Company details already read. The same array is reused until one changes. */
  details?: WelpProduct[]
  contact?: SiteContact
  /** The Home offer's figure, when the server knows it. */
  sale?: HighestSale
}

export interface RenderedPage {
  found: boolean
  locale: Locale
  dir: "ltr" | "rtl"
  /** Tags for <head>, every value escaped. */
  head: string
  /** Content of #root; "" for private pages. */
  body: string
  /** The body's inline styles as rules (the CSP refuses style attributes); "" when none. */
  css: string
  /**
   * Company ids of the products shown, for the details the app starts with.
   */
  productIds: number[]
}

const handler = createStaticHandler(routes, { basename })

/** What the shared catalogue holds now, so an unchanged one is not read again. */
let primed: PageData = {}

function prime(data: PageData) {
  if (data.snapshot && (data.snapshot !== primed.snapshot || data.details !== primed.details)) {
    primeCatalog(data.snapshot, data.details ?? [])
    primed = data
  }
}

/** Products whose card discount only their detail can tell: box / no box, listed as discounted. */
export function saleCandidates(data: PageData) {
  prime(data)
  return getCatalog().flatMap((product) =>
    product.productId !== undefined && needsOptionChoice(product) &&
    !product.variations?.length && product.compareAtPrice !== undefined
      ? [product.productId]
      : [],
  )
}

/**
 * The highest discount a product card shows, by the cards' own rule
 * (lib/productSale), and the products that show it.
 */
export function highestSale(data: PageData) {
  prime(data)
  const sales = getCatalog().map((product) => ({
    id: product.productId,
    sale: cardSale(product, product.productId !== undefined ? getProductDetail(product.productId, "en") : undefined),
  }))
  const percentage = highestSalePercentage(sales.map((item) => item.sale))
  const ids = sales.flatMap((item) => (item.id !== undefined && item.sale?.percentage === percentage && percentage !== undefined ? [item.id] : []))
  return { percentage, ids }
}

export async function renderPage(href: string, data: PageData = {}): Promise<RenderedPage> {
  const { pathname, search, handle, params, unknownLanguage } = match(href)
  const locale = unknownLanguage ? "en" : localeFromParam(params.lang)
  await loadMessages(locale)
  const context = handle?.noindex
    ? null
    : await handler.query(new Request(renderedUrl(href)))
  if (context instanceof Response) throw new Error("Unexpected redirect")

  // From here to the end nothing waits, so two requests never mix their data.
  prime(data)
  saleStore.set(data.sale ?? { status: "unknown" })
  if (data.contact) primeSiteContact(data.contact)

  const seo = pageSeo({
    handle,
    slug: params.slug,
    pathname,
    search,
    locale,
    t: getMessages(locale),
    catalog: { ...getCatalogState(), available: isCatalogAvailable() },
  })
  const page = { found: seo.found, locale, dir: localeDirection(locale) }
  if (!context) return { ...page, head: headTags(seo, locale, []), body: "", css: "", productIds: [] }

  const router = createStaticRouter(handler.dataRoutes, context)
  const { result: html, data: structured } = collectStructuredData(() =>
    renderToStaticMarkup(
      <Visitor locale={locale}>
        <StaticRouterProvider router={router} context={context} hydrate={false} />
      </Visitor>,
    ),
  )
  // React puts image preloads first; only the page's main image earns one.
  const preloads: string[] = []
  const markup = html.replace(/<link rel="preload"[^>]*>/g, (link) => {
    if (/fetchpriority="high"/i.test(link)) preloads.push(link)
    return ""
  })
    // Without the app a form would send itself to the page's own address, with
    // the visitor's email or message in the URL. React's own forms are not inert.
    .replace(/<form(?=[\s>])/g, "<form inert")
  const { body, css } = extractInlineStyles(markup)
  return { ...page, head: [...preloads, headTags(seo, locale, structured)].join("\n    "), body, css, productIds: shownProducts(body) }
}

/** <title>, description, robots, canonical, hreflang, Open Graph and JSON-LD: the values setDocumentMeta writes. */
function headTags(seo: PageSeo, locale: Locale, structured: object[]) {
  const meta = seoDocumentMeta(seo, locale)
  const head = renderHead({
    title: meta.title,
    description: meta.description,
    canonical: meta.canonicalPath === null ? null : absoluteUrl(meta.canonicalPath),
    alternates: meta.alternates ? alternateLinks(meta.alternates) : [],
    robots: robotsContent(meta.indexable),
    og: {
      siteName: SEO.brand,
      type: "website",
      locale: ogLocale[locale],
      alternateLocales: [ogLocale[locale === "ar" ? "en" : "ar"]],
      image: { url: socialImage(meta.image), width: 0, height: 0, alt: "" },
    },
    jsonLd: [],
  })
    // Company photos have no known size: state none rather than a wrong one.
    .replace(/\n\s*<meta property="og:image:(?:width|height|alt)" content="[^"]*" \/>/g, "")
  // Marked, so the browser can remove this copy before the page adds its own.
  const jsonLd = structured.map(
    (item) => `<script type="application/ld+json" data-server>${serializeJsonLd(item)}</script>`,
  )
  return [head, ...jsonLd].join("\n    ")
}

const shownProducts = (body: string) => [
  ...new Set([...body.matchAll(/\/products\/product-(\d+)"/g)].map((link) => Number(link[1]))),
]

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#x27;": "'",
}

/**
 * The site's CSP allows no style attributes in HTML (React sets them through
 * the DOM, which is allowed). Each distinct one becomes a rule in one <style>,
 * which the server allows by its hash. React escapes `"` everywhere, so
 * ` style="` can only be an attribute.
 */
function extractInlineStyles(html: string) {
  const ids = new Map<string, number>()
  const body = html.replace(/ style="([^"]*)"/g, (_, value: string) => {
    const id = ids.get(value) ?? ids.size
    ids.set(value, id)
    return ` data-s="${id}"`
  })
  const css = [...ids]
    .map(([value, id]) => [value.replace(/&(?:amp|lt|gt|quot|#x27);/g, (entity) => ENTITIES[entity]), id] as const)
    .filter(([value]) => !/[<{}@]/.test(value))
    .map(([value, id]) => `#root [data-s="${id}"]{${value}}`)
    .join("")
  return { body, css }
}

const nothing = () => {}
const signedOut = async () => ({ ok: false, error: "not_configured" }) as const

const VISITOR_AUTH: AuthContextValue = {
  user: null,
  session: null,
  bagOwnerId: null,
  startGuestSession: async () => null,
  prepare: nothing,
  isLoading: false,
  isConfigured: true,
  isRecovery: false,
  linkError: null,
  signIn: signedOut,
  signUp: signedOut,
  resendConfirmation: signedOut,
  signOut: signedOut,
  requestPasswordReset: signedOut,
  updatePassword: signedOut,
}
const EMPTY_BAG: BagContextValue = {
  items: [],
  unavailableItems: [],
  isReady: true,
  itemCount: 0,
  subtotal: 0,
  promotion: bagPromotion([]),
  total: 0,
  addItem: nothing,
  setQuantity: nothing,
  removeItem: nothing,
  lastRemoved: null,
  undoRemove: nothing,
  clearRemoved: nothing,
  gift: { isGift: false, message: "" },
  setGift: nothing,
  promoCode: "",
  setPromoCode: nothing,
  clearBag: nothing,
}
const EMPTY_WISHLIST: WishlistContextValue = {
  products: [],
  count: 0,
  has: () => false,
  add: nothing,
  remove: nothing,
  toggle: () => false,
}

/** A first-time visitor: the same contexts App.tsx provides, with nothing in them. */
function Visitor({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <I18nContext.Provider value={createI18nValue(locale)}>
      <AuthContext.Provider value={VISITOR_AUTH}>
        <BagContext.Provider value={EMPTY_BAG}>
          <WishlistContext.Provider value={EMPTY_WISHLIST}>
            {children}
          </WishlistContext.Provider>
        </BagContext.Provider>
      </AuthContext.Provider>
    </I18nContext.Provider>
  )
}

