// Demo catalogue for a fictional Singapore shop. Not a real business; demo data only.
const shop = {
  name: "Lepak Pantry (demo)",
  tagline: "Local snacks, kopi and gifts, packed in Singapore",
  currency: "SGD",
  country: "SG",
  pricesIncludeGst: true,
  gstRate: 0.09,
  policies: {
    shipping: [
      { method: "Standard delivery (2-4 working days)", fee: 4.5, freeAbove: 60, area: "Singapore only" },
      { method: "Next-day delivery (order by 2pm)", fee: 9, freeAbove: null, area: "Singapore only, excl. Sentosa and offshore islands" },
      { method: "Self-collection, Tiong Bahru", fee: 0, freeAbove: null, area: "Collect within 7 days" }
    ],
    returns: "Unopened items can be returned within 14 days. Perishables are non-returnable unless damaged on arrival.",
    payment: ["PayNow", "Visa", "Mastercard", "Apple Pay", "Google Pay"],
    guestCheckout: true
  }
};

const products = [
  { id: "LP-001", slug: "kaya-jar-pandan", name: "Pandan Kaya Jam, 250g", category: "Spreads", price: 8.9, stock: 42, halal: true, tags: ["kaya","pandan","breakfast","local favourite"], description: "Slow-cooked coconut jam with fresh pandan, made in small batches.", gtin: "8880000000011" },
  { id: "LP-002", slug: "kaya-jar-nyonya", name: "Nyonya Gula Melaka Kaya, 250g", category: "Spreads", price: 9.9, stock: 18, halal: true, tags: ["kaya","gula melaka","breakfast"], description: "Darker, caramel-style kaya with palm sugar.", gtin: "8880000000028" },
  { id: "LP-003", slug: "kopi-o-powder", name: "Kopi-O Ground Coffee, 500g", category: "Kopi & Teh", price: 14.5, stock: 30, halal: true, tags: ["kopi","coffee","robusta"], description: "Traditional butter-roasted robusta, ground for the sock filter.", gtin: "8880000000035" },
  { id: "LP-004", slug: "kopi-sock-set", name: "Kopi Sock Brewing Set", category: "Kopi & Teh", price: 24, stock: 12, halal: true, tags: ["kopi","gift","brewing"], description: "Cloth sock filter, enamel pot and two kopitiam cups.", gtin: "8880000000042" },
  { id: "LP-005", slug: "teh-tarik-sachets", name: "Teh Tarik 3-in-1, 15 sachets", category: "Kopi & Teh", price: 7.2, stock: 60, halal: true, tags: ["teh","tea","instant"], description: "Strong black tea with condensed milk, just add hot water.", gtin: "8880000000059" },
  { id: "LP-006", slug: "salted-egg-fish-skin", name: "Salted Egg Fish Skin, 100g", category: "Snacks", price: 12.8, stock: 0, halal: true, tags: ["salted egg","fish skin","snack","spicy"], description: "Crispy fish skin tossed in salted egg yolk and curry leaves.", gtin: "8880000000066" },
  { id: "LP-007", slug: "pineapple-tarts", name: "Pineapple Tarts, box of 30", category: "Snacks", price: 22, stock: 25, halal: true, tags: ["pineapple tart","cny","festive","gift"], description: "Buttery melt-in-the-mouth tarts with house-made pineapple jam.", gtin: "8880000000073" },
  { id: "LP-008", slug: "kueh-bangkit", name: "Kueh Bangkit, tub of 40", category: "Snacks", price: 16, stock: 20, halal: true, tags: ["kueh","cny","festive","coconut"], description: "Light tapioca and coconut cookies that dissolve on the tongue.", gtin: "8880000000080" },
  { id: "LP-009", slug: "bak-kwa-sliced", name: "Sliced Bak Kwa, 500g", category: "Snacks", price: 38, stock: 15, halal: false, tags: ["bak kwa","pork","cny","festive"], description: "Charcoal-grilled sweet pork jerky. Contains pork.", gtin: "8880000000097" },
  { id: "LP-010", slug: "chicken-floss-rolls", name: "Chicken Floss Love Letters, tub of 24", category: "Snacks", price: 18.5, stock: 22, halal: true, tags: ["love letters","chicken floss","festive","hari raya"], description: "Crispy egg rolls filled with chicken floss.", gtin: "8880000000103" },
  { id: "LP-011", slug: "sambal-belacan", name: "Sambal Belacan, 200g", category: "Sauces", price: 9.5, stock: 35, halal: true, tags: ["sambal","chilli","spicy","belacan"], description: "Pounded chilli with toasted shrimp paste.", gtin: "8880000000110" },
  { id: "LP-012", slug: "laksa-paste", name: "Katong-style Laksa Paste, 2 servings", category: "Sauces", price: 7.9, stock: 40, halal: true, tags: ["laksa","paste","spicy","cooking"], description: "Rempah for a rich coconut laksa at home.", gtin: "8880000000127" },
  { id: "LP-013", slug: "chicken-rice-kit", name: "Hainanese Chicken Rice Kit", category: "Sauces", price: 15.9, stock: 28, halal: true, tags: ["chicken rice","kit","cooking"], description: "Rice seasoning, chilli sauce and ginger paste for four.", gtin: "8880000000134" },
  { id: "LP-014", slug: "shophouse-tote", name: "Shophouse Print Canvas Tote", category: "Gifts", price: 19, stock: 50, halal: null, tags: ["tote","bag","gift","souvenir"], description: "Heavy canvas tote printed with Joo Chiat shophouses.", gtin: "8880000000141" },
  { id: "LP-015", slug: "kopitiam-mugs", name: "Kopitiam Mug Pair", category: "Gifts", price: 21, stock: 16, halal: null, tags: ["mug","gift","kopitiam"], description: "Two green-rimmed porcelain mugs, dishwasher safe.", gtin: "8880000000158" },
  { id: "LP-016", slug: "gift-box-classic", name: "Classic Lepak Gift Box", category: "Gifts", price: 58, stock: 10, halal: true, tags: ["gift box","hamper","corporate","kaya","kopi"], description: "Kaya, kopi, pineapple tarts and a tote in a keepsake box.", gtin: "8880000000165" },
  { id: "LP-017", slug: "gift-box-festive", name: "Festive Hamper, large", category: "Gifts", price: 98, stock: 6, halal: true, tags: ["gift box","hamper","cny","festive","corporate"], description: "Pineapple tarts, kueh bangkit, love letters, kopi set and sambal.", gtin: "8880000000172" },
  { id: "LP-018", slug: "durian-mochi", name: "Durian Mochi, box of 8 (frozen)", category: "Snacks", price: 13.5, stock: 14, halal: true, tags: ["durian","mochi","frozen","dessert"], description: "Mao Shan Wang durian cream in soft mochi. Keep frozen; next-day delivery only.", gtin: "8880000000189" }
];

module.exports = { shop, products };
