import { createContext, useContext } from "react"
import {
  localeDirection,
  localizePath,
  type Direction,
  type Locale,
} from "./locales"
import { getMessages, type Messages } from "./messages"

export interface I18nContextValue {
  locale: Locale
  dir: Direction
  /** All messages for the current locale, grouped by namespace. */
  t: Messages
  /** An app path in the current language ("/products" → "/ar/products"). */
  localize: (href: string) => string
}

/** The context value for a language whose messages are loaded. */
export const createI18nValue = (locale: Locale): I18nContextValue => ({
  locale,
  dir: localeDirection(locale),
  t: getMessages(locale),
  localize: (href) => localizePath(href, locale),
})

export const I18nContext = createContext<I18nContextValue | null>(null)

export function useI18n() {
  const context = useContext(I18nContext)
  if (!context) throw new Error("useI18n must be used inside <LocaleProvider>")
  return context
}
