import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import path from "node:path";
import { createServer } from "vite";

// npm exec --offline --package=playwright-core -- node tests/copraSalesReport.browser.mjs
const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const XLSX = require("xlsx-js-style");
const { chromium } = require(require.resolve("playwright-core", { paths: [root, ...process.env.PATH.split(path.delimiter).map(dir => path.dirname(dir))] }));
const server = await createServer({ root, cacheDir: path.join(root, "node_modules/.vite-copra-sales-report-tests"),
  optimizeDeps: { entries: ["tests/copraSalesReport.fixture.jsx"] }, server: { port: 0, host: "127.0.0.1" }, plugins: [{
    name: "copra-sales-report-fixture", enforce: "pre",
    resolveId(source) { if (source.includes("/lib/supabase")) return path.join(root, "tests/awaitingContracts.mock.js"); },
    configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
      if (!req.url?.startsWith("/tests/copra-sales-report.html")) return next();
      res.setHeader("Content-Type", "text/html");
      res.end(await vite.transformIndexHtml(req.url, '<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head><body><div id="root"></div><script type="module" src="/tests/copraSalesReport.fixture.jsx"></script></body></html>'));
    }); },
  }] });
await server.listen();
const browser = await chromium.launch({ executablePath: "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", headless: true });
const artifacts = path.join(root, "tests/artifacts");
await mkdir(artifacts, { recursive: true });
const sale = { copra_sale_id: "sale-1", date_sold: "2026-11-28", net_weight_kg: "7000.000", selling_price_per_kg: "50.00" };
let rows = [sale];
const errors = [];

async function verifyExports(page, expectedLines) {
  let pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export .xlsx", exact: true }).click();
  let download = await pending;
  const workbook = XLSX.read(await readFile(await download.path()), { type: "buffer" });
  const cells = XLSX.utils.sheet_to_json(workbook.Sheets.Report, { header: 1 }).flat();
  for (const line of expectedLines) assert(cells.includes(line), `XLSX contains ${line}`);
  pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export PDF", exact: true }).click();
  download = await pending;
  const pdf = (await readFile(await download.path())).toString("latin1").replace(/\\([()])/g, "$1");
  assert(pdf.startsWith("%PDF"));
  for (const line of expectedLines) assert(pdf.includes(line.replaceAll("₱", "PHP ")), `PDF contains ${line}`);
}

try {
  for (const width of [1280, 390]) {
    rows = [sale];
    const page = await browser.newPage({ viewport: { width, height: 950 } });
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/rest/v1/copra_sales?**", route => route.fulfill({ status: 200, json: rows }));
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tests/copra-sales-report.html`);
    await page.getByRole("button", { name: "Copra Sales Report", exact: true }).click();
    await page.getByRole("button", { name: "Generate Report", exact: true }).click();
    await page.getByText("Total Sales Value: ₱350,000.00", { exact: true }).waitFor();
    assert.deepEqual(await page.locator("tfoot p").allTextContents(), ["Total Volume Sold: 7,000.00 kg", "Total Sales Value: ₱350,000.00"]);
    assert(await page.locator("tfoot p").evaluateAll(lines => lines.every(line => line.className === lines[0].className)));
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth));
    await page.screenshot({ path: path.join(artifacts, `copra-sales-total-${width}.png`) });
    if (width === 1280) {
      await verifyExports(page, ["Total Volume Sold: 7,000.00 kg", "Total Sales Value: ₱350,000.00"]);
      rows = [sale, { ...sale, copra_sale_id: "sale-2", net_weight_kg: 500, selling_price_per_kg: 60 },
        ...[3, 4].map(id => ({ ...sale, copra_sale_id: `sale-${id}`, net_weight_kg: "0.333", selling_price_per_kg: "10.00" }))];
      await page.getByRole("button", { name: "Generate Report", exact: true }).click();
      await page.getByText("Total Sales Value: ₱380,006.66", { exact: true }).waitFor();
      rows = [sale, { ...sale, copra_sale_id: "sale-2", net_weight_kg: 50, selling_price_per_kg: null }];
      await page.getByRole("button", { name: "Generate Report", exact: true }).click();
      await page.getByText("Sales without a recorded price: 1", { exact: true }).waitFor();
      await verifyExports(page, ["Total Volume Sold: 7,050.00 kg", "Total Sales Value (priced sales only): ₱350,000.00", "Sales without a recorded price: 1"]);
    }
    console.log(`PASS ${width}px: total calculation, existing footer typography and no page overflow`);
    await page.close();
  }
  assert.deepEqual(errors, []);
  console.log("PASS per-sale prices and rounding, unknown price disclosure, and matching totals in PDF/XLSX exports");
} finally {
  await browser.close();
  await server.close();
}
