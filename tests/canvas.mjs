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
      { mesh: 0, extras: { scene_node_id: "chair_seat" } }, { mesh: 1, extras: { scene_node_id: "screen" } },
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
  assert.equal(await page.locator("#delete").isHidden(), true);
  const agentSelect = page.getByRole("combobox", { name: "Agent" });
  assert.equal(await agentSelect.inputValue(), "codex");
  const provider = page.getByRole("combobox", { name: "3D 资产生成服务" });
  assert.equal(await provider.inputValue(), "auto");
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

  const videoId = "d02902c9-907a-4e87-ab01-f78cb6539fd1";
  const originalVideoName = "reference (1).webm";
  const frames = (times, batch) => times.map(timestampSeconds => ({
    frameId: `${batch}/${timestampSeconds * 1000}`, timestampSeconds, url: "/test-video-frame.png",
  }));
  await page.route("**/test-video-frame.png", route => route.fulfill({
    contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfWQAAAAASUVORK5CYII=", "base64"),
  }));
  await page.route(url => url.pathname === "/api/video-inputs" && url.searchParams.get("name") === originalVideoName,
    route => route.fulfill({ json: { id: videoId, frames: frames([0, 0.25, 0.5], videoId) } }));
  await page.route(`**/api/video-inputs/${videoId}`, route => {
    if (route.request().method() === "DELETE") return route.fulfill({ status: 204 });
    assert.deepEqual(route.request().postDataJSON().timestamps, [0.25, 0.5]);
    return route.fulfill({ json: { id: videoId, frames: frames([0.25, 0.5], videoId) } });
  });
  await page.locator("#files").setInputFiles({
    name: originalVideoName, mimeType: "video/webm",
    buffer: Buffer.from("GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwH/////////EU2bdKtNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIG7TbuMU6uEElTDZ1OsggEI7AEAAAAAAABoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmlSrXsYMPQkBNgIRMYXZmV0GETGF2ZhZUrmvIrgEAAAAAAAA/14EBc8WIAAAAAAAAAAGcgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QdzWUA4JCwgRC6gRCagQJVsIRVuYEBElTDZ6xzc6ljwItjxYgAAAAAAAAAAWfImEWjh0VOQ09ERVJEh4tMYXZjIGxpYnZweB9DtnXY54EAo7yBAACAsAIAnQEqEAAQAABHCIWFiIWEiAICAnWqA/gCDP0oAP7/TRL//FhX8WFfxYV/8WFf/PzO7cX85gCjlYEB9ACxAQAFEKwAGAAYWC/0AAgAAA==", "base64"),
  });
  await page.getByRole("button", { name: "reference.webm", exact: true }).click();
  await page.waitForFunction(() => document.querySelector("#inspector[open] video")?.videoWidth === 16);
  assert.equal(await page.getByRole("link", { name: "下载原视频" }).getAttribute("download"), originalVideoName);
  await page.keyboard.press("Escape");
  const videoReview = page.locator('[data-row="video-references"]');
  await videoReview.getByText("已选 3 / 6 张").waitFor();
  await videoReview.getByRole("heading", { name: "reference.webm", exact: true }).waitFor();
  assert.equal(await page.locator("#start").isDisabled(), true);
  assert.equal(await videoReview.locator(".video-frame-grid .tile").count(), 3);
  await videoReview.getByLabel("时间点（秒）").fill("0.25，0.5");
  await videoReview.getByRole("button", { name: "按时间点重取" }).click();
  await videoReview.getByText("已选 2 / 6 张").waitFor();
  await videoReview.getByLabel("主视角", { exact: true }).selectOption({ label: "reference.webm · 0.5 秒" });
  await videoReview.getByLabel("视角调整要求（可选）").fill("入口角度保留窗户");
  await videoReview.getByRole("button", { name: "确认参考视角" }).click();
  await videoReview.getByText("已确认 2 张").waitFor();
  assert.equal(await page.locator("#start").isEnabled(), true);
  assert.equal(await videoReview.locator(".selected-video-frame").last().getByText("主视角").count(), 1);
  assert.equal(await videoReview.getByText("入口角度保留窗户").isVisible(), true);
  await videoReview.getByRole("button", { name: "调整参考视角" }).click();
  assert.equal(await page.locator("#start").isDisabled(), true);
  await videoReview.getByRole("button", { name: "确认参考视角" }).click();
  const startFromReview = videoReview.getByRole("button", { name: "启动 Agent", exact: true });
  await startFromReview.click();
  await page.getByRole("alert").getByText("输入场景描述后再启动 Agent").waitFor();
  assert.equal(await page.locator("#prompt").evaluate(element => element === document.activeElement), true);
  await page.locator("#prompt").fill("从视频创建街景");
  await agentSelect.selectOption({ label: "Antigravity" });
  await provider.selectOption({ label: "Tripo CLI" });

  const runId = "video-review-test";
  let videoRun;
  await page.route("**/api/runs", route => {
    const payload = route.request().postDataJSON();
    const upload = payload.assets[0];
    assert.equal(payload.agentProvider, "antigravity");
    assert.equal(payload.assetProvider, "tripo");
    assert.equal(upload.name, originalVideoName);
    assert.deepEqual(upload.video.frameIds, [`${videoId}/250`, `${videoId}/500`]);
    assert.equal(payload.videoReview.primaryFrameId, `${videoId}/500`);
    videoRun = {
      id: runId, prompt: payload.prompt, agentProvider: payload.agentProvider, assetProvider: payload.assetProvider, videoReview: payload.videoReview, status: "running", connected: true,
      busy: true, permissions: [], stages: {},
      assets: [{ name: upload.name, extension: ".webm", size: upload.size, uploaded: true, frames: frames([0.25, 0.5], videoId) }],
    };
    return route.fulfill({ status: 201, json: videoRun });
  });
  await page.route(`**/api/runs/${runId}/action`, route => {
    assert.equal(route.request().postDataJSON().action, "start");
    return route.fulfill({ json: videoRun });
  });
  let deletedRun = false;
  await page.route(`**/api/runs/${runId}`, route => {
    if (route.request().method() === "DELETE") {
      deletedRun = true;
      return route.fulfill({ json: { deleted: true, id: runId, sceneId: null } });
    }
    return route.fulfill({ json: videoRun });
  });
  await startFromReview.click();
  await page.locator('[data-row="agent"]').waitFor();
  assert.equal(await page.locator('[data-row="agent"] .stage-title').innerText(), "Antigravity");
  assert.equal(await agentSelect.inputValue(), "antigravity");
  assert.equal(await agentSelect.isDisabled(), true);
  assert.equal(await provider.inputValue(), "tripo");
  assert.equal(await provider.isDisabled(), true);
  assert.equal(await page.getByRole("button", { name: "删除画布" }).isVisible(), true);
  await page.getByRole("button", { name: "删除画布" }).click();
  await page.locator("#confirm-delete[open]").waitFor();
  await page.getByRole("button", { name: "取消", exact: true }).click();
  assert.equal(await page.locator("#confirm-delete[open]").count(), 0);
  assert.equal(deletedRun, false);
  await page.getByRole("button", { name: "删除画布" }).click();
  await page.locator("#confirm-delete[open]").waitFor();
  await page.getByRole("button", { name: "确认删除" }).click();
  await page.waitForFunction(() => !document.querySelector("#confirm-delete")?.open && document.querySelectorAll(".node").length === 1);
  assert.equal(deletedRun, true);
  assert.equal(await page.locator("#delete").isHidden(), true);
  assert.equal(await page.evaluate(() => sessionStorage.getItem("unistudio-run")), null);
  assert.equal(new URL(page.url()).searchParams.has("run"), false);
  assert.equal(await agentSelect.inputValue(), "codex");
  assert.equal(await provider.inputValue(), "auto");

  await page.getByRole("button", { name: "查看示例" }).click();
  await page.getByRole("button", { name: "查看白模场景" }).waitFor({ timeout: 8000 });
  assert.equal(await page.locator("#delete").isHidden(), true);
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
  await page.waitForURL("**/?new");
  await page.locator("#prompt").waitFor();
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
  assert.equal(await geometry.locator("[data-geometry-id=planned]").count(), 1);
  assert.equal(await geometry.locator('[data-geometry-id="planned"]').getAttribute("data-lifecycle"), "planned");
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
  assert.equal(await geometry.getByRole("button", { name: "结构预览", exact: true }).count(), 0);

  const plannedAssets = Array.from({ length: 47 }, (_, index) => ({ id: `asset-${index}`, label: `场景资产 ${index + 1}`, status: "planned" }));
  Object.assign(geometryRun, { phase: "geometry", status: "running", busy: true });
  Object.assign(geometryRun.stages.geometry, { objects: plannedAssets, job: "running", render: undefined });
  const firstAsset = geometry.locator('[data-geometry-id="asset-0"]');
  await firstAsset.getByText("待构建").waitFor();
  assert.equal(await geometry.locator(".tile").count(), 47);
  plannedAssets[0].progress = "building";
  await firstAsset.getByText("正在生成").waitFor();
  assert.equal(await geometry.locator(".tile").count(), 47);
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
  assert.equal(await geometry.locator(".tile").count(), 47);
  for (const item of plannedAssets.slice(2, 8)) item.status = "built";
  await geometry.locator('[data-geometry-id="asset-7"]').waitFor();
  await live.getByRole("button", { name: "适应画布" }).click();
  await live.screenshot({ path: `${qa}/geometry-stage-lifecycle.png` });
  for (const item of plannedAssets) Object.assign(item, { status: "built", progress: undefined });
  await live.waitForFunction(() => document.querySelectorAll('.geometry-stage [data-geometry-id][data-lifecycle="built"]').length === 47);
  assert.ok(await geometry.locator(".geometry-cards").evaluate(element => element.scrollHeight > element.clientHeight));
  assert.equal(await geometry.locator("[aria-busy=true]").count(), 0);
  await live.setViewportSize({ width: 390, height: 844 });
  assert.equal(await geometry.locator(".geometry-cards").evaluate(element => getComputedStyle(element).gridTemplateColumns.split(" ").length), 2);
  await live.setViewportSize({ width: 1600, height: 1100 });

  // Verify two-category geometry grouping (Image-to-3D vs Procedural), reference coverage map, and model-reference association.
  const categorizedRun = {
    id: "thumbnail-test", prompt: "山城场景", status: "idle", busy: false, phase: "geometry",
    assets: [
      { name: "主视图.png", size: 1024, extension: ".png", uploaded: true, url: "/structure-fixture.png" },
      { name: "侧视图.png", size: 1024, extension: ".png", uploaded: true, url: "/structure-fixture.png" },
    ],
    stages: {
      geometry: {
        phase: "geometry", iteration: 0, revisionId: null,
        referenceCoverage: {
          version: 3,
          totalObjects: 4, mappedCount: 4,
          views: [
            {
              reference: "reference", name: "主视图.png", url: "/structure-fixture.png",
              regions: [
                { id: "v1-tree", nodeId: "broadleaf", label: "阔叶树", layer: "midground", box: [0.25, 0.55, 0.38, 0.7], buildCategory: "image_to_3d", assetKind: "prototype" },
                { id: "v1-castle", nodeId: "castle", label: "环墙石堡", layer: "midground", box: [0.16, 0.16, 0.66, 0.54], polygon: [[0.16, 0.54], [0.44, 0.16], [0.66, 0.54]], buildCategory: "procedural", assetKind: "procedural_architecture" },
                { id: "v1-terrain", nodeId: "terrain", label: "草甸谷地", layer: "foreground", box: [0, 0.45, 1, 1], polygon: [[0, 0.45], [0.45, 0.56], [1, 0.48], [1, 1], [0, 1]], buildCategory: "procedural", assetKind: "structure", sceneRole: "terrain" },
                { id: "v1-mtn-left", nodeId: "mountains", label: "远山", layer: "background", box: [0.02, 0.46, 0.24, 0.58], polygon: [[0.02, 0.56], [0.12, 0.46], [0.24, 0.54], [0.24, 0.58], [0.02, 0.58]], buildCategory: "procedural", assetKind: "structure", sceneRole: "background_envelope" },
                { id: "v1-mtn-right", nodeId: "mountains", label: "远山", layer: "background", box: [0.76, 0.48, 0.98, 0.6], polygon: [[0.76, 0.54], [0.88, 0.48], [0.98, 0.52], [0.98, 0.6], [0.76, 0.6]], buildCategory: "procedural", assetKind: "structure", sceneRole: "background_envelope" },
              ],
            },
            {
              reference: "reference-2", name: "侧视图.png", url: "/structure-fixture.png",
              regions: [
                { id: "v2-tree", nodeId: "broadleaf", label: "阔叶树", layer: "foreground", box: [0.1, 0.6, 0.22, 0.74], cropBox: [0.1, 0.6, 0.22, 0.74], isCropSource: true, buildCategory: "image_to_3d", assetKind: "prototype" },
              ],
            },
          ],
        },
        objects: [
          {
            id: "broadleaf", label: "阔叶树", status: "planned", progress: "generated",
            description: "分枝乔木，圆阔成簇树冠。", buildCategory: "image_to_3d", assetKind: "prototype",
            provider: "mcp__tripo_studio__tripo_image_to_model", model: "/thumbnail-test.glb",
            referenceCrop: { reference: "reference-2", box: [0.1, 0.6, 0.22, 0.74], url: "/structure-fixture.png" },
            preflight: { meshCount: 1, polygonCount: 12000, isWatertight: true, url: "/structure-fixture.png" },
            referenceLinks: [
              { reference: "reference", box: [0.25, 0.55, 0.38, 0.7], layer: "midground", traits: "树冠圆阔不规则" },
              { reference: "reference-2", box: [0.1, 0.6, 0.22, 0.74], cropBox: [0.1, 0.6, 0.22, 0.74], layer: "foreground", traits: "坡脚独立标本" },
            ],
          },
          {
            id: "castle", label: "环墙石堡", status: "planned",
            description: "略不对称的山城主体。", buildCategory: "procedural", assetKind: "procedural_architecture",
            parts: [{ id: "keep", label: "尖顶主塔", status: "planned", description: "最高主塔", references: [{ reference: "reference", box: [0.32, 0.16, 0.55, 0.42] }] }],
            referenceLinks: [{ reference: "reference", box: [0.16, 0.16, 0.66, 0.54], polygon: [[0.16, 0.54], [0.44, 0.16], [0.66, 0.54]], layer: "midground", distinctIdentity: true, traits: "环形幕墙与尖塔" }],
            relations: [{ description: "坐落于草甸谷地之上", peers: [{ id: "terrain", label: "草甸谷地" }] }],
          },
          {
            id: "terrain", label: "草甸谷地", status: "planned",
            description: "连续起伏草坡。", buildCategory: "procedural", assetKind: "structure", sceneRole: "terrain",
            referenceLinks: [{ reference: "reference", box: [0, 0.45, 1, 1], polygon: [[0, 0.45], [0.45, 0.56], [1, 0.48], [1, 1], [0, 1]], layer: "foreground" }],
          },
          {
            id: "mountains", label: "远山", status: "planned",
            description: "城堡左右两侧远景山脊。", buildCategory: "procedural", assetKind: "structure", sceneRole: "background_envelope",
            referenceLinks: [{
              reference: "reference",
              box: [0.02, 0.46, 0.98, 0.6],
              polygon: [[0.02, 0.56], [0.12, 0.46], [0.24, 0.54], [0.24, 0.58], [0.02, 0.58]],
              regions: [
                { box: [0.02, 0.46, 0.24, 0.58], polygon: [[0.02, 0.56], [0.12, 0.46], [0.24, 0.54], [0.24, 0.58], [0.02, 0.58]], layer: "background" },
                { box: [0.76, 0.48, 0.98, 0.6], polygon: [[0.76, 0.54], [0.88, 0.48], [0.98, 0.52], [0.98, 0.6], [0.76, 0.6]], layer: "background" },
              ],
              layer: "background",
              traits: "左右分离远山山脊",
            }],
          },
        ],
      },
    },
  };
  Object.assign(geometryRun, categorizedRun);
  await geometry.locator('[data-geometry-group="image_to_3d"]').waitFor();
  await geometry.locator('[data-geometry-group="procedural"]').waitFor();
  assert.equal(await geometry.locator("[data-geometry-id]").count(), 4);
  await geometry.getByText("参考图建模范围").waitFor();
  // Terrain polygon is visible by default (not muted) and split mountains show 2 polygon shapes with 1 deduplicated legend chip.
  const terrainShape = geometry.locator('.geometry-coverage .ref-region-shape[data-node-id="terrain"]');
  assert.equal(await terrainShape.count(), 1);
  assert.equal(await terrainShape.evaluate(el => el.classList.contains("is-muted")), false);
  assert.equal(await geometry.locator('.geometry-coverage .ref-region-shape[data-node-id="mountains"]').count(), 2);
  assert.equal(await geometry.locator('.geometry-coverage .coverage-chip[data-node-id="mountains"]').count(), 1);
  // Clicking a region on the reference coverage map opens that model's inline reference association panel with extracted polygon cutout.
  await geometry.locator('.geometry-coverage .coverage-chip[data-node-id="castle"]').click();
  const castleCard = geometry.locator('[data-geometry-id="castle"]');
  await castleCard.locator("#detail-workflow .model-ref-panel").waitFor();
  await castleCard.getByText("参考图关联（出现在 1 张参考图）").waitFor();
  await castleCard.getByText("包含子部件（1）").waitFor();
  await castleCard.locator('.model-ref-cutout[data-cutout-type="polygon"] img[src^="data:image/png"]').waitFor();
  // Clicking split multi-region node (mountains) shows both spotlight cutouts and extracted multi-region polygon cutout.
  await geometry.locator('.geometry-coverage .coverage-chip[data-node-id="mountains"]').click();
  const mountainsCard = geometry.locator('[data-geometry-id="mountains"]');
  await mountainsCard.locator("#detail-workflow .model-ref-panel").waitFor();
  assert.equal(await mountainsCard.locator("#detail-workflow .ref-focus-shape").count(), 2);
  await mountainsCard.locator('.model-ref-cutout[data-cutout-type="polygon"] img[src^="data:image/png"]').waitFor();
  // Clicking the 3D preview launch button on an Image-to-3D model opens the split 3D + Reference inspector modal with prev/next navigation and full-width text layout.
  const broadleafCard = geometry.locator('[data-geometry-id="broadleaf"]');
  await broadleafCard.getByRole("button", { name: "打开 3D 预览 · 阔叶树" }).click();
  await live.locator("#inspector.with-reference .inspector-split").waitFor();
  await live.locator("#inspector .inspector-reference .model-ref-crop img").waitFor();
  await live.locator("#inspector #detail-body canvas").waitFor();
  assert.equal(await live.locator("#detail-nav-count").textContent(), "1 / 4");
  assert.equal(await live.locator("#detail-prev").isDisabled(), true);
  assert.equal(await live.locator("#detail-next").isDisabled(), false);
  await live.locator("#detail-next").click();
  await live.waitForFunction(() => document.getElementById("detail-title")?.textContent === "环墙石堡");
  assert.equal(await live.locator("#detail-nav-count").textContent(), "2 / 4");
  await live.locator('#inspector .model-ref-cutout[data-cutout-type="polygon"] img[src^="data:image/png"]').waitFor();
  const modalMetaWidth = await live.locator("#inspector .model-ref-meta-list").evaluate(el => el.getBoundingClientRect().width);
  assert.ok(modalMetaWidth >= 220, `Expected full-width modal text block (>=220px), got ${modalMetaWidth}px`);
  await live.locator("#detail-prev").click();
  await live.waitForFunction(() => document.getElementById("detail-title")?.textContent === "阔叶树");
  await live.getByRole("button", { name: "关闭预览" }).click();
  // When a newer geometry iteration has not exported its own GLB yet, fallbackGlb preserves built thumbnails and 3D preview launch buttons.
  geometryRun.stages.geometry.iteration = 3;
  geometryRun.stages.geometry.glb = undefined;
  geometryRun.stages.geometry.fallbackGlb = { url: "/thumbnail-test.glb", iteration: 1 };
  geometryRun.stages.geometry.objects[1].status = "built";
  await castleCard.getByRole("button", { name: "打开 3D 预览 · 环墙石堡" }).waitFor();
  // Cached backend PNG thumbnails render directly as <img class="cached-thumb"> without needing GLB download;
  // built objects without thumbnail or GLB while active show a loading spinner with clear status label.
  geometryRun.stages.geometry.fallbackGlb = undefined;
  geometryRun.stages.geometry.objects[1].thumbnail = "/structure-fixture.png";
  geometryRun.stages.geometry.objects[2].status = "built";
  geometryRun.busy = true;
  geometryRun.status = "running";
  geometryRun.stages.geometry.jobKind = "preview";
  geometryRun.stages.geometry.job = "running";
  await castleCard.locator('img.cached-thumb[src="/structure-fixture.png"]').waitFor();
  const terrainCard = geometry.locator('[data-geometry-id="terrain"]');
  await terrainCard.locator('.media[data-thumb-state="generating"] .thumb-spinner').waitFor();
  await terrainCard.getByText("导出预览中…").waitFor();
  geometryRun.busy = false;
  geometryRun.status = "idle";
  geometryRun.stages.geometry.jobKind = undefined;
  geometryRun.stages.geometry.job = undefined;
  // Switching a model's build category (Image-to-3D -> Procedural) queues a routing override and submits apply_routing.
  let routingPayload;
  await live.route("**/api/runs/thumbnail-test/action", async route => {
    routingPayload = route.request().postDataJSON();
    await route.fulfill({ json: geometryRun });
  });
  await broadleafCard.getByRole("button", { name: "改用程序化" }).click();
  await geometry.locator(".geometry-routing-bar").getByText(/已调整 1 项构建方式：阔叶树 → 程序化/).waitFor();
  await geometry.locator(".geometry-routing-bar").getByRole("button", { name: "发送给 Agent 执行" }).click();
  await live.waitForFunction(() => !document.querySelector(".geometry-routing-bar"));
  assert.deepEqual(routingPayload, {
    action: "apply_routing",
    changes: [{ nodeId: "broadleaf", label: "阔叶树", category: "procedural" }],
  });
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
  const rawComposition = "Reverting Castle_Outer_Walls restored ref1-castle-sil to 0.127 (87.3% IoU).";
  activeStage.decision = { reviewId: "castle-review", reviewedIteration: 5, issues: [
    { id: "c-castle-arch", evidence: rawComposition },
  ] };
  activeStage.differences = { iteration: 5, gaps: [
    { reference: "reference", severity: "minor", scope: ["城堡外墙", "门楼"], observation: rawComposition },
  ] };
  const readableFeedback = "主参考图有一处轻微差异，涉及「城堡外墙」、「门楼」。";
  await approval.locator(".review-summary").getByText(readableFeedback, { exact: true }).waitFor();
  await approval.getByText(rawComposition, { exact: true }).waitFor({ state: "hidden" });
  await approval.getByText("查看技术检查记录", { exact: true }).click();
  await approval.getByText(rawComposition, { exact: true }).waitFor();
  await appearanceNode.getByRole("button", { name: "外观", exact: true }).click();
  delete activeStage.decision;
  delete activeStage.differences;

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

  await progress.route(/\/understanding-fixture-(?:first|primary|render)\.png$/, route => route.fulfill({
    contentType: "image/png",
    body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfWQAAAAASUVORK5CYII=", "base64"),
  }));
  run.assets = [{ name: "参考视频.mp4", extension: ".mp4", uploaded: true, frames: [
    { frameId: "first", timestampSeconds: 0, url: "/understanding-fixture-first.png" },
    { frameId: "primary", timestampSeconds: 0.5, url: "/understanding-fixture-primary.png" },
  ] }];
  run.videoReview = { primaryFrameId: "primary" };
  const viewingFrame = understanding.getByRole("button", { name: "查看大图 · 主参考帧 · 0.5 秒" });
  await viewingFrame.waitFor();
  assert.equal(await viewingFrame.locator("img").getAttribute("src"), "/understanding-fixture-primary.png");
  await understanding.locator(".scene-map").waitFor({ state: "hidden" });
  await progress.getByRole("button", { name: "适应画布" }).click();
  await viewingFrame.click();
  await progress.locator('#inspector[open] img[alt="主参考帧 · 0.5 秒"]').waitFor();
  await progress.keyboard.press("Escape");
  await understanding.getByText("查看构图标注", { exact: true }).click();
  await understanding.locator(".scene-map").waitFor();
  activeStage.render = "/understanding-fixture-render.png";
  const viewingRender = understanding.getByRole("button", { name: "查看大图 · 主视角渲染 · 外观" });
  await viewingRender.waitFor();
  assert.equal(await viewingRender.locator("img").getAttribute("src"), "/understanding-fixture-render.png");
  await understanding.locator(".scene-map").waitFor();
  assert.equal(await chair.getAttribute("aria-pressed"), "true");
  delete activeStage.render;
  delete run.videoReview;
  run.assets = [];

  await agentSummary.press("Space");
  await understanding.waitFor({ state: "hidden" });

  Object.assign(activeStage, { ready: false, status: "edit" });
  await badge.getByText("Agent 已暂停").waitFor();
  run.text = "需要保留目前的暖色灯光吗？";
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

  const litMaterial = "/material-fixture-scene.png";
  const neutralMaterial = "/material-fixture-neutral.png";
  await progress.route(/\/material-fixture-(?:scene|neutral)\.png$/, route => route.fulfill({
    contentType: "image/png",
    body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfWQAAAAASUVORK5CYII=", "base64"),
  }));
  const materialDiagnostic = { name: "iteration-6-material-diagnostic.png", label: "中性光材质检查", url: neutralMaterial };
  run.stages.materials_base = {
    phase: "materials_base", iteration: 7, render: litMaterial, attachments: [materialDiagnostic],
  };
  const material = progress.locator("[data-row=materials_base]");
  await material.getByText("场景渲染图 · 第 7 版").waitFor();
  assert.equal(await material.getByRole("button", { name: "查看场景渲染图" }).locator("img").getAttribute("src"), litMaterial);
  materialDiagnostic.name = "iteration-7-material-diagnostic.png";
  await material.getByText("中性光材质检查 · 第 7 版").waitFor();
  assert.equal(await material.getByRole("button", { name: "查看中性光材质检查" }).locator("img").getAttribute("src"), neutralMaterial);
  assert.equal(await progress.locator("[data-row=materials_base-assets]").count(), 0);
  await progress.getByRole("button", { name: "适应画布" }).click();
  await material.getByRole("button", { name: "基础材质", exact: true }).click();
  const materialImage = material.locator("#detail-workflow img");
  await materialImage.waitFor();
  assert.equal(await materialImage.getAttribute("src"), neutralMaterial);
  await material.getByRole("button", { name: "场景渲染图", exact: true }).click();
  assert.equal(await materialImage.getAttribute("src"), litMaterial);
  await material.getByRole("button", { name: "基础材质", exact: true }).click();
  delete run.stages.materials_base;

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
  const deliveryImage = progress.locator('#inspector[open] img[alt="最终交付"]');
  await delivery.getByRole("button", { name: "查看交付预览", exact: true }).click();
  await deliveryImage.waitFor();
  await progress.getByRole("button", { name: "关闭预览" }).click();
  await delivery.getByRole("button", { name: "最终交付", exact: true }).click();
  await delivery.locator("#detail-workflow").waitFor();
  await workflowDetails.getByRole("button", { name: "Blender 渲染图", exact: true }).click();
  await workflowDetails.getByRole("button", { name: "查看大图 · 最终交付", exact: true }).click();
  await deliveryImage.waitFor();
  await progress.getByRole("button", { name: "关闭预览" }).click();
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

  const heatmapFile = "b".repeat(64) + ".png";
  const lightingHeatmap = `/api/runs/workflow-test/previews/${heatmapFile}`;
  await progress.route(`**${lightingHeatmap}`, route => route.fulfill({
    contentType: "image/png",
    body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfWQAAAAASUVORK5CYII=", "base64"),
  }));
  const lighting = {
    phase: "lighting_base", iteration: 9, revisionId: null, status: "awaiting_review",
    ready: true, modification: "grant", decision: { reviewId: "lighting-10", reviewedIteration: 10, remainingRounds: 0 },
    comparison: { iteration: 8, views: { reference: lightingHeatmap, "reference-3": lightingHeatmap } },
  };
  Object.assign(run, { connected: true, busy: false, phase: "lighting_base", status: "idle", stages: { lighting_base: lighting } });
  const lightingComparison = progress.locator("[data-row=lighting_base-comparison]");
  await progress.getByRole("button", { name: "适应画布" }).click();
  await lightingComparison.getByRole("button", { name: "阶段评估", exact: true }).click();
  const explanation = lightingComparison.getByRole("heading", { name: "热力图差异对比说明", exact: true });
  await explanation.waitFor();
  assert.ok((await explanation.boundingBox()).y < (await lightingComparison.locator("#detail-workflow img").boundingBox()).y);
  const lightingStage = progress.locator("[data-row=lighting_base]");
  await lightingStage.getByRole("button", { name: "基础灯光", exact: true }).click();
  await lightingStage.getByRole("heading", { name: "确认这一版", exact: true }).waitFor();
  const reviseFromAssessment = lightingStage.getByRole("button", { name: "按评估反馈修改", exact: true });
  assert.equal(await reviseFromAssessment.count(), 0);
  lighting.comparison.iteration = 10;
  lighting.differences = { iteration: 10, gaps: [
    { reference: "reference", observation: "路面反光偏白", correction: "压低路面高光" },
  ] };
  await reviseFromAssessment.click();
  const iterationForm = lightingStage.locator(".feedback-form");
  assert.equal(await iterationForm.getByRole("textbox").count(), 0);
  assert.equal(await iterationForm.getByLabel("追加轮数").inputValue(), "1");
  await iterationForm.getByLabel("追加轮数").fill("2");
  let autoIteration;
  await progress.unroute("**/api/runs/workflow-test/action");
  await progress.route("**/api/runs/workflow-test/action", route => {
    autoIteration = route.request().postDataJSON();
    Object.assign(run, { status: "running", busy: true });
    Object.assign(lighting, { status: "edit", ready: false });
    return route.fulfill({ json: run });
  });
  await iterationForm.getByRole("button", { name: "开始迭代" }).click();
  await iterationForm.waitFor({ state: "hidden" });
  const { feedback, ...reviewRequest } = autoIteration;
  assert.deepEqual(reviewRequest, {
    action: "review", phase: "lighting_base", iteration: 9, reviewId: "lighting-10", revisionId: null, approved: false, additionalBudget: 2,
  });
  for (const expected of ["第 10 版阶段评估", "第 9 版检查点", "路面反光偏白", "压低路面高光",
    "images=global_diff", "reference-3", heatmapFile]) assert.ok(feedback.includes(expected), expected);
  run.busy = false;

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
  await progress.locator('#inspector[open] img[alt="热力图差异对比"]').waitFor();
  await progress.getByRole("button", { name: "关闭预览" }).click();
  await heatmap.getByRole("button", { name: "阶段评估", exact: true }).click();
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
  assert.equal(await progress.locator("[data-row=geometry]").getByRole("button", { name: "打开 3D 预览 · 结构预览" }).count(), 0);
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

  const revisedGeometry = run.branches[0].stages.geometry;
  Object.assign(revisedGeometry, { job: "done", status: "edit", objects: [], glb: undefined,
    revision: { active: true, spent: 0, budget: 1 } });
  Object.assign(run, { busy: false, text: "规划补丁已通过审阅。Studio 已进入几何复核阶段，剩余 1 轮。" });
  await geometryNode.getByText("可继续本次修订").waitFor();
  await geometryNode.getByText("本次修订基于现有几何").waitFor();
  await geometryDetail.press("Space");
  const resume = workflowDetails.getByRole("button", { name: "继续本次修订" });
  await resume.waitFor();
  assert.equal(await workflowDetails.getByRole("textbox", { name: "回复 Agent" }).count(), 0);
  let resumeInput;
  await progress.unroute(actionUrl);
  await progress.route(actionUrl, route => {
    resumeInput = route.request().postDataJSON();
    run.busy = true;
    return route.fulfill({ json: run });
  });
  await resume.press("Enter");
  await geometryNode.getByText("Agent 正在处理").waitFor();
  assert.equal(resumeInput.action, "message");
  assert.match(resumeInput.text, /继续已授权的几何修订.*第 7 版.*按现有授权范围和剩余轮数/s);
  await geometryDetail.press("Space");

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
        gaps: [
          { observation: "右桌脚与书列裁切有差异。", reference: "reference-3", layer: "macro_composition", selected: true },
          { observation: rawComposition, reference: "reference", severity: "minor", scope: ["城堡外墙", "门楼"] },
        ],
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
  await workflowDetails.getByText(readableFeedback, { exact: true }).waitFor();
  await workflowDetails.getByText(rawComposition, { exact: true }).waitFor({ state: "hidden" });
  await workflowDetails.getByText("查看技术检查记录", { exact: true }).click();
  await workflowDetails.getByText(rawComposition, { exact: true }).waitFor();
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

  // Depth evaluation branching: (A) fork parallel geometry branch with modified vs unchanged badges;
  // (B) fork parallel composition branch when only composition needs adjustment
  const depthCompositionStage = {
    phase: "composition", status: "awaiting_review", iteration: 8, ready: true, modification: "scoped",
    render: "/heatmap-fixture.png", glb: "/geometry-original.glb",
    decision: { reviewId: "comp-8", reviewedIteration: 8, remainingRounds: 0 },
    comparison: { kind: "depth", iteration: 8, views: { reference: "/heatmap-fixture.png" } },
    differences: { iteration: 8, gaps: [], measurements: [], depthMetrics: [
      { reference: "reference", severity: "moderate_drift", spearman: 0.96, mae: 0.09, nodes: [{ label: "木屋主体", status: "too_far", signedDelta: -0.15 }] },
    ] },
    recommendation: {
      key: "depth-assessment-8", fromAssessment: true, targetPhase: "composition",
      reason: "深度评估发现构图/深度偏移，几何可保持不变，建议从构图节点分叉迭代。",
      scope: ["木屋主体"], scopeNodeIds: ["chair"], allowCameraEdit: true, remainingHops: 3, actionable: true,
      availableTargets: ["geometry", "composition"],
      nodeOptions: [{ id: "chair", label: "木屋主体" }, { id: "screen", label: "山坡地形" }],
    },
  };
  Object.assign(run, {
    branchId: undefined, branches: [], phase: "composition", busy: false, connected: true, status: "idle",
    stages: {
      geometry: { phase: "geometry", iteration: 5, glb: "/geometry-original.glb", objects: [
        { id: "chair", label: "木屋主体", status: "built" }, { id: "screen", label: "山坡地形", status: "built" },
      ] },
      composition: depthCompositionStage,
    },
  });
  const depthEval = progress.locator("[data-row=composition-comparison]");
  await depthEval.getByText("深度差异对比").waitFor();
  await depthEval.getByText("建议从构图分叉修改").waitFor();
  await progress.getByRole("button", { name: "适应画布" }).click();
  await depthEval.getByRole("button", { name: "阶段评估", exact: true }).click();
  let revisePayload;
  await progress.unroute(actionUrl);
  await progress.route(actionUrl, route => {
    revisePayload = route.request().postDataJSON();
    if (revisePayload.targetPhase === "geometry") {
      Object.assign(run, {
        branchId: "geo-branch", phase: "geometry", busy: false,
        branches: [{
          id: "geo-branch", sourcePhase: "composition", sourceIteration: 8, targetPhase: "geometry",
          reason: revisePayload.feedback, scopeNodeIds: ["chair"], scope: ["木屋主体"], unchangedScope: ["山坡地形"],
          stages: {
            geometry: { phase: "geometry", iteration: 9, status: "review", glb: "/geometry-revised.glb", objects: [
              { id: "chair", label: "木屋主体", status: "built", revisionRole: "modified" },
              { id: "screen", label: "山坡地形", status: "built", revisionRole: "unchanged" },
            ] },
          },
        }],
      });
    } else {
      Object.assign(run, {
        branchId: "comp-branch", phase: "composition", busy: false,
        branches: [{
          id: "comp-branch", sourcePhase: "composition", sourceIteration: 8, targetPhase: "composition",
          reason: revisePayload.feedback, scopeNodeIds: ["chair"], scope: ["木屋主体"], unchangedScope: ["山坡地形"], allowCameraEdit: true,
          stages: {
            composition: { phase: "composition", iteration: 9, status: "edit", render: "/heatmap-fixture.png" },
          },
        }],
      });
    }
    return route.fulfill({ json: run });
  });
  // (A) Switch target to geometry and fork parallel geometry node with modified/unchanged markers + camera toggle support
  await workflowDetails.getByLabel("分叉目标节点").selectOption("geometry");
  await workflowDetails.getByLabel("允许调整相机视角").waitFor();
  assert.equal(await workflowDetails.getByLabel("允许调整相机视角").isChecked(), true);
  await workflowDetails.getByRole("button", { name: "从几何节点分叉修改" }).click();
  assert.equal(revisePayload.action, "revise");
  assert.equal(revisePayload.targetPhase, "geometry");
  assert.equal(revisePayload.allowCameraEdit, true);
  assert.deepEqual(revisePayload.scopeNodeIds, ["chair"]);
  const geoBranch = progress.locator('[data-row="geo-branch:geometry"]');
  await geoBranch.getByText("修改 1 项 · 未修改 1 项").waitFor();
  assert.equal(await geoBranch.locator('[data-geometry-id="chair"]').getAttribute("data-revision-role"), "modified");
  await geoBranch.locator('[data-geometry-id="chair"]').getByText("已修改", { exact: true }).first().waitFor();
  assert.equal(await geoBranch.locator('[data-geometry-id="screen"]').getAttribute("data-revision-role"), "unchanged");
  await geoBranch.locator('[data-geometry-id="screen"]').getByText("未修改", { exact: true }).first().waitFor();

  // (B) Fork parallel composition branch when geometry does not need changes
  Object.assign(run, { branchId: undefined, branches: [], phase: "composition" });
  await progress.getByRole("button", { name: "适应画布" }).click();
  await depthEval.getByRole("button", { name: "阶段评估", exact: true }).click();
  await workflowDetails.getByRole("button", { name: "从构图分叉修改" }).click();
  assert.equal(revisePayload.action, "revise");
  assert.equal(revisePayload.targetPhase, "composition");
  assert.equal(revisePayload.allowCameraEdit, true);
  const compBranch = progress.locator('[data-row="comp-branch:composition"]');
  await compBranch.getByText("几何保持原版").waitFor();
  await compBranch.getByText(/修改：木屋主体、相机视角/).waitFor();
  await progress.getByRole("button", { name: "适应画布" }).click();
  await firstRound.click();
  assert.equal(await compBranch.getAttribute("data-fork"), "composition");
  assert.equal(await compBranch.getAttribute("data-feedback"), "composition-comparison");
  await progress.getByRole("button", { name: "适应画布" }).click();
  await compBranch.getByRole("button", { name: "构图", exact: true }).click();
  await workflowDetails.getByRole("button", { name: "查看修订依据" }).waitFor();

  const previousCanvas = progress.url();
  run.busy = true;
  run.permissions = [{ id: "pending", title: "授权修订", options: [] }];
  await progress.locator("[data-row=agent]").getByText("等待你授权", { exact: true }).waitFor();
  await progress.getByRole("button", { name: "新建画布", exact: true }).click();
  await progress.waitForURL("**/?new");
  await progress.locator("#start").waitFor();
  await progress.reload();
  await progress.locator("#start").waitFor();
  assert.equal(await progress.locator("[data-row=agent]").count(), 0);
  await progress.goBack();
  await progress.waitForURL(previousCanvas);
  await progress.locator("[data-row=agent]").getByText("等待你授权", { exact: true }).waitFor();
  assert.deepEqual(errors, []);
  console.log("视频参考视角确认、横向画布、Agent 场景理解、对象缩略图、阶段轮数、白模预览、运行态动效、导出恢复、热力图回溯分支和移动端均通过");
} finally {
  await browser.close();
}
