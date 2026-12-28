/**
 * verify-game.mjs — Playwright smoke self-check: serve dist → zero console errors → three-state screenshots →
 * **direction-mapping assertions** (directly targets the most frequent playtest defect). When changing the input
 * mapping you must sync the assertions here.
 *
 * Usage: npm run build && node scripts/verify-game.mjs
 * Serves dist/public when a backend has been grafted on, otherwise dist/.
 *
 * Notes:
 * - The canvas is looked up by id — CANVAS_ID below must match the <canvas id="..."> that
 *   src/pages/Home.tsx renders. Rename it in one place and you must rename it in the other.
 * - Both WebGL and 2D canvases are supported: WebGL is read through readPixels (needs
 *   preserveDrawingBuffer), a 2D canvas through getImageData.
 * - Headless falls back to SwiftShader (software GL): it proves rendering/logic correctness only,
 *   never performance. Measure fps on a real GPU separately.
 * - Screenshots land in verification-shots/ (process files: review them, then delete the dir
 *   before delivery — the deliverable must not keep process artifacts).
 */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { existsSync, mkdirSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// fileURLToPath, not URL.pathname: .pathname keeps percent-encoding, so a project living under a
// path with a space (or any non-ASCII character) would yield ".../My%20Games/app" and every
// existsSync() below would miss, reporting "no build output" for a build that is right there.
const ROOT = fileURLToPath(new URL("../", import.meta.url));
// Build output location depends on whether a backend has been grafted on:
// plain game template -> dist/ ; after backend-building -> dist/public/ (dist/boot.js is the server bundle).
const DIST = existsSync(join(ROOT, "dist/public/index.html"))
  ? join(ROOT, "dist/public")
  : join(ROOT, "dist");
if (!existsSync(join(DIST, "index.html"))) {
  console.error(`VERIFY FAIL: no build output at ${DIST} — run \`npm run build\` first`);
  process.exit(1);
}
const SHOTS = join(ROOT, "verification-shots");
mkdirSync(SHOTS, { recursive: true });

// Must match <canvas id="..."> in src/pages/Home.tsx. Change both together.
const CANVAS_ID = "game-canvas";

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".json": "application/json", ".wasm": "application/wasm" };

