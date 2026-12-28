/**
 * How Owwy behaves on a phone that isn't new.
 *
 * The store build runs in a WebView off local files, so download time is not
 * the question — CPU is. Everything here is measured with the CPU throttled
 * to roughly a mid-range Android, which is the machine most of Owwy's users
 * actually have.
 *
 *   node scripts/perf.mjs [--url=http://localhost:4173] [--cpu=4] [--rows=0]
 *
 * --rows seeds that many extra transactions before measuring, to see what
 * happens to someone who has been logging for years.
 */
import puppeteer from "puppeteer";

const arg = (name, fallback) => {
  const found = process.argv.find((a) => a.startsWith(`--${name}=`));
  return found ? found.slice(name.length + 3) : fallback;
};
const BASE = arg("url", "http://localhost:4173");
const CPU = Number(arg("cpu", 4));
const ROWS = Number(arg("rows", 0));

const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox"] });
const ms = (v) => `${Math.round(v)}ms`;
const kb = (v) => `${(v / 1024).toFixed(0)} KB`;

const budgets = {
  firstPaint: 2000,
  interactive: 3500,
  longTasks: 12,
  blocking: 1200,
  routeChange: 900,
  sheetOpen: 500,
  transferredJS: 1_400_000,
};
let failures = 0;
const judge = (label, value, budget, format = ms) => {
  const ok = value <= budget;
  if (!ok) failures++;
  console.log(`  ${ok ? "ok  " : "SLOW"} ${label.padEnd(34)} ${format(value).padStart(10)}   (budget ${format(budget)})`);
};

async function session({ cpu = CPU, seed = true } = {}) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 393, height: 852, hasTouch: true, isMobile: true });
  await page.emulateTimezone("Asia/Manila");
  const client = await page.createCDPSession();
  await client.send("Emulation.setCPUThrottlingRate", { rate: cpu });

  const settle = (t) => page.evaluate((x) => new Promise((r) => setTimeout(r, x)), t);
  await page.goto(BASE, { waitUntil: "networkidle2" });
  await settle(2000);
  if (seed && page.url().includes("/welcome")) {
    await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => (x.textContent || "").includes("Explore with sample data"))?.click());
    await settle(5000);
  }
  for (let i = 0; i < 8 && (await page.$('[role="dialog"][aria-modal="true"]')); i++) {
    await page.keyboard.press("Escape");
    await settle(400);
  }
  return { page, context, client, settle };
}

/** Writes `count` extra expenses straight into IndexedDB, spread over 5 years. */
async function seedRows(page, settle, count) {
  await page.evaluate(async (n) => {
    const db = await new Promise((res) => {
      const r = indexedDB.open("owwy");
      r.onsuccess = () => res(r.result);
    });
    const accountId = await new Promise((res) => {
      const q = db.transaction("accounts", "readonly").objectStore("accounts").getAll();
      q.onsuccess = () => res(q.result[0]?.id);
    });
    const cats = ["cat_food", "cat_transport", "cat_groceries", "cat_shopping", "cat_utilities"];
    const tx = db.transaction("transactions", "readwrite");
    const store = tx.objectStore("transactions");
    const start = Date.now() - 5 * 365 * 86_400_000;
    for (let i = 0; i < n; i++) {
      const date = new Date(start + (i / n) * 5 * 365 * 86_400_000).toISOString().slice(0, 10);
      store.put({
        id: `tx_perf_${i}`,
        type: "expense",
        amount: 10_000 + ((i * 37) % 90_000),
        accountId,
        categoryId: cats[i % cats.length],
        date,
        note: `Seeded ${i}`,
        tags: [],
        createdAt: i,
        updatedAt: i,
      });
    }
    await new Promise((res) => {
      tx.oncomplete = res;
    });
  }, count);
  await settle(500);
}

/* ============================================================= cold start */
console.log(`\nCold start — CPU throttled ${CPU}x${ROWS ? `, ${ROWS.toLocaleString()} extra transactions` : ""}`);
{
  const { page, context, client, settle } = await session();
  if (ROWS) await seedRows(page, settle, ROWS);

  // A fresh page in the same profile: the data is already there, which is
  // what every launch after the first one looks like.
  await client.send("Performance.enable");
  await page.evaluate(() => performance.mark("reload"));
  const started = Date.now();
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => document.querySelector("main")?.innerText.length > 200, { timeout: 60_000 });
  const painted = Date.now() - started;
  await settle(2500);

  const vitals = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const paints = performance.getEntriesByType("paint");
        const longTasks = performance.getEntriesByType("longtask") ?? [];
        resolve({
          fcp: paints.find((p) => p.name === "first-contentful-paint")?.startTime ?? 0,
          domInteractive: performance.getEntriesByType("navigation")[0]?.domInteractive ?? 0,
          loadEnd: performance.getEntriesByType("navigation")[0]?.loadEventEnd ?? 0,
          longTasks: longTasks.length,
          blocking: longTasks.reduce((t, e) => t + Math.max(0, e.duration - 50), 0),
          // What actually came down the wire, as the page itself saw it:
          // a static host sends no content-length for a compressed body.
          bytes: performance.getEntriesByType("resource").reduce(
            (acc, r) => {
              const size = r.encodedBodySize || r.transferSize || 0;
              const kind = /\.js(\?|$)/.test(r.name) ? "js" : /\.css(\?|$)/.test(r.name) ? "css" : /\.woff2?(\?|$)/.test(r.name) ? "font" : "other";
              acc[kind] += size;
              acc.requests++;
              return acc;
            },
            { js: 0, css: 0, font: 0, other: 0, requests: 0 },
          ),
        });
      }),
  );

  judge("first contentful paint", vitals.fcp, budgets.firstPaint);
  judge("usable (real content on screen)", painted, budgets.interactive);
  judge("long tasks over 50ms", vitals.longTasks, budgets.longTasks, (v) => String(v));
  judge("total blocking time", vitals.blocking, budgets.blocking);
  judge("JavaScript transferred", vitals.bytes.js, budgets.transferredJS, kb);
  console.log(`       ${vitals.bytes.requests} requests · css ${kb(vitals.bytes.css)} · fonts ${kb(vitals.bytes.font)} · other ${kb(vitals.bytes.other)}`);
  await context.close();
}

