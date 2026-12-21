# Agent-ready shop kit (prototype)

Two parts, plain Node.js 18+, no packages to install.

1. **Readiness check** (`checker/`): give it a shop URL, get a score out of 100 and plain-language fixes.
   `node checker/cli.js https://yourshop.sg` (add `--json` for machine output, `--product <url>` to pick the product page).
   Reads public pages only with GET, about 14 requests, one at a time, and skips paths robots.txt disallows.
2. **Agent adapter** (`adapter/`): exposes a demo shop's catalogue to agents with eight tools:
   search_products, list_categories, get_product, get_store_policies, add_to_cart, update_cart_item, view_cart, checkout_handoff.
   The hand-off returns a link to the shop's own checkout; the adapter never takes payment or places orders.
   - `node adapter/server.js` : demo storefront with the kit on :8080 (pages with JSON-LD, robots.txt, sitemap.xml, llms.txt, /products.json,
     REST at /api/tools/<name>, MCP Streamable HTTP at /mcp, /.well-known/ai-catalog.json, /mcp/server-card)
   - `node adapter/server.js --before` : the same shop without the kit on :8081, for comparison
   - `node adapter/mcp-stdio.js` : the same tools over stdio for desktop MCP clients
3. **Demo page** (`demo/`): `node demo/capture.js > demo/fixtures.json` (with both servers running) then `node demo/build.js` builds `demo/index.html`.

Lepak Pantry and its products are made-up demo data.

## Scoring (100)
| Area | Points | What earns it |
|---|---|---|
| Assistants allowed in (robots.txt) | 15 | Doesn't block ChatGPT-User, Claude-User, Perplexity-User (-3 each) or OAI-SearchBot, Claude-SearchBot, PerplexityBot (-2 each); Sitemap line. Blocking training crawlers (GPTBot, ClaudeBot, Google-Extended, CCBot, Applebot-Extended) costs nothing. |
| Sitemap | 10 | Exists, lists product pages, has lastmod |
| llms.txt | 10 | Exists, heading, links, delivery/returns/payment info |
| Product data | 25 | schema.org Product JSON-LD with name, price, currency, availability, SKU/GTIN, image, brand, description |
| Catalogue feed | 15 | /products.json (Shopify), WooCommerce Store API, or RSS/Atom with items |
| Path to buy | 15 | Plain add-to-cart form, S$/SGD prices, delivery and returns links, payment methods named |
| Agent connection | 10 | /.well-known/ai-catalog.json, MCP server card, /.well-known/ucp (Google UCP), /openapi.json |

Weights are a first guess for the prototype, not validated against how assistants actually behave.

## Attaching beside a real shop (next step, not built)
Swap `adapter/data.js` for a read of the platform's catalogue (Shopify `/products.json` or Storefront API; WooCommerce Store API),
and make `checkout_handoff` return the platform's cart link (Shopify cart permalink `/cart/<variant_id>:<qty>`; WooCommerce `?add-to-cart=`).
