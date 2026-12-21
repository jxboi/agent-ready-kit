// Agent-readiness scoring. Pure function over files already fetched from a shop,
// so it runs the same in the CLI (live fetch) and in the browser demo (fixtures or pasted files).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.ReadinessCheck = factory();
})(typeof self !== "undefined" ? self : this, function () {

  // AI user agents, grouped by what blocking them costs the shop.
  const AGENTS = {
    shopping: ["ChatGPT-User", "Claude-User", "Perplexity-User"],        // fetch pages when a person asks an assistant
    search: ["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot"],      // build the index assistants answer from
    training: ["GPTBot", "ClaudeBot", "Google-Extended", "CCBot", "Applebot-Extended"] // model training; blocking is a business choice
  };

  // ---------- robots.txt ----------
  function parseRobots(txt) {
    const groups = []; let cur = null; let lastWasAgent = false; const sitemaps = [];
    for (let line of String(txt || "").split(/\r?\n/)) {
      line = line.replace(/#.*/, "").trim(); if (!line) continue;
      const m = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/); if (!m) continue;
      const k = m[1].toLowerCase(), v = m[2].trim();
      if (k === "user-agent") {
        if (!lastWasAgent || !cur) { cur = { agents: [], rules: [] }; groups.push(cur); }
        cur.agents.push(v.toLowerCase()); lastWasAgent = true;
      } else {
        lastWasAgent = false;
        if (k === "sitemap") sitemaps.push(v);
        else if ((k === "allow" || k === "disallow") && cur) cur.rules.push({ allow: k === "allow", path: v });
      }
    }
    return { groups, sitemaps };
  }
  function isBlocked(robots, agent, path) {
    const a = agent.toLowerCase();
    let g = robots.groups.filter((x) => x.agents.includes(a));
    if (!g.length) g = robots.groups.filter((x) => x.agents.includes("*"));
    const rules = g.flatMap((x) => x.rules).filter((r) => r.path !== "" || !r.allow);
    let best = null;
    for (const r of rules) {
      if (r.path === "") continue; // "Disallow:" with no path allows all
      const re = new RegExp("^" + r.path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$"));
      if (re.test(path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
    }
    return !!best && !best.allow;
  }

  // ---------- HTML helpers ----------
  function jsonLdBlocks(html) {
    const out = [];
    const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi; let m;
    while ((m = re.exec(html || ""))) {
      try { const j = JSON.parse(m[1].trim()); flatten(j, out); } catch (e) { out.push({ __invalid: true }); }
    }
    return out;
  }
  function flatten(j, out) {
    if (Array.isArray(j)) return j.forEach((x) => flatten(x, out));
    if (j && typeof j === "object") { out.push(j); if (j["@graph"]) flatten(j["@graph"], out); }
  }
  const typeIs = (o, t) => [].concat(o["@type"] || []).some((x) => String(x).toLowerCase() === t);
  const links = (html) => [...String(html || "").matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ href: m[1], text: m[2].replace(/<[^>]+>/g, " ").trim() }));
  const text = (html) => String(html || "").replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

  function detectPlatform(html) {
    const h = String(html || "");
    if (/cdn\.shopify\.com|Shopify\.theme|myshopify\.com/i.test(h)) return "Shopify";
    if (/woocommerce|wp-content\/plugins\/woocommerce/i.test(h)) return "WooCommerce";
    if (/wixstatic\.com|wix\.com/i.test(h)) return "Wix";
    if (/squarespace/i.test(h)) return "Squarespace";
    if (/bigcommerce/i.test(h)) return "BigCommerce";
    if (/shopline/i.test(h)) return "SHOPLINE";
    return null;
  }

  // ---------- scoring ----------
  // files: { url, homepage, robots, llms, sitemap, productPage, productUrl, feed:{kind,body}, wellKnown:{aiCatalog, ucp, mcp, openapi} }
  // Missing file = null/undefined. Bodies are strings.
  function score(files) {
    const f = files || {};
    const platform = detectPlatform((f.homepage || "") + (f.productPage || ""));
    const checks = [];
    const add = (c) => checks.push(c);
    const on = (p, tip) => (platform === p ? ` On ${p}: ${tip}` : "");

    // 1. Agent access in robots.txt (15)
    {
      const c = { id: "robots", title: "AI assistants are allowed in", max: 15, points: 0, found: [], fixes: [] };
      if (!f.robots) {
        c.points = 11; c.found.push("No robots.txt, so nothing is blocked, but agents get no pointers to your sitemap.");
        c.fixes.push({ gain: 4, text: "Add a robots.txt that allows AI assistants and points to your sitemap with a 'Sitemap:' line." });
      } else {
        const r = parseRobots(f.robots);
        const productPath = f.productUrl ? safePath(f.productUrl) : "/products/";
        const blockedShop = AGENTS.shopping.filter((a) => isBlocked(r, a, "/") || isBlocked(r, a, productPath));
        const blockedSearch = AGENTS.search.filter((a) => isBlocked(r, a, "/") || isBlocked(r, a, productPath));
        const blockedTrain = AGENTS.training.filter((a) => isBlocked(r, a, "/"));
        c.points = 15 - blockedShop.length * 3 - blockedSearch.length * 2;
        if (blockedShop.length) {
          c.found.push(`Blocks assistants that visit on a shopper's behalf: ${blockedShop.join(", ")}.`);
          c.fixes.push({ gain: blockedShop.length * 3, text: `Unblock ${blockedShop.join(", ")}. These only visit when a person asks an assistant about your shop, so blocking them turns away buyers.` });
        }
        if (blockedSearch.length) {
          c.found.push(`Blocks AI search indexers: ${blockedSearch.join(", ")}.`);
          c.fixes.push({ gain: blockedSearch.length * 2, text: `Unblock ${blockedSearch.join(", ")} so your products can appear in AI search answers.` + on("Shopify", "edit robots.txt.liquid in your theme.") });
        }
        if (blockedTrain.length) c.found.push(`Blocks model-training crawlers (${blockedTrain.join(", ")}). That is a fair business choice and does not stop shopping assistants, so it costs no points.`);
        if (!blockedShop.length && !blockedSearch.length) c.found.push("Shopping assistants and AI search crawlers can read your shop.");
        if (!r.sitemaps.length) { c.points -= 2; c.fixes.push({ gain: 2, text: "Add a 'Sitemap: https://yourshop/sitemap.xml' line to robots.txt so agents find every product." }); }
        c.points = Math.max(0, c.points);
      }
      add(c);
    }

    // 2. Sitemap (10)
    {
      const c = { id: "sitemap", title: "Every product can be found (sitemap)", max: 10, points: 0, found: [], fixes: [] };
      if (!f.sitemap) {
        c.found.push("No sitemap found.");
        c.fixes.push({ gain: 10, text: "Publish /sitemap.xml listing every product page. Most shop platforms can switch this on." + on("WooCommerce", "Yoast or Rank Math generate one.") });
      } else {
        c.points += 5;
        const productish = /\/products?\/|product|item|shop\//i.test(f.sitemap.replace(/<\?xml[^>]*>/, "").match(/<loc>[^<]+<\/loc>/gi)?.join(" ") || "");
        if (productish) { c.points += 4; c.found.push("Sitemap found and it lists product pages."); }
        else { c.found.push("Sitemap found, but no product pages in it."); c.fixes.push({ gain: 4, text: "Make sure product pages are in your sitemap, not just blog and info pages." }); }
        if (/<lastmod>/i.test(f.sitemap)) c.points += 1; else c.fixes.push({ gain: 1, text: "Add <lastmod> dates so agents know which products changed." });
      }
      add(c);
    }

    // 3. llms.txt (10)
    {
      const c = { id: "llms", title: "A plain guide for AI (llms.txt)", max: 10, points: 0, found: [], fixes: [] };
      const t = f.llms && !/^\s*</.test(f.llms) ? f.llms : null; // HTML 404 pages are not llms.txt
      if (!t) {
        c.found.push("No /llms.txt.");
        c.fixes.push({ gain: 10, text: "Add /llms.txt: a short plain-text page that says what you sell, links your main categories, and states delivery, returns and payment options. This kit can generate one from your catalogue." });
      } else {
        c.points += 5; c.found.push("llms.txt found.");
        if (/^#\s+\S/m.test(t)) c.points += 1; else c.fixes.push({ gain: 1, text: "Start llms.txt with a '# Shop name' heading." });
        if (/\]\(https?:\/\/[^)]+\)/.test(t)) c.points += 2; else c.fixes.push({ gain: 2, text: "Link to your category or product feed pages from llms.txt." });
        if (/deliver|shipping|return|refund|paynow|payment/i.test(t)) c.points += 2; else c.fixes.push({ gain: 2, text: "Say how delivery, returns and payment work in llms.txt, so assistants can answer shoppers without guessing." });
      }
      add(c);
    }

    // 4. Structured product data (25)
    {
      const c = { id: "productData", title: "Product pages are machine-readable", max: 25, points: 0, found: [], fixes: [] };
      if (!f.productPage) {
        c.found.push("Could not find a product page to test.");
        c.fixes.push({ gain: 25, text: "Make product pages reachable from your homepage or sitemap so agents can find them." });
      } else {
        const blocks = jsonLdBlocks(f.productPage);
        const prod = blocks.find((b) => typeIs(b, "product") || typeIs(b, "productgroup"));
        if (blocks.some((b) => b.__invalid)) c.fixes.push({ gain: 0, text: "One block of structured data is broken JSON and will be ignored. Check it with Google's Rich Results Test." });
        if (!prod) {
          if (/itemtype=["']https?:\/\/schema\.org\/Product/i.test(f.productPage)) {
            c.points = 8; c.found.push("Product data is in older microdata format only.");
            c.fixes.push({ gain: 17, text: "Add schema.org Product data as JSON-LD (a script block in the page). Agents read it far more reliably than microdata." });
          } else {
            c.found.push("No structured product data on the product page. An agent must guess the price and stock from the page layout.");
            c.fixes.push({ gain: 25, text: "Add schema.org Product data (JSON-LD) to every product page with name, price, currency, stock status, SKU or barcode, brand and image." + on("Shopify", "most current themes include it; check yours wasn't removed.") + on("WooCommerce", "WooCommerce adds it by default; check a plugin isn't stripping it.") });
          }
        } else {
          c.points = 10;
          const offers = [].concat(prod.offers || (prod.hasVariant ? [].concat(prod.hasVariant)[0]?.offers : []) || []);
          const o = offers[0] || {};
          const o2 = o.offers ? [].concat(o.offers)[0] : o; // AggregateOffer
          const fields = [
            ["name", !!prod.name, 2, "product name"],
            ["price", o2.price != null || o2.lowPrice != null || o.lowPrice != null, 3, "price"],
            ["currency", !!(o2.priceCurrency || o.priceCurrency), 2, "currency (SGD)"],
            ["availability", !!(o2.availability || o.availability), 3, "stock status (availability)"],
            ["id", !!(prod.sku || prod.gtin || prod.gtin13 || prod.gtin12 || prod.gtin8 || prod.mpn), 2, "SKU or barcode (GTIN)"],
            ["image", !!prod.image, 1, "image"],
            ["brand", !!prod.brand, 1, "brand"],
            ["description", !!prod.description, 1, "description"]
          ];
          const missing = [];
          for (const [, ok, pts, label] of fields) { if (ok) c.points += pts; else missing.push([label, pts]); }
          c.found.push(`Product data found (JSON-LD)${missing.length ? ", but missing: " + missing.map((m) => m[0]).join(", ") : " with all key fields"}.`);
          if (missing.length) c.fixes.push({ gain: missing.reduce((s, m) => s + m[1], 0), text: `Add the missing fields to your product data: ${missing.map((m) => m[0]).join(", ")}. Agents use these to compare and to check stock before sending a shopper to you.` });
          const cur = o2.priceCurrency || o.priceCurrency;
          if (cur && cur !== "SGD") c.found.push(`Prices are marked in ${cur}, not SGD.`);
        }
      }
      add(c);
    }

    // 5. Machine-readable catalogue (15)
    {
      const c = { id: "feed", title: "Whole catalogue in one readable feed", max: 15, points: 0, found: [], fixes: [] };
      const feed = f.feed;
      if (feed && feed.body) {
        let n = 0; try { const j = JSON.parse(feed.body); n = (Array.isArray(j) ? j : j.products || j.items || []).length; } catch (e) { n = (feed.body.match(/<item>|<entry>/gi) || []).length; }
        if (n > 0) { c.points = 15; c.found.push(`Catalogue feed found (${feed.kind}), ${n} products in the first page.`); }
        else { c.points = 5; c.found.push(`A feed exists (${feed.kind}) but it had no products.`); c.fixes.push({ gain: 10, text: "Your product feed is empty or locked. Make it public and list your products." }); }
      } else {
        c.found.push("No public product feed found.");
        c.fixes.push({ gain: 15, text: "Publish one public feed of all products (JSON or a Google Merchant-style feed) with price, stock and link. Agents can then read your range in one request instead of crawling page by page." + on("Shopify", "/products.json is on by default; check an app or password page isn't blocking it.") + on("WooCommerce", "enable the Store API (/wp-json/wc/store/v1/products), which ships with WooCommerce.") });
      }
      add(c);
    }

    // 6. Checkout path (15)
    {
      const c = { id: "checkout", title: "Clear path to buy", max: 15, points: 0, found: [], fixes: [] };
      const pp = f.productPage || ""; const all = pp + (f.homepage || "");
      const ls = links(all); const t = text(all);
      const cartForm = /<form[^>]+action=["'][^"']*(cart|basket|checkout)[^"']*["']|name=["']add-to-cart["']|\?add-to-cart=/i.test(pp);
      const cartLink = ls.some((l) => /\/(cart|basket|checkout)\b/i.test(l.href));
      if (cartForm) { c.points += 5; c.found.push("Product page has a plain add-to-cart form."); }
      else {
        c.points += cartLink ? 2 : 0;
        c.found.push(cartLink ? "A cart page is linked, but the add-to-cart button needs scripts to work." : "No add-to-cart form or cart link found.");
        c.fixes.push({ gain: cartLink ? 3 : 5, text: "Give the add-to-cart button a plain form (or an add-to-cart link) behind it. Buttons that only work through scripts are hard for agents to follow." });
      }
      const sgd = /S\$\s?\d|SGD/i.test(t) || /"priceCurrency"\s*:\s*"SGD"/.test(pp);
      if (sgd) { c.points += 3; c.found.push("Prices shown in SGD."); }
      else c.fixes.push({ gain: 3, text: "Show prices with the currency (S$ or SGD) so agents don't have to guess." });
      const ship = ls.some((l) => /shipping|delivery/i.test(l.href + " " + l.text)); const ret = ls.some((l) => /return|refund|exchange/i.test(l.href + " " + l.text));
      c.points += (ship ? 2 : 0) + (ret ? 2 : 0);
      if (ship && ret) c.found.push("Delivery and returns pages are linked.");
      else c.fixes.push({ gain: (ship ? 0 : 2) + (ret ? 0 : 2), text: `Link your ${[!ship && "delivery", !ret && "returns"].filter(Boolean).join(" and ")} policy from every page. Shoppers ask assistants about these before buying.` });
      const pay = /paynow|visa|mastercard|apple pay|google pay|grabpay|atome|guest checkout/i.test(t);
      if (pay) { c.points += 3; c.found.push("Payment options are stated."); }
      else c.fixes.push({ gain: 3, text: "Say which payments you accept (PayNow, cards and so on) and whether guest checkout works." });
      if (/g-recaptcha|hcaptcha|cf-turnstile/i.test(pp)) c.found.push("A CAPTCHA is on the product page. It may stop agents from adding to cart; keep it at payment, not browsing.");
      add(c);
    }

    // 7. Agent connection: AI catalog, MCP, UCP, OpenAPI (10)
    {
      const c = { id: "agentApi", title: "A direct connection for agents", max: 10, points: 0, found: [], fixes: [] };
      const w = f.wellKnown || {}; const ok = (b) => b && /^\s*[{\[]/.test(b);
      if (ok(w.aiCatalog)) { c.points += 4; c.found.push("AI catalog published (/.well-known/ai-catalog.json)."); }
      if (ok(w.mcp)) { c.points += 3; c.found.push("MCP server card found, so agents can connect and call shop tools."); }
      if (ok(w.ucp)) { c.points += 3; c.found.push("Universal Commerce Protocol profile found (/.well-known/ucp)."); }
      if (ok(w.openapi)) { c.points += 2; c.found.push("OpenAPI description found."); }
      c.points = Math.min(10, c.points);
      if (!c.points) {
        c.found.push("No agent connection published. This is normal today, and the cheapest way to stand out.");
        c.fixes.push({ gain: 10, text: "Attach an agent adapter (like the sample in this kit) beside your shop. It gives assistants search, product details and a cart that hands off to your normal checkout, and you advertise it at /.well-known/ai-catalog.json." });
      } else if (c.points < 10) {
        const miss = [!ok(w.aiCatalog) && "an AI catalog", !ok(w.mcp) && "an MCP server card", !ok(w.ucp) && "a Universal Commerce Protocol profile (Google's agent checkout)", !ok(w.openapi) && "an OpenAPI description"].filter(Boolean);
        c.fixes.push({ gain: 10 - c.points, text: `Optional extra reach: publish ${miss.join(", or ")}, so more kinds of agents can connect.` });
      }
      add(c);
    }

    const total = checks.reduce((s, c) => s + c.points, 0);
    const grade = total >= 80 ? "Agent-ready" : total >= 55 ? "Partly ready" : "Hard for agents to use";
    const fixes = checks.flatMap((c) => c.fixes.map((x) => ({ ...x, area: c.title }))).filter((x) => x.gain > 0).sort((a, b) => b.gain - a.gain);
    return { url: f.url || null, platform, score: total, max: 100, grade, checks, topFixes: fixes.slice(0, 5) };
  }

  function safePath(u) { try { return new URL(u).pathname; } catch (e) { return "/products/"; } }

  return { score, parseRobots, isBlocked, jsonLdBlocks, detectPlatform, AGENTS };
});