const server = createServer(async (req, res) => {
  try {
    const raw = req.url === "/" ? "/index.html" : req.url.split("?")[0];
    // Decode: request paths are percent-encoded, so an asset named "level 1.png" arrives as
    // "level%201.png" and would 404 (surfacing later as a bogus console-error failure).
    let path;
    try { path = decodeURIComponent(raw); } catch { path = raw; }
    const file = resolve(DIST, "." + path);
    if (file !== DIST && !file.startsWith(DIST + sep)) { res.writeHead(403).end(); return; }
    const data = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream" });
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
});

const fail = (msg) => { console.error("VERIFY FAIL:", msg); server.close(); process.exit(1); };

await new Promise((r) => server.listen(0, r));
const port = server.address().port;
// prefer the playwright-bundled browser; fall back to system chrome (CHROMIUM_PATH overrides)
const CANDIDATES = [
  process.env.CHROMIUM_PATH,
  "/usr/bin/chromium",
  "/opt/gchrome/opt/google/chrome/chrome",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
].filter(Boolean);
let browser;
for (const exe of [null, ...CANDIDATES]) {
  try {
    browser = await chromium.launch(exe
      ? { executablePath: exe, args: ["--no-sandbox", "--disable-gpu-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--disable-dev-shm-usage"] }
      : {});
    break;
  } catch { /* try the next one */ }
}
if (!browser) fail("no usable browser found (playwright bundled/chrome/chromium all unavailable)");
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

const consoleErrors = [];
page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
page.on("pageerror", (e) => consoleErrors.push(String(e)));

await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
// The page boots through a React shell (src/main.tsx -> src/App.tsx -> src/pages/Home.tsx),
// so the canvas only exists after the first effect runs: wait for the readiness flag the game
// raises on its first rendered frame, then fall back to a fixed delay if it never appears.
await page
  .waitForFunction(() => window.__GAME_READY__ === true, null, { timeout: 8000 })
  .catch(() => console.warn("WARN: window.__GAME_READY__ never turned true — falling back to a fixed wait (raise the flag in src/game/boot.ts)"));
await page.waitForTimeout(1200);

// 1) The canvas must actually render content (not a black screen). Judge by reading the drawing
//    buffer, not the screenshot — on headless/swiftshader the compositor may show the canvas as
//    black while the drawing buffer holds the real frame. WebGL needs preserveDrawingBuffer for
//    that read (the template's src/game/boot.ts enables it); 2D canvases go through getImageData.
const shot = await page.evaluate((id) => {
  const SAMPLES = [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75]];
  const el = document.getElementById(id);
  if (!el) {
    const others = Array.from(document.querySelectorAll("canvas")).map((c) => c.id || "(no id)");
    return { kind: "no-canvas", others };
  }
  if (!(el instanceof HTMLCanvasElement)) return { kind: "not-canvas", tag: el.tagName.toLowerCase() };

  const gl = el.getContext("webgl2") || el.getContext("webgl");
  if (gl) {
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    if (!w || !h) return { kind: "empty-buffer", api: "webgl", w, h };
    const px = new Uint8Array(4);
    let lit = 0;
    for (const [fx, fy] of SAMPLES) {
      gl.readPixels((w * fx) | 0, (h * fy) | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      if (px[3] > 0 && px[0] + px[1] + px[2] > 8) lit++;
    }
    return { kind: "lit", api: "webgl", lit, total: SAMPLES.length };
  }

  const ctx = el.getContext("2d");
  if (ctx) {
    const w = el.width, h = el.height;
    if (!w || !h) return { kind: "empty-buffer", api: "2d", w, h };
    let lit = 0;
    try {
      for (const [fx, fy] of SAMPLES) {
        const d = ctx.getImageData((w * fx) | 0, (h * fy) | 0, 1, 1).data;
        if (d[3] > 0 && d[0] + d[1] + d[2] > 8) lit++;
      }
    } catch (e) {
      return { kind: "tainted", message: String(e) };
    }
    return { kind: "lit", api: "2d", lit, total: SAMPLES.length };
  }
  return { kind: "no-context" };
}, CANVAS_ID);

if (consoleErrors.length) console.error("BROWSER ERRORS:", consoleErrors);
switch (shot.kind) {
  case "no-canvas":
    fail(
      `no element with id="${CANVAS_ID}" on the page, so the render check could not run.\n` +
      `  This script looks up document.getElementById("${CANVAS_ID}"); the template renders that id from src/pages/Home.tsx.\n` +
      (shot.others.length
        ? `  Canvases that do exist: ${shot.others.join(", ")} — you renamed the id.\n`
        : `  There is no <canvas> on the page at all — did startGame() run, or did the page throw before mounting?\n`) +
      `  Fix: keep id="${CANVAS_ID}" in the page, or change CANVAS_ID at the top of this script to the id you use.`
    );
    break;
  case "not-canvas":
    fail(`the element with id="${CANVAS_ID}" is a <${shot.tag}>, not a <canvas> — give the canvas that id (src/pages/Home.tsx), or point CANVAS_ID at the right element.`);
    break;
  case "no-context":
    fail(`#${CANVAS_ID} exposes neither a WebGL nor a 2D context — this is not a drawable canvas, so "black" cannot be judged. Check how the renderer acquires its context in src/game/boot.ts.`);
    break;
  case "tainted":
    fail(`#${CANVAS_ID} is a 2D canvas whose pixels cannot be read back (${shot.message}) — a cross-origin image tainted it. Serve textures from the project itself so the render check can run.`);
    break;
  case "empty-buffer":
    fail(`#${CANVAS_ID} has a zero-sized ${shot.api} buffer (${shot.w}x${shot.h}) — the canvas was never sized. Set renderer.setSize()/canvas.width+height in src/game/boot.ts.`);
    break;
  case "lit":
    if (shot.lit < 2) {
      fail(shot.api === "webgl"
        ? `#${CANVAS_ID} (WebGL) is black: only ${shot.lit}/${shot.total} sampled pixels carry colour. If you are sure the game has visuals, check whether the renderer disabled preserveDrawingBuffer — without it the buffer reads back empty.`
        : `#${CANVAS_ID} (2D) is blank: only ${shot.lit}/${shot.total} sampled pixels carry colour. Nothing was drawn to the 2D context by the time of the check.`);
    }
    break;
  default:
    fail(`unexpected canvas check result: ${JSON.stringify(shot)}`);
}
await page.screenshot({ path: join(SHOTS, "01-title.png") });

// 2) Three-player setup: dice order, tie handling, and unique ship selection.
await page.getByRole("button", { name: "3 位舰长" }).click();
await page.getByRole("button", { name: "启航" }).click();
await page.waitForFunction(() => window.__starState?.().screen === "setup");
await page.evaluate(() => { let calls = 0; const values = [0.999, 0.70, 0.45, 0.25, 0.10]; window.__STAR_STORE__.random = () => { calls += 1; return values[Math.min(values.length - 1, Math.floor((calls - 1) / 8))]; }; });
for (let guard = 0; guard < 30; guard++) {
  const stage = await page.evaluate(() => window.__starState?.().setup?.stage);
  if (stage === "ships") break;
  if (guard === 29) fail(`setup dice order did not resolve within 30 rolls: ${JSON.stringify(await page.evaluate(() => window.__starState?.().setup))}`);
  await page.getByRole("button", { name: "掷骰排序" }).click();
  await page.waitForFunction(() => !window.__starState?.().setup?.rolling, null, { timeout: 5000 });
  await page.waitForTimeout(80);
}
const selectionOrder = await page.evaluate(() => window.__starState?.().setup?.order ?? []);
if (new Set(selectionOrder).size !== 3) fail("setup did not produce a unique three-player selection order");
if (await page.locator(".ship-choice").count() !== 6) fail("expanded hangar does not show all six spacecraft models");
for (const modelId of ["capitalHeavy", "luckyScout", "escapeTwin"]) {
  const disabledCapital = await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll(".ship-choice"));
    return buttons.filter((button) => button.disabled && (button.textContent?.includes("金星资本母舰") || button.textContent?.includes("泰坦双体运输舰"))).length === 2;
  });
  if (modelId !== "capitalHeavy" && !disabledCapital) fail("both visual variants of an already selected ship class were not disabled");
  await page.locator(".ship-choice").filter({ hasText: modelId === "capitalHeavy" ? "泰坦双体运输舰" : modelId === "luckyScout" ? "星羽幸运侦察机" : "双子掠影侦察艇" }).click();
  await page.waitForTimeout(100);
}
await page.waitForFunction(() => window.__starState?.().screen === "playing");
await page.waitForFunction(() => window.__shipProbe?.().filter((ship) => ship.shipId).length === 3 && window.__shipProbe?.().every((ship) => ship.modelLoaded), null, { timeout: 10000 });
const fleet = await page.evaluate(() => window.__starState?.().players.map((p) => ({ id: p.id, shipId: p.shipId, credits: p.credits })) ?? []);
if (new Set(fleet.map((p) => p.shipId)).size !== 3) fail("ship selections are not unique");
const loadedModels = await page.evaluate(() => window.__shipProbe?.().map((ship) => ship.modelId) ?? []);
if (!["capitalHeavy", "luckyScout", "escapeTwin"].every((id) => loadedModels.includes(id))) fail(`new spacecraft models were not loaded: ${loadedModels.join(",")}`);
if (await page.locator(".ship-choice").count() !== 0) fail("ship setup did not close after selecting from the six-model hangar");
if ((fleet.find((p) => p.shipId === "capital")?.credits ?? 0) < 2200) fail("capital ship did not receive at least 2200 starting credits");
const firstPlayer = selectionOrder[0];
const secondPlayer = selectionOrder[1];
const thirdPlayer = selectionOrder[2];
const initialCurrent = await page.evaluate(() => window.__starState?.().current);
if (initialCurrent !== firstPlayer) fail("first ship selector did not receive the first game turn");

