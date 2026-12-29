/*
 * The highest discount a product card shows ("Up to X% Off") for the Home
 * offer panel and popup. The server works it out from the company's prices
 * (server/seoPages.mjs), so a visitor makes one small request instead of
 * reading every option price. The Home page's HTML already carries it.
 */

export type HighestSale =
  /** Asked for, not answered yet. */
  | { status: "pending" }
  /** Not known now: the offer is shown without a figure. */
  | { status: "unknown" }
  /** Nothing is discounted: no offer. */
  | { status: "none" }
  | { status: "ready"; percentage: number }

const PENDING: HighestSale = { status: "pending" }
const UNKNOWN: HighestSale = { status: "unknown" }
/** An answer is reused this long before the server is asked again. */
const REASK_MS = 60_000
const TIMEOUT_MS = 10_000

/** Only a whole percentage from 1 to 99 is ever shown. */
export function parseSaleHighlight(value: unknown): HighestSale {
  const body = value as { status?: unknown; percentage?: unknown } | null
  if (body?.status === "none") return { status: "none" }
  const percentage = body?.percentage
  return body?.status === "ready" && typeof percentage === "number" &&
    Number.isInteger(percentage) && percentage > 0 && percentage < 100
    ? { status: "ready", percentage }
    : UNKNOWN
}

type Ask = (url: string, init: RequestInit) => Promise<Pick<Response, "ok" | "json">>

export function createSaleStore(options: {
  fetch: Ask
  url?: () => string
  now?: () => number
  /** The figure the page arrived with, if any. */
  initial?: () => HighestSale | undefined
}) {
  const now = options.now ?? Date.now
  const listeners = new Set<() => void>()
  let current: HighestSale | undefined
  let askedAt: number | undefined
  let pending: Promise<void> | undefined

  const get = () => (current ??= options.initial?.() ?? PENDING)
  const set = (next: HighestSale) => {
    const was = get()
    if (was.status === next.status && (was.status !== "ready" || was.percentage === (next as typeof was).percentage)) return
    current = next
    listeners.forEach((listener) => listener())
  }
  const load = () => {
    if (pending) return pending
    if (askedAt !== undefined && now() - askedAt < REASK_MS) return Promise.resolve()
    pending = (async () => {
      let next: HighestSale | undefined
      try {
        const response = await options.fetch(options.url?.() ?? "/api/sale-highlight", {
          headers: { Accept: "application/json" },
          credentials: "omit",
          signal: AbortSignal.timeout(TIMEOUT_MS),
        })
        if (response.ok) next = parseSaleHighlight(await response.json())
      } catch {
        // Offline, or no such address (the dev server): as below.
      }
      askedAt = now()
      pending = undefined
      // A failed request keeps what the page arrived with.
      if (next) set(next)
      else if (get().status === "pending") set(UNKNOWN)
    })()
    return pending
  }
  return {
    get,
    set,
    load,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}

function pageFigure() {
  if (typeof document === "undefined") return undefined
  const sent = document.getElementById("server-sale")
  if (!sent) return undefined
  try {
    return parseSaleHighlight(JSON.parse(sent.textContent ?? ""))
  } catch {
    return undefined
  }
}

export const saleStore = createSaleStore({
  fetch: (url, init) => fetch(url, init),
  url: () => `${import.meta.env.BASE_URL}api/sale-highlight`,
  initial: pageFigure,
})
