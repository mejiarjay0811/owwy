/**
 * The round that took the Pearl template's ideas into Owwy: the month drawn
 * as one falling line with a lit pearl riding it, a goal that grows a layer
 * at a time, and a nacre palette.
 *
 *   node scripts/verify-pearl.mjs [--url=http://localhost:4173]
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
const SLIDER = '[role="slider"][aria-valuetext]';

async function phone({ width = 393, height = 852, reduceMotion = false } = {}) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width, height, hasTouch: true, isMobile: true });
  await page.emulateTimezone("Asia/Manila");
  if (reduceMotion) await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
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

const readSlider = (page) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    return {
      now: Number(el.getAttribute("aria-valuenow")),
      min: Number(el.getAttribute("aria-valuemin")),
      max: Number(el.getAttribute("aria-valuemax")),
      text: el.getAttribute("aria-valuetext"),
      label: el.getAttribute("aria-label"),
      tabIndex: el.tabIndex,
    };
  }, SLIDER);

const clearBudgets = (page) =>
  page.evaluate(async () => {
    const db = await new Promise((res) => {
      const r = indexedDB.open("owwy");
      r.onsuccess = () => res(r.result);
    });
    await new Promise((res) => {
      const q = db.transaction("budgets", "readwrite").objectStore("budgets").clear();
      q.onsuccess = () => res();
    });
  });

/* ------------------------------------------------- the month on the home screen */
{
  const { page, context, settle, errors } = await phone();
  await go(page, settle, "/");

  const panel = await page.evaluate(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => /^(Left|Over) for /.test(h.textContent.trim()));
    const card = heading?.closest("section");
    return {
      heading: heading?.textContent.trim() ?? null,
      figures: [...(card?.querySelectorAll("p") ?? [])].map((p) => p.textContent.trim()),
      svgs: card?.querySelectorAll("svg").length ?? 0,
    };
  });
  check(Boolean(panel.heading), "home shows the month panel", String(panel.heading));
  check(
    panel.figures.some((t) => /of it is for today|Nothing is left for today/.test(t)),
    "and names today's share of it",
    panel.figures.find((t) => /for today/.test(t)) ?? "",
  );
  check(
    panel.figures.some((t) => /ahead of an even pace|behind an even pace|past the month's plan|left for/.test(t)),
    "and where that stands against the plan",
    panel.figures.find((t) => /pace|plan/.test(t)) ?? "",
  );

  const slider = await readSlider(page);
  check(slider !== null, "the line is an adjustable control, not a picture", JSON.stringify(slider?.label ?? null));
  check(slider?.min === 1 && slider?.now === slider?.max, "it starts on today, at the end of the month so far", `${slider?.now} of 1–${slider?.max}`);
  check(/^(Today|Day \d+):/.test(slider?.text ?? ""), "and says what today looks like", slider?.text ?? "");

  check(errors.length === 0, "no console errors on home", errors.slice(0, 2).join(" | "));
  await context.close();
}

/* ---------------------------------------------------------- reading any day */
{
  const { page, context, settle } = await phone();
  await go(page, settle, "/safe-to-spend/");

  const start = await readSlider(page);
  await page.focus(SLIDER);
  const focused = await page.evaluate((sel) => document.activeElement === document.querySelector(sel), SLIDER);
  check(focused, "the line can be reached with the keyboard");

  await page.keyboard.press("ArrowLeft");
  await settle(350);
  const back = await readSlider(page);
  check(back.now === start.now - 1, "left steps back a day", `${start.now} → ${back.now}`);
  check(back.text !== start.text && /^Day \d+:/.test(back.text), "and reads that day out", back.text);

  await page.keyboard.press("PageDown");
  await settle(350);
  const week = await readSlider(page);
  check(week.now === Math.max(1, back.now - 7), "page down steps back a week", `${back.now} → ${week.now}`);

  await page.keyboard.press("Home");
  await settle(350);
  const first = await readSlider(page);
  check(first.now === 1, "home goes to the first of the month", String(first.now));

  const backButton = await page.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Back to today");
    return b ? { height: Math.round(b.getBoundingClientRect().height) } : null;
  });
  check(backButton !== null, "a way back to today appears once you have moved");
  check((backButton?.height ?? 0) >= 44, "and it is big enough to hit", `${backButton?.height}px`);

  await page.evaluate(() => [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Back to today")?.click());
  await settle(400);
  const home = await readSlider(page);
  check(home.now === start.now && !(await page.$("::-p-text(Back to today)")), "tapping it puts the pearl back on today", String(home.now));

  await page.focus(SLIDER);
  await page.keyboard.press("ArrowLeft");
  await settle(300);
  await page.keyboard.press("Escape");
  await settle(350);
  const escaped = await readSlider(page);
  check(escaped.now === start.now, "escape does the same", String(escaped.now));

  // Dragging: a real pointer drag across the chart.
  const box = await page.evaluate((sel) => {
    const r = document.querySelector(sel).getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  }, SLIDER);
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2, { steps: 12 });
  await page.mouse.up();
  await settle(400);
  const dragged = await readSlider(page);
  check(dragged.now < start.now / 2, "dragging along the line reads an earlier day", `day ${dragged.now} of ${start.max}`);

  await context.close();
}