// Ordinary capital turn: force 1 + 1, then verify control advances to the lucky ship.
await page.evaluate(() => { window.__STAR_STORE__.random = () => 0; });
await page.getByRole("button", { name: "掷骰跃迁" }).click();
await page.waitForFunction(() => window.__starState?.().flight && window.__flightProbe().progress > 0.12, null, { timeout: 5000 });
const flightBefore = await page.evaluate(() => window.__flightProbe());
await page.waitForTimeout(220);
const flightAfter = await page.evaluate(() => window.__flightProbe());
if (!(flightAfter.progress > flightBefore.progress)) fail("flight did not advance continuously");
if (flightAfter.trailVisible < 1) fail("jet trail was not visible during flight");
await page.screenshot({ path: join(SHOTS, "02-continuous-flight.png") });
await page.waitForFunction(() => window.__starState?.().decision?.kind === "story", null, { timeout: 20000 });
if (!await page.locator("#decision-title").textContent().then((text) => text?.includes("漂流殖民船"))) fail("story event did not open the configured rescue scenario");
await page.screenshot({ path: join(SHOTS, "02-story-choice.png") });
await page.getByRole("button", { name: /只打捞货舱/ }).click();
await page.waitForFunction(() => window.__starState?.().phase === "awaitRoll", null, { timeout: 10000 });
if (await page.evaluate(() => window.__starState?.().current) !== secondPlayer) fail(`ordinary turn did not pass to the second selector: ${JSON.stringify(await page.evaluate(() => ({ current: window.__starState?.().current, phase: window.__starState?.().phase, log: window.__starState?.().logs[0] })))} expected ${secondPlayer}`);
const firstTrail = await page.evaluate((id) => window.__starState?.().players[id].trail ?? [], firstPlayer);
if (firstTrail.length < 2 || firstTrail[0].tileId !== 2 || firstTrail[0].dice?.join("+") !== "1+1") fail("travel history did not record the first dice landing");
const otherPlayerName = await page.evaluate((id) => window.__starState?.().players[id].name ?? "", secondPlayer);
await page.getByRole("button", { name: `查看${otherPlayerName}状态` }).click();
if (!await page.locator(".fleet-console").textContent().then((text) => text?.includes("LUCK-66"))) fail("fleet selector did not open the selected lucky ship");
await page.getByRole("tab", { name: /足迹/ }).click();
if (await page.locator(".history-trail button").count() < 1) fail("history tab did not render the selected ship trail");
await page.locator(".history-trail button").first().click();
if (!await page.locator(".console-tabs").textContent().then((text) => text?.includes("地产资产"))) fail("history footprint did not open its tile");

// Lucky six: move seven, resolve the landed investment, then retain control for a bonus roll.
await page.evaluate(() => { let calls = 0; window.__STAR_STORE__.random = () => { calls += 1; return calls === 15 ? 0.999 : 0; }; });
await page.getByRole("button", { name: "掷骰跃迁" }).click();
await page.waitForFunction(() => window.__starState?.().phase === "decision", null, { timeout: 20000 });
if (!await page.evaluate(() => window.__starState?.().bonusRoll)) fail("lucky six was not recorded before landing resolution");
await page.getByRole("button", { name: "暂不投资，结束回合" }).click();
await page.waitForFunction(() => window.__starState?.().phase === "awaitRoll", null, { timeout: 10000 });
if (await page.evaluate(() => window.__starState?.().current) !== secondPlayer) fail("lucky ship did not retain control after landing resolution");

// Active escape failure on a tax tile must cost exactly double (200), then pass the turn.
await page.evaluate((playerId) => {
  const store = window.__STAR_STORE__;
  store.snapshot.players[playerId].position = 2;
  store.snapshot.selectedTile = 2;
  store.random = () => 0;
  store.notify();
}, secondPlayer);
await page.getByRole("button", { name: "掷骰跃迁" }).click();
await page.waitForFunction(() => window.__starState?.().decision?.kind === "escape", null, { timeout: 20000 });
const beforeDouble = await page.evaluate(() => window.__starState?.().players[window.__starState().current].credits ?? 0);
await page.evaluate(() => { window.__STAR_STORE__.random = () => 0.999; });
await page.getByRole("button", { name: "尝试逃逸" }).click();
await page.waitForFunction(() => window.__starState?.().phase === "awaitRoll", null, { timeout: 10000 });
const afterDouble = await page.evaluate((id) => window.__starState?.().players[id].credits ?? 0, secondPlayer);
if (beforeDouble - afterDouble !== 200) fail(`active escape failure charged ${beforeDouble - afterDouble}, expected 200`);

