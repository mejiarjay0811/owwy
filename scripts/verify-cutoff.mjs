/**
 * Pay arrives twice a month here, so the money does too: budgets that run per
 * cut-off, a salary figure for each one, and the last emoji in the app —
 * currency flags — replaced by drawn tiles.
 *
 *   node scripts/verify-cutoff.mjs [--url=http://localhost:4173]
 */
import puppeteer from "puppeteer";

const BASE = process.argv.find((a) => a.startsWith("--url="))?.slice(6) ?? "http://localhost:4173";
const browser = await puppeteer.launch({ headless: true });

let failures = 0;
const check = (ok, label, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS " : "FAIL "} ${label}${detail ? ` — ${detail}` : ""}`);
};

const SHEET = '[role="dialog"][data-state="open"]';

async function phone({ width = 393, height = 852 } = {}) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width, height, hasTouch: true, isMobile: true });
  await page.emulateTimezone("Asia/Manila");
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("response", (r) => r.status() >= 400 && errors.push(`HTTP ${r.status()} ${r.url()}`));
  page.on("pageerror", (e) => errors.push(String(e)));
  const settle = (ms) => page.evaluate((t) => new Promise((r) => setTimeout(r, t)), ms);
  await page.goto(BASE, { waitUntil: "networkidle2" });
  await settle(1600);
  if (page.url().includes("/welcome")) {
    await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => (x.textContent || "").includes("Explore with sample data"))?.click());
    await settle(4500);
  }
  for (let i = 0; i < 8 && (await page.$('[role="dialog"][aria-modal="true"]')); i++) {
    await page.keyboard.press("Escape");
    await settle(400);
  }
  return { page, context, settle, errors };
}

const go = async (page, settle, route, ms = 2000) => {
  await page.goto(`${BASE}${route}`, { waitUntil: "networkidle2" });
  await settle(ms);
};

const tap = (page, text, scope = "") =>
  page.evaluate(
    (t, sel) => {
      const root = sel ? document.querySelector(sel) : document;
      [...(root?.querySelectorAll("button,[role=radio]") ?? [])].find((b) => (b.textContent || "").trim() === t)?.click();
    },
    text,
    scope,
  );

const budgetRows = (page) =>
  page.evaluate(async () => {
    const db = await new Promise((res) => {
      const r = indexedDB.open("owwy");
      r.onsuccess = () => res(r.result);
    });
    const all = await new Promise((res) => {
      const q = db.transaction("budgets", "readonly").objectStore("budgets").getAll();
      q.onsuccess = () => res(q.result);
    });
    return all;
  });

/* ========================================= 1: the budgets page, cut by half */
{
  const { page, context, settle, errors } = await phone();
  await go(page, settle, "/budgets/");

  const opened = await page.evaluate(() => {
    const group = document.querySelector('[role="radiogroup"]');
    const on = [...(group?.querySelectorAll('[role="radio"]') ?? [])].find((r) => r.getAttribute("aria-checked") === "true");
    const card = [...document.querySelectorAll("p")].find((p) => /Left to spend|Over budget/.test(p.textContent));
    return {
      options: [...(group?.querySelectorAll('[role="radio"]') ?? [])].map((r) => r.textContent.trim()),
      selected: on?.textContent.trim(),
      caption: card?.textContent.trim(),
      day: new Date().getDate(),
    };
  });
  check(opened.options.join(", ") === "Cut-off 1, Cut-off 2, Month", "the month can be read a cut-off at a time", opened.options.join(" / "));
  check(opened.selected === (opened.day < 16 ? "Cut-off 1" : "Cut-off 2"), "and opens on the one you're in", `${opened.selected} on the ${opened.day}th`);
  check(/·\s(Dec|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov)\s\d+–\d+$/.test(opened.caption ?? ""), "the figure above says which days it covers", opened.caption);

  const grouped = await page.evaluate(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => h.textContent.trim() === "Set for the whole month");
    return {
      heading: Boolean(heading),
      monthly: document.querySelector('[data-list="monthly"]')?.children.length ?? 0,
      cutoff: document.querySelector('[data-list="budgets"]')?.children.length ?? 0,
    };
  });
  check(grouped.heading && grouped.monthly > 0, "budgets set for the whole month are kept apart, not folded in", `${grouped.monthly} of them`);
  check(grouped.cutoff > 0, "and the cut-off's own budgets lead", `${grouped.cutoff} shown`);

  // Switching cut-off changes the numbers, because each half has its own.
  const first = await page.evaluate(() => document.querySelector('[data-list="budgets"]')?.textContent);
  await tap(page, "Cut-off 1");
  await settle(900);
  const second = await page.evaluate(() => document.querySelector('[data-list="budgets"]')?.textContent);
  check(first !== second, "each cut-off is measured against its own spending");

  await tap(page, "Month");
  await settle(900);
  const whole = await page.evaluate(() => {
    const rows = [...(document.querySelector('[data-list="budgets"]')?.children ?? [])].map((li) => li.textContent);
    const names = rows.map((t) => t.trim().split("\n")[0]);
    return { rows: rows.length, duplicated: names.length !== new Set(names).size, split: rows.find((t) => /per cut-off/.test(t))?.match(/[^\n]*per cut-off/)?.[0], sample: names.join("/") };
  });
  check(!whole.duplicated, "the whole month shows one row per category, not one per cut-off", `${whole.rows} rows`);
  check(Boolean(whole.split), "with the two halves still named on it", whole.split ?? whole.sample);

  check(errors.length === 0, "no console errors on any of it", errors.slice(0, 2).join(" | "));
  await context.close();
}

