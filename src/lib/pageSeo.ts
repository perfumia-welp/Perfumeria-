import { findGuide } from "@/data/guides"
import { LOCALE_SEGMENT, localizePath, type Locale } from "@/i18n/locales"
import type { Messages } from "@/i18n/messages"
import type { DocumentMeta } from "@/lib/documentMeta"
import { formatPrice } from "@/lib/formatPrice"
import { formatSize } from "@/lib/formatSize"
import {
  hasArabicProductContent,
  listingSeo,
  metaExcerpt,
  sitePath,
} from "@/lib/seo"
import {
  COLLECTIONS,
  collectionPath,
  type CollectionGender,
} from "@/router/paths"
import {
  canBeProduct,
  catalogGenders,
  findProductForPage,
  getOptionPriceRange,
  getTitleReference,
} from "@/services/catalog"

/*
 * What search engines are told about a page: title, description, canonical
 * address, translations and whether to index it. One set of rules for the
 * browser (SiteLayout) and the server's HTML (src/ssr), so the two can never
 * disagree.
 */

type PageKey = keyof Messages["meta"]["pages"]

/** Optional per-route metadata, set as `handle` in the route config. */
export interface RouteHandle {
  /** Title and description from the `meta.pages` messages of this key. */
  page?: PageKey
  /** Product pages: title and description come from the product itself. */
  product?: boolean
  /** Fragrance guide (/guides/:slug): metadata from its content in data/guides. */
  guide?: boolean
  /** Collection landing page (/men-perfumes): the catalogue for one gender. */
  collection?: CollectionGender
  /** Personal or transactional page (bag, account, sign-in): `noindex`. */
  noindex?: boolean
  /**
   * The page's copy exists in English only (e.g. owner-approved FAQ). Its
   * other-language URL declares the English page as canonical and no
   * hreflang alternates, so it is not presented as a translation.
   */
  englishOnly?: boolean
  /**
   * The Arabic page is not yet an approved translation of the English one
   * (About): the Arabic URL is `noindex` and neither declares hreflang.
   */
  arabicDraft?: boolean
  /**
   * The page's own file in src/pages (without extension), for pages loaded on
   * demand: the server links its CSS and JS in the HTML it sends.
   */
  chunk?: string
}

export interface PageSeo {
  title: string
  description: string
  /** Localized app path (with any kept query), or null for pages without one. */
  canonical: string | null
  /** Whether an equivalent page exists in the other language (hreflang). */
  translated: boolean
  indexable: boolean
  image?: string
  /** False when there is no such page: the browser shows, and the server answers, 404. */
  found: boolean
}

interface MatchLike {
  params: Record<string, string | undefined>
  handle?: unknown
}

/** The matched route's metadata and params, from the browser's or the server's matches. */
export function matchedPage(matches: MatchLike[]) {
  const params = matches[matches.length - 1]?.params ?? {}
  // Only "ar" may precede a page; /fr/products or /en/about are not pages.
  const unknownLanguage =
    params.lang !== undefined && params.lang !== LOCALE_SEGMENT
  // Nested routes (account sections) inherit the handle of their parent.
  const handle: RouteHandle | undefined = unknownLanguage
    ? { page: "notFound" }
    : ([...matches].reverse().find((match) => match.handle)?.handle as
        | RouteHandle
        | undefined)
  return { params, unknownLanguage, handle }
}

/** "/faq/" and "/faq" are one page: the canonical never ends in a slash. */
export const pagePath = (pathname: string) =>
  pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname

/** Collections the catalogue really has a category for. */
const collections = COLLECTIONS.filter((gender) =>
  catalogGenders.includes(gender),
)

