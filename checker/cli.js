#!/usr/bin/env node
// Agent-readiness check for a shop URL. Reads public pages only (GET), at most ~14 requests, one at a time.
//   node checker/cli.js https://yourshop.sg [--product https://yourshop.sg/products/x] [--json]
const { score, parseRobots, isBlocked } = require("./core");

const UA = "AgentReadyCheck/0.1 (prototype readiness checker; reads public pages only)";
const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith("--") && args[args.indexOf(a) - 1] !== "--product");
const productArg = args.includes("--product") ? args[args.indexOf("--product") + 1] : null;
const asJson = args.includes("--json");
if (require.main === module && !target) { console.error("Usage: node checker/cli.js <shop url> [--product <product url>] [--json]"); process.exit(1); }

async function get(url, { accept = "*/*", max = 1_500_000 } = {}) {
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 12000);
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: accept }, redirect: "follow", signal: ctl.signal });
    clearTimeout(t);
    if (!r.ok) return null;
    const body = (await r.text()).slice(0, max);
    return { body, url: r.url, type: r.headers.get("content-type") || "" };
  } catch (e) { return null; }
}

async function collect(start) {
  const base = new URL(start.startsWith("http") ? start : "https://" + start);
  const origin = base.origin; const abs = (p) => new URL(p, origin).href;
  const files = { url: origin, wellKnown: {} };
  const home = await get(origin + "/", { accept: "text/html" });
  if (!home) throw new Error(`Could not load ${origin}/`);
  files.homepage = home.body;
  const robotsRes = await get(abs("/robots.txt"), { accept: "text/plain" });
  files.robots = robotsRes && !/^\s*</.test(robotsRes.body) ? robotsRes.body : null;
  const robots = parseRobots(files.robots || "");
  const allowed = (u) => !isBlocked(robots, "AgentReadyCheck", new URL(u).pathname);

  const llms = await get(abs("/llms.txt"), { accept: "text/plain" });
  files.llms = llms && !/html/i.test(llms.type) ? llms.body : null;

  // Sitemap: robots line first, then /sitemap.xml; follow one level of sitemap index, preferring product sitemaps.
  let sm = null;
  for (const u of [...robots.sitemaps, abs("/sitemap.xml")]) { sm = await get(u, { accept: "application/xml" }); if (sm && /<(urlset|sitemapindex)/i.test(sm.body)) break; sm = null; }
  if (sm && /<sitemapindex/i.test(sm.body)) {
    const locs = [...sm.body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]);
    const pick = locs.find((l) => /product/i.test(l)) || locs[0];
    const child = pick && (await get(pick, { accept: "application/xml" }));
    files.sitemap = child ? child.body : sm.body;
  } else files.sitemap = sm ? sm.body : null;

  // A product page to test.
  let productUrl = productArg;
  if (!productUrl && files.sitemap) productUrl = [...files.sitemap.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1]).find((l) => /\/products?\/[^/]+/i.test(l));
  if (!productUrl) { const m = home.body.match(/href=["']([^"']*\/products?\/[^"'#?]+)["']/i); if (m) productUrl = abs(m[1]); }
  if (productUrl && allowed(productUrl)) { const pp = await get(productUrl, { accept: "text/html" }); if (pp) { files.productPage = pp.body; files.productUrl = pp.url; } }

  // Catalogue feed: Shopify, WooCommerce Store API, or a generic /products.json.
  for (const [kind, path] of [["products.json", "/products.json?limit=10"], ["WooCommerce Store API", "/wp-json/wc/store/v1/products?per_page=10"]]) {
    if (!allowed(abs(path))) continue;
    const r = await get(abs(path), { accept: "application/json" });
    if (r && /^\s*[{\[]/.test(r.body)) { files.feed = { kind, body: r.body }; break; }
  }
  if (!files.feed) { const m = home.body.match(/<link[^>]+type=["']application\/(rss|atom)\+xml["'][^>]+href=["']([^"']+)/i); if (m) { const r = await get(abs(m[2])); if (r) files.feed = { kind: "RSS/Atom", body: r.body }; } }

  // Agent discovery files.
  const wk = async (path) => { const r = await get(abs(path), { accept: "application/json" }); return r && /^\s*[{\[]/.test(r.body) ? r.body : null; };
  files.wellKnown.aiCatalog = await wk("/.well-known/ai-catalog.json");
  files.wellKnown.mcp = (await wk("/.well-known/mcp/server-card.json")) || (await wk("/mcp/server-card"));
  files.wellKnown.ucp = await wk("/.well-known/ucp");
  files.wellKnown.openapi = await wk("/openapi.json");
  return files;
}

function print(r) {
  const bar = (p, m) => "█".repeat(Math.round((p / m) * 10)).padEnd(10, "░");
  console.log(`\nAgent-readiness: ${r.url}${r.platform ? `  (looks like ${r.platform})` : ""}`);
  console.log(`Score ${r.score}/100 · ${r.grade}\n`);
  for (const c of r.checks) {
    console.log(`${bar(c.points, c.max)} ${String(c.points).padStart(2)}/${c.max}  ${c.title}`);
    c.found.forEach((x) => console.log(`             ${x}`));
  }
  if (r.topFixes.length) {
    console.log("\nFix these first:");
    r.topFixes.forEach((f, i) => console.log(` ${i + 1}. (+${f.gain}) ${f.text}`));
  }
  console.log("");
}

module.exports = { collect };
if (require.main === module) collect(target).then((files) => { const r = score(files); asJson ? console.log(JSON.stringify(r, null, 2)) : print(r); })
  .catch((e) => { console.error(e.message); process.exit(2); });