/* ============================== 2: setting one, and changing your mind back */
{
  const { page, context, settle } = await phone();
  await go(page, settle, "/budgets/");
  const before = (await budgetRows(page)).length;

  await tap(page, "Budget");
  await settle(1300);
  await page.evaluate((sel) => {
    const sheet = document.querySelector(sel);
    [...sheet.querySelectorAll("button")].find((b) => (b.textContent || "").replace("Budgeted", "").trim() === "Health")?.click();
  }, SHEET);
  await settle(700);

  const offered = await page.evaluate((sel) => {
    const sheet = document.querySelector(sel);
    const legend = [...sheet.querySelectorAll("legend")].find((l) => l.textContent.trim() === "This budget covers");
    return [...(legend?.nextElementSibling?.querySelectorAll('[role="radio"]') ?? [])].map((r) => r.textContent.trim());
  }, SHEET);
  check(offered.join(" / ") === "The whole month / Each cut-off", "a new budget can cover the month or each cut-off", offered.join(" / "));

  await tap(page, "Each cut-off", SHEET);
  await settle(700);
  const fields = await page.evaluate((sel) => [...document.querySelector(sel).querySelectorAll("label")].map((l) => l.textContent.trim()).filter((t) => /Cut-off/.test(t)), SHEET);
  check(fields.length === 2 && /Cut-off 1 · \w+ 1–15/.test(fields[0]), "with a figure for each, and the days spelled out", fields.join(" | "));

  // Type both, then save.
  await page.evaluate(
    (sel, a, b) => {
      const inputs = [...document.querySelector(sel).querySelectorAll("input")].filter((i) => i.inputMode === "decimal");
      const set = (el, v) => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
        setter.call(el, v);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      };
      set(inputs[0], a);
      set(inputs[1], b);
    },
    SHEET,
    "800",
    "1200",
  );
  await settle(500);
  await tap(page, "Save budget", SHEET);
  await settle(1600);

  const saved = (await budgetRows(page)).filter((b) => b.categoryId === "cat_health");
  check(saved.length === 2, "saving writes one row per cut-off", `${saved.length} rows`);
  check(
    saved.map((b) => `${b.period}:${b.amount}`).sort().join(" ") === "first:80000 second:120000",
    "each with its own amount",
    saved.map((b) => `${b.period} ${b.amount / 100}`).sort().join(", "),
  );
  check((await budgetRows(page)).length === before + 2, "and nothing else was touched");

  // Changing back to one monthly limit must take both cut-offs away, or the
  // same days would be budgeted twice.
  await go(page, settle, "/budgets/");
  await tap(page, "Budget");
  await settle(1300);
  await page.evaluate((sel) => {
    const sheet = document.querySelector(sel);
    [...sheet.querySelectorAll("button")].find((b) => (b.textContent || "").replace("Budgeted", "").trim() === "Health")?.click();
  }, SHEET);
  await settle(800);
  const remembered = await page.evaluate((sel) => {
    const group = [...document.querySelector(sel).querySelectorAll('[role="radiogroup"]')].pop();
    return [...group.querySelectorAll('[role="radio"]')].find((r) => r.getAttribute("aria-checked") === "true")?.textContent.trim();
  }, SHEET);
  check(remembered === "Each cut-off", "re-opening it remembers how the category is budgeted", String(remembered));

  await tap(page, "The whole month", SHEET);
  await settle(600);
  await page.evaluate((sel) => {
    const input = [...document.querySelector(sel).querySelectorAll("input")].find((i) => i.inputMode === "decimal");
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
    setter.call(input, "2000");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  }, SHEET);
  await settle(500);
  await tap(page, "Update budget", SHEET);
  await settle(1600);

  const back = (await budgetRows(page)).filter((b) => b.categoryId === "cat_health");
  check(back.length === 1 && back[0].period === "month", "switching back leaves one monthly limit, not three", back.map((b) => b.period).join(", "));
  await context.close();
}