/* ------------------------------------------------------ where the pool comes from */
{
  const { page, context, settle } = await phone();
  await go(page, settle, "/");
  const withBudgets = await page.evaluate(() => [...document.querySelectorAll("p")].map((p) => p.textContent.trim()).find((t) => /come to|still safe to spend/.test(t)) ?? null);
  check(/budgets for .* come to/.test(withBudgets ?? ""), "with budgets set, the line says it is drawn against them", String(withBudgets));

  await clearBudgets(page);
  await go(page, settle, "/");
  const withoutBudgets = await page.evaluate(() => [...document.querySelectorAll("p")].map((p) => p.textContent.trim()).find((t) => /come to|still safe to spend/.test(t)) ?? null);
  check(/spent plus .* still safe to spend/.test(withoutBudgets ?? ""), "without them it falls back to Safe to Spend, and says so", String(withoutBudgets));
  check(/leans careful/.test(withoutBudgets ?? ""), "and admits that estimate runs low");

  const mood = await page.evaluate(() => [...document.querySelectorAll("p")].map((p) => p.textContent.trim()).find((t) => /pace|plan/.test(t)) ?? null);
  check(Boolean(mood), "and still draws a line", String(mood));
  await context.close();
}

/* --------------------------------------------------------------- the pearl itself */
{
  const { page, context, settle } = await phone();
  await go(page, settle, "/");

  const drawn = await page.evaluate(() => {
    const svgs = [...document.querySelectorAll("svg")];
    const pearls = svgs.filter((s) => s.querySelector("radialGradient") && s.querySelectorAll("circle").length >= 2);
    const stops = pearls.map((s) => s.querySelectorAll("radialGradient > stop").length);
    return { count: pearls.length, stops: Math.max(0, ...stops) };
  });
  check(drawn.count >= 1, "the pearl is drawn, not an image file", `${drawn.count} on the page`);
  check(drawn.stops >= 14, "shaded from the light rather than a flat fill", `${drawn.stops} gradient stops`);

  const breathing = await page.evaluate(() => document.querySelectorAll(".pearl-breathing").length);
  check(breathing >= 1, "and its light drifts", `${breathing} breathing`);

  // A lit pearl has a real falloff. The eclipsed one on an overspent month is
  // meant to be nearly one tone, so it is the wrong pearl to ask.
  await go(page, settle, "/goals/");
  const falloff = await page.evaluate(() =>
    Math.max(
      0,
      ...[...document.querySelectorAll("svg")].map((s) => new Set([...s.querySelectorAll("radialGradient stop")].map((stop) => stop.getAttribute("stop-color"))).size),
    ),
  );
  check(falloff >= 10, "with a real falloff where the light reaches it, not two tones", `${falloff} distinct tones`);
  await context.close();
}

{
  const { page, context, settle } = await phone({ reduceMotion: true });
  await go(page, settle, "/");
  const stillness = await page.evaluate(() => ({
    breathing: document.querySelectorAll(".pearl-breathing").length,
    pearls: [...document.querySelectorAll("svg")].filter((s) => s.querySelector("radialGradient")).length,
  }));
  check(stillness.pearls >= 1 && stillness.breathing === 0, "with reduced motion asked for, it holds still", JSON.stringify(stillness));
  await context.close();
}

/* ------------------------------------------------------------- a goal that grows */
{
  const { page, context, settle } = await phone();
  await go(page, settle, "/goals/");

  const cards = await page.evaluate(() => {
    const items = [...document.querySelectorAll("li")];
    return items.filter((li) => li.querySelector("svg radialGradient")).length;
  });
  check(cards >= 1, "each goal card carries its pearl", `${cards} cards`);

  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => (b.getAttribute("aria-label") || "").includes("see history"))?.click());
  await settle(1400);

  const grown = await page.evaluate((sheet) => {
    const svg = document.querySelector(`${sheet} svg[role="img"]`);
    if (!svg) return null;
    const outline = [...svg.querySelectorAll("circle")].find((c) => c.getAttribute("stroke-dasharray"));
    const ball = svg.querySelector("g[style*='scale']");
    return {
      label: svg.getAttribute("aria-label"),
      hasOutline: Boolean(outline),
      scale: ball?.getAttribute("style") ?? null,
      layers: [...svg.querySelectorAll("circle")].filter((c) => c.getAttribute("fill") === "none" && !c.getAttribute("stroke-dasharray")).length,
    };
  }, SHEET);
  check(grown !== null, "opening a goal shows the growing pearl");
  check(/\d+% saved\. Pearl, /.test(grown?.label ?? ""), "named for a screen reader, light and all", grown?.label ?? "");
  check(grown?.hasOutline === true, "inside the outline of the size it will be");
  check(/scale\(0?\.\d+\)/.test(grown?.scale ?? ""), "grown to a share of that, not drawn at full size", grown?.scale ?? "");
  check((grown?.layers ?? 0) >= 1, "with a layer for the money already put in", `${grown?.layers} rings`);
  await context.close();
}

