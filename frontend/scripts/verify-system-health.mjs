import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const appUrl = process.env.SANAD_FRONTEND_URL ?? "http://127.0.0.1:3000";
const username = process.env.SANAD_TEST_USERNAME ?? "admin";
const password = process.env.SANAD_TEST_PASSWORD ?? "pass";
const artifactDir = path.resolve(process.cwd(), "../.artifacts/system-health");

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

async function authenticate(page) {
  await page.goto(appUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  const loginButton = page.getByRole("button", { name: "Se connecter" });
  const supervisionHeading = page.getByRole("heading", {
    name: "Supervision en direct",
  });
  await Promise.race([
    loginButton.waitFor({ state: "visible", timeout: 60_000 }),
    supervisionHeading.waitFor({ state: "visible", timeout: 60_000 }),
  ]);
  if (await loginButton.isVisible().catch(() => false)) {
    await page.getByLabel("Identifiant").fill(username);
    await page.getByLabel("Mot de passe", { exact: true }).fill(password);
    await loginButton.click();
  }
  await supervisionHeading.waitFor({ timeout: 60_000 });
}

async function openHealthDialog(page) {
  const healthButton = page.getByRole("button", {
    name: /État de la plateforme:/,
  });
  await healthButton.click();
  const dialog = page.getByRole("dialog", { name: "Chaîne de données SANAD" });
  await dialog.waitFor({ state: "visible", timeout: 20_000 });
  await dialog.getByText("Connecté au broker", { exact: true }).waitFor();
  return dialog;
}

async function verifyDesktop(page) {
  await page.setViewportSize({ width: 1440, height: 960 });
  await authenticate(page);
  const dialog = await openHealthDialog(page);
  await page.screenshot({
    path: path.join(artifactDir, "health-desktop.png"),
    fullPage: true,
  });
  const bounds = await dialog.boundingBox();
  return {
    subscriberConnected: await dialog
      .getByText("Connecté au broker", { exact: true })
      .isVisible(),
    stalePublisherExplicit: await dialog
      .getByText("Aucune trame récente", { exact: true })
      .isVisible(),
    countersVisible: await dialog.getByText("messages reçus").isVisible(),
    withinViewport:
      Boolean(bounds) &&
      bounds.x >= 0 &&
      bounds.y >= 0 &&
      bounds.x + bounds.width <= 1440 &&
      bounds.y + bounds.height <= 960,
  };
}

async function verifyMobile(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "Supervision en direct" }).waitFor();
  await page.getByRole("button", { name: "Plus de sections" }).click();
  await page.getByRole("heading", { name: "Plus" }).waitFor();
  const dialog = await openHealthDialog(page);
  await page.screenshot({ path: path.join(artifactDir, "health-mobile.png") });
  const bounds = await dialog.boundingBox();
  return {
    dialogVisible: await dialog.isVisible(),
    withinViewport:
      Boolean(bounds) &&
      bounds.height >= 580 &&
      bounds.x >= 0 &&
      bounds.y >= 0 &&
      bounds.x + bounds.width <= 390 &&
      bounds.y + bounds.height <= 844,
    noHorizontalOverflow: await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth + 1,
    ),
  };
}

await mkdir(artifactDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: resolveChromium(),
  headless: true,
  args: ["--disable-gpu", "--no-sandbox"],
});

try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  const result = {
    desktop: await verifyDesktop(page),
    mobile: await verifyMobile(page),
    errors,
  };
  console.log(JSON.stringify(result, null, 2));
  if (
    !result.desktop.subscriberConnected ||
    !result.desktop.stalePublisherExplicit ||
    !result.desktop.countersVisible ||
    !result.desktop.withinViewport ||
    !result.mobile.dialogVisible ||
    !result.mobile.withinViewport ||
    !result.mobile.noHorizontalOverflow ||
    result.errors.length > 0
  ) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
