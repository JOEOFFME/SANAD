import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { chromium } from "playwright-core";

const appUrl = process.env.SANAD_FRONTEND_URL ?? "http://127.0.0.1:3000";
const username = process.env.SANAD_TEST_USERNAME ?? "admin";
const password = process.env.SANAD_TEST_PASSWORD ?? "pass";
const artifactDir = path.resolve(process.cwd(), "../.artifacts/twin3d-e2e");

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

async function launchBrowser() {
  return chromium.launch({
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
  await dashboardHeading.waitFor({ state: "visible", timeout: 60_000 });
}

async function waitForScene(page) {
  await login(page);
  await page.goto(`${appUrl}/jumeau-3d`, {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  await page.locator("canvas").waitFor({ state: "visible", timeout: 60_000 });
  await page
    .getByText("Chargement de la scène industrielle")
    .waitFor({ state: "hidden", timeout: 60_000 });
  await page.waitForTimeout(500);
}

async function inspectCanvas(page) {
  const width = 128;
  const height = 96;
  await page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    if (!canvas) throw new Error("3D canvas unavailable");
    for (const element of document.body.querySelectorAll("*")) {
      if (!(element instanceof HTMLElement)) continue;
      if (
        element === canvas ||
        element.contains(canvas) ||
        canvas.contains(element)
      ) {
        continue;
      }
      element.dataset.twinPixelVisibility =
        element.style.visibility || "__unset__";
      element.style.visibility = "hidden";
    }
  });
  await page.waitForTimeout(50);
  let screenshot;
  try {
    const canvasBounds = await page.locator("canvas").boundingBox();
    if (!canvasBounds) throw new Error("3D canvas bounds unavailable");
    // A locator screenshot waits for a stable element, while the twin is
    // intentionally animated. Capture the canvas rectangle from the page.
    screenshot = await page.screenshot({
      clip: canvasBounds,
      animations: "allow",
    });
  } finally {
    await page.evaluate(() => {
      for (const element of document.querySelectorAll(
        "[data-twin-pixel-visibility]",
      )) {
        if (!(element instanceof HTMLElement)) continue;
        const previous = element.dataset.twinPixelVisibility;
        if (previous === "__unset__") {
          element.style.removeProperty("visibility");
        } else {
          element.style.visibility = previous ?? "";
        }
        delete element.dataset.twinPixelVisibility;
      }
    });
  }
  return page.evaluate(
    async ({ imageUrl, width: sampleWidth, height: sampleHeight }) => {
      const image = new Image();
      image.src = imageUrl;
      await image.decode();
      const probe = document.createElement("canvas");
      probe.width = sampleWidth;
      probe.height = sampleHeight;
      const context = probe.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("2D canvas context unavailable");
      context.drawImage(image, 0, 0, sampleWidth, sampleHeight);
      const pixels = context.getImageData(
        0,
        0,
        sampleWidth,
        sampleHeight,
      ).data;
      const buckets = new Set();
      let sum = 0;
      let sumSquares = 0;
      let bright = 0;
      let minX = sampleWidth;
      let minY = sampleHeight;
      let maxX = -1;
      let maxY = -1;

      for (let index = 0; index < pixels.length; index += 4) {
        const r = pixels[index];
        const g = pixels[index + 1];
        const b = pixels[index + 2];
        const pixel = index / 4;
        const x = pixel % sampleWidth;
        const y = Math.floor(pixel / sampleWidth);
        const luminance = r * 0.2126 + g * 0.7152 + b * 0.0722;
        sum += luminance;
        sumSquares += luminance * luminance;
        buckets.add(`${r >> 4}-${g >> 4}-${b >> 4}`);
        if (luminance > 92) {
          bright += 1;
          minX = Math.min(minX, x);
          minY = Math.min(minY, y);
          maxX = Math.max(maxX, x);
          maxY = Math.max(maxY, y);
        }
      }

      const count = sampleWidth * sampleHeight;
      const mean = sum / count;
      const standardDeviation = Math.sqrt(
        sumSquares / count - mean * mean,
      );
      return {
        uniqueColorBuckets: buckets.size,
        luminanceStdDev: Number(standardDeviation.toFixed(2)),
        brightRatio: Number((bright / count).toFixed(3)),
        brightBounds:
          bright > 0
            ? {
                left: Number((minX / sampleWidth).toFixed(3)),
                top: Number((minY / sampleHeight).toFixed(3)),
                right: Number((maxX / sampleWidth).toFixed(3)),
                bottom: Number((maxY / sampleHeight).toFixed(3)),
              }
            : null,
      };
    },
    {
      imageUrl: `data:image/png;base64,${screenshot.toString("base64")}`,
      width,
      height,
    },
  );
}

async function inspectModelAsset(page) {
  const response = await page.request.get(
    `${appUrl}/models/sanad-connected-plant.glb`,
  );
  return {
    status: response.status(),
    bytes: (await response.body()).byteLength,
  };
}

async function verifyDesktop(browser) {
  const errors = [];
  const page = await browser.newPage({
    viewport: { width: 1600, height: 1000 },
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await waitForScene(page);
  await page.waitForTimeout(1_200);

  const before = await page.screenshot({
    path: path.join(artifactDir, "desktop-before.png"),
  });
  const pixels = await inspectCanvas(page);
  await page.getByRole("button", { name: "Rotation automatique" }).click();
  await page.waitForTimeout(1_800);
  const after = await page.screenshot({
    path: path.join(artifactDir, "desktop-after.png"),
  });
  await page.getByRole("button", { name: /HP400/ }).click();
  await page
    .getByRole("button", { name: "Centrer la caméra sur cet actif" })
    .click();

  const canvas = await page.locator("canvas").boundingBox();
  const modelAsset = await inspectModelAsset(page);
  const inspector = await page.locator("aside").last().innerText();
  await page.close();
  return {
    canvas,
    pixels,
    modelAsset,
    sceneMoved:
      createHash("sha256").update(before).digest("hex") !==
      createHash("sha256").update(after).digest("hex"),
    selectedHP400:
      inspector.includes("HP400") && inspector.includes("Concasseur HP400"),
    errors,
  };
}

async function verifyMobile(browser) {
  const errors = [];
  const page = await browser.newPage({
    viewport: { width: 430, height: 932 },
  });
  page.on("pageerror", (error) => errors.push(error.message));
  await waitForScene(page);
  await page.waitForTimeout(800);
  await page.screenshot({
    path: path.join(artifactDir, "mobile.png"),
  });

  const canvas = await page.locator("canvas").boundingBox();
  const pixels = await inspectCanvas(page);
  const toolbar = await page
    .getByRole("button", { name: "Réinitialiser la caméra" })
    .boundingBox();
  const inspectorAction = await page
    .getByRole("link", { name: "Ouvrir le dossier actif" })
    .boundingBox();
  await page.close();
  return {
    canvas,
    pixels,
    controlsSeparated: Boolean(
      toolbar &&
        inspectorAction &&
        toolbar.y > inspectorAction.y + inspectorAction.height,
    ),
    errors,
  };
}

await mkdir(artifactDir, { recursive: true });
const browser = await launchBrowser();
let desktop;
let mobile;
try {
  desktop = await verifyDesktop(browser);
  mobile = await verifyMobile(browser);
} finally {
  await browser.close();
}
const result = { desktop, mobile };
const desktopBounds = desktop.pixels.brightBounds;
const mobileBounds = mobile.pixels.brightBounds;
const valid =
  desktop.canvas?.width === 1600 &&
  desktop.canvas.height === 888 &&
  desktop.sceneMoved &&
  desktop.selectedHP400 &&
  desktop.modelAsset.status === 200 &&
  desktop.modelAsset.bytes > 1_500_000 &&
  desktop.modelAsset.bytes < 2_500_000 &&
  desktop.pixels.uniqueColorBuckets > 40 &&
  desktop.pixels.luminanceStdDev > 18 &&
  desktop.pixels.brightRatio > 0.025 &&
  desktopBounds &&
  desktopBounds.left > 0.01 &&
  desktopBounds.right < 0.99 &&
  desktopBounds.bottom < 0.99 &&
  desktop.errors.length === 0 &&
  mobile.canvas?.width === 430 &&
  mobile.canvas.height === 868 &&
  mobile.controlsSeparated &&
  mobile.pixels.uniqueColorBuckets > 30 &&
  mobile.pixels.luminanceStdDev > 12 &&
  mobile.pixels.brightRatio > 0.01 &&
  mobileBounds &&
  mobileBounds.left > 0.01 &&
  mobileBounds.right < 0.99 &&
  mobileBounds.bottom < 0.99 &&
  mobile.errors.length === 0;

console.log(JSON.stringify(result, null, 2));
if (!valid) process.exitCode = 1;
