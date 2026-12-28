import { useEffect } from "react"

/*
 * Page-level JSON-LD. Like documentMeta.ts, it is written into <head> on the
 * client while the page is shown and removed when the visitor leaves it, so
 * a page never carries another page's structured data.
 *
 * On the server (src/ssr) the same calls are collected instead, so its HTML
 * has exactly the data the page itself declares. The browser removes that
 * copy before it adds its own (lib/serverPage.tsx).
 */

let collected: object[] | undefined

/** Server only: runs a synchronous render and returns the data its pages declared. */
export function collectStructuredData<Result>(render: () => Result) {
  const data: object[] = []
  collected = data
  try {
    return { result: render(), data }
  } finally {
    collected = undefined
  }
}

/** Adds `data` as a JSON-LD script while the calling page is mounted; null adds none. */
export function useStructuredData(id: string, data: object | null) {
  if (import.meta.env.SSR && data) collected?.push(data)
  // "<" is escaped so text can never close the script element early.
  const json = data ? JSON.stringify(data).replace(/</g, "\\u003c") : null

  useEffect(() => {
    if (!json) return
    const script = document.createElement("script")
    script.type = "application/ld+json"
    script.id = id
    script.textContent = json
    document.head.append(script)
    return () => script.remove()
  }, [id, json])
}
