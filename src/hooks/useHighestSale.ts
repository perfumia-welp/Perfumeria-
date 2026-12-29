import { useEffect, useSyncExternalStore } from "react"
import { useCatalogState } from "@/hooks/useCatalogState"
import { productSource } from "@/services/catalog"
import { saleStore, type HighestSale } from "@/services/saleHighlight"

export type { HighestSale }

/**
 * The highest discount any product card in the live catalogue shows, for the
 * Home offer panel and popup, as our server works it out (services/
 * saleHighlight). "none" for the mock catalogue, a failed catalogue or no
 * genuine sale.
 */
export function useHighestSale(): HighestSale {
  const { complete, failed } = useCatalogState()
  const live = productSource === "live"
  const sale = useSyncExternalStore(saleStore.subscribe, saleStore.get, saleStore.get)

  useEffect(() => {
    if (live) void saleStore.load()
  }, [live])

  return !live || (failed && !complete) ? { status: "none" } : sale
}