// Escape ship: automatic failure charges only the normal 100 tax.
await page.evaluate((playerId) => {
  const store = window.__STAR_STORE__;
  store.snapshot.current = playerId;
  store.snapshot.players[playerId].position = 2;
  store.snapshot.selectedTile = 2;
  store.random = () => 0;
  store.notify();
}, thirdPlayer);
const beforeAuto = await page.evaluate((id) => window.__starState?.().players[id].credits ?? 0, thirdPlayer);
await page.evaluate(() => { let calls = 0; window.__STAR_STORE__.random = () => { calls += 1; return calls > 16 ? 0.999 : 0; }; });
await page.getByRole("button", { name: "掷骰跃迁" }).click();
await page.waitForFunction(() => window.__starState?.().decision?.guaranteed === true, null, { timeout: 20000 });
await page.getByRole("button", { name: "接受普通惩罚" }).click();
await page.waitForFunction(() => window.__starState?.().phase === "awaitRoll", null, { timeout: 10000 });
const afterAuto = await page.evaluate((id) => window.__starState?.().players[id].credits ?? 0, thirdPlayer);
if (beforeAuto - afterAuto !== 100) fail(`automatic escape failure charged ${beforeAuto - afterAuto}, expected 100`);

// Ordinary investment failure must not deduct funds; capital's chance is separately asserted as 100%.
await page.evaluate((playerId) => {
  const store = window.__STAR_STORE__;
  store.snapshot.current = playerId;
  store.snapshot.players[playerId].position = 5;
  store.snapshot.selectedTile = 5;
  store.random = () => 0;
  store.notify();
}, secondPlayer);
await page.getByRole("button", { name: "掷骰跃迁" }).click();
await page.waitForFunction(() => window.__starState?.().decision?.kind === "buy", null, { timeout: 20000 });
if (await page.evaluate(() => window.__starState?.().decision?.chance) !== 0.85) fail("ordinary investment chance is not 85%");
const beforeInvestment = await page.evaluate((id) => window.__starState?.().players[id].credits ?? 0, secondPlayer);
await page.evaluate(() => { window.__STAR_STORE__.random = () => 0.999; });
await page.getByRole("button", { name: "尝试收购" }).click();
await page.waitForFunction(() => window.__starState?.().phase === "awaitRoll", null, { timeout: 10000 });
const afterInvestment = await page.evaluate((id) => window.__starState?.().players[id].credits ?? 0, secondPlayer);
if (beforeInvestment !== afterInvestment) fail("failed investment incorrectly deducted credits");
if (!await page.locator(".acquisition-toast.error").textContent().then((text) => text?.includes("收购失败") && text?.includes("未扣除星币"))) fail("failed acquisition did not show a clear no-charge notice");
if (!await page.locator(".asset-registration.unowned").count()) fail("failed acquisition did not leave the tile marked unowned");

// Successful acquisition updates the owner registry, result toast and tile detail.
await page.evaluate((playerId) => {
  const store = window.__STAR_STORE__;
  store.snapshot.current = playerId;
  store.snapshot.players[playerId].position = 5;
  store.snapshot.selectedTile = 5;
  store.random = () => 0;
  store.notify();
}, firstPlayer);
await page.getByRole("button", { name: "掷骰跃迁" }).click();
await page.waitForFunction(() => window.__starState?.().decision?.kind === "buy", null, { timeout: 20000 });
await page.getByRole("button", { name: "尝试收购" }).click();
await page.waitForFunction(() => window.__starState?.().phase === "awaitRoll", null, { timeout: 10000 });
if (!await page.locator(".acquisition-toast.success").textContent().then((text) => text?.includes("收购成功"))) fail("successful acquisition did not show a success toast");
if (!await page.locator(".asset-registration.acquired").count()) fail("successful acquisition was not registered in tile details");
if (!await page.evaluate((id) => window.__starState?.().owners[7] === id && window.__starState().selectedTile === 7, firstPlayer)) fail("successful acquisition did not preserve the acquired tile and owner");
const firstPlayerName = await page.evaluate((id) => window.__starState?.().players[id].name ?? "", firstPlayer);
await page.getByRole("button", { name: `查看${firstPlayerName}状态` }).click();
if (await page.locator(".asset-portfolio-list > button").count() !== 1) fail("successful acquisition did not appear in the owner's complete portfolio");
if (!await page.locator(".asset-portfolio-list").textContent().then((text) => text?.includes("木卫二冰下海洋") && text?.includes("巨行星") && text?.includes("当前通行费") && text?.includes("资产估值"))) fail("portfolio item is missing group, rent or valuation details");
await page.screenshot({ path: join(SHOTS, "02-acquisition-success.png") });

// Star-core overdrive spends exactly two cores and extends this flight by three tiles.
await page.evaluate((playerId) => {
  const store = window.__STAR_STORE__;
  store.snapshot.current = playerId;
  store.snapshot.players[playerId].position = 0;
  store.snapshot.players[playerId].cores = 2;
  store.random = () => 0;
  store.notify();
}, secondPlayer);
const secondPlayerName = await page.evaluate((id) => window.__starState?.().players[id].name ?? "", secondPlayer);
await page.getByRole("button", { name: `查看${secondPlayerName}状态` }).click();
await page.getByRole("tab", { name: "能力", exact: true }).click();
await page.getByRole("button", { name: /星核超载 \+3 格/ }).click();
await page.getByRole("button", { name: "掷骰跃迁" }).click();
await page.waitForFunction(() => window.__starState?.().flight?.path.length === 6, null, { timeout: 5000 });
await page.waitForFunction(() => window.__starState?.().decision?.kind === "buy", null, { timeout: 20000 });
if (await page.evaluate((id) => window.__starState?.().players[id].cores, secondPlayer) !== 1) fail("overdrive or double-dice core reward settled incorrectly");
await page.getByRole("button", { name: "暂不投资，结束回合" }).click();
await page.waitForFunction(() => window.__starState?.().phase === "awaitRoll", null, { timeout: 10000 });

