export type MarketplaceLocale = "en" | "ar" | "ur" | "es" | "zh" | "de";

export const MARKETPLACE_LANGUAGES: {
  code: MarketplaceLocale;
  label: string;
  nativeLabel: string;
  dir: "ltr" | "rtl";
}[] = [
  { code: "en", label: "English", nativeLabel: "English", dir: "ltr" },
  { code: "ar", label: "Arabic", nativeLabel: "العربية", dir: "rtl" },
  { code: "ur", label: "Urdu", nativeLabel: "اردو", dir: "rtl" },
  { code: "es", label: "Spanish", nativeLabel: "Español", dir: "ltr" },
  { code: "zh", label: "Chinese", nativeLabel: "中文", dir: "ltr" },
  { code: "de", label: "German", nativeLabel: "Deutsch", dir: "ltr" },
];

export const MARKETPLACE_INTL_LOCALE: Record<MarketplaceLocale, string> = {
  en: "en-US",
  ar: "ar-AE",
  ur: "ur-PK",
  es: "es-ES",
  zh: "zh-CN",
  de: "de-DE",
};

const KEYS = [
  "heroTitle", "heroSubtitle", "tabBoard", "tabDirectory", "tabInquiry", "tabVendor",
  "statOpenRfqs", "statProviders", "statCountries", "statQuotes", "statActiveShipments",
  "compareCards", "compareMatrix", "acceptQuote", "negotiatePrice", "submitCounterOffer",
  "reviseQuote", "shipmentJourney", "updateMilestone", "displayCurrency",
] as const;

type MarketplaceTranslations = Record<(typeof KEYS)[number], string>;

const ROWS: Record<MarketplaceLocale, readonly string[]> = {
  en: [
    "Global Courier, Cargo & Freight Marketplace",
    "Connect exporters, importers, e-commerce brands & B2C shippers with verified courier companies, freight forwarders, airlines, shipping lines & transport operators worldwide.",
    "Live RFQ Board & Quotes", "Global Provider Directory", "+ Shipping Inquiry", "+ Provider Profile",
    "Open RFQs", "Registered Providers", "Countries Covered", "Quotes Submitted", "Awarded Shipments",
    "Quote Cards", "Compare Matrix", "Accept Quote", "Negotiate", "Send Counter-Offer",
    "Revise Quote", "Shipment Journey & Milestones", "Update Milestone", "Compare in",
  ],
  ar: [
    "السوق العالمي للشحن السريع والبضائع واللوجستيات",
    "اربط المصدرين والمستوردين والتجارة الإلكترونية بشركات البريد السريع ووكلاء الشحن والخطوط الجوية والبحرية حول العالم.",
    "لوحة الطلبات والعروض", "دليل مزودي الخدمة", "+ طلب شحن جديد", "+ ملف مزود خدمة",
    "طلبات مفتوحة", "شركات مسجلة", "دولة مغطاة", "عروض أسعار", "شحنات معتمدة",
    "بطاقات العروض", "مقارنة العروض", "قبول العرض", "تفاوض على السعر", "إرسال عرض مضاد",
    "تحديث العرض", "رحلة الشحنة والمراحل", "تحديث المرحلة", "العملة",
  ],
  ur: [
    "عالمی کوریئر، کارگو اور فریٹ مارکیٹ پلیس",
    "ایکسپورٹرز، امپورٹرز، ای کامرس اور صارفین کو دنیا بھر کی تصدیق شدہ کوریئر، ایئر کارگو، شپنگ اور ٹرانسپورٹ کمپنیوں سے جوڑیں۔",
    "لائیو آر ایف کیو بورڈ", "عالمی کمپنی ڈائریکٹری", "+ شپنگ انکوائری", "+ کمپنی پروفائل",
    "کھلی انکوائریاں", "رجسٹرڈ کمپنیاں", "ممالک", "موصولہ کوٹیشنز", "ایوارڈ شدہ شپمنٹس",
    "کوٹ کارڈز", "موازنہ جدول", "کوٹ قبول کریں", "قیمت پر بات چیت", "جوابی پیشکش بھیجیں",
    "کوٹ اپڈیٹ کریں", "شپمنٹ کا مکمل سفر", "مرحلہ اپڈیٹ کریں", "کرنسی",
  ],
  es: [
    "Marketplace Global de Mensajería, Carga y Fletes",
    "Conecte exportadores, importadores y comercio electrónico con empresas de mensajería, transitarios, aerolíneas, navieras y operadores logísticos en todo el mundo.",
    "Tablero RFQ y Cotizaciones", "Directorio Global", "+ Nueva Solicitud", "+ Perfil de Proveedor",
    "RFQs Abiertas", "Proveedores Registrados", "Países Cubiertos", "Cotizaciones", "Envíos Adjudicados",
    "Tarjetas", "Comparar Matriz", "Aceptar Cotización", "Negociar", "Enviar Contraoferta",
    "Revisar Oferta", "Seguimiento del Envío", "Actualizar Etapa", "Moneda",
  ],
  zh: [
    "全球快递、空运与海运物流交易平台",
    "连接全球进出口商、跨境电商与经过验证的快递公司、货运代理、航空公司、船公司及陆运承运商。",
    "实时询价与报价", "全球物流商名录", "+ 发布物流询价", "+ 注册物流商",
    "开放询价", "注册物流商", "覆盖国家", "已提交报价", "已成交运单",
    "报价卡片", "对比矩阵", "接受报价", "议价", "发送还价",
    "修改报价", "全链路物流追踪", "更新物流节点", "计价币种",
  ],
  de: [
    "Globaler Kurier-, Fracht- & Logistik-Marktplatz",
    "Verbinden Sie Exporteure, Importeure und E-Commerce weltweit mit geprüften Kurierdiensten, Speditionen, Airlines, Reedereien und Transportunternehmen.",
    "Live-RFQ & Angebote", "Anbieter-Verzeichnis", "+ Frachtanfrage", "+ Anbieterprofil",
    "Offene Anfragen", "Registrierte Anbieter", "Länder", "Angebote", "Vergebene Sendungen",
    "Angebotskarten", "Vergleichsmatrix", "Angebot annehmen", "Verhandeln", "Gegenangebot senden",
    "Angebot anpassen", "Sendungsverlauf & Meilensteine", "Status aktualisieren", "Währung",
  ],
};

const TRANSLATIONS = Object.fromEntries(
  (Object.keys(ROWS) as MarketplaceLocale[]).map((loc) => [
    loc,
    Object.fromEntries(KEYS.map((k, i) => [k, ROWS[loc][i]])),
  ])
) as Record<MarketplaceLocale, MarketplaceTranslations>;

export function getMarketplaceTranslations(locale: MarketplaceLocale): MarketplaceTranslations {
  return TRANSLATIONS[locale] ?? TRANSLATIONS.en;
}

export function getMarketplaceDirection(locale: MarketplaceLocale): "ltr" | "rtl" {
  return MARKETPLACE_LANGUAGES.find((l) => l.code === locale)?.dir ?? "ltr";
}
