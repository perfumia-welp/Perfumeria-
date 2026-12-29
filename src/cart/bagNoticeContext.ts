import { createContext, useContext } from "react"

/** The bag's passing message ("added to your bag"), shown in the header. */
export const BagNoticeContext = createContext("")
export const useBagNotice = () => useContext(BagNoticeContext)
