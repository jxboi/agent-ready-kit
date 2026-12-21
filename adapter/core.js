// Agent adapter core: the tools an AI agent can call on a shop.
// Pure logic, no I/O, so the same code runs in the MCP server, the REST API and the browser demo.
// It sits beside an existing shop: swap the in-memory catalogue for a Shopify / WooCommerce read,
// and the checkout hand-off for the platform's own cart link. It never takes payment or places orders.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.AgentAdapter = factory();
})(typeof self !== "undefined" ? self : this, function () {

  const TOOLS = [
    { name: "search_products",
      description: "Search the shop's catalogue. Returns matching products with price in SGD and stock status.",
      inputSchema: { type: "object", properties: {
        query: { type: "string", description: "Free-text search, e.g. 'kaya' or 'cny gift'" },
        category: { type: "string", description: "Optional category filter" },
        max_price: { type: "number", description: "Optional maximum price in SGD" },
        halal_only: { type: "boolean", description: "Only products marked halal" },
        in_stock_only: { type: "boolean", description: "Hide sold-out products" },
        limit: { type: "integer", minimum: 1, maximum: 20, default: 8 } } } },
    { name: "list_categories",
      description: "List product categories with item counts.",
      inputSchema: { type: "object", properties: {} } },
    { name: "get_product",
      description: "Full details for one product: description, price, stock, halal status, barcode, page URL.",
      inputSchema: { type: "object", properties: { product_id: { type: "string" } }, required: ["product_id"] } },
    { name: "get_store_policies",
      description: "Delivery options and fees, returns policy, accepted payment methods, GST note.",
      inputSchema: { type: "object", properties: {} } },
    { name: "add_to_cart",
      description: "Add a product to a cart. Omit cart_id to start a new cart. Returns the cart.",
      inputSchema: { type: "object", properties: {
        cart_id: { type: "string" }, product_id: { type: "string" },
        quantity: { type: "integer", minimum: 1, default: 1 } }, required: ["product_id"] } },
    { name: "update_cart_item",
      description: "Change the quantity of an item in the cart. Quantity 0 removes it.",
      inputSchema: { type: "object", properties: {
        cart_id: { type: "string" }, product_id: { type: "string" }, quantity: { type: "integer", minimum: 0 } },
        required: ["cart_id", "product_id", "quantity"] } },
    { name: "view_cart",
      description: "Show cart contents, subtotal, delivery estimate and total in SGD.",
      inputSchema: { type: "object", properties: { cart_id: { type: "string" },
        delivery: { type: "string", enum: ["standard", "next-day", "collect"], default: "standard" } }, required: ["cart_id"] } },
    { name: "checkout_handoff",
      description: "Hand the cart to the shop's own checkout. Returns a link the shopper opens to review, pay and confirm. The agent does not pay or place the order.",
      inputSchema: { type: "object", properties: { cart_id: { type: "string" },
        delivery: { type: "string", enum: ["standard", "next-day", "collect"], default: "standard" } }, required: ["cart_id"] } }
  ];

  function createAdapter({ shop, products, baseUrl = "https://lepak-pantry.example" }) {
    const carts = new Map();
    let cartSeq = 0;
    const money = (n) => Math.round(n * 100) / 100;
    const byId = (id) => products.find((p) => p.id.toLowerCase() === String(id || "").toLowerCase() || p.slug === id);
    const url = (p) => `${baseUrl}/products/${p.slug}`;
    const summary = (p) => ({ product_id: p.id, name: p.name, price_sgd: p.price, category: p.category,
      in_stock: p.stock > 0, halal: p.halal, url: url(p) });

    function search({ query = "", category, max_price, halal_only, in_stock_only, limit = 8 } = {}) {
      const words = String(query).toLowerCase().split(/[^a-z0-9]+/).filter((w) => w && !STOP.has(w));
      let scored = products.map((p) => {
        const hay = [p.name, p.category, p.description, ...p.tags].join(" ").toLowerCase();
        let score = words.length ? 0 : 1;
        for (const w of words) {
          if (p.tags.some((t) => t.split(" ").includes(w))) score += 3;
          else if (p.name.toLowerCase().includes(w)) score += 2;
          else if (hay.includes(w) || (w.endsWith("s") && hay.includes(w.slice(0, -1)))) score += 1;
        }
        return { p, score };
      }).filter((x) => x.score > 0);
      if (category) scored = scored.filter((x) => x.p.category.toLowerCase() === String(category).toLowerCase());
      if (max_price != null) scored = scored.filter((x) => x.p.price <= Number(max_price));
      if (halal_only) scored = scored.filter((x) => x.p.halal === true);
      if (in_stock_only) scored = scored.filter((x) => x.p.stock > 0);
      scored.sort((a, b) => b.score - a.score || a.p.price - b.p.price);
      const lim = Math.max(1, Math.min(20, Number(limit) || 8));
      return { count: scored.length, results: scored.slice(0, lim).map((x) => summary(x.p)) };
    }

    function getCart(id) {
      const c = carts.get(id);
      if (!c) throw new ToolError(`No cart with id ${id}. Call add_to_cart without cart_id to start one.`);
      return c;
    }

    function deliveryFor(code, subtotal) {
      const opts = shop.policies.shipping;
      const o = code === "next-day" ? opts[1] : code === "collect" ? opts[2] : opts[0];
      const fee = o.freeAbove != null && subtotal >= o.freeAbove ? 0 : o.fee;
      return { method: o.method, fee_sgd: fee, note: o.freeAbove ? `Free above S$${o.freeAbove}` : o.area };
    }

    function cartView(c, delivery = "standard") {
      const items = [...c.items.entries()].map(([pid, qty]) => {
        const p = byId(pid);
        return { product_id: p.id, name: p.name, quantity: qty, unit_price_sgd: p.price, line_total_sgd: money(p.price * qty) };
      });
      const subtotal = money(items.reduce((s, i) => s + i.line_total_sgd, 0));
      const d = deliveryFor(delivery, subtotal);
      const warnings = [];
      if (delivery !== "next-day" && items.some((i) => byId(i.product_id).tags.includes("frozen")))
        warnings.push("Cart has frozen items, which ship next-day only.");
      return { cart_id: c.id, items, subtotal_sgd: subtotal, delivery: d, total_sgd: money(subtotal + d.fee_sgd),
        gst_note: shop.pricesIncludeGst ? `Prices include ${shop.gstRate * 100}% GST` : "GST added at checkout", warnings };
    }

    const handlers = {
      search_products: (a) => search(a),
      list_categories: () => {
        const m = {};
        products.forEach((p) => (m[p.category] = (m[p.category] || 0) + 1));
        return { categories: Object.entries(m).map(([name, count]) => ({ name, count })) };
      },
      get_product: ({ product_id }) => {
        const p = byId(product_id);
        if (!p) throw new ToolError(`Unknown product_id ${product_id}. Use search_products to find ids.`);
        return { ...summary(p), description: p.description, stock: p.stock, gtin: p.gtin, tags: p.tags,
          currency: shop.currency, gst_included: shop.pricesIncludeGst };
      },
      get_store_policies: () => ({ shop: shop.name, country: shop.country, currency: shop.currency,
        gst: shop.pricesIncludeGst ? `Prices include ${shop.gstRate * 100}% GST` : "GST added at checkout",
        delivery: shop.policies.shipping, returns: shop.policies.returns,
        payment_methods: shop.policies.payment, guest_checkout: shop.policies.guestCheckout }),
      add_to_cart: ({ cart_id, product_id, quantity = 1 }) => {
        const p = byId(product_id);
        if (!p) throw new ToolError(`Unknown product_id ${product_id}.`);
        if (p.stock <= 0) throw new ToolError(`${p.name} is sold out.`);
        let c = cart_id ? getCart(cart_id) : null;
        if (!c) { c = { id: `cart_${(++cartSeq).toString().padStart(4, "0")}`, items: new Map() }; carts.set(c.id, c); }
        const q = (c.items.get(p.id) || 0) + Math.max(1, Number(quantity) || 1);
        if (q > p.stock) throw new ToolError(`Only ${p.stock} of ${p.name} left.`);
        c.items.set(p.id, q);
        return cartView(c);
      },
      update_cart_item: ({ cart_id, product_id, quantity }) => {
        const c = getCart(cart_id); const p = byId(product_id);
        if (!p || !c.items.has(p.id)) throw new ToolError(`${product_id} is not in the cart.`);
        if (Number(quantity) <= 0) c.items.delete(p.id);
        else if (quantity > p.stock) throw new ToolError(`Only ${p.stock} of ${p.name} left.`);
        else c.items.set(p.id, Number(quantity));
        return cartView(c);
      },
      view_cart: ({ cart_id, delivery }) => cartView(getCart(cart_id), delivery),
      checkout_handoff: ({ cart_id, delivery = "standard" }) => {
        const c = getCart(cart_id);
        if (!c.items.size) throw new ToolError("Cart is empty.");
        const view = cartView(c, delivery);
        const lines = [...c.items.entries()].map(([pid, q]) => `${pid}:${q}`).join(",");
        return { ...view,
          checkout_url: `${baseUrl}/checkout/handoff?items=${encodeURIComponent(lines)}&delivery=${delivery}`,
          next_step: "Give this link to the shopper. They review the cart, pay (e.g. PayNow or card) and confirm on the shop's own checkout. No order exists until they do.",
          platform_note: "On Shopify this link would be a cart permalink (/cart/<variant_id>:<qty>,...); on WooCommerce an add-to-cart URL. The shop's normal checkout, payments and order emails are unchanged." };
      }
    };

    function callTool(name, args) {
      const h = handlers[name];
      if (!h) throw new ToolError(`Unknown tool ${name}`);
      return h(args || {});
    }
    return { tools: TOOLS, callTool, search, byId, url };
  }

  class ToolError extends Error {}
  const STOP = new Set(["a","an","the","for","and","or","of","to","in","with","some","any","me","i","want","need","show","find","under","below","less","than","something","things","stuff","good","nice","please","items","products","buy","sgd","s"]);

  return { createAdapter, TOOLS, ToolError };
});
