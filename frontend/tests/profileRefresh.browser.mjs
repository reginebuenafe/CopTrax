// Profile refresh behaviour of the real AuthProvider + ProtectedRoute against
// a controllable profile service (session.mock.js). Run:  node tests/profileRefresh.browser.mjs
// Set CHROMIUM_PATH to use a specific browser binary.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import path from "node:path";
import { createServer } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));
const require = createRequire(import.meta.url);
const globalRoots = [process.env.PLAYWRIGHT_CORE_DIR, "/opt/homebrew/lib/node_modules", "/usr/local/lib/node_modules"].filter(Boolean);
const { chromium } = require(require.resolve("playwright-core", { paths: [root, ...globalRoots, ...process.env.PATH.split(path.delimiter).map(d => path.dirname(d))] }));
const server = await createServer({ root, cacheDir: path.join(root, "node_modules/.vite-profile-tests"), optimizeDeps: { entries: ["tests/session.fixture.jsx"] }, server: { port: 0, host: "127.0.0.1" }, plugins: [{
  name: "profile-regressions", enforce: "pre",
  resolveId(source) { if (source.includes("/lib/supabase")) return path.join(root, "tests/session.mock.js"); },
  configureServer(vite) { vite.middlewares.use(async (req, res, next) => {
    if (!req.url?.startsWith("/tests/session.html?")) return next();
    res.setHeader("Content-Type", "text/html");
    res.end(await vite.transformIndexHtml(req.url, '<!doctype html><html><body><div id="root"></div><script type="module" src="/tests/session.fixture.jsx"></script></body></html>'));
  }); },
}] });
await server.listen();
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH, headless: true } : { headless: true });
const base = `http://127.0.0.1:${server.httpServer.address().port}/tests/session.html?test`;
const errors = [];
let pass = 0;
const ok = label => { pass++; console.log("PASS " + label); };
async function open(extra = "") {
  const context = await browser.newContext(); const page = await context.newPage();
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(base + extra);
  await page.getByTestId("auth-state").getByText("signed-in", { exact: true }).waitFor();
  return page;
}
const text = (page, id) => page.getByTestId(id).innerText();
const refresh = page => page.evaluate(() => { window.dispatchEvent(new Event("focus")); });
const profileCalls = page => page.evaluate(() => window.sessionFixture.calls.filter(c => c.action === "profile").length);
// Watches for any "loading" state or any redirect while a background refresh runs.
async function watchRefresh(page, ms) {
  await page.evaluate(() => {
    window.__seen = new Set();
    window.__timer = setInterval(() => {
      window.__seen.add(document.querySelector('[data-testid="auth-state"]').textContent);
      if (document.body.innerText.includes("Unauthorized")) window.__seen.add("UNAUTHORIZED");
      if (document.body.innerText.includes("Connection problem")) window.__seen.add("CONNECTION_SCREEN");
    }, 25);
  });
  await page.waitForTimeout(ms);
  const seen = await page.evaluate(() => { clearInterval(window.__timer); return [...window.__seen]; });
  return seen;
}
try {
  // 1. Temporary failure during a background refresh keeps the user in place.
  for (const mode of ["network", "throw"]) {
    const page = await open();
    assert.equal(await text(page, "role"), "Supplier");
    const before = await profileCalls(page);
    await page.evaluate(m => { window.sessionFixture.controls.profileMode = m; }, mode);
    await refresh(page);
    const seen = await watchRefresh(page, 4500);
    const calls = (await profileCalls(page)) - before;
    assert.equal(await text(page, "role"), "Supplier", "role must survive a failed refresh");
    assert.equal(await text(page, "profile-name"), "Session");
    assert.deepEqual(seen, ["signed-in"], `no spinner, redirect or error screen during a failed refresh (saw ${seen})`);
    assert(await page.getByText("Protected view").isVisible());
    assert.equal(await text(page, "profile-error"), "false");
    assert(calls >= 2 && calls <= 3, `bounded retries, got ${calls} attempts`);
    ok(`failed background refresh (${mode}) keeps profile, no spinner, no Unauthorized; ${calls} bounded attempts`);

    // 2. Recovery, then a genuine revocation is still enforced.
    await page.evaluate(() => { window.sessionFixture.controls.profileMode = "ok"; window.sessionFixture.controls.profile({ first_name: "Recovered" }); });
    await page.waitForFunction(() => document.querySelector('[data-testid="profile-name"]').textContent === "Recovered");
    ok(`profile updates again once the connection recovers (${mode})`);
    await page.evaluate(() => window.sessionFixture.controls.profile({ account_status: "Pending" }));
    await page.getByText("Pending approval").waitFor();
    ok("account changed to Pending is still enforced after the refresh");
    await page.context().close();
  }

  // 3. Confirmed missing profile row is treated as an authorization failure.
  { const page = await open();
    await page.evaluate(() => { window.sessionFixture.controls.profileMode = "norow"; });
    await refresh(page);
    await page.getByText("Unauthorized").waitFor();
    assert.equal(await text(page, "role"), "");
    ok("a confirmed 'no profile row' still redirects to Unauthorized");
    await page.context().close(); }

  // 4. First load fails temporarily: retry screen, not Unauthorized.
  { const page = await open("&profile=network");
    assert(await page.getByText("Connection problem").isVisible());
    assert.equal(await page.getByText("Unauthorized").count(), 0);
    assert.equal(await text(page, "profile-error"), "true");
    ok("initial load failure shows a retry screen, not Unauthorized");
    await page.evaluate(() => { window.sessionFixture.controls.profileMode = "ok"; });
    await page.getByRole("button", { name: "Try again" }).click();
    await page.getByText("Protected view").waitFor();
    assert.equal(await text(page, "profile-error"), "false");
    ok("Try again loads the profile and opens the page");
    await page.context().close(); }

  // 5. Account switch never shows the previous user's profile.
  { const page = await open();
    assert.equal(await text(page, "profile-name"), "Session");
    await page.evaluate(() => {
      window.sessionFixture.controls.delay = 1200;
      window.sessionFixture.controls.emit("SIGNED_IN", { user: { id: "another-user", email: "b@example.test" }, access_token: "t2" });
    });
    await page.waitForTimeout(150);
    assert.equal(await text(page, "profile-name"), "", "previous user's profile must be cleared immediately");
    assert.equal(await text(page, "auth-state"), "loading");
    assert.equal(await page.getByText("Protected view").count(), 0);
    ok("switching accounts clears the previous profile immediately");
    await page.getByTestId("auth-state").getByText("signed-in", { exact: true }).waitFor();
    await page.context().close(); }

  // 6. Sign-out clears the profile and never shows the retry screen afterwards.
  { const page = await open();
    await page.evaluate(() => { window.sessionFixture.controls.profileMode = "network"; });
    await page.getByRole("button", { name: "Manual logout" }).click();
    await page.getByTestId("auth-state").getByText("signed-out", { exact: true }).waitFor();
    assert.equal(await text(page, "profile-name"), "");
    assert.equal(await text(page, "profile-error"), "false");
    ok("sign-out clears the profile and error state");
    await page.context().close(); }

  // 7. Rapid tab switching does not pile up requests or leave stale state.
  { const page = await open();
    const before = await profileCalls(page);
    await page.evaluate(() => { for (let i = 0; i < 6; i++) { window.dispatchEvent(new Event("focus")); } });
    await page.waitForTimeout(500);
    assert.equal(await text(page, "role"), "Supplier");
    assert.equal(await text(page, "auth-state"), "signed-in");
    ok(`rapid focus events keep a consistent state (${(await profileCalls(page)) - before} requests)`);
    await page.context().close(); }

  assert.deepEqual(errors, [], "no page errors");
  console.log(`\n${pass} checks passed`);
} finally {
  await browser.close(); await server.close();
}
