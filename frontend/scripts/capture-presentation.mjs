import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const appUrl = process.env.SANAD_FRONTEND_URL ?? "http://127.0.0.1:3000";
const username = process.env.SANAD_TEST_USERNAME ?? "admin";
const password = process.env.SANAD_TEST_PASSWORD ?? "pass";
const outputDir = path.resolve(process.cwd(), "public/presentation");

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
  await page.waitForTimeout(800);
}

async function capture(page, filename) {
  await page.screenshot({
    path: path.join(outputDir, filename),
    animations: "disabled",
  });
}

await mkdir(outputDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: resolveChromium(),
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-gpu",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--enable-unsafe-swiftshader",
  ],
});

try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  await authenticate(page);
  await capture(page, "supervision.png");

  await page.getByRole("button", { name: "Éditer flux" }).click();
  await page.getByText("Catalogue machines", { exact: true }).waitFor();
  await capture(page, "topology-editor.png");

  await page.getByRole("button", { name: "Nouveau" }).click();
  const machineEditor = page.getByTestId("machine-editor");
  await machineEditor.waitFor({ state: "visible" });
  await machineEditor
    .getByRole("button", { name: "Concasseur à mâchoires" })
    .click();
  await page.waitForTimeout(500);
  await capture(page, "machine-editor.png");
  await machineEditor.getByTitle("Fermer").click();

  await page.getByRole("button", { name: "Ouvrir l'agent SANAD" }).click();
  await page.getByRole("region", { name: "Agent opérationnel SANAD" }).waitFor();
  await capture(page, "agent.png");

  await page.goto(`${appUrl}/equipements`, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  await page.getByRole("heading", { name: "Détail des équipements" }).waitFor();
  await page.waitForTimeout(800);
  await capture(page, "equipment-history.png");

  await page.goto(`${appUrl}/jumeau-3d`, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  await page.locator("canvas").waitFor({ state: "visible", timeout: 60_000 });
  await page
    .getByText("Chargement de la scène industrielle")
    .waitFor({ state: "hidden", timeout: 60_000 });
  await page.waitForTimeout(1_500);
  await capture(page, "twin3d.png");

  console.log(`Captures enregistrées dans ${outputDir}`);
} finally {
  await browser.close();
}
