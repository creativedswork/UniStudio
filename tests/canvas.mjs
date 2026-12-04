import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const plugin = resolve(process.env.UNIBLENDER_ROOT || "../CodexBlenderPlugin");
const { chromium } = createRequire(resolve(plugin, "package.json"))("playwright");
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
const errors = [];
const qa = ".canova/qa";
await mkdir(qa, { recursive: true });
page.on("pageerror", error => errors.push(error.message));
try {
  await page.goto(`http://127.0.0.1:${process.env.STUDIO_PORT || 4370}/`);
  assert.equal(await page.locator(".node").count(), 1);
  await page.screenshot({ path: `${qa}/blank.png`, animations: "disabled" });
  await page.locator("#files").setInputFiles([{
    name: "reference.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfWQAAAAASUVORK5CYII=", "base64"),
  }]);
  assert.equal(await page.locator(".tile").count(), 4);
  await page.getByRole("button", { name: "移除 reference.png" }).click();
  assert.equal(await page.locator(".node").count(), 1);

  await page.getByRole("button", { name: "查看示例" }).click();
  await page.getByRole("button", { name: "确认构图" }).waitFor({ timeout: 8000 });
  await page.getByRole("button", { name: "适应画布" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".media img").length >= 8, null, { timeout: 8000 });
  const order = await page.locator("#composer, [data-row=assets], [data-row=agent], [data-row=geometry], [data-row=composition]")
    .evaluateAll(cards => cards.map(card => card.getBoundingClientRect().left));
  assert.ok(order.every((left, index) => index === 0 || left > order[index - 1]));
  const assets = await page.locator("[data-row=assets] .tile").evaluateAll(cards => cards.map(card => card.getBoundingClientRect().top));
  assert.ok(assets.every((top, index) => index === 0 || top > assets[index - 1]));
  assert.match(await page.locator("[data-row=geometry] .budget-count").innerText(), /已用 2 \/ 3 轮/);
  assert.match(await page.locator("[data-row=composition] .budget-count").innerText(), /已用 1 \/ 2 轮/);
  await page.screenshot({ path: `${qa}/composition.png`, animations: "disabled" });
  await page.getByRole("button", { name: "查看白模场景" }).click();
  await page.locator("#detail-body canvas").waitFor({ timeout: 8000 });
  await page.screenshot({ path: `${qa}/preview.png`, animations: "disabled" });
  await page.getByRole("button", { name: "关闭预览" }).click();
  await page.getByText("查看各阶段轮数").click();
  assert.match(await page.locator(".agent-budget-row").last().innerText(), /最终交付\s+已用 0 \/ 1 轮/);
  await page.getByText("查看各阶段轮数").click();
  await page.getByRole("button", { name: "要求修改" }).click();
  await page.getByLabel("修改要求").fill("把木屋向左移");
  await page.getByLabel("本次修订轮数").fill("2");
  await page.getByRole("button", { name: "提交修订提议" }).click();
  await page.getByRole("button", { name: "授权 2 轮修订" }).click();
  const rounds = await page.locator("[data-row=composition] .budget-count").allTextContents();
  assert.deepEqual(rounds, ["阶段 · 已用 1 / 2 轮", "最近修订 · 已用 1 / 2 轮"]);
  await page.screenshot({ path: `${qa}/revision-rounds.png`, animations: "disabled" });
  await page.getByRole("button", { name: "确认构图" }).click();
  await page.getByRole("heading", { name: "最终交付" }).waitFor({ timeout: 12000 });
  assert.equal(await page.locator("[data-row=materials_base-assets] .tile").count(), 2);
  await page.getByRole("button", { name: "适应画布" }).click();
  await page.screenshot({ path: `${qa}/delivery.png`, animations: "disabled" });

  await page.getByRole("button", { name: "新建画布" }).click();
  assert.equal(await page.locator(".node").count(), 1);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => document.querySelector(".composer").getBoundingClientRect().right < window.innerWidth);
  await page.screenshot({ path: `${qa}/mobile.png`, animations: "disabled" });
  assert.deepEqual(errors, []);
  console.log("横向画布、资产分支、阶段轮数、独立修订轮数、白模预览和移动端均通过");
} finally {
  await browser.close();
}
