// Same tools over stdio, for desktop agents. Add to an MCP client config:
//   { "command": "node", "args": ["/path/to/adapter/mcp-stdio.js"] }
const readline = require("readline");
const { shop, products } = require("./data");
const { createAdapter, ToolError } = require("./core");
const adapter = createAdapter({ shop, products, baseUrl: process.env.BASE_URL || "http://localhost:8080" });
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26"];
const out = (m) => process.stdout.write(JSON.stringify(m) + "\n");
readline.createInterface({ input: process.stdin }).on("line", (line) => {
  let m; try { m = JSON.parse(line); } catch (e) { return out({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }); }
  if (m.id === undefined) return; // notification
  const ok = (result) => out({ jsonrpc: "2.0", id: m.id, result });
  switch (m.method) {
    case "initialize": return ok({ protocolVersion: PROTOCOLS.includes(m.params?.protocolVersion) ? m.params.protocolVersion : PROTOCOLS[0],
      capabilities: { tools: {} }, serverInfo: { name: "lepak-pantry-demo", version: "0.1.0" } });
    case "ping": return ok({});
    case "tools/list": return ok({ tools: adapter.tools });
    case "tools/call":
      try { const r = adapter.callTool(m.params?.name, m.params?.arguments); return ok({ content: [{ type: "text", text: JSON.stringify(r, null, 2) }], structuredContent: r }); }
      catch (e) { return ok({ content: [{ type: "text", text: e instanceof ToolError ? e.message : "Internal error" }], isError: true }); }
    default: out({ jsonrpc: "2.0", id: m.id, error: { code: -32601, message: "Method not found" } });
  }
});