// Full near-earth group plus trade week reaches the confirmed 200% final rent cap: 24 × 2 = 48.
await page.evaluate(({ first, second }) => {
  const store = window.__STAR_STORE__;
  for (const tileId of [1, 3, 5]) store.snapshot.owners[tileId] = first;
  store.snapshot.galaxy = { ...store.snapshot.galaxy, id: "trade", name: "自由贸易周", rentMultiplier: 1.5 };
  store.snapshot.current = second;
  store.snapshot.players[second].position = 23;
  store.random = () => 0;
  store.notify();
}, { first: firstPlayer, second: secondPlayer });
const beforeLinkedRent = await page.evaluate((id) => window.__starState?.().players[id].credits ?? 0, firstPlayer);
await page.getByRole("button", { name: "掷骰跃迁" }).click();
await page.waitForFunction(() => window.__starState?.().phase === "awaitRoll", null, { timeout: 20000 });
const afterLinkedRent = await page.evaluate((id) => window.__starState?.().players[id].credits ?? 0, firstPlayer);
if (afterLinkedRent - beforeLinkedRent !== 48) fail(`linked group rent paid ${afterLinkedRent - beforeLinkedRent}, expected the 200% cap of 48`);
await page.getByRole("button", { name: `查看${firstPlayerName}状态` }).click();
await page.getByRole("tab", { name: "地产资产" }).click();
if (await page.locator(".asset-portfolio-list > button").count() !== 4) fail("complete portfolio did not show all four acquired planets");
const portfolioText = await page.locator(".asset-portfolio-list").textContent();
for (const name of ["月球静海基地", "火星奥林帕斯城", "谷神星矿区", "木卫二冰下海洋"]) {
  if (!portfolioText?.includes(name)) fail(`complete portfolio omitted ${name}`);
}
await page.getByRole("button", { name: "查看月球静海基地资产详情" }).click();
if (!await page.locator(".tile-copy h2").textContent().then((text) => text?.includes("月球静海基地"))) fail("portfolio item did not switch the current tile inspector");
if (await page.locator('.asset-portfolio-list > button[aria-pressed="true"]').count() !== 1) fail("selected portfolio asset was not highlighted");
await page.evaluate(async () => {
  const store = window.__STAR_STORE__;
  store.snapshot.round = 3;
  store.snapshot.current = store.snapshot.turnOrder[store.snapshot.turnOrder.length - 1];
  await store.finishTurn();
});
if (!await page.evaluate(() => window.__starState?.().round === 4 && window.__starState().galaxy.id !== "normal")) fail("galaxy event did not trigger on round four");
if (!await page.locator(".galaxy-chip.active").count()) fail("galaxy event was not shown in the top bar");

// Save migration/reload keeps all three selected ships.
await page.reload({ waitUntil: "networkidle" });
await page.waitForFunction(() => window.__GAME_READY__ === true, null, { timeout: 8000 });
await page.getByRole("button", { name: "继续上次航程" }).click();
await page.waitForFunction(() => window.__starState?.().screen === "playing");
await page.waitForFunction(() => window.__shipProbe?.().every((ship) => ship.modelLoaded), null, { timeout: 10000 });
const restoredShips = await page.evaluate(() => new Set(window.__starState?.().players.map((p) => p.shipId)).size);
if (restoredShips !== 3) fail("saved game did not preserve all three selected ships");
const restoredModels = await page.evaluate(() => window.__shipProbe?.().map((ship) => ship.modelId) ?? []);
if (!["capitalHeavy", "luckyScout", "escapeTwin"].every((id) => restoredModels.includes(id))) fail("saved game did not preserve the selected visual models");
if (!await page.evaluate(() => window.__starState?.().players.every((player) => player.trail.length >= 1))) fail("saved game did not preserve travel histories");
await page.getByRole("button", { name: `查看${firstPlayerName}状态` }).click();
await page.getByRole("tab", { name: "地产资产" }).click();
if (await page.locator(".asset-portfolio-list > button").count() !== 4) fail("saved game did not preserve the complete asset portfolio");
const restoredPortfolio = await page.locator(".asset-portfolio-list").textContent();
if (!["月球静海基地", "火星奥林帕斯城", "谷神星矿区", "木卫二冰下海洋"].every((name) => restoredPortfolio?.includes(name))) fail("restored portfolio does not contain every owned planet");

// 4) Gameplay screenshot + Esc pause.
await page.screenshot({ path: join(SHOTS, "02-gameplay.png") });
await page.keyboard.press("Escape");
await page.waitForTimeout(300);
await page.screenshot({ path: join(SHOTS, "03-paused.png") });

