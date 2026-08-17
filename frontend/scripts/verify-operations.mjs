import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const appUrl = process.env.SANAD_FRONTEND_URL ?? "http://127.0.0.1:3000";
const username = process.env.SANAD_TEST_USERNAME ?? "admin";
const password = process.env.SANAD_TEST_PASSWORD ?? "pass";
const artifactDir = path.resolve(process.cwd(), "../.artifacts/operations-e2e");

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

async function login(page) {
  await page.goto(appUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  const loginButton = page.getByRole("button", { name: "Se connecter" });
  const dashboardHeading = page.getByRole("heading", {
    name: "Supervision en direct",
  });
  await Promise.race([
    loginButton.waitFor({ state: "visible", timeout: 30_000 }),
    dashboardHeading.waitFor({ state: "visible", timeout: 30_000 }),
  ]);
  if (await loginButton.isVisible().catch(() => false)) {
    await page.getByLabel("Identifiant").fill(username);
    await page.getByLabel("Mot de passe", { exact: true }).fill(password);
    await loginButton.click();
  }
  await dashboardHeading.waitFor({
    state: "visible",
    timeout: 60_000,
  });
  await page.locator(".react-flow__node").first().waitFor({
    state: "visible",
    timeout: 30_000,
  });
}

async function verifyDesktop(browser) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await login(page);
  await page.waitForTimeout(1_000);

  const visibleNodes = await page.locator(".react-flow__node:visible").count();
  const firstNode = page.locator(".react-flow__node:visible").first();
  await firstNode.click();
  const selectedPanel = page.getByText("Machine sélectionnée", { exact: true });
  await selectedPanel.waitFor({ state: "visible" });
  const selectedCardVisible = await page.getByText("Détails temps réel", { exact: true }).isVisible();
  await page.screenshot({
    path: path.join(artifactDir, "supervision-desktop.png"),
    fullPage: true,
  });

  await page.getByRole("button", { name: "Éditer flux" }).click();
  await page.getByText("Catalogue machines", { exact: true }).waitFor();
  await firstNode.click();
  await page.getByRole("button", { name: "Retirer" }).click();
  const catalogAsset = page.getByTestId("hidden-asset").first();
  const catalogueRestored = await catalogAsset.isVisible();
  if (catalogueRestored) await catalogAsset.click();
  await page.screenshot({
    path: path.join(artifactDir, "topology-editor-desktop.png"),
    fullPage: true,
  });

  await page.getByRole("button", { name: "Ouvrir l'agent SANAD" }).click();
  const agent = page.getByRole("region", { name: "Agent opérationnel SANAD" });
  await agent.waitFor({ state: "visible" });
  const agentBounds = await agent.boundingBox();
  await page.screenshot({
    path: path.join(artifactDir, "agent-desktop.png"),
    fullPage: true,
  });

  const noHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  await page.close();
  return {
    visibleNodes,
    selectedCardVisible,
    catalogueRestored,
    editorAvailable: true,
    agentWithinViewport: Boolean(
      agentBounds &&
        agentBounds.x >= 0 &&
        agentBounds.y >= 0 &&
        agentBounds.x + agentBounds.width <= 1600 &&
        agentBounds.y + agentBounds.height <= 1000,
    ),
    noHorizontalOverflow,
    errors,
  };
}

async function verifyMobile(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await login(page);
  await page.getByRole("button", { name: "Ouvrir l'agent SANAD" }).click();
  const agent = page.getByRole("region", { name: "Agent opérationnel SANAD" });
  await agent.waitFor({ state: "visible" });
  const agentBounds = await agent.boundingBox();
  await page.screenshot({
    path: path.join(artifactDir, "agent-mobile.png"),
    fullPage: true,
  });
  const noHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  await page.close();
  return {
    agentWithinViewport: Boolean(
      agentBounds &&
        agentBounds.x >= 0 &&
        agentBounds.y >= 0 &&
        agentBounds.x + agentBounds.width <= 390 &&
        agentBounds.y + agentBounds.height <= 844,
    ),
    noHorizontalOverflow,
    errors,
  };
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
  desktop.visibleNodes >= 6 &&
  desktop.selectedCardVisible &&
  desktop.catalogueRestored &&
  desktop.agentWithinViewport &&
  desktop.noHorizontalOverflow &&
  desktop.errors.length === 0 &&
  mobile.agentWithinViewport &&
  mobile.noHorizontalOverflow &&
  mobile.errors.length === 0;
if (!valid) process.exitCode = 1;
