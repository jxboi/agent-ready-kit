// Capture fixture files from the two local demo servers, for the browser demo.
const { collect } = require("../checker/cli.js");
(async () => {
  const out = {};
  for (const [key, port, host] of [["after", 8080, "https://lepak-pantry.example"], ["before", 8081, "https://before.lepak-pantry.example"]]) {
    const f = await collect(`http://localhost:${port}`);
    out[key] = JSON.parse(JSON.stringify(f).split(`http://localhost:${port}`).join(host));
  }
  process.stdout.write(JSON.stringify(out));
})();
