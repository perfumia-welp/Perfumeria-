/*
 * Company descriptions carry the merchant's internal item codes ("item26336")
 * and chat-app markup ("*Top Notes*"). Both are taken out where the text is
 * shown (page, meta description, structured data). Display only: the
 * company's own text is never changed, and no words are removed.
 */

/** "item26336", "item 2699": the word and its 3 to 6 digits. "item 100ml" is a size, not a code. */
const CODE = String.raw`item[ \t]*[#:.\-]?[ \t]*\d{3,6}(?!\d)(?![ \t]*(?:(?:ml|oz|g)\b|%))`
/** A code on a line of its own goes with that line. */
const CODE_LINE = new RegExp(String.raw`(^|\r?\n)[ \t]*${CODE}[ \t]*(?=\r?\n|$)`, "gi")
const CODE_INLINE = new RegExp(CODE, "gi")
/** "* Item" lists keep their look, with a real bullet. */
const BULLET = /(^|\r?\n)([ \t]*)\*(?=[ \t])/g
/** Any other asterisk, except between two numbers ("4*30ml", "4 * 30ml", "٤*٣٠"). */
const STRAY = /(?<!\p{Nd}[ \t]*)\*+|\*+(?![ \t]*\p{Nd})/gu

export function cleanProductText(text: string): string {
  return text
    .replace(/﻿/g, "")
    .replace(CODE_LINE, "")
    .replace(CODE_INLINE, "")
    .replace(BULLET, "$1$2•")
    // Two words an asterisk held apart must not run together.
    .replace(/(?<=\p{L})\*+(?=\p{L})/gu, " ")
    .replace(STRAY, "")
    .trim()
}
