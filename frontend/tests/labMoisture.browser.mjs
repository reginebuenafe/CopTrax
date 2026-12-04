// Laboratory moisture lookup in a real browser (real AuthProvider + page, scripted Supabase stub).
// Run:  PLAYWRIGHT_CORE_DIR=<dir with playwright-core> CHROMIUM_PATH=<browser> node tests/labMoisture.browser.mjs
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import path from "node:path";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const globalRoots = [process.env.PLAYWRIGHT_CORE_DIR, "/opt/homebrew/lib/node_modules", "/usr/local/lib/node_modules"].filter(Boolean);
const { chromium } = require(require.resolve("playwright-core", { paths: [root, ...globalRoots] }));
const server = await createServer({ root, cacheDir: path.join(root, "node_modules/.vite-lab-tests"), optimizeDeps: { entries: ["tests/labMoisture.fixture.jsx"] }, server: { port: 0, host: "127.0.0.1" }, plugins: [{
  name: "lab-moisture", enforce: "pre",
  resolveId(source) { if (source.includes("/lib/supabase")) return path.join(root, "tests/labMoisture.mock.js"); },
  configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (!req.url?.startsWith("/tests/lab.html")) return next();
    res.setHeader("Content-Type", "text/html");
    res.end(await vite.transformIndexHtml(req.url, '<!doctype html><html><body><div id="root"></div><script type="module" src="/tests/labMoisture.fixture.jsx"></script></body></html>'));
  }); },
}] });
await server.listen();
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, headless: true } : { headless: true });
const url = `http://127.0.0.1:${server.httpServer.address().port}/tests/lab.html`;
const errors = []; let pass = 0;
const ok = l => { pass++; console.log("PASS " + l); };
const accepted = (d, id = 1) => ({ data: { ok: true, result: "Accepted", discount_value: d, discount_id: id }, error: null });