/* ====================================================== moving around it */
console.log("\nMoving around");
{
  const { page, context, settle } = await session();
  if (ROWS) await seedRows(page, settle, ROWS);
  await page.goto(BASE, { waitUntil: "networkidle2" });
  await settle(2500);

  /**
   * Tapped, not typed into the address bar.
   *
   * Reloading each route measures a cold start five times over and tells you
   * nothing about the app: in use these are client-side navigations, and the
   * JavaScript is already running. What matters is the gap between the tap
   * and the new screen having its figures on it.
   */
  for (const [label, href] of [
    ["home → wallet", "/accounts/"],
    ["wallet → stats", "/insights/"],
    ["stats → budgets", "/budgets/"],
    ["budgets → calendar", "/calendar/"],
    ["calendar → transactions", "/transactions/"],
  ]) {
    const taken = await page.evaluate(async (target) => {
      const before = document.querySelector("main")?.innerText ?? "";
      const link = [...document.querySelectorAll("a[href]")].find((a) => new URL(a.href).pathname === target);
      const started = performance.now();
      if (link) link.click();
      else history.pushState({}, "", target);
      for (let i = 0; i < 600; i++) {
        await new Promise((r) => requestAnimationFrame(r));
        const now = document.querySelector("main")?.innerText ?? "";
        if (location.pathname === target && now !== before && now.length > 200) break;
      }
      return performance.now() - started;
    }, href);
    judge(label, taken, budgets.routeChange);
    await settle(400);
  }
  await context.close();
}

/* ====================================================== touching things */
console.log("\nTouching things");
{
  const { page, context, settle } = await session();
  if (ROWS) await seedRows(page, settle, ROWS);

  await page.goto(`${BASE}/budgets/`, { waitUntil: "networkidle2" });
  await settle(2500);

  const switched = await page.evaluate(async () => {
    const radios = [...document.querySelectorAll('[role="radio"]')];
    const started = performance.now();
    radios.find((r) => r.textContent.trim() === "Cut-off 1")?.click();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return performance.now() - started;
  });
  judge("switching cut-off", switched, budgets.sheetOpen);

  const sheet = await page.evaluate(async () => {
    const started = performance.now();
    [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Budget")?.click();
    for (let i = 0; i < 180; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      if (document.querySelector('[role="dialog"][data-state="open"]')) break;
    }
    return performance.now() - started;
  });
  judge("opening the budget sheet", sheet, budgets.sheetOpen);

  await page.goto(`${BASE}/`, { waitUntil: "networkidle2" });
  await settle(2500);
  const drag = await page.evaluate(async () => {
    const slider = document.querySelector('[role="slider"][aria-valuetext]');
    if (!slider) return null;
    slider.focus();
    const started = performance.now();
    for (let i = 0; i < 20; i++) {
      slider.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
      await new Promise((r) => requestAnimationFrame(r));
    }
    return (performance.now() - started) / 20;
  });
  if (drag !== null) judge("reading a day on the month line", drag, 40);

  const addSheet = await page.evaluate(async () => {
    const started = performance.now();
    [...document.querySelectorAll("button")].find((b) => /^(Add|Log)/.test(b.getAttribute("aria-label") ?? ""))?.click();
    for (let i = 0; i < 180; i++) {
      await new Promise((r) => requestAnimationFrame(r));
      if (document.querySelector('[role="dialog"][data-state="open"]')) break;
    }
    return performance.now() - started;
  });
  judge("opening the add sheet", addSheet, budgets.sheetOpen);
  await context.close();
}

/* ================================================= how heavy the data is */
console.log("\nThe maths itself");
{
  const { page, context, settle } = await session();
  if (ROWS) await seedRows(page, settle, ROWS);
  await page.goto(BASE, { waitUntil: "networkidle2" });
  await settle(2500);
  const counted = await page.evaluate(async () => {
    const db = await new Promise((res) => {
      const r = indexedDB.open("owwy");
      r.onsuccess = () => res(r.result);
    });
    return new Promise((res) => {
      const q = db.transaction("transactions", "readonly").objectStore("transactions").count();
      q.onsuccess = () => res(q.result);
    });
  });
  const memory = await page.evaluate(() => performance.memory?.usedJSHeapSize ?? 0);
  console.log(`  ·    ${counted.toLocaleString()} transactions on the device`);
  if (memory) judge("JavaScript heap in use", memory, 90 * 1024 * 1024, (v) => `${(v / 1048576).toFixed(1)} MB`);
  await context.close();
}

await browser.close();
console.log(failures ? `\n${failures} over budget` : "\nevery measure inside its budget");
process.exit(failures ? 1 : 0);
