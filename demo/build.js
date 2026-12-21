// Inline the checker, adapter, demo data and captured fixtures into one HTML page.
const fs = require("fs"), path = require("path");
const r = (p) => fs.readFileSync(path.join(__dirname, p), "utf8");
const { shop, products } = require("../adapter/data.js");
const safe = (s) => s.replace(/<\/script/gi, "<\\/script").replace(/<!--/g, "<\\!--");
let html = r("template.html")
  .replace("/*__CHECKER__*/", () => safe(r("../checker/core.js")))
  .replace("/*__ADAPTER__*/", () => safe(r("../adapter/core.js")))
  .replace("/*__DATA__*/", () => safe(JSON.stringify({ shop, products })))
  .replace("/*__FIXTURES__*/", () => safe(JSON.stringify(require("./fixtures.json"))));
fs.writeFileSync(path.join(__dirname, "index.html"), html);
console.log("demo/index.html", html.length, "bytes");