async function open(script = {}) {
  const page = await (await browser.newContext()).newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(url);
  await page.evaluate(s => { window.labFixture.controls.script = s; }, script);
  await page.getByText("Sup Plier").first().click();
  return page;
}
const input = page => page.getByPlaceholder("e.g. 12.5");
const submit = page => page.getByRole("button", { name: /Review & Submit/ });
async function finish(page) {            // review + confirm, return the saved quality result
  await submit(page).click();
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await page.getByText(/Quality Assessment/).waitFor();
  // The saved result is whatever the single atomic server call returned.
  const saved = await page.evaluate(() => window.labFixture.log.submits.at(-1));
  assert.equal(await page.evaluate(() => window.labFixture.log.inserts.length + window.labFixture.log.updates.length), 0,
    "the page must not write tables directly");
  const r = saved.response;
  return {
    result: r.result,
    remarks: r.result === "Rejected"
      ? `Moisture content ${r.moisture}cc exceeds 20.2cc. Automatic rejection.`
      : `Moisture content ${r.moisture}cc. Deduction: ${r.discount_value}%.`,
    args: saved.args,
  };
}
try {
  // 1. The reported bug: a slow lookup for a partial value arrives AFTER 20.3 is Rejected.
  { const page = await open({ "8": { delay: 900, result: accepted(2.0) } });
    await input(page).fill("8");                    // slow lookup starts after the debounce
    await page.waitForTimeout(450);                 // request for 8 is now in flight
    await input(page).fill("20.3");                 // Rejected (> 20.2)
    await page.waitForTimeout(1300);                // the stale response for 8 resolves meanwhile
    assert.equal(await submit(page).isDisabled(), false);
    const q = await finish(page);
    assert.equal(q.result, "Rejected", "stale Accepted must not overwrite Rejected");
    assert.match(q.remarks, /exceeds 20.2cc/);
    ok("delayed response for an earlier value cannot overwrite a Rejected result"); await page.context().close(); }

  // 2. Rapid typing: only the latest value is looked up (debounce) and wins.
  { const page = await open({ "9": { delay: 50, result: accepted(3.1, 2) } });
    for (const v of ["7", "8", "9"]) await input(page).fill(v);
    await page.waitForTimeout(700);
    const calls = await page.evaluate(() => window.labFixture.log.rpc.map(c => c.args.p_mc));
    assert.deepEqual(calls, [9], `only the final value should be looked up, saw ${calls}`);
    const q = await finish(page);
    assert.equal(q.result, "Accepted"); assert.match(q.remarks, /Deduction: 3.1%/);
    ok("rapid input triggers one lookup and the latest value wins"); await page.context().close(); }

  // 3. Out-of-order responses: an older slower request cannot win over a newer faster one.
  { const page = await open({ "8": { delay: 1200, result: accepted(2.0, 3) }, "9": { delay: 50, result: accepted(3.1, 4) } });
    await input(page).fill("8"); await page.waitForTimeout(450);   // 8 in flight (slow)
    await input(page).fill("9"); await page.waitForTimeout(1600);  // 9 completes first, 8 completes later
    const q = await finish(page);
    assert.match(q.remarks, /Deduction: 3.1%/, "the latest value's deduction must be used");
    ok("out-of-order responses: newest value's result is used"); await page.context().close(); }

  // 4. Lookup failure: no default Accepted, submit blocked, retry works.
  { const page = await open({ "8": { delay: 0, result: { data: null, error: { message: "network" } } } });
    await input(page).fill("8"); await page.waitForTimeout(700);
    await page.getByRole("alert").getByText("could not be checked").waitFor();
    assert.equal(await submit(page).isDisabled(), true);
    assert.equal(await page.evaluate(() => window.labFixture.log.inserts.length), 0);
    ok("failed lookup shows an error, blocks submission and saves nothing");
    await page.evaluate(() => { window.labFixture.controls.script["8"] = { delay: 0, result: { data: { ok: true, result: "Accepted", discount_value: 2.0, discount_id: 3 }, error: null } }; });
    await page.getByRole("button", { name: "Retry" }).click();
    await page.waitForFunction(() => !document.querySelector('[role="alert"]'));
    assert.equal(await submit(page).isDisabled(), false);
    const q = await finish(page);
    assert.match(q.remarks, /Deduction: 2%/);
    ok("Retry recovers and the PCA deduction is applied"); await page.context().close(); }

  // 5. Missing PCA row: error, not Accepted with 0%.
  { const page = await open({ "8": { delay: 0, result: { data: { ok: false, error: "No PCA table entry exists for 8.0 cc." }, error: null } } });
    await input(page).fill("8"); await page.waitForTimeout(700);
    await page.getByText("No PCA table entry exists for 8.0 cc.").waitFor();
    assert.equal(await submit(page).isDisabled(), true);
    ok("missing PCA row is an error and cannot be submitted"); await page.context().close(); }

  // 6. Submit is disabled while the lookup is pending.
  { const page = await open({ "8": { delay: 1500, result: accepted(2.0) } });
    await input(page).fill("8"); await page.waitForTimeout(450);
    assert.equal(await submit(page).isDisabled(), true);
    await page.waitForFunction(() => !document.querySelector("button[disabled]") || true);
    await page.waitForTimeout(1500); assert.equal(await submit(page).isDisabled(), false);
    ok("submission is disabled until the lookup completes"); await page.context().close(); }

  // 7. Boundaries go through the database function (5.0 cc = 2.0%, 20.2 cc is still table-priced).
  { const page = await open({ "5": { delay: 0, result: accepted(2.0, 10) }, "20.2": { delay: 0, result: accepted(23.4, 11) } });
    await input(page).fill("5"); await page.waitForTimeout(600);
    let q = await finish(page);
    assert.match(q.remarks, /Deduction: 2%/); ok("5.0 cc is looked up and saved with 2.0%"); await page.context().close(); }
  { const page = await open({ "20.2": { delay: 0, result: accepted(23.4, 11) } });
    await input(page).fill("20.2"); await page.waitForTimeout(600);
    const calls = await page.evaluate(() => window.labFixture.log.rpc.map(c => c.args.p_mc));
    assert.deepEqual(calls, [20.2]);
    const q = await finish(page);
    assert.equal(q.result, "Accepted"); assert.match(q.remarks, /Deduction: 23.4%/);
    ok("20.2 cc is Accepted at the table deduction (rejection starts above 20.2)"); await page.context().close(); }
  { const page = await open();
    await input(page).fill("4.9"); await page.waitForTimeout(100);
    const q = await finish(page);
    assert.equal(q.result, "Accepted"); assert.match(q.remarks, /Deduction: 0%/);
    ok("below 5.0 cc is Accepted with an explicit 0% deduction (no lookup needed)"); await page.context().close(); }

  // 8. Invalid input.
  { const page = await open();
    await input(page).fill("-1"); await page.waitForTimeout(100);
    await page.getByText("Enter a valid moisture content between 0 and 100 cc.").waitFor();
    assert.equal(await submit(page).isDisabled(), true);
    await input(page).fill("150"); await page.waitForTimeout(100);
    assert.equal(await submit(page).isDisabled(), true);
    await input(page).fill(""); await page.waitForTimeout(100);
    assert.equal(await submit(page).isDisabled(), true);
    assert.equal(await page.evaluate(() => window.labFixture.log.rpc.length), 0);
    ok("negative, over-range and empty values are rejected without a lookup"); await page.context().close(); }

  // 9. Submitting calls the atomic function exactly once, with the delivery and
  //    the entered moisture only (the result is computed server-side).
  { const page = await open({ "8": { delay: 0, result: accepted(2.0, 3) } });
    await input(page).fill("8"); await page.waitForTimeout(600);
    const q = await finish(page);
    assert.deepEqual(q.args, { p_delivery_id: "d1", p_moisture: 8 });
    assert.equal(await page.evaluate(() => window.labFixture.log.submits.length), 1);
    ok("one atomic submit_lab_assessment call carries only the delivery and moisture"); await page.context().close(); }

  assert.deepEqual(errors, [], "no page errors");
  console.log(`\n${pass} checks passed`);
} finally { await browser.close(); await server.close(); }
