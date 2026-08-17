import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const appUrl = process.env.SANAD_FRONTEND_URL ?? "http://127.0.0.1:3000";
const username = process.env.SANAD_TEST_USERNAME ?? "admin";
const password = process.env.SANAD_TEST_PASSWORD ?? "pass";
const artifactDir = path.resolve(process.cwd(), "../.artifacts/friendly-shell");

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
  const loginButton = page.getByRole("button", { name: "Se connecter" });
  if (await loginButton.isVisible().catch(() => false)) {
    await page.getByLabel("Identifiant").fill(username);
    await page.getByLabel("Mot de passe", { exact: true }).fill(password);
    await loginButton.click();
  }
  await page
    .getByRole("heading", { name: "Supervision en direct" })
    .waitFor({ state: "visible", timeout: 60_000 });
}

async function pageHasNoHorizontalOverflow(page) {
  return page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
}

async function verifyDesktop(page) {
  await page.setViewportSize({ width: 1440, height: 960 });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.goto(appUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.getByRole("button", { name: "Se connecter" }).waitFor();
  await page.screenshot({ path: path.join(artifactDir, "auth-desktop.png") });
  await authenticate(page);
  await page.locator(".react-flow__node").first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(600);
  await page.screenshot({
    path: path.join(artifactDir, "supervision-desktop.png"),
    fullPage: true,
  });

  return {
    segmentedNavigationVisible: await page
      .getByRole("navigation", { name: "Navigation principale" })
      .isVisible(),
    noHorizontalOverflow: await pageHasNoHorizontalOverflow(page),
    errors,
  };
}

async function verifyMobile(page) {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });

  await page.goto(appUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await authenticate(page);
  await page.locator(".react-flow__node").first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(600);

  const mobileNavigation = page.getByRole("navigation", {
    name: "Navigation mobile",
  });
  const agentButton = page.getByRole("button", {
    name: /Ouvrir l'agent SANAD/,
  });
  const navigationBounds = await mobileNavigation.boundingBox();
  const agentBounds = await agentButton.boundingBox();
  await page.screenshot({ path: path.join(artifactDir, "supervision-mobile.png") });

  await page.getByRole("button", { name: "Plus de sections" }).click();
  const morePanel = page.getByRole("heading", { name: "Plus" });
  await morePanel.waitFor();
  await page.screenshot({ path: path.join(artifactDir, "more-mobile.png") });

  return {
    mobileNavigationVisible: await mobileNavigation.isVisible(),
    agentClearsNavigation:
      Boolean(navigationBounds && agentBounds) &&
      agentBounds.y + agentBounds.height <= navigationBounds.y,
    morePanelVisible: await morePanel.isVisible(),
    noHorizontalOverflow: await pageHasNoHorizontalOverflow(page),
    errors,
  };
}

async function verifyTablet(page) {
  await page.setViewportSize({ width: 834, height: 1112 });
  await page.goto(appUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  await authenticate(page);
  await page.goto(`${appUrl}/equipements`, { waitUntil: "domcontentloaded" });
  await page
    .getByRole("heading", { name: "Détail des équipements" })
    .waitFor({ timeout: 60_000 });
  await page.screenshot({ path: path.join(artifactDir, "equipment-tablet.png") });

  return {
    mobileNavigationVisible: await page
      .getByRole("navigation", { name: "Navigation mobile" })
      .isVisible(),
    noHorizontalOverflow: await pageHasNoHorizontalOverflow(page),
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
  const result = {
    desktop: await verifyDesktop(page),
    mobile: await verifyMobile(page),
    tablet: await verifyTablet(page),
  };
  console.log(JSON.stringify(result, null, 2));
  if (
    !result.desktop.segmentedNavigationVisible ||
    !result.desktop.noHorizontalOverflow ||
    result.desktop.errors.length > 0 ||
    !result.mobile.mobileNavigationVisible ||
    !result.mobile.agentClearsNavigation ||
    !result.mobile.morePanelVisible ||
    !result.mobile.noHorizontalOverflow ||
    result.mobile.errors.length > 0 ||
    !result.tablet.mobileNavigationVisible ||
    !result.tablet.noHorizontalOverflow
  ) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
}
