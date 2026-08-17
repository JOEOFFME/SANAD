import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const appUrl = process.env.SANAD_FRONTEND_URL ?? "http://127.0.0.1:3000";
const username = process.env.SANAD_TEST_USERNAME ?? "admin";
const password = process.env.SANAD_TEST_PASSWORD ?? "pass";
const artifactDir = path.resolve(process.cwd(), "../.artifacts/dynamic-editor");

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
  const dashboard = page.getByRole("heading", { name: "Supervision en direct" });
  await Promise.race([
    loginButton.waitFor({ state: "visible", timeout: 30_000 }),
    dashboard.waitFor({ state: "visible", timeout: 30_000 }),
  ]);
  if (await loginButton.isVisible().catch(() => false)) {
    await page.getByLabel("Identifiant").fill(username);
    await page.getByLabel("Mot de passe", { exact: true }).fill(password);
    await loginButton.click();
  }
  await dashboard.waitFor({ state: "visible", timeout: 60_000 });
  await page.locator(".react-flow__node").first().waitFor({ timeout: 30_000 });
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
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errors = watchErrors(page);
  await login(page);
  await page.getByRole("button", { name: "Nouveau" }).click();
  const editor = page.getByTestId("machine-editor");
  await editor.waitFor({ state: "visible" });
  await editor.getByRole("button", { name: "Concasseur à mâchoires" }).click();
  await editor.locator('input[aria-label="Quantité"]').fill("3");
  await editor.getByLabel("Type de capteur à ajouter").selectOption("pressure");
  await editor.getByRole("button", { name: "Ajouter" }).click();
  await editor.getByLabel("Type du capteur 5").fill("acoustic_emission");
  const newSensorCount = await editor.locator('input[type="checkbox"]').count();
  const customSensorType = await editor.getByLabel("Type du capteur 5").inputValue();
  const templateCount = await editor
    .locator("section")
    .first()
    .getByRole("button")
    .count();
  const drawerBounds = await editor.boundingBox();
  await page.screenshot({
    path: path.join(artifactDir, "new-machine-desktop.png"),
    animations: "disabled",
  });

  await editor.getByTitle("Fermer").click();
  await page.locator(".react-flow__node:visible").first().click();
  await page.getByRole("button", { name: "Modifier" }).click();
  await editor.waitFor({ state: "visible" });
  const editHeading = await editor.getByRole("heading", { name: /Modifier/ }).textContent();
  const existingSensorCount = await editor.locator('input[type="checkbox"]').count();
  await page.screenshot({
    path: path.join(artifactDir, "edit-machine-desktop.png"),
    animations: "disabled",
  });
  let deleteRequested = false;
  await page.route(/\/assets\/\d+(?:\?.*)?$/, async (route) => {
    if (route.request().method() === "DELETE") {
      deleteRequested = true;
      await route.fulfill({ status: 204 });
      return;
    }
    await route.continue();
  });
  const nodesBeforeDelete = await page.locator(".react-flow__node:visible").count();
  await editor.getByRole("button", { name: "Supprimer" }).click();
  const deleteDialog = page.getByTestId("asset-delete-dialog");
  await deleteDialog.waitFor({ state: "visible" });
  await deleteDialog.getByLabel("Motif de suppression").fill("Test de suppression contrôlée");
  const code = await editor.getByLabel("Code actif").inputValue();
  await deleteDialog.getByLabel(new RegExp(`Saisir.*${code}`)).fill(code);
  await deleteDialog.getByRole("button", { name: "Supprimer" }).click();
  await deleteDialog.waitFor({ state: "hidden" });
  const nodesAfterDelete = await page.locator(".react-flow__node:visible").count();
  const noHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  await page.close();
  return {
    templateCount,
    newSensorCount,
    customSensorType,
    existingSensorCount,
    editHeading,
    deleteRequested,
    deleteConfirmed: true,
    nodeRemoved: nodesAfterDelete === nodesBeforeDelete - 1,
    drawerWithinViewport: Boolean(
      drawerBounds &&
        drawerBounds.x >= 0 &&
        drawerBounds.x + drawerBounds.width <= 1600,
    ),
    noHorizontalOverflow,
    errors,
  };
}

async function verifyMobile(browser) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = watchErrors(page);
  await login(page);
  await page.getByRole("button", { name: "Nouveau" }).click();
  const editor = page.getByTestId("machine-editor");
  await editor.waitFor({ state: "visible" });
  const bounds = await editor.boundingBox();
  const catalogueVisible = await page.getByTestId("machine-catalogue").isVisible();
  const noHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  await page.screenshot({
    path: path.join(artifactDir, "new-machine-mobile.png"),
    animations: "disabled",
  });
  await page.close();
  return {
    drawerUsesViewport: Boolean(
      bounds &&
        bounds.x === 0 &&
        bounds.y === 0 &&
        bounds.width === 390 &&
        bounds.height === 844,
    ),
    desktopCatalogueHidden: !catalogueVisible,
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
  desktop.templateCount >= 12 &&
  desktop.newSensorCount >= 5 &&
  desktop.customSensorType === "acoustic_emission" &&
  desktop.existingSensorCount >= 1 &&
  desktop.deleteRequested &&
  desktop.deleteConfirmed &&
  desktop.nodeRemoved &&
  desktop.drawerWithinViewport &&
  desktop.noHorizontalOverflow &&
  desktop.errors.length === 0 &&
  mobile.drawerUsesViewport &&
  mobile.desktopCatalogueHidden &&
  mobile.noHorizontalOverflow &&
  mobile.errors.length === 0;
if (!valid) process.exitCode = 1;
