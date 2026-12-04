import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

function twoObjectGlb() {
  const positions = Buffer.from(new Float32Array([
    -1, 0, -1, 1, 0, -1, 0, 1, 0,
    -1, 0, 0, 1, 0, 0, 1, 2, 0, -1, 0, 0, 1, 2, 0, -1, 2, 0,
  ]).buffer);
  const document = JSON.stringify({
    asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0, 2] }],
    nodes: [
      { extras: { scene_node_id: "chair" }, children: [1], translation: [2, 0, 0] },
      { mesh: 0 }, { mesh: 1, extras: { scene_node_id: "screen" } },
    ],
    meshes: [0, 1].map(POSITION => ({ primitives: [{ attributes: { POSITION } }] })),
    buffers: [{ byteLength: positions.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 36 }, { buffer: 0, byteOffset: 36, byteLength: 72 }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [-1, 0, -1], max: [1, 1, 0] },
      { bufferView: 1, componentType: 5126, count: 6, type: "VEC3", min: [-1, 0, 0], max: [1, 2, 0] },
    ],
  });
  const jsonChunk = Buffer.from(document.padEnd(Math.ceil(document.length / 4) * 4));
  const header = Buffer.alloc(20), binary = Buffer.alloc(8);
  header.write("glTF");
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(28 + jsonChunk.length + positions.length, 8);
  header.writeUInt32LE(jsonChunk.length, 12);
  header.write("JSON", 16);
  binary.writeUInt32LE(positions.length, 0);
  binary.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jsonChunk, binary, positions]);
}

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
  const live = await browser.newPage({ viewport: { width: 1600, height: 1100 } });
  live.on("pageerror", error => errors.push(error.message));
  await live.addInitScript(() => sessionStorage.setItem("unistudio-run", "thumbnail-test"));
  await live.route("**/api/runs/thumbnail-test", route => route.fulfill({ json: {
    id: "thumbnail-test", prompt: "对象缩略图", assets: [], status: "idle", busy: false, phase: "composition",
    stages: {
      geometry: { phase: "geometry", iteration: 1, revisionId: null, objects: [
        { id: "chair", label: "网背椅", status: "built" },
        { id: "screen", label: "显示器", status: "built" },
        { id: "planned", label: "待建资产", status: "planned" },
      ] },
      composition: { phase: "composition", iteration: 2, revisionId: null, glb: "/thumbnail-test.glb" },
    },
  } }));
  let glbRequests = 0;
  await live.route("**/thumbnail-test.glb", route => {
    glbRequests++;
    return route.fulfill({ contentType: "model/gltf-binary", body: twoObjectGlb() });
  });
  await live.goto(`http://127.0.0.1:${process.env.STUDIO_PORT || 4370}/`);
  await live.waitForFunction(() => document.querySelectorAll("[data-row=geometry] .tile img").length === 2, null, { timeout: 12000 });
  const thumbnails = await live.locator("[data-row=geometry] .tile img").evaluateAll(images => images.map(img => ({ label: img.alt, src: img.src })));
  assert.deepEqual(thumbnails.map(image => image.label), ["网背椅", "显示器"]);
  assert.notEqual(thumbnails[0].src, thumbnails[1].src);
  assert.equal(glbRequests, 1);
  const progress = await browser.newPage();
  progress.on("pageerror", error => errors.push(error.message));
  await progress.addInitScript(() => sessionStorage.setItem("unistudio-run", "workflow-test"));
  const activeStage = { phase: "appearance", iteration: 5, revisionId: null, job: "running", status: "edit" };
  const run = { id: "workflow-test", prompt: "外观检查", connected: true, assets: [], status: "running",
    busy: true, phase: "appearance", stages: { appearance: activeStage } };
  await progress.route("**/api/runs/workflow-test", route => route.fulfill({ json: run }));
  await progress.goto(`http://127.0.0.1:${process.env.STUDIO_PORT || 4370}/`);
  const badge = progress.locator("[data-row=appearance] .phase-state");
  const flow = progress.locator("#flow");
  await badge.getByText("Blender 正在生成", { exact: true }).waitFor();
  await flow.waitFor({ state: "visible" });
  const frame = await flow.evaluate(element => element.toDataURL());
  await progress.waitForFunction(previous => document.getElementById("flow").toDataURL() !== previous, frame);
  await progress.screenshot({ path: `${qa}/workflow-progress.png`, animations: "disabled" });

  await progress.emulateMedia({ reducedMotion: "reduce" });
  await progress.waitForFunction(() => document.getElementById("flow").getContext("2d").getLineDash().length === 0);
  assert.equal(await flow.evaluate(element => element.getContext("2d").lineDashOffset), 0);

  Object.assign(activeStage, { job: "done", status: "review" });
  await badge.getByText("Agent 正在检查", { exact: true }).waitFor();
  await flow.waitFor({ state: "visible" });
  await progress.emulateMedia({ reducedMotion: "no-preference" });

  Object.assign(activeStage, { ready: true, status: "awaiting_review" });
  Object.assign(run, { busy: false, status: "idle" });
  await badge.getByText("等待你确认", { exact: true }).waitFor();
  await flow.waitFor({ state: "hidden" });
  assert.equal(await badge.getAttribute("data-flow"), "waiting");

  Object.assign(activeStage, { ready: false, job: "failed", status: "edit", error: "test error" });
  await badge.getByText("场景操作失败", { exact: true }).waitFor();
  await flow.waitFor({ state: "hidden" });

  Object.assign(run, { phase: "final", stages: { ...run.stages,
    final: { phase: "final", iteration: 6, purpose: "delivery", status: "completed", files: [] },
  } });
  const delivery = progress.locator("[data-row=final]");
  await delivery.getByText("待导出", { exact: true }).waitFor();
  await flow.waitFor({ state: "hidden" });

  Object.assign(run, { connected: false, status: "recovered", sceneId: "scene_fixture" });
  const final = run.stages.final;
  final.exportIssue = "disk_full";
  final.revisionId = null;
  final.files = [{ name: "best.blend", url: "/fixture.blend" }];
  await delivery.getByText("上次导出时磁盘空间不足", { exact: false }).waitFor();
  await delivery.getByRole("link", { name: "下载 BLEND", exact: true }).waitFor();
  let exportInput;
  await progress.route("**/api/runs/workflow-test/action", route => {
    exportInput = route.request().postDataJSON();
    Object.assign(final, { job: "running", jobKind: "export", exportIssue: undefined });
    return route.fulfill({ json: run });
  });
  await delivery.getByRole("button", { name: "继续导出" }).click();
  await delivery.getByText("Blender 正在导出", { exact: true }).waitFor();
  assert.deepEqual(exportInput, { action: "export", iteration: 6, revisionId: null });
  await flow.waitFor({ state: "visible" });
  assert.equal(await delivery.getByRole("button", { name: "正在导出" }).isDisabled(), true);

  final.job = "done";
  final.files.push({ name: "final.glb", url: "/fixture.glb" });
  await delivery.getByRole("link", { name: "下载 GLB", exact: true }).waitFor();
  await delivery.getByText("已交付", { exact: true }).waitFor();
  await flow.waitFor({ state: "hidden" });
  assert.deepEqual(errors, []);
  console.log("横向画布、资产分支、阶段轮数、独立修订轮数、对象缩略图、白模预览、运行态动效、导出恢复和移动端均通过");
} finally {
  await browser.close();
}
