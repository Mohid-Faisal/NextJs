export type DefaultHsCode = {
  code: string;
  description: string;
  category:
    | "Packaging"
    | "Apparel"
    | "General"
    | "Cosmetics"
    | "Food & Beverage"
    | "Household Items";
  active: boolean;
};

export const DEFAULT_HS_CODES: DefaultHsCode[] = [
  // ================= PACKAGING =================
  { code: "4819.1000", description: "Cartons, boxes and cases of corrugated paper or paperboard", category: "Packaging", active: true },
  { code: "4819.2000", description: "Folding cartons, boxes and cases of non-corrugated paperboard", category: "Packaging", active: true },
  { code: "4819.3000", description: "Sacks and bags of paper (base width 40 cm or more)", category: "Packaging", active: true },
  { code: "4819.4000", description: "Paper bags, cones and kraft paper pouches", category: "Packaging", active: true },
  { code: "4821.1000", description: "Printed paper or paperboard shipping labels and tags", category: "Packaging", active: true },
  { code: "4823.9000", description: "Molded pulp trays and protective paper packaging", category: "Packaging", active: true },
  { code: "3919.1000", description: "Self-adhesive packing tape and BOPP sealing tape in rolls", category: "Packaging", active: true },
  { code: "3920.1000", description: "Polyethylene stretch wrap and shrink film", category: "Packaging", active: true },
  { code: "3921.1900", description: "Bubble wrap, foam sheets and cellular plastic cushioning", category: "Packaging", active: true },
  { code: "3923.1000", description: "Plastic boxes, cases, crates and shipping containers", category: "Packaging", active: true },
  { code: "3923.2100", description: "Polyethylene courier flyers, poly mailers and sacks", category: "Packaging", active: true },
  { code: "3923.2900", description: "Plastic bags, zip-lock pouches and laminated packaging bags", category: "Packaging", active: true },
  { code: "3923.3000", description: "Plastic bottles, jars, carboys and flasks", category: "Packaging", active: true },
  { code: "3923.5000", description: "Plastic stoppers, lids, caps and closures", category: "Packaging", active: true },
  { code: "4415.1000", description: "Wooden packing cases, boxes, crates and drums", category: "Packaging", active: true },
  { code: "4415.2000", description: "Wooden pallets, box pallets and load boards", category: "Packaging", active: true },
  { code: "7010.9000", description: "Glass bottles, jars and ampoules for packing", category: "Packaging", active: true },
  { code: "7612.9000", description: "Aluminum cans, tubes and foil containers", category: "Packaging", active: true },

  // ================= APPAREL =================
  { code: "6105.1000", description: "Men's or boys' knitted cotton polo and dress shirts", category: "Apparel", active: true },
  { code: "6106.1000", description: "Women's or girls' knitted cotton blouses and shirts", category: "Apparel", active: true },
  { code: "6109.1000", description: "Cotton T-shirts, singlets and vests (knitted)", category: "Apparel", active: true },
  { code: "6110.2000", description: "Cotton sweaters, pullovers, hoodies and sweatshirts", category: "Apparel", active: true },
  { code: "6111.2000", description: "Babies' cotton garments and clothing accessories", category: "Apparel", active: true },
  { code: "6115.9500", description: "Cotton socks, stockings and hosiery", category: "Apparel", active: true },
  { code: "6201.9300", description: "Men's or boys' jackets, windbreakers and anoraks", category: "Apparel", active: true },
  { code: "6202.9300", description: "Women's or girls' coats, jackets and outerwear", category: "Apparel", active: true },
  { code: "6203.4200", description: "Men's or boys' cotton trousers, jeans and shorts", category: "Apparel", active: true },
  { code: "6204.4200", description: "Women's or girls' dresses of cotton", category: "Apparel", active: true },
  { code: "6204.4300", description: "Women's or girls' dresses of synthetic fibres", category: "Apparel", active: true },
  { code: "6204.6200", description: "Women's or girls' cotton trousers, jeans and leggings", category: "Apparel", active: true },
  { code: "6205.2000", description: "Men's or boys' woven cotton shirts", category: "Apparel", active: true },
  { code: "6206.3000", description: "Women's or girls' woven cotton blouses and kurtis", category: "Apparel", active: true },
  { code: "6211.4200", description: "Women's traditional cotton suits, shalwar kameez and abayas", category: "Apparel", active: true },
  { code: "6214.2000", description: "Shawls, scarves, mufflers and dupattas of wool or fine hair", category: "Apparel", active: true },
  { code: "6214.3000", description: "Shawls, scarves and hijabs of synthetic fibres", category: "Apparel", active: true },
  { code: "6403.9900", description: "Leather footwear, shoes and sandals", category: "Apparel", active: true },
  { code: "6404.1100", description: "Sports footwear, sneakers and running shoes", category: "Apparel", active: true },
  { code: "4202.2100", description: "Leather handbags and purses", category: "Apparel", active: true },
  { code: "4203.3000", description: "Leather belts and bandoliers", category: "Apparel", active: true },

  // ================= COSMETICS =================
  { code: "3303.0000", description: "Perfumes, eau de parfum and toilet waters", category: "Cosmetics", active: true },
  { code: "3304.1000", description: "Lip make-up preparations (lipstick, lip gloss, lip balm)", category: "Cosmetics", active: true },
  { code: "3304.2000", description: "Eye make-up preparations (mascara, eyeliner, eyeshadow)", category: "Cosmetics", active: true },
  { code: "3304.3000", description: "Manicure and pedicure preparations (nail polish, remover)", category: "Cosmetics", active: true },
  { code: "3304.9100", description: "Face powders, compact powder and talcum powder", category: "Cosmetics", active: true },
  { code: "3304.9900", description: "Skin care creams, lotions, serums, moisturizers and sunscreen", category: "Cosmetics", active: true },
  { code: "3305.1000", description: "Hair shampoos", category: "Cosmetics", active: true },
  { code: "3305.3000", description: "Hair lacquers, gels and styling sprays", category: "Cosmetics", active: true },
  { code: "3305.9000", description: "Hair conditioners, hair oils, serums and hair dyes", category: "Cosmetics", active: true },
  { code: "3306.1000", description: "Toothpaste and dentifrices", category: "Cosmetics", active: true },
  { code: "3307.2000", description: "Personal deodorants and antiperspirants", category: "Cosmetics", active: true },
  { code: "3307.1000", description: "Pre-shave, shaving and after-shave preparations", category: "Cosmetics", active: true },
  { code: "3401.1100", description: "Toilet soap bars and medicated beauty soaps", category: "Cosmetics", active: true },
  { code: "3401.3000", description: "Liquid body wash, hand wash and shower gels", category: "Cosmetics", active: true },
  { code: "3301.2900", description: "Essential oils and aromatherapy oils", category: "Cosmetics", active: true },

  // ================= FOOD & BEVERAGE =================
  { code: "0409.0000", description: "Natural honey", category: "Food & Beverage", active: true },
  { code: "0804.1000", description: "Dates, fresh or dried", category: "Food & Beverage", active: true },
  { code: "0802.1200", description: "Shelled almonds and dry nuts", category: "Food & Beverage", active: true },
  { code: "0901.2100", description: "Roasted coffee, not decaffeinated", category: "Food & Beverage", active: true },
  { code: "0902.3000", description: "Black tea (fermented) in retail packings", category: "Food & Beverage", active: true },
  { code: "0902.1000", description: "Green tea (unfermented) in retail packings", category: "Food & Beverage", active: true },
  { code: "0910.9900", description: "Mixed spices, masala blends and culinary seasonings", category: "Food & Beverage", active: true },
  { code: "1006.3010", description: "Basmati rice, semi-milled or wholly milled", category: "Food & Beverage", active: true },
  { code: "1509.1000", description: "Virgin and extra-virgin olive oil", category: "Food & Beverage", active: true },
  { code: "1704.9000", description: "Sugar confectionery, sweets and mithai (no cocoa)", category: "Food & Beverage", active: true },
  { code: "1806.9000", description: "Chocolate bars and cocoa food preparations", category: "Food & Beverage", active: true },
  { code: "1902.1900", description: "Dry pasta, vermicelli and noodles", category: "Food & Beverage", active: true },
  { code: "1905.3100", description: "Sweet biscuits, cookies and wafers", category: "Food & Beverage", active: true },
  { code: "2007.9900", description: "Jams, fruit jellies, marmalades and fruit pastes", category: "Food & Beverage", active: true },
  { code: "2103.9000", description: "Sauces, pickles, chutneys and condiments", category: "Food & Beverage", active: true },
  { code: "2106.9090", description: "Nutritional supplements, protein powders and food preparations", category: "Food & Beverage", active: true },
  { code: "2202.1000", description: "Mineral water, soft drinks and sweetened beverages", category: "Food & Beverage", active: true },
  { code: "2202.9900", description: "Fruit juices, energy drinks and non-alcoholic beverages", category: "Food & Beverage", active: true },

  // ================= HOUSEHOLD ITEMS =================
  { code: "3924.1000", description: "Plastic tableware and kitchenware (containers, bowls, trays)", category: "Household Items", active: true },
  { code: "3924.9000", description: "Plastic household articles, storage bins and organizers", category: "Household Items", active: true },
  { code: "4419.9000", description: "Wooden tableware, cutting boards and kitchen utensils", category: "Household Items", active: true },
  { code: "5701.1000", description: "Hand-knotted wool carpets and rugs", category: "Household Items", active: true },
  { code: "5702.4200", description: "Woven synthetic carpets and floor coverings", category: "Household Items", active: true },
  { code: "6302.3100", description: "Cotton bed linen, bedsheets and pillowcases", category: "Household Items", active: true },
  { code: "6302.6000", description: "Cotton terry bath towels and kitchen linen", category: "Household Items", active: true },
  { code: "6303.9100", description: "Cotton curtains, drapes and interior blinds", category: "Household Items", active: true },
  { code: "6304.9200", description: "Cotton cushions, throws and furnishing articles", category: "Household Items", active: true },
  { code: "6911.1000", description: "Porcelain or china tableware and dinner sets", category: "Household Items", active: true },
  { code: "7013.4900", description: "Glassware for table, kitchen and indoor decoration", category: "Household Items", active: true },
  { code: "7323.9300", description: "Stainless steel cookware, pots, pans and kitchen utensils", category: "Household Items", active: true },
  { code: "7615.1000", description: "Aluminum cookware, pressure cookers and kitchenware", category: "Household Items", active: true },
  { code: "8508.1100", description: "Electric vacuum cleaners and floor sweepers", category: "Household Items", active: true },
  { code: "8516.4000", description: "Electric smoothing irons and garment steamers", category: "Household Items", active: true },
  { code: "8516.7900", description: "Electric kettles, blenders and domestic kitchen appliances", category: "Household Items", active: true },
  { code: "9403.6000", description: "Wooden household furniture, tables and shelves", category: "Household Items", active: true },
  { code: "9404.9000", description: "Pillows, quilts, comforters and bedding cushions", category: "Household Items", active: true },
  { code: "9405.2900", description: "Table lamps, bedside lamps and LED lighting fixtures", category: "Household Items", active: true },

  // ================= GENERAL =================
  { code: "4202.1200", description: "Suitcases, backpacks and travel luggage", category: "General", active: true },
  { code: "4901.9900", description: "Printed books, brochures, manuals and catalogues", category: "General", active: true },
  { code: "4911.9900", description: "Commercial documents, printed flyers and marketing material", category: "General", active: true },
  { code: "4820.1000", description: "Notebooks, diaries, registers and stationery", category: "General", active: true },
  { code: "8205.5900", description: "Hand tools, screwdrivers, wrenches and hardware", category: "General", active: true },
  { code: "8471.3000", description: "Laptops, notebooks and portable computers", category: "General", active: true },
  { code: "8471.6000", description: "Computer keyboards, mice and input peripherals", category: "General", active: true },
  { code: "8504.4000", description: "Power adapters, phone chargers and power banks", category: "General", active: true },
  { code: "8517.1300", description: "Smartphones and mobile telephones", category: "General", active: true },
  { code: "8518.3000", description: "Headphones, earphones and Bluetooth headsets", category: "General", active: true },
  { code: "8708.9900", description: "Automotive spare parts and vehicle accessories", category: "General", active: true },
  { code: "9004.1000", description: "Sunglasses and optical eyewear", category: "General", active: true },
  { code: "9018.9000", description: "Medical, surgical and diagnostic instruments", category: "General", active: true },
  { code: "9102.1100", description: "Wrist-watches, smartwatches and timepieces", category: "General", active: true },
  { code: "9503.0090", description: "Children's toys, puzzles and games", category: "General", active: true },
  { code: "9506.9900", description: "Sports goods, cricket bats, footballs and gym equipment", category: "General", active: true },
  { code: "9608.1000", description: "Ball point pens, markers and writing instruments", category: "General", active: true },
];
