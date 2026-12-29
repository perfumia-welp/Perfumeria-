import type { Messages } from "../messages"

/** Left-to-right isolate (LRI … PDI): "35%" must not turn into "%35" inside Arabic text. */
const ltr = (value: string) =>
  `${String.fromCharCode(0x2066)}${value}${String.fromCharCode(0x2069)}`

export default {
  hero: {
    eyebrow: "المجموعة المميّزة",
    heading: {
      lines: ["بصمةٌ عطرية", "لكل لحظة"],
      emphasis: "لحظة",
    },
    cta: "اكتشف المجموعة",
    slides: {
      floral: {
        mood: "زهري / ناعم",
        notes: ["سوسن", "فاوانيا", "مسك أبيض"],
        description:
          "اكتشف مجموعة حصرية من العطور الفاخرة، صُمّمت لتعبّر عن الأناقة والثقة والتفرّد.",
        imageAlt: "زجاجة عطر بجوار أزهار رقيقة في ضوء دافئ",
      },
      amber: {
        mood: "دافئ / عنبري",
        notes: ["عنبر", "فانيليا", "جاوي"],
        description:
          "عنبرٌ ذهبي وفانيليا ناعمة وراتنجات دافئة، تتوهّج على البشرة من آخر النهار حتى المساء.",
        imageAlt: "زجاجة عطر عنبرية في ضوء دافئ على حرير عاجي",
      },
      oud: {
        mood: "عود / ليل",
        notes: ["عود", "أرز مدخّن", "جلد"],
        description:
          "عودٌ عميق وأخشاب مدخّنة وجلد ناعم: أثرٌ آسر وحميم صُنع لساعات ما بعد الغروب.",
        imageAlt: "زجاجة عطر سوداء تحيط بها أزهار حمراء داكنة",
      },
    },
  },
  carousel: {
    controls: "أدوات التحكم في العرض",
    previous: "الشريحة السابقة",
    next: "الشريحة التالية",
    play: "تشغيل العرض",
    pause: "إيقاف العرض مؤقتًا",
    fragrance: "عطر",
    slide: (index: number, total: number, mood: string) =>
      `${index} من ${total}: ${mood}`,
    announcement: (index: number, total: number, mood: string) =>
      `الشريحة ${index} من ${total}: ${mood}`,
  },
  offers: {
    eyebrow: "مختارات الموسم",
    title: "عروض هذا الموسم",
    cta: "عرض الكل",
    viewport: "العروض، استخدم مفاتيح الأسهم للتنقّل",
    previous: "العروض السابقة",
    next: "المزيد من العروض",
    play: "تشغيل عرض العروض",
    pause: "إيقاف عرض العروض مؤقتًا",
    slide: (index: number, total: number) => `${index} من ${total}`,
  },
  saleHighlight: {
    lead: "خصومات تصل إلى",
    figure: (percentage: number) => `${percentage}%`,
    trail: "",
    plainLead: "عروض",
    plainFigure: "مختارة",
    description: "اكتشف أسعارًا مميزة على مجموعة مختارة من العطور.",
    cta: "تسوق العروض",
    eyebrow: "عروض خاصة",
    discountLabel: (percentage: number) => `استمتع بخصم يصل إلى ${ltr(`${percentage}%`)}`,
    noCode: "بدون كود خصم",
    caption: "تركيبات مختارة",
    mediaAlt: "زجاجة عطر تحت ضوء مسلّط على مسرح داكن، يتطاير حولها غبار ذهبي",
    playVideo: "تشغيل الفيديو",
    pauseVideo: "إيقاف الفيديو مؤقتًا",
  },
  spotlight: {
    dialogLabel: "عروض خاصة",
    campaign: "عروض خاصة",
    close: "إغلاق العروض",
    buy4: {
      name: "اشترِ 3 واحصل على الرابع مجانًا",
      eyebrow: "عرض الرابع مجانًا",
      numeral: "04",
      headline: ["اشترِ 3.", "واحصل على الرابع ", "مجانًا."],
      description: "العطر الأقل سعرًا يأتيك مجانًا.",
      excluded: "بوكسات العطور غير مشمولة بهذا العرض.",
      cta: "تسوّق العرض",
    },
    sale: {
      name: "خصومات على عطور مختارة",
      eyebrow: "عروض مختارة",
      lead: "خصم يصل إلى",
      figure: (percentage: number) => `${percentage}%`,
      trail: "",
      headline: ["عطور مختارة.", "بأسعار ", "خاصة."],
      description: (percentage: number) =>
        `اكتشف عطورًا مختارة بخصم يصل إلى ${ltr(`${percentage}%`)}.`,
      cta: "اكتشف العروض",
    },
    controls: "التحكم في العروض",
    previous: "العرض السابق",
    next: "العرض التالي",
    goTo: (index: number, total: number) => `انتقل إلى العرض ${index} من ${total}`,
    slide: (index: number, total: number) => `${index} من ${total}`,
    announcement: (index: number, total: number, name: string) =>
      `العرض ${index} من ${total}: ${name}`,
  },
  specialOffer: {
    eyebrow: "عرض خاص",
    heading: { lines: ["لمسةٌ صغيرة", "مميّزة"], emphasis: "مميّزة" },
    description:
      "دعوةٌ لاكتشاف بصمتك العطرية الجديدة. استمتع بخصم 20% على تركيبة مختارة، حصريًا لمجتمع عشّاق العطور لدينا.",
    discountLabel: "خصم 20%",
    codeLabel: "استخدم الرمز",
    cta: "تسوّق العرض",
    imageAlt: "زجاجة عطر تحت ضوء مسلّط على مسرح داكن، يتطاير حولها غبار ذهبي",
    imageCaption: "تركيبات مختارة",
  },
  categories: {
    eyebrow: "اعثر على ما يعبّر عنك",
    title: "تسوّق حسب الفئة",
    support: {
      eyebrow: "اكتشف عطرك",
      title: "عطرٌ لكل تعبير.",
      description: "اكتشف عطورًا صيغت لكل شخصية، ولكل مزاج، ولكل لحظة.",
      cta: "اكتشف جميع العطور",
    },
    label: "مجموعة",
    cta: "اكتشف",
    items: {
      women: { name: "نسائية", imageAlt: "مجموعة العطور النسائية" },
      men: { name: "رجالية", imageAlt: "مجموعة العطور الرجالية" },
      all: { name: "كل العطور", imageAlt: "مجموعة العطور" },
      unisex: { name: "للجنسين", imageAlt: "مجموعة العطور للجنسين" },
      giftSets: { name: "بوكسات العطور", imageAlt: "مجموعة من بوكسات العطور" },
    },
  },
  instagram: {
    title: "تابعونا على Instagram",
    description:
      "اكتشفوا أحدث الإصدارات وحكايات العطور ولمحاتٍ من كواليس Perfumira.",
    cta: "زوروا حسابنا على Instagram",
    view: "شاهدوا على Instagram",
    posts: {
      arrivals: {
        label: "أحدث الإصدارات",
        imageAlt: "زجاجة عطر عنبرية في ضوء دافئ بجوار حرير عاجي",
      },
      stories: {
        label: "حكايات العطور",
        imageAlt: "زجاجة عطر مستديرة على الحرير مع أزهار مجففة وخواتم",
      },
      backstage: {
        label: "من الكواليس",
        imageAlt: "زجاجة عطر سوداء أمام أزهار حمراء داكنة",
      },
    },
  },
  testimonials: {
    eyebrow: "من مجتمعنا",
    title: "عطورٌ لا تُنسى، وحكاياتٌ تُروى.",
    viewport: "آراء العملاء، استخدم مفاتيح الأسهم للتنقّل",
    previous: "الرأي السابق",
    next: "الرأي التالي",
    slide: (index: number, total: number) => `${index} من ${total}`,
    announcement: (index: number, total: number) =>
      `الرأي ${index} من ${total}`,
    rating: (rating: number, max: number) => `${rating} من ${max} نجوم`,
    quoted: (quote: string) => `«${quote}»`,
    items: {
      "amelia-laurent": {
        name: "أميليا لوران",
        role: "عميلة موثّقة",
        quote:
          "جعلت Perfumira اختيار العطر تجربة شخصية عميقة. عطر Velvet Iris هادئ وواثق، ولا يشبه أي عطر آخر أملكه.",
      },
      "julian-moreau": {
        name: "جوليان مورو",
        role: "عميل موثّق",
        quote:
          "تركيبة جميلة ذات حضور استثنائي، تشعر بالعناية في كل تفاصيلها من النفحة الأولى حتى آخر أثر على البشرة.",
      },
      "elise-martin": {
        name: "إليز مارتان",
        role: "عميلة موثّقة",
        quote:
          "يستقرّ عطر Nocturne Rose في هيئة دافئة وحميمة، وفي كل مرة أُسأل عن العطر الذي أضعه.",
      },
      "theo-bennett": {
        name: "ثيو بينيت",
        role: "عميل موثّق",
        quote:
          "كانت تجربة الاكتشاف مدروسة بقدر العطر نفسه. أصبح Quiet Oud جزءًا من طقوس كل مساء.",
      },
      "sofia-rossi": {
        name: "صوفيا روسي",
        role: "عميلة موثّقة",
        quote:
          "أنيق من دون أن يكون متوقَّعًا. يتألّق Santal Lumière على البشرة ويترك أثرًا ناعمًا لا يُنسى.",
      },
    },
  },
} satisfies Messages["home"]
