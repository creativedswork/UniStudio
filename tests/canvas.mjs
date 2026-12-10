import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

function twoObjectGlb({ renderCamera = false } = {}) {
  const positions = Buffer.from(new Float32Array([
    -1, 0, -1, 1, 0, -1, 0, 1, 0,
    -1, 0, 0, 1, 0, 0, 1, 2, 0, -1, 0, 0, 1, 2, 0, -1, 2, 0,
  ]).buffer);
  const document = JSON.stringify({
    asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: renderCamera ? [0, 2, 3] : [0, 2] }],
    cameras: renderCamera ? [{ type: "perspective", perspective: { aspectRatio: 1, yfov: .71, znear: .01, zfar: 50 } }] : undefined,
    nodes: [
      { extras: { scene_node_id: "chair" }, children: [1], translation: [2, 0, 0] },
      { mesh: 0 }, { mesh: 1, extras: { scene_node_id: "screen" } },
      ...(renderCamera ? [{ name: "Reference Camera 1", camera: 0, translation: [.8, 1, 5] }] : []),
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
  await page.getByRole("button", { name: "reference.png", exact: true }).click();
  await page.locator('#inspector[open] #detail-body img[alt="reference.png"]').waitFor();
  assert.equal(await page.locator("#detail-workflow").isVisible(), false);
  assert.equal(await page.locator("#detail-actions button").count(), 0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "移除 reference.png" }).click();
  assert.equal(await page.locator(".node").count(), 1);

  await page.getByRole("button", { name: "查看示例" }).click();
  await page.getByRole("button", { name: "查看白模场景" }).waitFor({ timeout: 8000 });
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
  await page.getByRole("button", { name: "打开 3D 预览 · 构图", exact: true }).click();
  await page.locator("#detail-body canvas").waitFor({ timeout: 8000 });
  await page.screenshot({ path: `${qa}/preview.png`, animations: "disabled" });
  await page.getByRole("button", { name: "关闭预览" }).click();
  await page.getByText("查看各阶段轮数").click();
  assert.match(await page.locator(".agent-budget-row").last().innerText(), /最终交付\s+已用 0 \/ 1 轮/);
  await page.getByText("查看各阶段轮数").click();
  await page.getByRole("button", { name: "构图", exact: true }).click();
  const compositionDetails = page.locator("#detail-workflow");
  await compositionDetails.getByText("人工操作").waitFor();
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
  await page.getByRole("button", { name: "构图", exact: true }).click();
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
  const geometryRun = {
    id: "thumbnail-test", prompt: "对象缩略图", assets: [], status: "idle", busy: false, phase: "composition",
    stages: {
      geometry: { phase: "geometry", iteration: 1, revisionId: null, objects: [
        { id: "chair", label: "网背椅", status: "built" },
        { id: "screen", label: "显示器", status: "built" },
        { id: "planned", label: "待建资产", status: "planned" },
      ] },
      composition: { phase: "composition", iteration: 2, revisionId: null, glb: "/thumbnail-test.glb" },
    },
  };
  await live.route("**/api/runs/thumbnail-test", route => route.fulfill({ json: geometryRun }));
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
  const geometry = live.locator("[data-row=geometry] .geometry-stage");
  assert.equal(await geometry.locator("[data-wire]").count(), 0);
  assert.equal(await geometry.locator("[data-geometry-id=planned]").count(), 0);
  assert.deepEqual(await live.locator('[data-row=geometry] [data-wire]').evaluateAll(items => items.map(item => item.classList.contains("geometry-stage"))), [true]);

  const chairCard = geometry.locator('[data-geometry-id="chair"]');
  await chairCard.getByRole("button", { name: "网背椅", exact: true }).click();
  await chairCard.locator("#detail-workflow").waitFor();
  assert.equal(await live.locator("#inspector").evaluate(dialog => dialog.open), false);
  await chairCard.getByRole("button", { name: "打开 3D 预览 · 网背椅" }).click();
  const modelView = live.locator("#detail-body canvas");
  await modelView.waitFor();
  const beforeOrbit = await modelView.evaluate(element => element.toDataURL());
  assert.equal(await modelView.evaluate(element => element === document.activeElement), true);
  for (const key of ["w", "a", "s", "d"]) {
    const beforeMove = await modelView.evaluate(element => element.toDataURL());
    await live.keyboard.press(key);
    assert.notEqual(await modelView.evaluate(element => element.toDataURL()), beforeMove);
  }
  const viewport = await modelView.boundingBox();
  const [x, y] = [viewport.x + viewport.width / 2, viewport.y + viewport.height / 2];
  await live.mouse.move(x, y);
  await live.mouse.down();
  await live.mouse.move(x + 35, y, { steps: 5 });
  await live.mouse.up();
  assert.notEqual(await modelView.evaluate(element => element.toDataURL()), beforeOrbit);
  const modelPixels = () => modelView.evaluate(element => {
    const output = document.createElement("canvas");
    output.width = element.width;
    output.height = element.height;
    const context = output.getContext("2d");
    context.drawImage(element, 0, 0);
    const { data } = context.getImageData(0, 0, output.width, output.height);
    let count = 0;
    for (let index = 0; index < data.length; index += 4) {
      if (data[index] !== data[0] || data[index + 1] !== data[1] || data[index + 2] !== data[2]) count++;
    }
    return count;
  });
  const beforeZoom = await modelView.evaluate(element => element.toDataURL());
  const fittedPixels = await modelPixels();
  await modelView.hover();
  await live.mouse.wheel(0, 2800);
  await live.waitForFunction(previous => document.querySelector("#detail-body canvas").toDataURL() !== previous, beforeZoom);
  const zoomedOutPixels = await modelPixels();
  assert.ok(zoomedOutPixels > 0 && zoomedOutPixels < fittedPixels, "Zooming out should keep the model visible");
  await live.getByRole("button", { name: "适应模型" }).click();
  assert.ok(Math.abs(await modelPixels() - fittedPixels) < fittedPixels * .02);
  await live.setViewportSize({ width: 740, height: 360 });
  await live.waitForFunction(() => {
    const canvas = document.querySelector("#detail-body canvas");
    const rect = canvas.getBoundingClientRect();
    return rect.height < 250 && Math.abs(canvas.width / canvas.height - rect.width / rect.height) < .015;
  });
  await live.setViewportSize({ width: 1600, height: 1100 });
  await live.getByRole("button", { name: "关闭预览" }).click();
  await chairCard.locator("#detail-workflow").waitFor();

  await live.route("**/structure-fixture.png", route => route.fulfill({ contentType: "image/png", body: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfWQAAAAASUVORK5CYII=", "base64") }));
  geometryRun.stages.geometry.render = "/structure-fixture.png";
  const structure = geometry.getByRole("button", { name: "结构预览", exact: true });
  await structure.locator("img").waitFor();
  await structure.click();
  await geometry.locator("#detail-workflow img").waitFor();
  assert.equal(await live.locator("#inspector").evaluate(dialog => dialog.open), false);
  await geometry.getByRole("button", { name: "打开 3D 预览 · 结构预览" }).click();
  await modelView.waitFor();
  assert.equal(await live.locator("#detail-body img").count(), 0);
  await live.getByRole("button", { name: "查看渲染图" }).click();
  await live.locator("#detail-body img").waitFor();
  await live.getByRole("button", { name: "查看 3D" }).click();
  await modelView.waitFor();
  await live.getByRole("button", { name: "关闭预览" }).click();

  const plannedAssets = Array.from({ length: 47 }, (_, index) => ({ id: `asset-${index}`, label: `场景资产 ${index + 1}`, status: "planned" }));
  Object.assign(geometryRun, { phase: "geometry", status: "running", busy: true });
  Object.assign(geometryRun.stages.geometry, { objects: plannedAssets, job: "running", render: undefined });
  await geometry.getByText("等待首个资产开始生成").waitFor();
  assert.equal(await geometry.locator(".tile").count(), 0);
  plannedAssets[0].progress = "building";
  const firstAsset = geometry.locator('[data-geometry-id="asset-0"]');
  await firstAsset.getByText("正在生成").waitFor();
  assert.equal(await geometry.locator(".tile").count(), 1);
  await firstAsset.getByRole("button", { name: "场景资产 1", exact: true }).click();
  await live.getByText("资产正在生成，3D 预览尚未就绪", { exact: true }).waitFor();
  await firstAsset.getByRole("button", { name: "场景资产 1", exact: true }).click();
  const scan = await firstAsset.locator(".media").evaluate(element => getComputedStyle(element, "::after").animationName);
  assert.equal(scan, "geometry-scan");
  await live.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(await firstAsset.locator(".media").evaluate(element => getComputedStyle(element, "::after").display), "none");
  await live.emulateMedia({ reducedMotion: "no-preference" });

  Object.assign(plannedAssets[0], { status: "built", progress: undefined });
  plannedAssets[1].progress = "building";
  await firstAsset.getByText("已构建").waitFor();
  assert.equal(await firstAsset.locator(".geometry-complete").evaluate(element => getComputedStyle(element).animationName), "geometry-check");
  assert.equal(await geometry.locator(".tile").count(), 2);
  for (const item of plannedAssets.slice(2, 8)) item.status = "built";
  await geometry.locator('[data-geometry-id="asset-7"]').waitFor();
  await live.getByRole("button", { name: "适应画布" }).click();
  await live.screenshot({ path: `${qa}/geometry-stage-lifecycle.png` });
  for (const item of plannedAssets) Object.assign(item, { status: "built", progress: undefined });
  await live.waitForFunction(() => document.querySelectorAll(".geometry-stage [data-geometry-id]").length === 47);
  assert.ok(await geometry.locator(".geometry-cards").evaluate(element => element.scrollHeight > element.clientHeight));
  assert.equal(await geometry.locator("[aria-busy=true]").count(), 0);
  await live.setViewportSize({ width: 390, height: 844 });
  assert.equal(await geometry.locator(".geometry-cards").evaluate(element => getComputedStyle(element).gridTemplateColumns.split(" ").length), 2);
  const progress = await browser.newPage();
  progress.on("pageerror", error => errors.push(error.message));
  await progress.addInitScript(() => sessionStorage.setItem("unistudio-run", "workflow-test"));
  const activeStage = { phase: "appearance", iteration: 5, revisionId: null, job: "running", status: "edit" };
  const run = { id: "workflow-test", prompt: "外观检查", connected: true, assets: [], status: "running",
    busy: true, phase: "appearance", stages: { appearance: activeStage } };
  await progress.route("**/api/runs/workflow-test", route => route.fulfill({ json: run }));
  await progress.goto(`http://127.0.0.1:${process.env.STUDIO_PORT || 4370}/`);
  const badge = progress.locator("[data-row=appearance] .phase-state");
  const appearanceNode = progress.locator("[data-row=appearance] .phase");
  const flow = progress.locator("#flow");
  await badge.getByText("Blender 正在生成", { exact: true }).waitFor();
  await progress.locator("[data-row=agent] .node.forming").waitFor();
  assert.equal(await appearanceNode.evaluate(element => getComputedStyle(element, "::after").animationName), "stage-forming");
  const lightPosition = await appearanceNode.evaluate(element => getComputedStyle(element, "::after").backgroundPositionX);
  await progress.waitForFunction(previous => getComputedStyle(document.querySelector("[data-row=appearance] .phase"), "::after").backgroundPositionX !== previous, lightPosition);
  await flow.waitFor({ state: "visible" });
  const frame = await flow.evaluate(element => element.toDataURL());
  await progress.waitForFunction(previous => document.getElementById("flow").toDataURL() !== previous, frame);
  await progress.screenshot({ path: `${qa}/workflow-progress.png`, animations: "disabled" });

  await progress.emulateMedia({ reducedMotion: "reduce" });
  await progress.waitForFunction(() => document.getElementById("flow").getContext("2d").getLineDash().length === 0);
  assert.equal(await flow.evaluate(element => element.getContext("2d").lineDashOffset), 0);
  assert.equal(await appearanceNode.evaluate(element => getComputedStyle(element, "::after").animationName), "none");

  Object.assign(activeStage, { job: "done", status: "review" });
  await badge.getByText("Agent 正在检查", { exact: true }).waitFor();
  await flow.waitFor({ state: "visible" });
  await progress.emulateMedia({ reducedMotion: "no-preference" });

  Object.assign(activeStage, { ready: true, status: "awaiting_review" });
  Object.assign(run, { busy: false, status: "idle" });
  await badge.getByText("等待你确认", { exact: true }).waitFor();
  await flow.waitFor({ state: "hidden" });
  assert.equal(await badge.getAttribute("data-flow"), "waiting");
  assert.equal(await appearanceNode.getByRole("button", { name: "回复 Agent" }).count(), 0);
  assert.equal(await progress.locator(".node.forming").count(), 0);

  const rawCheck = "Measured error 0.826 with tolerance 0.3 in reference.";
  activeStage.decision = { reviewId: "appearance-review", reviewedIteration: 5, issues: [
    { id: "reference_check:v1-desk-mask", evidence: rawCheck },
    { id: "reference_view:reference", evidence: "桌脚更接近参考图，机箱仍有已告知的轮廓差异。" },
    { id: "reference_view:reference-3", evidence: "近处横放的书已经摆对了。" },
  ] };
  await appearanceNode.getByRole("button", { name: "外观", exact: true }).click();
  const approval = progress.locator("#detail-workflow");
  await approval.getByRole("heading", { name: "确认这一版" }).waitFor();
  await approval.getByText("桌脚更接近参考图，机箱的形状和参考图还有差别。", { exact: true }).waitFor();
  await approval.locator(".review-summary").getByText("近处横放的书已经摆对了。", { exact: true }).waitFor();
  await approval.getByRole("button", { name: "保留这版并继续" }).waitFor();
  await approval.getByText(rawCheck, { exact: true }).waitFor({ state: "hidden" });
  await approval.getByText("查看技术检查记录", { exact: true }).click();
  await approval.getByText(rawCheck, { exact: true }).waitFor();
  await appearanceNode.getByRole("button", { name: "外观", exact: true }).click();
  delete activeStage.decision;

  run.text = "转椅朝向桌面，右侧窗洞挂有白纱。 [第 1 张](/Users/example/Blender Space/upload (copy).png) · [第 2 张](/api/runs/fixture/files/1)\n" +
    "- 保留朝向和高度。\n![示例图](https://example.test/reference.webp)\n`file:///Users/example/Blender Space/render.jpg`\n" +
    "- **整体布局**　黑色转椅位于桌前。\n<a href=\"https://example.test\">调整窗帘</a>" +
    "Warning: Codex could not update marketplace fixture: Cloning into '/Users/example/checkout'...\nfatal: early EOF";
  const agent = progress.locator("[data-row=agent]");
  const agentSummary = agent.locator(".agent-details > summary");
  const understanding = agent.locator(".agent-content");
  await understanding.waitFor({ state: "hidden" });
  await agent.getByRole("textbox", { name: "回复 Agent" }).waitFor();
  await agentSummary.click();
  await understanding.getByText("转椅朝向桌面，右侧窗洞挂有白纱。", { exact: true }).waitFor();
  await understanding.locator("li").getByText("保留朝向和高度。").waitFor();
  await understanding.getByRole("heading", { name: "整体布局" }).waitFor();
  assert.doesNotMatch(await understanding.innerText(), /upload|\.png|\.jpg|https?:|file:|\/Users|第 [12] 张|href=|Warning:|fatal:/);
  assert.equal(await understanding.locator("a, img").count(), 0);

  run.understanding = { summary: "书桌靠窗，屏幕置于桌面。", layout: "target", objects: ["书桌", "屏幕", "转椅"], regions: [
    { id: "desk", label: "书桌", layer: "midground", box: [.1, .35, .8, .8] },
    { id: "chair", label: "转椅", layer: "foreground", box: [.46, .55, .77, .92] },
  ], relations: [{ objects: ["转椅", "书桌"], description: "转椅朝向书桌" }] };
  await understanding.getByText("计划中的主视角构图").waitFor();
  await understanding.getByText("转椅朝向书桌", { exact: true }).waitFor();
  const chair = understanding.getByRole("button", { name: "2 转椅" });
  await chair.click();
  assert.equal(await chair.getAttribute("aria-pressed"), "true");
  assert.equal(await understanding.locator(".scene-box.selected").evaluate(element => element.style.left), "46%");
  await progress.getByRole("button", { name: "适应画布" }).click();
  await progress.screenshot({ path: `${qa}/agent-understanding.png`, animations: "disabled" });
  run.text = "转椅位置仍可调整。";
  await understanding.getByText(run.text, { exact: true }).waitFor();
  assert.equal(await chair.getAttribute("aria-pressed"), "true");
  await agentSummary.press("Space");
  await understanding.waitFor({ state: "hidden" });

  Object.assign(activeStage, { ready: false, status: "edit" });
  await badge.getByText("等待你的回复").waitFor();
  await appearanceNode.getByRole("button", { name: "外观", exact: true }).click();
  const workflowDetails = progress.locator("#detail-workflow");
  const reply = workflowDetails.getByRole("textbox", { name: "回复 Agent" });
  await workflowDetails.getByText(run.text, { exact: true }).waitFor();
  assert.equal(await progress.locator("#inspector").evaluate(dialog => dialog.open), false);
  assert.equal(await appearanceNode.locator("#detail-workflow").count(), 1);
  assert.ok((await workflowDetails.boundingBox()).y > (await appearanceNode.locator(".node-head").boundingBox()).y);
  let replyInput;
  const actionUrl = "**/api/runs/workflow-test/action";
  await progress.route(actionUrl, route => {
    replyInput = route.request().postDataJSON();
    run.text = "已收到修改方向。";
    return route.fulfill({ json: run });
  });
  await reply.fill("继续细化材质和灯光");
  await reply.press("Enter");
  await workflowDetails.getByText("已收到修改方向。").waitFor();
  assert.deepEqual(replyInput, { action: "message", text: "继续细化材质和灯光" });
  await progress.unroute(actionUrl);
  await appearanceNode.getByRole("button", { name: "外观", exact: true }).click();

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
  await delivery.getByRole("button", { name: "最终交付", exact: true }).click();
  await workflowDetails.getByText("上次导出时磁盘空间不足", { exact: false }).waitFor();
  await progress.getByRole("link", { name: "下载 BLEND", exact: true }).waitFor();
  let exportInput;
  await progress.route("**/api/runs/workflow-test/action", route => {
    exportInput = route.request().postDataJSON();
    Object.assign(final, { job: "running", jobKind: "export", exportIssue: undefined });
    return route.fulfill({ json: run });
  });
  await workflowDetails.getByRole("button", { name: "继续导出" }).click();
  await delivery.getByText("Blender 正在导出", { exact: true }).waitFor();
  assert.deepEqual(exportInput, { action: "export", iteration: 6, revisionId: null });
  await flow.waitFor({ state: "visible" });
  assert.equal(await workflowDetails.getByRole("button", { name: "正在导出" }).isDisabled(), true);

  final.job = "done";
  final.files.push({ name: "final.glb", url: "/fixture.glb" });
  await progress.getByRole("link", { name: "下载 GLB", exact: true }).waitFor();
  await delivery.getByText("已交付", { exact: true }).waitFor();
  await flow.waitFor({ state: "hidden" });
  await delivery.getByRole("button", { name: "最终交付", exact: true }).click();

  await progress.route("**/delivery-fixture.glb", route => route.fulfill({
    contentType: "model/gltf-binary", body: twoObjectGlb({ renderCamera: true }),
  }));
  await progress.route("**/delivery-fixture.png", route => route.fulfill({ contentType: "image/png", body: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfWQAAAAASUVORK5CYII=", "base64") }));
  await progress.route("**/delivery-profile.json", route => route.fulfill({ json: {
    iteration: 6, camera: { name: "Reference Camera 1" },
    world: { color: [.4, .35, .3], strength: .5 },
    render: { resolutionX: 1024, resolutionY: 1024 }, colorManagement: { viewTransform: "AgX", exposure: 0 }, lights: [],
  } }));
  Object.assign(final, { glb: "/delivery-fixture.glb", render: "/delivery-fixture.png",
    previewAssets: [{ name: "render-profile.json", url: "/delivery-profile.json" }] });
  await delivery.getByRole("button", { name: "最终交付", exact: true }).click();
  await delivery.locator("#detail-workflow").waitFor();
  await delivery.getByRole("button", { name: "打开 3D 预览 · 最终交付", exact: true }).click();
  const renderCamera = progress.getByRole("button", { name: "回到渲染视角", exact: true });
  await renderCamera.waitFor();
  const renderedModel = progress.locator("#detail-body canvas");
  const frameSize = await renderedModel.boundingBox();
  assert.ok(Math.abs(frameSize.width - frameSize.height) < 1);
  const initialFrame = await renderedModel.evaluate(canvas => canvas.toDataURL());
  await progress.getByRole("button", { name: "适应模型", exact: true }).click();
  assert.notEqual(await renderedModel.evaluate(canvas => canvas.toDataURL()), initialFrame);
  await renderCamera.click();
  assert.equal(await renderedModel.evaluate(canvas => canvas.toDataURL()), initialFrame);
  await progress.locator("#detail-actions").getByRole("button", { name: "Blender 渲染图", exact: true }).click();
  await progress.locator("#detail-body img").waitFor();
  await progress.getByRole("button", { name: "关闭预览" }).click();

  const finalViewer = "/api/runs/workflow-test/viewer/main/final/6";
  await progress.route(`**${finalViewer}/state`, route => route.fulfill({ json: { iteration: 6 } }));
  await progress.route(`**${finalViewer}`, route => route.fulfill({ contentType: "text/html", body: "<canvas id='plugin-render'></canvas>" }));
  await delivery.getByRole("button", { name: "打开 3D 预览 · 最终交付", exact: true }).click();
  const pluginFrame = progress.locator("iframe.plugin-preview");
  await progress.frameLocator("iframe.plugin-preview").locator("#plugin-render").waitFor();
  assert.ok((await pluginFrame.getAttribute("src")).endsWith(finalViewer));
  assert.equal(await progress.locator("#detail-actions").isVisible(), false);
  await progress.getByRole("button", { name: "关闭预览" }).click();
  await pluginFrame.waitFor({ state: "detached" });

  const heatmapStage = { phase: "final", iteration: 6, render: "/heatmap-fixture.png", comparison: {
    iteration: 6, views: { reference: "/heatmap-fixture.png" },
  }, recommendation: { key: "geometry-review", targetPhase: "geometry", reason: "木屋轮廓偏离参考图", scope: ["木屋主体"], remainingHops: 2, actionable: true } };
  Object.assign(run, { connected: true, status: "idle", phase: "final", stages: {
    geometry: { phase: "geometry", iteration: 1, glb: "/geometry-original.glb", objects: [{ id: "chair", label: "木屋原版", status: "built" }] }, final: heatmapStage,
  } });
  await progress.route(/\/geometry-(?:original|revised)\.glb$/, route => route.fulfill({ contentType: "model/gltf-binary", body: twoObjectGlb() }));
  await progress.route("**/heatmap-fixture.png", route => route.fulfill({ contentType: "image/svg+xml", body: `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 900 300" width="900" height="300">
      <path fill="#4f6183" d="M0 0h900v300H0z"/><path fill="#a3977c" d="M0 250 120 90l180 190 180-190 120 180v30H0z"/>
      <path fill="#272039" d="M600 0h300v300H600z"/><path fill="#de783a" d="m681 240 79-137 88 130z"/>
    </svg>` }));
  const heatmap = progress.locator("[data-row=final-comparison]");
  await heatmap.getByText("建议回溯到几何").waitFor();
  assert.equal(await heatmap.getAttribute("data-feedback-target"), "geometry");
  await heatmap.getByRole("button", { name: "查看热力图差异对比" }).click();
  await heatmap.locator("#detail-workflow img").waitFor();
  await workflowDetails.getByText("木屋轮廓偏离参考图", { exact: true }).waitFor();
  let backpropInput;
  await progress.unroute("**/api/runs/workflow-test/action");
  await progress.route("**/api/runs/workflow-test/action", route => {
    backpropInput = route.request().postDataJSON();
    Object.assign(run, { phase: "geometry", branchId: "revision", busy: true, branches: [{
      id: "revision", sourcePhase: "final", sourceIteration: 6, targetPhase: "geometry", reason: "木屋轮廓偏离参考图",
      stages: { geometry: { phase: "geometry", iteration: 7, job: "running", glb: "/geometry-revised.glb",
        objects: [{ id: "chair", label: "木屋修订版", status: "built" }] } },
    }] });
    return route.fulfill({ json: run });
  });
  await workflowDetails.getByLabel("修订轮数").fill("2");
  await workflowDetails.getByRole("button", { name: "授权回溯到几何" }).click();
  const branch = progress.locator('[data-row="revision:geometry"]');
  const geometryNode = branch.locator(".geometry-stage");
  const geometryDetail = geometryNode.getByRole("button", { name: "几何", exact: true });
  const firstRound = progress.getByRole("button", { name: "展开第 1 轮", exact: true });
  await geometryDetail.waitFor();
  await firstRound.getByText("最终交付 · 第 6 版").waitFor();
  assert.equal(await heatmap.count(), 0);
  assert.equal(await branch.getAttribute("data-fork"), "round-history");
  await workflowDetails.waitFor({ state: "hidden" });
  assert.equal(await geometryNode.evaluate(element => element.classList.contains("forming")), true);
  await geometryDetail.click();
  await workflowDetails.getByText("反馈来自最终交付第 6 版").waitFor();
  await workflowDetails.getByText("木屋轮廓偏离参考图", { exact: true }).waitFor();
  await workflowDetails.getByRole("button", { name: "查看修正前第 1 版" }).click();
  await progress.locator("[data-row=geometry] #detail-workflow").getByText("第 1 版", { exact: true }).waitFor();
  await progress.locator("[data-row=geometry]").getByRole("button", { name: "打开 3D 预览 · 结构预览" }).click();
  await progress.locator("#detail-body canvas").waitFor();
  await progress.getByRole("button", { name: "关闭预览" }).click();
  await geometryNode.getByRole("button", { name: "打开 3D 预览 · 木屋修订版" }).click();
  await progress.locator("#detail-body canvas").waitFor();
  const originalMesh = progress.waitForRequest(/\/geometry-original\.glb$/);
  await progress.getByRole("button", { name: "修正前第 1 版" }).click();
  await originalMesh;
  await progress.locator("#detail-note").getByText("修正前 · 第 1 版", { exact: true }).waitFor();
  await progress.locator("#detail-body canvas").waitFor();
  await progress.getByRole("button", { name: "关闭预览" }).click();
  assert.deepEqual(backpropInput, { action: "backprop", key: "geometry-review", additionalBudget: 2 });
  assert.equal(await branch.getAttribute("data-fork"), "geometry");
  assert.equal(await branch.getAttribute("data-feedback"), "final-comparison");
  await progress.getByRole("button", { name: "适应画布" }).click();
  assert.ok((await branch.boundingBox()).y > (await progress.locator("[data-row=geometry]").boundingBox()).y);
  await progress.locator("[data-row=geometry]").getByText("木屋原版").waitFor();
  await branch.getByText("木屋修订版").waitFor();
  await progress.screenshot({ path: `${qa}/backprop-forming.png` });
  const roundFrame = progress.locator('#graph [data-round-frame="main"]');
  await roundFrame.getByRole("button", { name: "收起第 1 轮", exact: true }).click();
  await firstRound.waitFor();
  assert.equal(await branch.getAttribute("data-feedback"), "round-history");
  await firstRound.click();
  await heatmap.getByText("第 6 版", { exact: false }).waitFor();
  assert.equal(await branch.getAttribute("data-feedback"), "final-comparison");

  run.branches[0].stages.final = { ...heatmapStage, iteration: 8, comparison: { ...heatmapStage.comparison, iteration: 8 }, recommendation: undefined };
  Object.assign(run, { phase: "final", busy: false });
  await progress.locator('[data-row="revision:final-comparison"]').getByText("第 8 版", { exact: false }).waitFor();
  await heatmap.getByText("第 6 版", { exact: false }).waitFor();
  assert.equal(await geometryNode.evaluate(element => element.classList.contains("forming")), false);
  await geometryDetail.press("Space");
  await workflowDetails.getByText("反馈来自最终交付第 6 版").waitFor();
  await geometryDetail.press("Space");
  await progress.getByRole("button", { name: "适应画布" }).click();
  await progress.screenshot({ path: `${qa}/backprop.png`, animations: "disabled" });
  await progress.reload();
  await progress.locator('[data-row="revision:final-comparison"]').getByText("第 8 版", { exact: false }).waitFor();
  await firstRound.waitFor();
  assert.equal(await branch.getAttribute("data-fork"), "round-history");

  const appearance = { phase: "appearance", iteration: 13 };
  const historical = { ...run.branches[0], id: "desk-review", sourcePhase: "appearance", sourceIteration: 13,
    reason: "桌脚和书列在参考图中的遮挡不同，授权回溯几何。", evidence: {
      scope: ["右桌脚", "竖放书列"],
      comparison: { iteration: 13, views: { reference: "/heatmap-fixture.png", "reference-3": "/heatmap-fixture.png" } },
      differences: { iteration: 13,
        gaps: [{ observation: "右桌脚与书列裁切有差异。", reference: "reference-3", layer: "macro_composition", selected: true }],
        measurements: [{ label: "右桌脚", kind: "silhouette", reference: "reference", iou: 0.13 }],
        hotspots: { reference: [{ id: "G1", reason: "low_contrast" }] },
      },
    } };
  Object.assign(run, { branchId: historical.id, phase: "geometry", branches: [historical],
    stages: { geometry: run.stages.geometry, appearance } });
  const sourceReview = progress.locator('[data-row="appearance-comparison"]');
  const derivedGeometry = progress.locator('[data-row="desk-review:geometry"]');
  await firstRound.getByText("外观 · 第 13 版").waitFor();
  assert.equal(await derivedGeometry.getAttribute("data-feedback"), "round-history");
  await derivedGeometry.getByRole("button", { name: "几何", exact: true }).click();
  await workflowDetails.getByRole("button", { name: "查看回溯依据" }).click();
  await sourceReview.getByText("已回溯到几何").waitFor();
  assert.equal(await derivedGeometry.getAttribute("data-feedback"), "appearance-comparison");
  await workflowDetails.getByText("外观第 13 版", { exact: true }).waitFor();
  await workflowDetails.getByText(historical.reason, { exact: true }).waitFor();
  await workflowDetails.getByText("右桌脚与书列裁切有差异。", { exact: true }).waitFor();
  await workflowDetails.getByText(/右桌脚可见轮廓偏差/).waitFor();
  await workflowDetails.getByText("对比度偏低", { exact: true }).waitFor();
  assert.equal(await workflowDetails.getByRole("button", { name: "授权回溯到几何" }).count(), 0);
  await progress.getByRole("button", { name: "参考图 3", exact: true }).click();
  await workflowDetails.locator('img[alt="参考图 3"]').waitFor();
  const collapseHistory = roundFrame.getByRole("button", { name: "收起第 1 轮", exact: true });
  assert.equal(await progress.getByRole("button", { name: "收起第 1 轮", exact: true }).count(), 1);
  assert.equal(await derivedGeometry.locator(".round-frame-title").count(), 0);
  const bounds = await roundFrame.boundingBox();
  for (const stage of [progress.locator("[data-row=geometry]"), sourceReview]) {
    const rect = await stage.boundingBox();
    assert.ok(bounds.x < rect.x && bounds.y < rect.y);
    assert.ok(bounds.x + bounds.width > rect.x + rect.width && bounds.y + bounds.height > rect.y + rect.height);
  }
  await collapseHistory.click();
  await firstRound.waitFor();
  assert.equal(await sourceReview.count(), 0);
  assert.equal(await collapseHistory.count(), 0);
  const second = { id: "second-revision", sourceBranchId: historical.id, sourcePhase: "final", sourceIteration: 8, targetPhase: "geometry",
    stages: { geometry: { ...historical.stages.geometry, iteration: 9 } } };
  Object.assign(run, { branchId: second.id, branches: [historical, second] });
  const secondRound = progress.getByRole("button", { name: "展开第 2 轮", exact: true });
  await secondRound.getByText("最终交付 · 第 8 版").waitFor();
  assert.equal(await derivedGeometry.count(), 0);
  const currentRevision = progress.locator('[data-row="second-revision:geometry"]');
  assert.equal(await currentRevision.getAttribute("data-fork"), `${historical.id}:round-history`);
  await secondRound.click();
  await derivedGeometry.waitFor();
  assert.equal(await currentRevision.getAttribute("data-fork"), `${historical.id}:geometry`);
  assert.deepEqual(errors, []);
  console.log("横向画布、Agent 场景理解、对象缩略图、阶段轮数、白模预览、运行态动效、导出恢复、热力图回溯分支和移动端均通过");
} finally {
  await browser.close();
}