// Mobile solo mode: the user controls player 0; the other fleet rolls, invests and passes automatically.
const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
mobile.on("pageerror", (e) => consoleErrors.push(String(e)));
await mobile.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
await mobile.getByRole("button", { name: "启航" }).click();
await mobile.waitForFunction(() => window.__starState?.().screen === "setup");
await mobile.evaluate(() => {
  let calls = 0;
  window.__STAR_STORE__.random = () => {
    calls += 1;
    if (calls <= 8) return 0.999;
    return 0;
  };
});
if (!await mobile.evaluate(() => window.__starState?.().mode === "solo" && window.__starState().humanPlayer === 0)) fail("mobile did not start in single-user mode");
await mobile.getByRole("button", { name: "掷骰排序" }).click();
await mobile.waitForFunction(() => window.__starState?.().setup?.stage === "ships", null, { timeout: 15000 });
const mobileOrder = await mobile.evaluate(() => window.__starState?.().setup?.order ?? []);
if (mobileOrder.join(",") !== "0,1") fail(`mobile computer setup roll did not complete automatically: ${mobileOrder.join(",")}`);
const overflow = await mobile.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
if (overflow) fail("mobile fleet setup overflows horizontally");
await mobile.screenshot({ path: join(SHOTS, "04-mobile-setup.png") });
await mobile.locator(".ship-choice").filter({ hasText: "金星资本母舰" }).click();
await mobile.waitForFunction(() => window.__starState?.().screen === "playing", null, { timeout: 15000 });
await mobile.waitForFunction(() => window.__shipProbe?.().filter((ship) => ship.shipId).length === 2 && window.__shipProbe?.().filter((ship) => ship.shipId).every((ship) => ship.modelLoaded), null, { timeout: 10000 });
if (await mobile.locator(".player-card").count() !== 1 || await mobile.locator(".fleet-selector button").count() !== 1) fail("mobile panel shows more than the user's own role");
if (!await mobile.locator(".player-list").textContent().then((text) => text?.includes("青穹号") && !text?.includes("赤霄号"))) fail("mobile player panel did not isolate the user's role");
const rollBounds = await mobile.locator(".roll-button").boundingBox();
if (!rollBounds || rollBounds.y < 0 || rollBounds.y + rollBounds.height > 844) fail("mobile dashboard pushed the dice button outside the viewport");
await mobile.screenshot({ path: join(SHOTS, "05-mobile-dashboard.png") });

// Force a computer turn onto an unowned planet. It must roll and resolve the purchase without any user click or modal.
await mobile.evaluate(() => {
  const store = window.__STAR_STORE__;
  store.snapshot.current = 1;
  store.snapshot.players[1].position = 5;
  store.snapshot.phase = "awaitRoll";
  store.snapshot.decision = null;
  store.snapshot.notice = null;
  store.random = () => 0;
  store.notify();
});
await mobile.waitForFunction(() => window.__starState?.().decision?.kind === "buy" && window.__starState().current === 1, null, { timeout: 20000 });
if (await mobile.locator(".decision-modal").count()) fail("computer decision incorrectly opened a user decision modal");
if (!await mobile.locator(".roll-button").isDisabled()) fail("user roll button was enabled during the computer turn");
if (await mobile.locator(".player-card").count() !== 1) fail("computer turn changed the user's single-role panel");
await mobile.screenshot({ path: join(SHOTS, "06-mobile-ai-turn.png") });
await mobile.waitForFunction(() => window.__starState?.().current === 0 && window.__starState().phase === "awaitRoll", null, { timeout: 20000 });
if (!await mobile.evaluate(() => window.__starState?.().owners[7] === 1)) fail("computer did not automatically complete its investment");
if (!await mobile.locator(".roll-button").isEnabled()) fail("control did not return to the mobile user after the computer turn");
await mobile.getByRole("button", { name: "掷骰跃迁" }).click();
await mobile.waitForFunction(() => window.__starState?.().decision?.kind === "story" && window.__starState().current === 0, null, { timeout: 20000 });
await mobile.evaluate(() => { window.__STAR_STORE__.snapshot.players[0].credits = 0; window.__STAR_STORE__.notify(); });
const unavailableStoryOption = mobile.locator('.story-options button[aria-disabled="true"]').first();
if (await unavailableStoryOption.count() !== 1) fail(`mobile story did not mark the unaffordable option: ${await mobile.locator(".story-options").textContent()} · ${JSON.stringify(await mobile.evaluate(() => ({ current: window.__starState?.().current, credits: window.__starState?.().players[0].credits, story: window.__starState?.().decision?.storyId })))}`);
await unavailableStoryOption.evaluate((button) => { if (button instanceof HTMLButtonElement) button.click(); });
if (!await mobile.locator(".story-feedback").textContent().then((text) => text?.includes("还差 100 星币"))) fail("unaffordable story option did not explain why it could not be used");
const storyOption = mobile.getByRole("button", { name: /只打捞货舱/ });
if (await storyOption.count() !== 1) fail("mobile human story did not provide the free salvage option");
await storyOption.click();
await mobile.waitForFunction(() => window.__starState?.().decision === null && window.__starState().phase !== "decision", null, { timeout: 5000 });
await mobile.close();

// Full random mode: random fleet assignment plus all three new ship systems and the property market.
const randomPage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
randomPage.on("pageerror", (e) => consoleErrors.push(String(e)));
await randomPage.goto(`http://127.0.0.1:${port}/`, { waitUntil: "networkidle" });
await randomPage.getByRole("button", { name: "随机·完整" }).click();
await randomPage.getByRole("button", { name: "启航" }).click();
await randomPage.evaluate(() => { let calls = 0; window.__STAR_STORE__.random = () => { calls += 1; return calls <= 8 ? 0.999 : calls <= 16 ? 0 : 0.999; }; });
for (let guard = 0; guard < 4; guard++) {
  if (await randomPage.evaluate(() => window.__starState?.().screen === "playing")) break;
  await randomPage.getByRole("button", { name: "掷骰排序" }).click();
  await randomPage.waitForFunction(() => !window.__starState?.().setup?.rolling, null, { timeout: 5000 });
}
await randomPage.waitForFunction(() => window.__starState?.().screen === "playing", null, { timeout: 10000 });
if (!await randomPage.evaluate(() => window.__starState?.().gameMode === "random" && new Set(window.__starState().players.map((player) => player.shipId)).size === 2)) fail("random mode did not assign unique full-roster ships");
if (!await randomPage.evaluate(() => {
  const state = window.__starState();
  const inspector = state?.players.find((player) => player.shipId === "inspector");
  return !!inspector && inspector.modelId !== "inspector" && inspector.disguisedAs !== null && !state.players.some((player) => player.id !== inspector.id && player.shipId === inspector.disguisedAs);
})) fail("inspector did not automatically disguise as an absent ship on deployment");

