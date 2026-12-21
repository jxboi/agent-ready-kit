// Demo storefront + agent adapter, no dependencies.
//   node adapter/server.js            -> http://localhost:8080  (shop with the kit attached)
//   node adapter/server.js --before   -> http://localhost:8081  (same shop before the kit, for comparison)
// Exposes: storefront pages with JSON-LD, robots.txt, sitemap.xml, llms.txt, /products.json,
// REST tools at /api/tools/<name>, MCP (Streamable HTTP, JSON responses) at /mcp,
// and discovery files at /.well-known/ai-catalog.json and /mcp/server-card.
const http = require("http");
const { shop, products } = require("./data");
const { createAdapter, ToolError } = require("./core");

const BEFORE = process.argv.includes("--before");
const PORT = Number(process.env.PORT || (BEFORE ? 8081 : 8080));
const BASE = process.env.BASE_URL || `http://localhost:${PORT}`;
const adapter = createAdapter({ shop, products, baseUrl: BASE });
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26"];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const page = (title, body, head = "") => `<!DOCTYPE html><html lang="en-SG"><head><meta charset="utf-8"><title>${esc(title)}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">${head}
<style>body{font-family:system-ui,sans-serif;max-width:760px;margin:2rem auto;padding:0 1rem;color:#222}a{color:#0b6e4f}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:1rem}.card{border:1px solid #ddd;border-radius:8px;padding:.8rem}footer{margin-top:3rem;font-size:.9rem;color:#555}</style></head>
<body><header><a href="/"><strong>${esc(shop.name)}</strong></a> · <a href="/cart">Cart</a></header>${body}${footer()}</body></html>`;
const footer = () => BEFORE
  ? `<footer>© Lepak Pantry (demo shop, not a real business)</footer>`
  : `<footer><a href="/policies/shipping">Delivery</a> · <a href="/policies/returns">Returns</a> · We accept PayNow, Visa, Mastercard, Apple Pay and Google Pay. Guest checkout welcome.<br>Demo shop, not a real business.</footer>`;
const price = (p) => BEFORE ? `$${p.price.toFixed(2)}` : `S$${p.price.toFixed(2)}`;

function productLd(p) {
  return { "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.description,
    sku: p.id, gtin13: p.gtin, brand: { "@type": "Brand", name: "Lepak Pantry" }, image: `${BASE}/img/${p.slug}.jpg`,
    category: p.category, url: adapter.url(p),
    offers: { "@type": "Offer", price: p.price.toFixed(2), priceCurrency: "SGD", url: adapter.url(p),
      availability: p.stock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      shippingDetails: { "@type": "OfferShippingDetails", shippingDestination: { "@type": "DefinedRegion", addressCountry: "SG" } } } };
}

function llmsTxt() {
  const cats = [...new Set(products.map((p) => p.category))];
  return `# ${shop.name}

> ${shop.tagline}. Online shop delivering within Singapore. Prices in SGD, including ${shop.gstRate * 100}% GST.

AI agents can search, check stock, build a cart and hand the shopper a checkout link through our agent connection: ${BASE}/mcp (MCP) or ${BASE}/api/tools (REST). See ${BASE}/.well-known/ai-catalog.json.

## Catalogue
- [All products as JSON](${BASE}/products.json): name, price, stock, halal status, link
${cats.map((c) => `- [${c}](${BASE}/collections/${c.toLowerCase().replace(/[^a-z]+/g, "-")})`).join("\n")}

## Delivery, returns, payment
${shop.policies.shipping.map((s) => `- ${s.method}: S$${s.fee}${s.freeAbove ? `, free above S$${s.freeAbove}` : ""} (${s.area})`).join("\n")}
- Returns: ${shop.policies.returns}
- Payment: ${shop.policies.payment.join(", ")}. Guest checkout available.
- Halal: products are labelled; items containing pork are marked.
`;
}

const robots = () => BEFORE
  ? `User-agent: *\nDisallow: /cart\nDisallow: /checkout\n\nUser-agent: GPTBot\nUser-agent: ChatGPT-User\nUser-agent: PerplexityBot\nDisallow: /\n`
  : `# AI assistants welcome. Model-training crawlers are opted out (shop's choice).\nUser-agent: *\nDisallow: /checkout\n\nUser-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n\nSitemap: ${BASE}/sitemap.xml\n`;

const sitemap = () => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n<url><loc>${BASE}/</loc></url>\n` +
  products.map((p) => `<url><loc>${adapter.url(p)}</loc>${BEFORE ? "" : "<lastmod>2026-12-15</lastmod>"}</url>`).join("\n") + "\n</urlset>\n";

const aiCatalog = () => ({ name: shop.name, description: shop.tagline, url: BASE,
  services: [
    { type: "mcp", name: "Lepak Pantry shopping tools", serverCard: `${BASE}/mcp/server-card`, endpoint: `${BASE}/mcp` },
    { type: "rest", name: "Lepak Pantry tools (REST)", endpoint: `${BASE}/api/tools` },
    { type: "feed", name: "Product feed", url: `${BASE}/products.json` }
  ], _note: "Demo discovery file. Field names follow the draft AI Catalog idea loosely; check the current spec before production." });

const serverCard = () => ({ name: "sg.example.lepak-pantry/shop", title: shop.name, version: "0.1.0",
  description: "Search the catalogue, check stock and delivery, build a cart and hand off to the shop's checkout. Never takes payment.",
  websiteUrl: BASE, remotes: [{ type: "streamable-http", url: `${BASE}/mcp`, supportedProtocolVersions: PROTOCOLS }] });

function rpc(msg) {
  const { id, method, params } = msg;
  const ok = (result) => ({ jsonrpc: "2.0", id, result });
  const err = (code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });
  if (method === "initialize") {
    const v = PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOLS[0];
    return ok({ protocolVersion: v, capabilities: { tools: {} }, serverInfo: { name: "lepak-pantry-demo", version: "0.1.0" },
      instructions: "Demo Singapore shop. Prices in SGD incl. GST. Use checkout_handoff to give the shopper a link; you cannot pay or place orders." });
  }
  if (method === "ping") return ok({});
  if (method === "tools/list") return ok({ tools: adapter.tools });
  if (method === "tools/call") {
    try {
      const out = adapter.callTool(params?.name, params?.arguments);
      return ok({ content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: out });
    } catch (e) {
      if (e instanceof ToolError) return ok({ content: [{ type: "text", text: e.message }], isError: true });
      return err(-32603, "Internal error");
    }
  }
  return err(-32601, `Method not found: ${method}`);
}

function send(res, code, body, type = "text/html; charset=utf-8", extra = {}) {
  res.writeHead(code, { "Content-Type": type, "Access-Control-Allow-Origin": "*", ...extra });
  res.end(typeof body === "string" ? body : JSON.stringify(body, null, 2));
}
const json = (res, body, code = 200) => send(res, code, body, "application/json");
const readBody = (req) => new Promise((ok) => { let b = ""; req.on("data", (d) => (b += d)); req.on("end", () => ok(b)); });

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, BASE); const p = u.pathname;
  if (req.method === "OPTIONS") return send(res, 204, "", "text/plain", { "Access-Control-Allow-Headers": "content-type, mcp-protocol-version, mcp-session-id", "Access-Control-Allow-Methods": "GET, POST" });

  if (p === "/") return send(res, 200, page(shop.name, `<h1>${esc(shop.tagline)}</h1><div class="grid">${products.map((x) =>
    `<div class="card"><a href="/products/${x.slug}">${esc(x.name)}</a><br>${price(x)}${x.stock ? "" : " · Sold out"}</div>`).join("")}</div>`));
  if (p.startsWith("/products/")) {
    const x = products.find((q) => q.slug === p.slice(10));
    if (!x) return send(res, 404, page("Not found", "<h1>Not found</h1>"));
    const ld = BEFORE ? "" : `<script type="application/ld+json">${JSON.stringify(productLd(x))}</script>`;
    const buy = BEFORE
      ? `<div class="btn" onclick="addItem('${x.id}')">ADD</div><script>function addItem(){/* app-only cart */}</script>`
      : `<form method="post" action="/cart/add"><input type="hidden" name="id" value="${x.id}"><input type="number" name="qty" value="1" min="1"><button type="submit" name="add-to-cart">Add to cart</button></form>`;
    return send(res, 200, page(x.name, `<h1>${esc(x.name)}</h1><p>${price(x)} ${x.stock ? "" : "· Sold out"}</p><p>${esc(x.description)}</p>${x.halal === true ? "<p>Halal-certified ingredients</p>" : x.halal === false ? "<p>Contains pork</p>" : ""}${buy}`, ld));
  }
  if (p === "/cart") return send(res, 200, page("Cart", "<h1>Cart</h1><p>Your cart is empty.</p>"));
  if (p.startsWith("/policies/") && !BEFORE) return send(res, 200, page("Policy", `<h1>${esc(p.slice(10))}</h1><pre>${esc(JSON.stringify(shop.policies, null, 2))}</pre>`));
  if (p === "/checkout/handoff") {
    const items = (u.searchParams.get("items") || "").split(",").filter(Boolean).map((s) => { const [id, q] = s.split(":"); return { p: adapter.byId(id), q: Number(q) || 1 }; }).filter((i) => i.p);
    const sub = items.reduce((s, i) => s + i.p.price * i.q, 0);
    return send(res, 200, page("Checkout", `<h1>Review your order</h1><p>An assistant prepared this cart for you. Nothing has been ordered or paid yet.</p><ul>${items.map((i) => `<li>${i.q} × ${esc(i.p.name)}: S$${(i.p.price * i.q).toFixed(2)}</li>`).join("")}</ul><p><strong>Subtotal S$${sub.toFixed(2)}</strong> (delivery: ${esc(u.searchParams.get("delivery") || "standard")})</p><p><button disabled>Pay with PayNow / card (demo, disabled)</button></p>`));
  }
  if (p === "/robots.txt") return send(res, 200, robots(), "text/plain");
  if (p === "/sitemap.xml") return send(res, 200, sitemap(), "application/xml");
  if (BEFORE) return send(res, 404, page("Not found", "<h1>Page not found</h1>"));

  // ----- kit-only endpoints -----
  if (p === "/llms.txt") return send(res, 200, llmsTxt(), "text/plain; charset=utf-8");
  if (p === "/products.json") return json(res, { products: products.map((x) => ({ ...adapter.callTool("get_product", { product_id: x.id }) })) });
  if (p === "/.well-known/ai-catalog.json") return json(res, aiCatalog());
  if (p === "/mcp/server-card" || p === "/.well-known/mcp/server-card.json") return json(res, serverCard());
  if (p === "/api/tools" && req.method === "GET") return json(res, { tools: adapter.tools, call: "POST /api/tools/<name> with JSON arguments" });
  if (p.startsWith("/api/tools/") && req.method === "POST") {
    let args = {}; try { args = JSON.parse((await readBody(req)) || "{}"); } catch (e) { return json(res, { error: "Body must be JSON" }, 400); }
    try { return json(res, adapter.callTool(p.slice(11), args)); }
    catch (e) { return json(res, { error: e instanceof ToolError ? e.message : "Internal error" }, e instanceof ToolError ? 400 : 500); }
  }
  if (p === "/mcp") {
    if (req.method === "GET") return send(res, 405, "", "text/plain", { Allow: "POST" });
    if (req.method !== "POST") return send(res, 405, "", "text/plain");
    let msg; try { msg = JSON.parse(await readBody(req)); } catch (e) { return json(res, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400); }
    const batch = Array.isArray(msg) ? msg : [msg];
    const replies = batch.filter((m) => m.id !== undefined).map(rpc);
    if (!replies.length) return send(res, 202, "", "text/plain");
    return json(res, Array.isArray(msg) ? replies : replies[0]);
  }
  return send(res, 404, page("Not found", "<h1>Page not found</h1>"));
});

server.listen(PORT, () => console.log(`${shop.name} ${BEFORE ? "(before kit)" : "(with kit)"} at ${BASE}`));