/* ============================================ 3: pay that differs per cut-off */
{
  const { page, context, settle } = await phone();
  await go(page, settle, "/safe-to-spend/");

  const income = await page.evaluate(() => {
    const labels = [...document.querySelectorAll("label")].map((l) => l.textContent.trim());
    const amounts = [...document.querySelectorAll("input")].filter((i) => i.inputMode === "decimal").map((i) => i.value);
    const total = [...document.querySelectorAll("p")].find((p) => /a month in all/.test(p.textContent))?.textContent.trim();
    return { paydays: labels.filter((l) => /payday/i.test(l)), perPayday: labels.filter((l) => /usually get/i.test(l)).length, amounts, total };
  });
  check(income.paydays.join(" / ") === "First payday / Second payday", "paid twice a month means two paydays", income.paydays.join(" / "));
  check(income.perPayday === 2, "and a figure for each of them, because they are rarely the same", `${income.perPayday} amount fields`);
  check(/₱30,000 a month in all/.test(income.total ?? ""), "added up for you", String(income.total));

  // What the payday card expects is the figure for the payday it lands on.
  await go(page, settle, "/");
  const expecting = await page.evaluate(() => {
    const label = [...document.querySelectorAll("*")].find((n) => n.children.length === 0 && /^payday$/i.test(n.textContent.trim()));
    let node = label;
    for (let i = 0; i < 5 && node; i++) {
      if (/₱[\d,]+/.test(node.textContent) && /expecting|usually/i.test(node.textContent)) break;
      node = node.parentElement;
    }
    return node?.textContent.replace(/\s+/g, " ").trim();
  });
  const day = new Date().getDate();
  check(/₱(14,000|16,000|30,000|17,500)/.test(expecting ?? ""), "home expects the cut-off's own amount", `${expecting?.slice(0, 80)} (day ${day})`);
  await context.close();
}

/* ===================================== 4: no emoji left standing in for icons */
{
  const { page, context, settle } = await phone();
  const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

  await go(page, settle, "/settings/");
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => /Exchange rates/.test(b.textContent))?.click());
  await settle(1300);
  const rates = await page.evaluate(
    (sel, src) => {
      const sheet = document.querySelector(sel);
      const re = new RegExp(src, "u");
      return { emoji: re.test(sheet?.textContent ?? ""), symbols: [...sheet.querySelectorAll("span")].map((s) => s.textContent.trim()).filter((t) => t === "$" || t === "€" || t === "¥").length };
    },
    SHEET,
    EMOJI.source,
  );
  check(!rates.emoji, "the exchange-rate list has no flag emoji in it");
  check(rates.symbols > 0, "it draws the currency's own symbol instead", `${rates.symbols} symbol tiles`);

  await page.keyboard.press("Escape");
  await settle(500);
  const picker = await page.evaluate(
    (src) => {
      const re = new RegExp(src, "u");
      const select = [...document.querySelectorAll("select")].find((s) => [...s.options].some((o) => /Philippine Peso/.test(o.textContent)));
      return { options: [...(select?.options ?? [])].map((o) => o.textContent.trim()), emoji: [...(select?.options ?? [])].some((o) => re.test(o.textContent)) };
    },
    EMOJI.source,
  );
  check(!picker.emoji, "and neither does the main currency picker", picker.options[0]);

  const routes = ["/", "/accounts/", "/budgets/", "/insights/", "/goals/", "/more/", "/calendar/"];
  const anywhere = [];
  for (const route of routes) {
    await go(page, settle, route, 1400);
    const found = await page.evaluate((src) => new RegExp(src, "u").test(document.body.innerText), EMOJI.source);
    if (found) anywhere.push(route);
  }
  check(anywhere.length === 0, "nor any screen you actually look at", anywhere.join(", ") || `${routes.length} routes clean`);
  await context.close();
}

/* ============================================== 5: it all fits a small phone */
{
  const { page, context, settle, errors } = await phone({ width: 320, height: 720 });
  await go(page, settle, "/budgets/");
  const fits = await page.evaluate(() => {
    const over = [...document.querySelectorAll("body *")].filter((n) => n.getBoundingClientRect().right > window.innerWidth + 1).length;
    const group = document.querySelector('[role="radiogroup"]');
    const heights = [...(group?.querySelectorAll('[role="radio"]') ?? [])].map((r) => Math.round(r.getBoundingClientRect().height));
    return { over, heights, same: new Set(heights).size === 1 };
  });
  check(fits.over === 0, "nothing runs off a 320px screen", `${fits.over} overflowing`);
  check(fits.same, "and the three choices are the same height, so none of them wrapped", fits.heights.join("/"));
  check(errors.length === 0, "with no console errors", errors.slice(0, 2).join(" | "));
  await context.close();
}

await browser.close();
console.log(failures ? `\n${failures} failing` : "\nall good");
process.exit(failures ? 1 : 0);
