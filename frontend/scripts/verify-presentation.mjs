import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const appUrl = process.env.SANAD_FRONTEND_URL ?? "http://127.0.0.1:3000";
const artifactDir = path.resolve(process.cwd(), "../.artifacts/presentation-e2e");

function resolveChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  for (const command of ["google-chrome", "chromium", "chromium-browser"]) {
    try {
      return execFileSync("which", [command], { encoding: "utf8" }).trim();
    } catch {
      // Try the next common executable name.
    }
  }
  throw new Error("Chromium introuvable. Définir CHROMIUM_PATH.");
}

function watchErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  return errors;
}

async function verifyDesktop(browser) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = watchErrors(page);
  await page.goto(`${appUrl}/presentation#1`, {
    waitUntil: "networkidle",
    timeout: 60_000,
  });
  const selector = page.getByLabel("Choisir une diapositive");
  await selector.waitFor({ state: "visible" });
  const slideChecks = [];
  for (let index = 0; index < 12; index += 1) {
    await selector.selectOption(String(index));
    const active = page.locator(".presentation-slide:not(.hidden)");
    await active.waitFor({ state: "visible" });
    slideChecks.push({
      index,
      activeCount: await active.count(),
      textLength: (await active.innerText()).trim().length,
    });
  }

  await selector.selectOption("4");
  await page.screenshot({
    path: path.join(artifactDir, "configuration-slide-desktop.png"),
    animations: "disabled",
  });
  await selector.selectOption("10");
  const downtimeSlider = page.getByLabel("Coût complet d'une heure d'arrêt");
  await downtimeSlider.fill("100000");
  const roiChanged = (await downtimeSlider.inputValue()) === "100000";
  await page.screenshot({
    path: path.join(artifactDir, "roi-slide-desktop.png"),
    animations: "disabled",
  });
  const brokenImages = await page.locator("img").evaluateAll((images) =>
    images.filter((image) => !image.complete || image.naturalWidth === 0).length,
  );
  const noHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  await page.close();
  return {
    slideChecks,
    roiChanged,
    brokenImages,
    noHorizontalOverflow,
    errors,
  };
}

async function verifyMobile(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = watchErrors(page);
  await page.goto(`${appUrl}/presentation#5`, {
    waitUntil: "networkidle",
    timeout: 60_000,
  });
  await page.getByLabel("Choisir une diapositive").waitFor({ state: "visible" });
  await page.screenshot({
    path: path.join(artifactDir, "configuration-slide-mobile.png"),
    animations: "disabled",
    fullPage: true,
  });
  const noHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  const activeCount = await page.locator(".presentation-slide:not(.hidden)").count();
  await page.close();
  return { activeCount, noHorizontalOverflow, errors };
}

await mkdir(artifactDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: resolveChromium(),
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});

let desktop;
let mobile;
try {
  desktop = await verifyDesktop(browser);
  mobile = await verifyMobile(browser);
} finally {
  await browser.close();
}

const result = { desktop, mobile };
console.log(JSON.stringify(result, null, 2));
const valid =
  desktop.slideChecks.length === 12 &&
  desktop.slideChecks.every(
    (slide) => slide.activeCount === 1 && slide.textLength > 80,
  ) &&
  desktop.roiChanged &&
  desktop.brokenImages === 0 &&
  desktop.noHorizontalOverflow &&
  desktop.errors.length === 0 &&
  mobile.activeCount === 1 &&
  mobile.noHorizontalOverflow &&
  mobile.errors.length === 0;
if (!valid) process.exitCode = 1;