// Put a pirate and inspector on the same tile, then use the real plunder dialog.
await randomPage.evaluate(() => {
  const store = window.__STAR_STORE__;
  Object.assign(store.snapshot.players[0], { shipId: "pirate", modelId: "pirate", credits: 1000, position: 5, actionRound: 0, pirateWins: 0, invinciblePirate: false });
  Object.assign(store.snapshot.players[1], { shipId: "inspector", modelId: "inspector", credits: 1000, position: 5, actionRound: 0 });
  store.snapshot.current = 0; store.snapshot.phase = "awaitRoll"; store.snapshot.interaction = null; store.random = () => 0; store.notify();
});
await randomPage.waitForFunction(() => window.__shipProbe?.().some((ship) => ship.modelId === "pirate") && window.__shipProbe?.().some((ship) => ship.modelId === "inspector") && window.__shipProbe?.().filter((ship) => ship.modelId).every((ship) => ship.modelLoaded), null, { timeout: 10000 });
await randomPage.screenshot({ path: join(SHOTS, "08a-ability-cards.png") });
await randomPage.getByRole("button", { name: "掠夺", exact: true }).click();
await randomPage.getByRole("button", { name: /赤霄号 · 督查机/ }).click();
if (await randomPage.evaluate(() => window.__starState?.().players[0].credits) !== 500) fail("plundering an inspector did not fine half the pirate's assets");

// Cash plus property plunder on dice 1 transfers a gray asset.
await randomPage.evaluate(() => {
  const store = window.__STAR_STORE__;
  Object.assign(store.snapshot.players[0], { credits: 1000, actionRound: 0 });
  Object.assign(store.snapshot.players[1], { shipId: "lucky", modelId: "lucky", credits: 1000, actionRound: 0 });
  store.snapshot.owners[7] = 1; store.snapshot.owners[1] = 1;
  store.snapshot.phase = "awaitRoll"; store.random = () => 0; store.notify();
  store.executePlunder(1, 10);
});
if (!await randomPage.evaluate(() => window.__starState?.().players[0].credits === 1100 && window.__starState().players[1].credits === 900 && window.__starState().owners[7] === 0 && window.__starState().markets[7].gray)) fail("pirate cash or gray-property plunder did not settle correctly");
await randomPage.getByRole("tab", { name: "地产资产" }).click();
if (await randomPage.locator(".property-card.gray").count() !== 1) fail("gray property was not rendered as a red property card");
await randomPage.waitForFunction(() => [...document.querySelectorAll(".property-card img")].every((image) => image.complete && image.naturalWidth > 0), null, { timeout: 5000 });
await randomPage.screenshot({ path: join(SHOTS, "08b-gray-property-cards.png") });
await randomPage.getByRole("tab", { name: "能力", exact: true }).click();

// A third successful plunder activates permanent invincibility until inspector enforcement.
await randomPage.evaluate(() => {
  const store = window.__STAR_STORE__;
  store.snapshot.players[0].pirateWins = 2; store.snapshot.players[0].actionRound = 0;
  store.random = () => 0; store.executePlunder(1, 10);
});
if (!await randomPage.evaluate(() => window.__starState?.().players[0].invinciblePirate)) fail("three successful plunders did not activate invincible pirate");
await randomPage.evaluate(() => {
  const store = window.__STAR_STORE__;
  store.snapshot.players[1].position = 10; store.snapshot.players[0].position = 5; store.snapshot.players[0].tractorRound = 0;
  store.executeTractor(1);
});
if (await randomPage.evaluate(() => window.__starState?.().players[1].position) !== 9) fail("invincible pirate did not move the target one tile toward itself");
await randomPage.evaluate(() => {
  const store = window.__STAR_STORE__;
  Object.assign(store.snapshot.players[1], { shipId: "inspector", modelId: "inspector", actionRound: 0 });
  store.snapshot.current = 1; store.snapshot.phase = "awaitRoll"; store.snapshot.owners[7] = 0; store.snapshot.markets[7].gray = true;
  store.random = () => 0; store.executeEnforce(0);
});
if (!await randomPage.evaluate(() => window.__starState?.().owners[7] === null && !window.__starState().players[0].invinciblePirate)) fail("inspector did not seize gray property and remove invincibility");

// Fuel stance locks permanently; a later alignment cannot replace it.
await randomPage.evaluate(() => {
  const store = window.__STAR_STORE__;
  Object.assign(store.snapshot.players[0], { shipId: "fuel", modelId: "fuel", actionRound: 0, stance: "none", accomplicePenalty: 0, position: 5 });
  Object.assign(store.snapshot.players[1], { shipId: "pirate", modelId: "pirate", position: 5 });
  store.snapshot.current = 0; store.snapshot.phase = "awaitRoll"; store.random = () => 0; store.executeFuel(1);
});
if (!await randomPage.evaluate(() => window.__starState?.().players[0].stance === "accomplice" && window.__starState().players[0].accomplicePenalty === 0.1)) fail("first pirate fuel did not lock accomplice stance");
await randomPage.evaluate(() => {
  const store = window.__STAR_STORE__;
  store.snapshot.players[0].actionRound = 0; store.snapshot.players[1].shipId = "inspector"; store.snapshot.players[1].modelId = "inspector"; store.executeFuel(1);
});
if (await randomPage.evaluate(() => window.__starState?.().players[0].stance) !== "accomplice") fail("fuel stance changed after its one permanent choice");

