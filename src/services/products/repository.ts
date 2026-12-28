import type { Product } from "../../types/catalog.ts"
import {
  normalizeProduct,
  type AdapterConfig,
  type GalleryRow,
  type ProductMetadata,
  type WelpProduct,
} from "./adapter.ts"

export type ProductSource = "mock" | "live"
export function parseProductSource(value?: string): ProductSource {
  if (!value || value === "mock") return "mock"
  if (value === "live") return "live"
  throw new Error("Unsupported catalogue source")
}

type Locale = "en" | "ar"

/** The whole company catalogue plus our supplemental rows, as fetched. */
export interface CatalogSnapshot {
  products: WelpProduct[]
  categoryNames: Record<number, string>
  metadata: ProductMetadata[]
  gallery: GalleryRow[]
}

export interface CatalogState {
  /** Every product is loaded (search, filters, sort and all pages work). */
  complete: boolean
  /** Total products in the company catalogue (known from the first page). */
  total: number
  /** The background load of the full catalogue failed; retry with loadAll(). */
  failed: boolean
}

export interface ProductRepository {
  /** Resolves once something can be shown: the first page, or a cached catalogue. */
  load(): Promise<void>
  /** Loads (or reloads) the full catalogue. */
  loadAll(): Promise<void>
  state(): CatalogState
  /** Some products can be shown: getCatalog() will answer. */
  available(): boolean
  getCatalog(locale: Locale): Product[]
  /** Fetches one product's detail once; later calls reuse it. */
  loadDetail(productId: number): Promise<void>
  getDetail(productId: number, locale: Locale): Product | undefined
  /**
   * Server only (src/ssr): shows exactly this catalogue, and these product
   * details as already loaded, in place of anything held before.
   */
  prime(snapshot: CatalogSnapshot, detailRows: WelpProduct[]): void
  /**
   * Details the server sent with the page. Shown at once; the first
   * loadDetail() of each still asks the company, in the background.
   */
  seed(detailRows: WelpProduct[]): void
  /** Live products left out because their company data was malformed. */
  readonly skipped: number
}

/** Newest first: the company's own /products order (id descending). */
const newestFirst = (a: WelpProduct, b: WelpProduct) => b.id - a.id

interface Supplemental {
  metadata: ProductMetadata[]
  gallery: GalleryRow[]
}
const NO_SUPPLEMENTAL: Supplemental = { metadata: [], gallery: [] }

/**
 * All joins happen here. Live loading is progressive: the first company page
 * and our Supabase rows render the site quickly; the full catalogue follows
 * in the background in the same order, so nothing reshuffles. Failed company
 * loads are errors, never a mock fallback; our optional Supabase rows failing
 * only leaves products with company data.
 */