/* --------------------------------------------------------------- the nacre palette */
{
  const { page, context, settle } = await phone();
  await go(page, settle, "/settings/");

  const offered = await page.evaluate(() => {
    const legend = [...document.querySelectorAll("legend")].find((l) => l.textContent.trim() === "Colour");
    return [...(legend?.parentElement?.querySelectorAll('[role="radio"]') ?? [])].map((b) => b.textContent.trim());
  });
  check(offered.includes("Nacre"), "Nacre is offered in the picker", offered.join(", "));

  await page.evaluate(() => [...document.querySelectorAll('[role="radio"]')].find((x) => x.textContent.trim() === "Nacre")?.click());
  await settle(900);
  const painted = await page.evaluate(() => ({
    brand: getComputedStyle(document.documentElement).getPropertyValue("--brand").trim(),
    palette: document.documentElement.dataset.palette,
    rose: getComputedStyle(document.documentElement).getPropertyValue("--nacre-rose").trim(),
  }));
  check(painted.brand === "#3f4450" && painted.palette === "nacre", "choosing it repaints the brand graphite", `${painted.brand} (${painted.palette})`);

  await go(page, settle, "/");
  const nacreUnderPalette = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--nacre-rose").trim());
  check(nacreUnderPalette === "#e3a9b8", "but the pearl's own colours are left alone by every palette", nacreUnderPalette);
  await context.close();
}

/* ------------------------------------------------------------------- small screens */
{
  const { page, context, settle, errors } = await phone({ width: 320, height: 640 });
  await go(page, settle, "/");
  const fits = await page.evaluate(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => /^(Left|Over) for /.test(h.textContent.trim()));
    const card = heading?.closest("section");
    const svg = card?.querySelector('[role="slider"] svg');
    return {
      overflow: Math.max(0, (card?.scrollWidth ?? 0) - (card?.clientWidth ?? 0)),
      chart: svg ? Math.round(svg.getBoundingClientRect().height) : 0,
      docOverflow: Math.max(0, document.documentElement.scrollWidth - window.innerWidth),
    };
  });
  check(fits.overflow === 0 && fits.docOverflow === 0, "the month panel fits a 320px phone", JSON.stringify(fits));
  check(fits.chart >= 90, "and the line still has room to be read", `${fits.chart}px tall`);
  check(errors.length === 0, "with no console errors at that width", errors.slice(0, 2).join(" | "));
  await context.close();
}

/* ---------------------------------------------------------------- customise home */
{
  const { page, context, settle } = await phone();
  await go(page, settle, "/");
  await page.evaluate(() => [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Customize home")?.click());
  await settle(1200);
  const listed = await page.evaluate((sheet) => {
    const scope = document.querySelector(sheet);
    const row = [...(scope?.querySelectorAll("li") ?? [])].find((li) => li.querySelector("label")?.textContent.trim() === "The month");
    const toggle = row?.querySelector('[role="switch"]');
    toggle?.click();
    return { found: Boolean(row), toggle: Boolean(toggle) };
  }, SHEET);
  check(listed.found && listed.toggle, "'The month' is listed in Customize home, with a switch of its own");

  await settle(900);
  await page.keyboard.press("Escape");
  await settle(600);
  await page.reload({ waitUntil: "networkidle2" });
  await settle(2000);
  const gone = await page.evaluate(() => ({
    heading: [...document.querySelectorAll("h2")].some((h) => /^(Left|Over) for /.test(h.textContent.trim())),
    stillHasOtherWidgets: [...document.querySelectorAll("h2")].some((h) => h.textContent.trim() === "Safe to spend"),
  }));
  check(!gone.heading && gone.stillHasOtherWidgets, "turning it off takes it off home, and leaves the rest", JSON.stringify(gone));
  await context.close();
}

console.log(failures === 0 ? "\nall good" : `\n${failures} failing`);
await browser.close();
process.exit(failures === 0 ? 0 : 1);