export function pageSeo({
  handle,
  slug = "",
  pathname,
  search,
  locale,
  t,
  catalog,
}: {
  handle: RouteHandle | undefined
  slug?: string
  pathname: string
  search: string
  locale: Locale
  t: Messages
  catalog: CatalogProgress
}): PageSeo {
  const page = pagePath(pathname)
  const brandTitle = (title: string) => `${title} | ${t.meta.siteTitle}`
  const notFound: PageSeo = {
    title: brandTitle(t.meta.pages.notFound.title),
    description: t.meta.pages.notFound.description,
    canonical: null,
    translated: false,
    indexable: false,
    found: false,
  }

  if (handle?.product) {
    const product = catalog.available
      ? findProductForPage(slug, locale)
      : undefined
    if (product) {
      const meta = t.meta.product
      const size =
        product.size && formatSize(product.size, t.common.millilitres)
      const range = getOptionPriceRange(product)
      const amount = (value: number) =>
        formatPrice(value, product.currency, locale)
      const price =
        range && range.min !== range.max
          ? meta.priceFrom(amount(range.min))
          : meta.price(amount(range?.min ?? product.price))
      // Only text written in the page language goes into its description.
      const ownDescription =
        !product.contentLocale || product.contentLocale.description === locale
          ? (product.story?.description ?? "")
          : ""
      const kind = meta.kinds[product.gender ?? "other"]
      const arabicReady = hasArabicProductContent(product)
      return {
        title: meta.title(product.name, size, getTitleReference(product)),
        description: metaExcerpt(
          `${meta.summary(product.name, size, kind, price, product.inStock)} ${ownDescription}`,
        ),
        canonical: page,
        translated: arabicReady,
        indexable: locale === "en" || arabicReady,
        image: product.packshot.src,
        found: true,
      }
    }
    if (canBeProduct(slug) && !catalog.complete && !catalog.failed)
      // Still loading: nothing that would tell a crawler to drop the page.
      return {
        title: t.meta.pages.home.documentTitle,
        description: t.meta.siteDescription,
        canonical: page,
        translated: false,
        indexable: true,
        found: true,
      }
    return notFound
  }

  if (handle?.guide) {
    const guide = findGuide(slug)
    // English-only guides follow the FAQ: the English URL is canonical for
    // every language and no hreflang alternates are declared.
    return guide
      ? {
          title: guide.seo.documentTitle,
          description: guide.seo.description,
          canonical: guide.englishOnly ? localizePath(page, "en") : page,
          translated: !guide.englishOnly,
          indexable: true,
          found: true,
        }
      : notFound
  }

  if (!handle?.page || handle.page === "notFound") return notFound

  const pageMeta = t.meta.pages[handle.page]
  const seo: PageSeo = {
    title:
      "documentTitle" in pageMeta
        ? pageMeta.documentTitle
        : brandTitle(pageMeta.title),
    description: pageMeta.description,
    canonical: page,
    translated: true,
    indexable: !handle.noindex,
    found: true,
  }
  if (handle.page === "products" || handle.collection) {
    const listing = listingSeo(search, collections)
    seo.indexable = listing.indexable
    seo.canonical =
      handle.page === "products" && listing.collection
        ? localizePath(
            collectionPath(listing.collection as CollectionGender),
            locale,
          ) + listing.canonicalSearch
        : page + listing.canonicalSearch
  }
  if (handle.noindex) seo.translated = false
  if (handle.englishOnly) {
    seo.canonical = localizePath(page, "en")
    seo.translated = false
  }
  if (handle.arabicDraft) {
    seo.translated = false
    if (locale !== "en") seo.indexable = false
  }
  return seo
}

/** How far the catalogue has loaded (useCatalogState). */
export interface CatalogProgress {
  available: boolean
  complete: boolean
  failed: boolean
}

/** The same decision as document metadata (lib/documentMeta.ts). */
export function seoDocumentMeta(seo: PageSeo, locale: Locale): DocumentMeta {
  const { canonical } = seo
  return {
    title: seo.title,
    description: seo.description,
    locale,
    indexable: seo.indexable,
    image: seo.image,
    canonicalPath: canonical === null ? null : sitePath(canonical),
    alternates:
      canonical !== null && seo.translated
        ? {
            en: sitePath(localizePath(canonical, "en")),
            ar: sitePath(localizePath(canonical, "ar")),
          }
        : null,
  }
}