export function createProductRepository(options: {
  source: ProductSource
  mock: (locale: Locale) => Product[]
  config: AdapterConfig
  firstPage: () => Promise<{ products: WelpProduct[]; total: number }>
  company: () => Promise<{ products: WelpProduct[]; categoryNames: Record<number, string> }>
  supplemental: (businessId: number) => Promise<Supplemental>
  detail: (productId: number) => Promise<WelpProduct>
  /**
   * Same-session reuse of the last full catalogue (short-lived). A cache
   * that is not `fresh` is shown at once and refreshed in the background.
   */
  cache?: {
    read(): { snapshot: CatalogSnapshot; fresh: boolean } | undefined
    write(snapshot: CatalogSnapshot): void
  }
  onChange?: () => void
}): ProductRepository {
  let loaded: Record<Locale, Product[]> | undefined
  let state: CatalogState = { complete: options.source === "mock", total: 0, failed: false }
  let skipped = 0
  /**
   * Our Supabase rows for the load in progress, shared by both company
   * requests. They are optional extras: if they cannot be read, products show
   * company data only (undefined here) instead of the whole catalogue failing.
   */
  let supplemental: Promise<Supplemental | undefined> | undefined
  const readSupplemental = () =>
    options.supplemental(options.config.businessId).catch((error: unknown) => {
      console.warn("Catalogue metadata could not be loaded; showing company data only.", error)
      return undefined
    })
  let join:
    | { config: AdapterConfig; metadata: Map<number, ProductMetadata>; gallery: GalleryRow[] }
    | undefined
  const details = new Map<number, Record<Locale, Product>>()
  const pending = new Map<number, Promise<void>>()
  /** Details from the server's HTML that this visit has not refreshed yet. */
  const seeded = new Set<number>()
  /** What prime() showed last, and its details as already normalized. */
  let primed: CatalogSnapshot | undefined
  let primedDetails = new WeakMap<WelpProduct, Record<Locale, Product>>()
  let full: Promise<void> | undefined

  const setJoin = (
    extra: Supplemental,
    categoryNames: Record<number, string> = join?.config.categoryNames ?? {},
  ) => {
    const metadata = new Map<number, ProductMetadata>()
    for (const row of extra.metadata)
      if (row.business_id === options.config.businessId) metadata.set(row.product_id, row)
    join = { config: { ...options.config, categoryNames }, metadata, gallery: extra.gallery }
  }
  const normalizeBoth = (row: WelpProduct) => {
    if (!join) throw new Error("Catalogue is unavailable")
    const { config, metadata, gallery } = join
    const meta = metadata.get(row?.id)
    return {
      en: normalizeProduct(row, config, "en", meta, gallery),
      ar: normalizeProduct(row, config, "ar", meta, gallery),
    }
  }
  /** Normalizes a company list; malformed products are left out and counted. */
  const build = (rows: WelpProduct[]) => {
    const ids = rows.map((row) => row?.id)
    if (new Set(ids).size !== ids.length) throw new Error("Duplicate product identity")
    const en: Product[] = []
    const ar: Product[] = []
    let bad = 0
    // The merchant's Offers order: /all-products lists its "Offers" group
    // first, and `rows` keep the company's order (first copy of each product).
    const offerOrder = rows.filter((row) => row?.is_offer === true).map((row) => row.id)
    for (const row of [...rows].sort(newestFirst)) {
      try {
        const both = normalizeBoth(row)
        const offerRank = both.en.onOffer ? offerOrder.indexOf(row.id) : -1
        if (offerRank >= 0) {
          both.en.offerRank = offerRank
          both.ar.offerRank = offerRank
        }
        en.push(both.en)
        ar.push(both.ar)
      } catch {
        bad++
      }
    }
    if (!en.length) throw new Error("Catalogue is empty")
    return { catalog: { en, ar }, bad }
  }
  const useSnapshot = (snapshot: CatalogSnapshot) => {
    setJoin(snapshot, snapshot.categoryNames)
    const { catalog, bad } = build(snapshot.products)
    loaded = catalog
    skipped = bad
    state = { complete: true, total: catalog.en.length + bad, failed: false }
    options.onChange?.()
  }

  const hold = (rows: WelpProduct[]) => {
    for (const row of rows) {
      try {
        details.set(row.id, normalizeBoth(row))
      } catch {
        // Malformed detail: the page shows the listing instead.
      }
    }
  }

  const repository: ProductRepository = {
    get skipped() {
      return skipped
    },
    state: () => state,
    available: () => options.source === "mock" || loaded !== undefined,
    async load() {
      if (options.source === "mock") return
      const cached = options.cache?.read()
      if (cached) {
        try {
          useSnapshot(cached.snapshot)
          // Show the cached catalogue at once, then refresh prices/availability.
          if (!cached.fresh) void repository.loadAll().catch(() => {})
          return
        } catch {
          // An unusable cache is ignored.
        }
      }
      loaded = undefined
      // Both company requests start now. Whichever can show products first
      // ends the wait: usually the full catalogue from our server's copy,
      // otherwise the small first page.
      supplemental = readSupplemental()
      const everything = repository.loadAll()
      everything.catch(() => {})
      const firstShown = (async () => {
        const [first, extra] = await Promise.all([options.firstPage(), supplemental])
        if (state.complete) return
        setJoin(extra ?? NO_SUPPLEMENTAL)
        const { catalog, bad } = build(first.products)
        loaded = catalog
        skipped = bad
        state = { complete: false, total: first.total, failed: state.failed }
        options.onChange?.()
      })()
      try {
        // A failed full load never wins the race: the first page decides then.
        await Promise.race([firstShown, everything.then(() => {}, () => firstShown)])
      } catch (error) {
        // A failed or unusable first page is fine if the full catalogue arrives instead.
        await everything.catch(() => {
          throw error
        })
      }
    },
    loadAll() {
      if (options.source === "mock") return Promise.resolve()
      // A retry is pending again, not failed, until it answers.
      if (!full && state.failed) {
        state = { ...state, failed: false }
        options.onChange?.()
      }
      full ??= (async () => {
        try {
          const [company, extra] = await Promise.all([
            options.company(),
            supplemental ?? readSupplemental(),
          ])
          const snapshot = { ...company, ...(extra ?? NO_SUPPLEMENTAL) }
          useSnapshot(snapshot)
          // Without our rows, do not keep it: the next load asks for them again.
          if (extra) options.cache?.write(snapshot)
        } catch (error) {
          if (!state.complete) {
            state = { ...state, failed: true }
            options.onChange?.()
          }
          throw error
        } finally {
          full = undefined
          supplemental = undefined
        }
      })()
      return full
    },
    getCatalog(locale) {
      if (options.source === "mock") return options.mock(locale)
      if (!loaded) throw new Error("Catalogue is unavailable")
      return loaded[locale]
    },
    loadDetail(productId) {
      if (options.source === "mock" || (details.has(productId) && !seeded.has(productId)))
        return Promise.resolve()
      const refresh = seeded.delete(productId)
      let request = pending.get(productId)
      if (!request) {
        request = options
          .detail(productId)
          .then((row) => {
            details.set(productId, normalizeBoth(row))
            options.onChange?.()
          })
          .finally(() => pending.delete(productId))
        pending.set(productId, request)
      }
      if (refresh) {
        // Already shown: a failed refresh keeps what the page came with.
        request.catch(() => {})
        return Promise.resolve()
      }
      return request
    },
    getDetail(productId, locale) {
      return details.get(productId)?.[locale]
    },
    prime(snapshot, detailRows) {
      details.clear()
      // The same catalogue with other details (one was refreshed, or a page
      // needs one more): normalizing every product again would hold up every
      // visitor of the server.
      if (snapshot !== primed) {
        primed = undefined
        primedDetails = new WeakMap()
        useSnapshot(snapshot)
        primed = snapshot
      }
      hold(detailRows.filter((row) => !primedDetails.has(row)))
      for (const row of detailRows) {
        const known = primedDetails.get(row)
        const both = known ?? details.get(row.id)
        if (!both) continue
        if (known) details.set(row.id, known)
        else primedDetails.set(row, both)
      }
      options.onChange?.()
    },
    seed(detailRows) {
      const added = detailRows.filter((row) => !details.has(row?.id))
      hold(added)
      for (const row of added) if (details.has(row?.id)) seeded.add(row.id)
      options.onChange?.()
    },
  }
  return repository
}
