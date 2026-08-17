import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const appUrl = process.env.SANAD_FRONTEND_URL ?? "http://127.0.0.1:3000";
const username = process.env.SANAD_TEST_USERNAME ?? "admin";
const password = process.env.SANAD_TEST_PASSWORD ?? "pass";
const artifactDir = path.resolve(process.cwd(), "../.artifacts/performance-audit");

const routes = [
  { name: "supervision", path: "/", ready: ["heading", "Supervision en direct"] },
  { name: "equipements", path: "/equipements", ready: ["heading", "Détail des équipements"] },
  { name: "incidents", path: "/incidents", ready: ["heading", "Incidents et interventions"] },
  { name: "performance", path: "/performance", ready: ["heading", "Performance opérationnelle"] },
  { name: "jumeau-3d", path: "/jumeau-3d", ready: ["canvas", ""] },
];

function resolveChromium() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  for (const command of ["google-chrome", "chromium", "chromium-browser"]) {
    try {
      return execFileSync("which", [command], { encoding: "utf8" }).trim();
    } catch {
      // Try the next executable.
    }
  }
  throw new Error("Chromium introuvable. Définir CHROMIUM_PATH.");
}

async function login(page) {
  await page.goto(appUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  const button = page.getByRole("button", { name: "Se connecter" });
  const dashboard = page.getByRole("heading", {
    name: "Supervision en direct",
  });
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

async function auditRoute(page, route) {
  const errors = [];
  const failedRequests = [];
  const onPageError = (error) => errors.push(error.message);
  const onRequestFailed = (request) => {
    if (request.failure()?.errorText !== "net::ERR_ABORTED") {
      failedRequests.push(request.url());
    }
  };
  page.on("pageerror", onPageError);
  page.on("requestfailed", onRequestFailed);

  const startedAt = performance.now();
  await page.goto(`${appUrl}${route.path}`, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  if (route.ready[0] === "canvas") {
    await page.locator("canvas").waitFor({ state: "visible", timeout: 60_000 });
    await page
      .getByText("Chargement de la scène industrielle")
      .waitFor({ state: "hidden", timeout: 60_000 });
  } else {
    await page
      .getByRole(route.ready[0], { name: route.ready[1] })
      .waitFor({ state: "visible", timeout: 60_000 });
  }
  await page.waitForTimeout(500);
  const readyMs = Math.round(performance.now() - startedAt);

  const browserMetrics = await page.evaluate(() => {
    const navigation = performance.getEntriesByType("navigation")[0];
    const resources = performance.getEntriesByType("resource");
    const paint = performance.getEntriesByName("first-contentful-paint")[0];
    return {
      responseStartMs: Math.round(navigation?.responseStart ?? 0),
      domContentLoadedMs: Math.round(navigation?.domContentLoadedEventEnd ?? 0),
      loadMs: Math.round(navigation?.loadEventEnd ?? 0),
      firstContentfulPaintMs: Math.round(paint?.startTime ?? 0),
      transferKb: Math.round(
        ((navigation?.transferSize ?? 0) +
          resources.reduce((total, item) => total + item.transferSize, 0)) /
          1024,
      ),
      resourceCount: resources.length,
      domNodes: document.getElementsByTagName("*").length,
      brokenImages: [...document.images].filter(
        (image) => !image.complete || image.naturalWidth === 0,
      ).length,
      horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });

  await page.screenshot({
    path: path.join(artifactDir, `${route.name}.png`),
    animations: "disabled",
  });
  page.off("pageerror", onPageError);
  page.off("requestfailed", onRequestFailed);
  return { name: route.name, readyMs, ...browserMetrics, errors, failedRequests };
}

await mkdir(artifactDir, { recursive: true });
const browser = await chromium.launch({
  executablePath: resolveChromium(),
  headless: true,
  args: [
    "--no-sandbox",
    "--disable-gpu",
    "--enable-webgl",
    "--enable-unsafe-swiftshader",
  ],
});

let result;
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await context.newPage();
  await login(page);
  const pages = [];
  for (const route of routes) pages.push(await auditRoute(page, route));
  result = { generatedAt: new Date().toISOString(), appUrl, pages };
  await context.close();
} finally {
  await browser.close();
}

await writeFile(
  path.join(artifactDir, "results.json"),
  `${JSON.stringify(result, null, 2)}\n`,
);
console.log(JSON.stringify(result, null, 2));

if (
  result.pages.some(
    (page) =>
      page.errors.length > 0 ||
      page.failedRequests.length > 0 ||
      page.brokenImages > 0 ||
      page.horizontalOverflow,
  )
) {
  process.exitCode = 1;
}
