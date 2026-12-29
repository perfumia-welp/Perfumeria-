/*
 * How Arabic-speaking visitors write the brand names in the catalogue, so a
 * search in Arabic finds the brand (the company's product names are Latin).
 * Search only: nothing here is shown.
 *
 * Each entry: how to tell the brand from a product name (lower case, accents
 * removed), and the Arabic spellings. Letter variants need not be listed:
 * search treats أ/إ/آ and ا, ة and ه, ى and ي, ڤ and ف as the same, and
 * ignores "ال" (services/catalog.ts normalizeSearchText). A name with a
 * product line but no brand (Olympéa, 1 Million…) is listed with its brand.
 * Owner to review: added 2026-12-29.
 */
export const BRAND_ALIASES: { brand: string; match: RegExp; arabic: string[] }[] = [
  { brand: "Acqua di Parma", match: /acqua di parma/, arabic: ["أكوا دي بارما", "اكوا دي بارما"] },
  { brand: "Afnan", match: /\bafnan\b/, arabic: ["أفنان"] },
  { brand: "Amouage", match: /\bamouage\b/, arabic: ["أمواج"] },
  { brand: "Armaf", match: /\barmaf\b/, arabic: ["أرماف"] },
  { brand: "Armani", match: /armani|stronger with you|^si (intense|passione)/, arabic: ["أرماني", "جورجيو أرماني", "إمبوريو أرماني"] },
  { brand: "Assaf", match: /\bassaf\b/, arabic: ["عساف", "أساف"] },
  { brand: "Azzaro", match: /\bazzaro\b/, arabic: ["أزارو", "عزارو"] },
  { brand: "Billie Eilish", match: /billie eilish/, arabic: ["بيلي إيليش", "بيلي ايليش"] },
  { brand: "Boss", match: /\bboss\b/, arabic: ["هوجو بوس", "هوغو بوس"] },
  { brand: "Burberry", match: /\bburberry\b/, arabic: ["بربري", "بيربري", "برباري"] },
  { brand: "Bvlgari", match: /bvlgari|bulgari/, arabic: ["بولغاري", "بلغاري", "بولجاري", "بلجاري"] },
  { brand: "Carolina Herrera", match: /carolina herrera/, arabic: ["كارولينا هيريرا", "كارولينا هريرا"] },
  { brand: "Chanel", match: /\bchanel\b/, arabic: ["شانيل", "شانل"] },
  { brand: "Creed", match: /\bcreed\b/, arabic: ["كريد"] },
  { brand: "Dior", match: /\bdior\b/, arabic: ["ديور", "كريستيان ديور"] },
  { brand: "Dolce & Gabbana", match: /\bdolce\b/, arabic: ["دولتشي اند غابانا", "دولتشي اند جابانا", "دولتشي غابانا", "دولتشي جابانا", "دولشي"] },
  { brand: "Elie Saab", match: /elie saab/, arabic: ["إيلي صعب", "ايلي صعب"] },
  { brand: "Ferragamo", match: /ferragamo/, arabic: ["سلفاتوري فيراغامو", "سالفاتوري فيراجامو", "فيراغامو", "فيراجامو"] },
  { brand: "Gissan", match: /\bgissan\b/, arabic: ["جيسان", "غيسان"] },
  { brand: "Givenchy", match: /givenchy/, arabic: ["جيفنشي", "جيفانشي", "جفنشي"] },
  { brand: "Gucci", match: /\bgucci\b/, arabic: ["غوتشي", "جوتشي", "قوتشي"] },
  { brand: "Guerlain", match: /guerlain/, arabic: ["غيرلان", "جيرلان", "جرلان"] },
  { brand: "Ibrahim Al Qurashi", match: /qurashi/, arabic: ["إبراهيم القرشي", "القرشي"] },
  { brand: "Ibraq", match: /\b[il]braq\b/, arabic: ["إبراق"] },
  { brand: "Jean Paul Gaultier", match: /jean paul gaultier/, arabic: ["جان بول غوتييه", "جان بول جوتييه", "غوتييه", "جوتييه", "جان بول"] },
  { brand: "Jo Malone", match: /jo malone/, arabic: ["جو مالون"] },
  { brand: "Kayali", match: /\bkayali\b/, arabic: ["كيالي"] },
  { brand: "Khadlaj", match: /khadlaj/, arabic: ["خدلج"] },
  { brand: "Lacoste", match: /lacoste/, arabic: ["لاكوست"] },
  { brand: "Lancôme", match: /lancome/, arabic: ["لانكوم"] },
  { brand: "Lanvin", match: /lanvin/, arabic: ["لانفان", "لانفين"] },
  { brand: "Lattafa", match: /\blattafa\b|^yara\b/, arabic: ["لطافة"] },
  { brand: "Laverne", match: /laverne/, arabic: ["لافيرن", "لافرن"] },
  { brand: "Louis Vuitton", match: /louis vuitton/, arabic: ["لويس فيتون", "لوي فيتون"] },
  { brand: "Maison Francis Kurkdjian", match: /kurkdjian/, arabic: ["ميزون فرانسيس كوركدجيان", "فرانسيس كوركدجيان", "كوركدجيان", "كركدجيان"] },
  { brand: "Mancera", match: /mancera/, arabic: ["مانسيرا"] },
  { brand: "Marc Jacobs", match: /marc jacobs/, arabic: ["مارك جاكوبس", "مارك جيكوبس"] },
  { brand: "Narciso Rodriguez", match: /narciso/, arabic: ["نارسيسو رودريغيز", "نارسيسو رودريجيز", "نارسيسو"] },
  { brand: "Nasomatto", match: /nasomatto/, arabic: ["ناسوماتو"] },
  { brand: "Paco Rabanne", match: /paco rabanne|\b1 million\b|^olympea\b|^pure xs\b|^fame\b/, arabic: ["باكو رابان", "باكو رابانا", "باكورابان"] },
  { brand: "Parfums de Marly", match: /de marly/, arabic: ["بارفان دو مارلي", "دو مارلي", "مارلي"] },
  { brand: "Prada", match: /\bprada\b/, arabic: ["برادا"] },
  { brand: "Rasasi", match: /rasasi|\bhawas\b/, arabic: ["رصاصي"] },
  { brand: "Tom Ford", match: /tom ford/, arabic: ["توم فورد"] },
  { brand: "Valentino", match: /valentino/, arabic: ["فالنتينو", "فلانتينو"] },
  { brand: "Versace", match: /versace/, arabic: ["فيرساتشي", "فرساتشي", "فيرزاتشي", "فرزاتشي"] },
  { brand: "Victoria's Secret", match: /victoria/, arabic: ["فيكتوريا سيكريت", "فكتوريا سيكرت", "فيكتوريا"] },
  { brand: "Viktor & Rolf", match: /viktor/, arabic: ["فيكتور اند رولف", "فيكتور رولف"] },
  { brand: "Xerjoff", match: /xerjoff/, arabic: ["زيرجوف", "زرجوف", "اكسيرجوف"] },
  { brand: "Yves Saint Laurent", match: /yves saint laurent|\bysl\b/, arabic: ["إيف سان لوران", "سان لوران", "إيف سان لورين"] },
]

/** The Arabic brand names a product with this (company) name answers to. */
export function arabicBrandNames(productName: string): string[] {
  const name = productName.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").trim()
  return BRAND_ALIASES.flatMap((entry) => (entry.match.test(name) ? entry.arabic : []))
}