// Passive disguise is automatic, permanent and never consumes an action.
const passiveDisguise = await randomPage.evaluate(() => {
  const store = window.__STAR_STORE__;
  const inspector = store.snapshot.players[1];
  store.snapshot.current = 1; inspector.shipId = "inspector"; inspector.modelId = "inspector"; inspector.disguisedAs = null; inspector.actionRound = 0;
  store.applyPassiveDisguises(store.snapshot.players); store.notify();
  return { actual: inspector.shipId, modelId: inspector.modelId, disguisedAs: inspector.disguisedAs, actionRound: inspector.actionRound, occupied: store.snapshot.players.some((player) => player.id !== inspector.id && player.shipId === inspector.disguisedAs) };
});
if (passiveDisguise.actual !== "inspector" || passiveDisguise.modelId === "inspector" || !passiveDisguise.disguisedAs || passiveDisguise.occupied || passiveDisguise.actionRound !== 0) fail(`passive inspector disguise failed: ${JSON.stringify(passiveDisguise)}`);
if (await randomPage.getByRole("button", { name: "伪装", exact: true }).count()) fail("passive disguise still has an active action button");

// Fuel-owned property never charges rent.
await randomPage.evaluate(() => {
  const store = window.__STAR_STORE__;
  store.snapshot.players[0].credits = 1000; store.snapshot.players[1].credits = 1000; store.snapshot.owners[1] = 0;
  store.payRent(store.snapshot.players[1], store.snapshot.players[0], { id: 1, name: "月球静海基地", short: "月球", type: "property", price: 120, rent: 24 }, 48);
});
if (await randomPage.evaluate(() => window.__starState?.().players[1].credits) !== 1000) fail("fuel-owned property incorrectly charged rent");

// Market movement remains clamped, and a targeted sale transfers both cash and ownership.
const tradeResult = await randomPage.evaluate(() => {
  const store = window.__STAR_STORE__;
  store.random = () => 0.999; store.updateMarket();
  const clamped = Object.values(store.snapshot.markets).every((market) => market.priceFactor >= 0.7 && market.priceFactor <= 1.6 && market.rentFactor >= 0.6 && market.rentFactor <= 1.8);
  store.snapshot.current = 0; store.snapshot.phase = "awaitRoll"; store.snapshot.players[0].lastTradeRound = 0; store.snapshot.players[0].credits = 1000; store.snapshot.players[1].credits = 2000;
  store.snapshot.owners[1] = 0;
  const price = Math.round(120 * store.snapshot.markets[1].priceFactor);
  const offered = store.proposeTrade("sell", 1, 1, price);
  store.respondTrade(true);
  return { clamped, offered, owner: store.snapshot.owners[1], sellerCredits: store.snapshot.players[0].credits, buyerCredits: store.snapshot.players[1].credits, price };
});
if (!tradeResult.clamped || !tradeResult.offered || tradeResult.owner !== 1 || tradeResult.sellerCredits !== 1000 + tradeResult.price || tradeResult.buyerCredits !== 2000 - tradeResult.price) fail(`dynamic market or targeted trade failed: ${JSON.stringify(tradeResult)}`);

// Escape's one guaranteed use also blocks pirate plunder without losing cash.
await randomPage.evaluate(() => {
  const store = window.__STAR_STORE__;
  Object.assign(store.snapshot.players[0], { shipId: "pirate", modelId: "pirate", position: 5, actionRound: 0 });
  Object.assign(store.snapshot.players[1], { shipId: "escape", modelId: "escape", position: 5, credits: 1000, escapeBoost: true });
  store.snapshot.current = 0; store.snapshot.phase = "awaitRoll"; store.executePlunder(1, 50);
});
if (!await randomPage.evaluate(() => window.__starState?.().players[1].credits === 1000 && !window.__starState().players[1].escapeBoost)) fail("guaranteed escape did not block pirate plunder");

// A lucky reroll caused by a pirate landing cannot trigger another bonus roll, even on sixes.
await randomPage.evaluate(() => {
  const store = window.__STAR_STORE__;
  Object.assign(store.snapshot.players[0], { shipId: "lucky", modelId: "lucky", position: 0, actionRound: 0 });
  Object.assign(store.snapshot.players[1], { shipId: "pirate", modelId: "pirate", position: 12 });
  store.snapshot.current = 0; store.snapshot.phase = "awaitRoll"; store.snapshot.bonusRoll = false; store.random = () => 0.999; store.notify();
});
await randomPage.getByRole("button", { name: "掷骰跃迁" }).click();
await randomPage.waitForFunction(() => window.__starState?.().current === 1 && window.__starState().phase === "awaitRoll", null, { timeout: 20000 });
if (!await randomPage.evaluate(() => window.__starState?.().players[0].position === 12 && !window.__starState().bonusRoll)) fail("pirate-forced lucky reroll incorrectly allowed a six bonus");
await randomPage.screenshot({ path: join(SHOTS, "08-random-mode-models.png") });
await randomPage.close();

// 5) Zero console errors
if (consoleErrors.length) fail(`${consoleErrors.length} console error(s): ${consoleErrors[0]}`);

await browser.close();
server.close();
console.log("VERIFY OK: render/setup/ships/lucky/escape/investment/save/pause/mobile/console all passed; screenshots in verification-shots/");
