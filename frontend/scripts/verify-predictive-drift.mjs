import { execFileSync } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const appUrl = process.env.SANAD_FRONTEND_URL ?? "http://127.0.0.1:3000";
const username = process.env.SANAD_TEST_USERNAME ?? "admin";
const password = process.env.SANAD_TEST_PASSWORD ?? "pass";
const artifactDir = path.resolve(process.cwd(), "../.artifacts/predictive-drift");

function chromiumPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  return execFileSync("which", ["google-chrome"], { encoding: "utf8" }).trim();
}

async function login(page) {
  await page.goto(appUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  const button = page.getByRole("button", { name: "Se connecter" });
  const dashboard = page.getByRole("heading", { name: "Supervision en direct" });
  await Promise.race([
    button.waitFor({ state: "visible", timeout: 30_000 }),
    dashboard.waitFor({ state: "visible", timeout: 30_000 }),
  ]);
  if (await button.isVisible().catch(() => false)) {
    await page.getByLabel("Identifiant").fill(username);
    await page.getByLabel("Mot de passe", { exact: true }).fill(password);
    await button.click();
  }
  await dashboard.waitFor({ state: "visible", timeout: 60_000 });
}

await mkdir(artifactDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: chromiumPath(),
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on("pageerror", (error) => errors.push(error.message));
page.on("console", (message) => {
  if (message.type() === "error") errors.push(message.text());
});
try {
  await login(page);
  await page.goto(`${appUrl}/performance`, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  const panel = page.getByRole("heading", { name: "Dérives prédictives" });
  await panel.waitFor({ state: "visible", timeout: 60_000 });
  await page.getByText(/Prévision suspendue|Aucune dérive prédite|pré-alerte/).first().waitFor({
    state: "visible",
    timeout: 60_000,
  });
  const noOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth,
  );
  await page.screenshot({
    path: path.join(artifactDir, "performance-drift-desktop.png"),
    fullPage: true,
  });
  const result = {
    panelVisible: true,
    staleOrPredictionStateVisible: true,
    noHorizontalOverflow: noOverflow,
    errors,
  };
  console.log(JSON.stringify(result, null, 2));
  if (!result.noHorizontalOverflow || errors.length) process.exitCode = 1;
} finally {
  await browser.close();
}
