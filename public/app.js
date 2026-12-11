const $ = id => document.getElementById(id);
const canvas = $("canvas");
const graph = $("graph");
const composer = $("composer");
const prompt = $("prompt");
const edges = $("edges");
const flow = $("flow");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const rows = $("rows");
const detailPanel = $("detail-workflow");
const savedRows = new Map();
const liveEvidence = new Map();
const expandedHistory = new Set();
const roundFrames = new Map();
const stages = {
  geometry: "几何", composition: "构图", materials: "材质", materials_base: "基础材质",
  lighting: "灯光", lighting_base: "基础灯光", appearance: "外观", final: "最终交付", planning_patch: "规划",
};
const objects = {
  planned: "待构建", built: "已构建", hidden: "隐藏", unsupported: "待解决", effect_only: "效果",
  building: "正在生成", generated: "已生成 · 待组装", failed: "生成失败", missing: "未生成",
};
const demoAssets = [
  { name: "高山木屋参考", extension: ".jpg", sample: "color" },
  { name: "山地地形", extension: ".glb", sample: "terrain" },
  { name: "木屋主体", extension: ".glb", sample: "cabin" },
  { name: "针叶林", extension: ".glb", sample: "trees" },
];

let assets = [];
let state;
let example = false;
let view = { x: 0, y: 0, scale: 1 };
let initial = true;
let space = false;
let pointer;
let pollTimer;
let demoTimer;
let inspectionVersion = 0;
let closePreview;
let expandedCard;
let alignedRows = [];
let demoModule;
let flowFrame;
let startingExport = false;
let exportMessage = "";
let selectedSceneRegion;
const runKey = "unistudio-run";
const assetExtensions = new Set($("files").accept.split(","));
const videoExtensions = new Set([".mp4", ".mov", ".webm", ".mkv"]);
const maxReferenceViews = 6;
let videoReview = { confirmed: false, note: "" };
let submitting = false;

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function paintIcon(element) {
  const glyph = element.dataset.icon;
  const iconCanvas = node("canvas");
  iconCanvas.width = iconCanvas.height = 44;
  const ctx = iconCanvas.getContext("2d");
  ctx.scale(2, 2);
  ctx.strokeStyle = getComputedStyle(element).color;
  ctx.lineWidth = 1.55;
  ctx.lineJoin = ctx.lineCap = "round";
  function lines(...points) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    points.slice(1).forEach(point => ctx.lineTo(...point));
    ctx.stroke();
  }
  const simple = {
    plus: [[[5, 11], [17, 11]], [[11, 5], [11, 17]]],
    minus: [[[5, 11], [17, 11]]],
    close: [[[5, 5], [17, 17]], [[17, 5], [5, 17]]],
    fit: [[[3, 8], [3, 3], [8, 3]], [[14, 3], [19, 3], [19, 8]], [[19, 14], [19, 19], [14, 19]], [[8, 19], [3, 19], [3, 14]]],
    window: [[[12, 4], [18, 4], [18, 10]], [[18, 4], [10, 12]], [[9, 5], [4, 5], [4, 18], [17, 18], [17, 13]]],
    prompt: [[[3, 5], [19, 5], [19, 16], [10, 16], [6, 19], [6, 16], [3, 16], [3, 5]], [[7, 9], [15, 9]], [[7, 12], [12, 12]]],
    spark: [[[11, 2], [13.5, 8.5], [20, 11], [13.5, 13.5], [11, 20], [8.5, 13.5], [2, 11], [8.5, 8.5], [11, 2]]],
    model: [[[11, 2], [19, 6.5], [19, 15.5], [11, 20], [3, 15.5], [3, 6.5], [11, 2]], [[3, 6.5], [11, 11], [19, 6.5]], [[11, 11], [11, 20]]],
    photo: [[[3, 4], [19, 4], [19, 18], [3, 18], [3, 4]], [[3, 15], [8, 10], [13, 15], [16, 12], [19, 15]], [[14, 7], [15, 7]]],
    video: [[[3, 4], [19, 4], [19, 18], [3, 18], [3, 4]], [[9, 8], [14, 11], [9, 14], [9, 8]]],
    hand: [[[6, 11], [6, 7], [8, 6], [9, 11], [9, 4], [11, 3], [12, 10], [12, 4], [14, 4], [15, 10], [15, 6], [17, 6], [18, 13], [15, 19], [9, 19], [4, 13], [4, 11], [6, 11]]],
  };
  if (simple[glyph]) simple[glyph].forEach(points => lines(...points));
  else if (glyph === "clip") {
    ctx.beginPath();
    ctx.moveTo(15.5, 6.5);
    ctx.lineTo(8, 14);
    ctx.arc(9.7, 15.6, 2.35, -2.3, 0.85, true);
    ctx.lineTo(18, 9.2);
    ctx.bezierCurveTo(21, 6, 17, 1.4, 13.7, 4.5);
    ctx.lineTo(5.2, 12.8);
    ctx.bezierCurveTo(0.8, 17.4, 6.8, 22, 10.7, 18);
    ctx.lineTo(17.5, 11.5);
    ctx.stroke();
  }
  element.replaceChildren(iconCanvas);
}
function icon(kind, extra = "") {
  const element = node("span", `icon ${extra}`);
  element.dataset.icon = kind;
  element.setAttribute("aria-hidden", "true");
  queueMicrotask(() => paintIcon(element));
  return element;
}
function button(text, click, kind = "quiet") {
  const element = node("button", kind, text);
  element.type = "button";
  element.addEventListener("click", click);
  return element;
}
document.querySelectorAll("[data-icon]").forEach(paintIcon);

function updateView() {
  $("world").style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.scale})`;
  canvas.style.setProperty("--grid", `${24 * view.scale}px`);
  canvas.style.setProperty("--grid-x", `${view.x % (24 * view.scale)}px`);
  canvas.style.setProperty("--grid-y", `${view.y % (24 * view.scale)}px`);
  $("zoom").value = `${Math.round(view.scale * 100)}%`;
  positionRoundTitles();
}
function zoom(next, x = canvas.clientWidth / 2, y = canvas.clientHeight / 2) {
  const scale = Math.min(1.65, Math.max(.1, next));
  const ratio = scale / view.scale;
  view = { scale, x: x - (x - view.x) * ratio, y: y - (y - view.y) * ratio };
  updateView();
}
function frame(previewInput = false) {
  const area = graph.getBoundingClientRect();
  const width = area.width / view.scale;
  const height = area.height / view.scale;
  const scale = Math.max(.1, Math.min(1, (canvas.clientWidth - 34) / width, (canvas.clientHeight - 102) / height));
  if (previewInput && !state && canvas.clientWidth < 610) {
    const inputWidth = composer.offsetWidth;
    const inputScale = (canvas.clientWidth - 34) / inputWidth;
    view = { x: 17, y: (canvas.clientHeight - height * inputScale) / 2, scale: inputScale };
  } else {
    view = { x: (canvas.clientWidth - width * scale) / 2, y: (canvas.clientHeight - height * scale) / 2, scale };
  }
  updateView();
}
function locate(element) {
  if (!element) return;
  const rect = element.getBoundingClientRect(), viewport = canvas.getBoundingClientRect();
  const targetX = view.x + (viewport.left + viewport.width / 2) - (rect.left + rect.width / 2);
  const targetY = view.y + (viewport.top + viewport.height * .46) - (rect.top + rect.height / 2);
  view = { ...view, x: targetX, y: targetY };
  updateView();
}

function animateFlow(path, points, dpr) {
  const margin = 4;
  const left = Math.min(...points.map(([x]) => x)) - margin;
  const top = Math.min(...points.map(([, y]) => y)) - margin;
  const width = Math.max(...points.map(([x]) => x)) - left + margin;
  const height = Math.max(...points.map(([, y]) => y)) - top + margin;
  flow.width = Math.ceil(width * dpr);
  flow.height = Math.ceil(height * dpr);
  Object.assign(flow.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  const ctx = flow.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.translate(-left, -top);
  ctx.strokeStyle = "#7041d4";
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  const moving = !reducedMotion.matches;
  if (moving) ctx.setLineDash([5, 30]);
  flow.hidden = false;
  const draw = time => {
    ctx.clearRect(left, top, width, height);
    if (moving) ctx.lineDashOffset = -(time / 23) % 35;
    ctx.stroke(path);
    if (moving) flowFrame = requestAnimationFrame(draw);
  };
  draw(performance.now());
}

function wire() {
  cancelAnimationFrame(flowFrame);
  flow.hidden = true;
  const rect = graph.getBoundingClientRect();
  measureRoundFrames(rect);
  const height = graph.offsetHeight + 6;
  const width = graph.offsetWidth + 6;
  const dpr = Math.min(1.5, 8192 / Math.max(width, height));
  edges.width = Math.ceil(width * dpr);
  edges.height = Math.ceil(height * dpr);
  edges.style.width = `${width}px`;
  edges.style.height = `${height}px`;
  const ctx = edges.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.strokeStyle = "#a28acb";
  ctx.lineWidth = 1.5;
  function point(card, outgoing) {
    const box = card.getBoundingClientRect();
    const port = card.querySelector(outgoing ? ":scope > .port" : ":scope > .port-in")?.getBoundingClientRect();
    return [((outgoing ? box.right : box.left) - rect.left) / view.scale,
      ((port ? port.top + port.height / 2 : box.top + box.height / 2) - rect.top) / view.scale];
  }
  const lanes = new Map([["main", [{ key: "input", cards: [composer], row: composer }]]]);
  const byKey = new Map();
  for (const row of rows.children) {
    const cards = [...row.querySelectorAll("[data-wire]")];
    if (!cards.length) continue;
    const group = { key: row.dataset.row, row, cards };
    const lane = row.dataset.lane;
    if (!lanes.has(lane)) lanes.set(lane, []);
    lanes.get(lane).push(group);
    byKey.set(group.key, group);
  }
  const activeKey = workflowActivity()?.kind === "working" ? activeRowKey() : undefined;
  function connect(previous, next) {
    const sources = previous.cards.map(card => point(card, true));
    const destinations = next.cards.map(card => point(card, false));
    const trunk = (Math.max(...sources.map(([x]) => x)) + Math.min(...destinations.map(([x]) => x))) / 2;
    const center = (destinations[0][1] + destinations.at(-1)[1]) / 2;
    const path = new Path2D();
    for (const [x, y] of sources) {
      path.moveTo(x, y);
      path.bezierCurveTo(trunk - 13, y, trunk - 12, center, trunk, center);
    }
    for (const [x, y] of destinations) {
      path.moveTo(trunk, center);
      path.bezierCurveTo(trunk + 12, center, trunk + 13, y, x, y);
    }
    ctx.stroke(path);
    if (next.key === activeKey) animateFlow(path, [...sources, ...destinations, [trunk, center]], dpr);
  }
  function vertical(row, bottom, offset = 0) {
    const box = row.getBoundingClientRect();
    return [(box.left + box.width / 2 - rect.left) / view.scale + offset, ((bottom ? box.bottom : box.top) - rect.top) / view.scale];
  }
  function feedback(source, anchor) {
    if (!source || !anchor || source === anchor) return;
    const [sx, sy] = vertical(source.row, true);
    const [tx, ty] = vertical(anchor.cards.length === 1 ? anchor.cards[0] : anchor.row, true, 24);
    const lane = lanes.get(source.row.dataset.lane);
    const route = Math.max(ty, ...lane.map(group => vertical(group.row, true)[1])) + 17;
    ctx.save();
    ctx.strokeStyle = "#a7541d";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx, route);
    ctx.lineTo(tx, route);
    ctx.lineTo(tx, ty + 3);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(tx - 4, ty + 8);
    ctx.lineTo(tx, ty + 3);
    ctx.lineTo(tx + 4, ty + 8);
    ctx.stroke();
    ctx.restore();
  }
  for (const groups of lanes.values()) {
    ctx.strokeStyle = groups[0].key === "input" ? "#a28acb" : "#8755ca";
    for (let index = 1; index < groups.length; index++) connect(groups[index - 1], groups[index]);
    const first = groups[0];
    const anchor = byKey.get(first.row.dataset.fork);
    if (!anchor) continue;
    const [ax, ay] = vertical(anchor.cards.length === 1 ? anchor.cards[0] : anchor.row, true);
    const [bx, by] = vertical(first.row, false);
    const mid = (ay + by) / 2;
    const path = new Path2D();
    path.moveTo(ax, ay);
    path.bezierCurveTo(ax, mid, bx, mid, bx, by);
    ctx.stroke(path);
    if (first.key === activeKey) animateFlow(path, [[ax, ay], [bx, by]], dpr);
    feedback(byKey.get(first.row.dataset.feedback), anchor);
  }
  const pending = rows.querySelector("[data-feedback-target]");
  if (pending) feedback(byKey.get(pending.dataset.row), byKey.get(pending.dataset.feedbackTarget));
}
reducedMotion.addEventListener("change", wire);
rows.addEventListener("animationend", event => { if (["reveal", "round-reveal"].includes(event.animationName)) wire(); });
rows.addEventListener("toggle", event => { if (event.target.matches(".agent-details, .agent-budgets")) wire(); }, true);
new ResizeObserver(wire).observe(graph);
new ResizeObserver(() => { if (initial) frame(); }).observe(canvas);

canvas.addEventListener("wheel", event => {
  if (event.target.closest("textarea, .agent-content, .card-details, .video-review-body") && !event.ctrlKey && !event.metaKey) return;
  const geometry = event.target.closest(".geometry-cards");
  if (geometry && geometry.scrollHeight > geometry.clientHeight && !event.shiftKey && !event.ctrlKey && !event.metaKey) return;
  event.preventDefault();
  if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) {
    view.x -= event.deltaX || event.deltaY;
    updateView();
    return;
  }
  const rect = canvas.getBoundingClientRect();
  zoom(view.scale * Math.exp(-event.deltaY * .0017), event.clientX - rect.left, event.clientY - rect.top);
}, { passive: false });
canvas.addEventListener("pointerdown", event => {
  if (event.button !== 1 && (event.button !== 0 || event.target.closest("button, input, textarea, a, summary, .agent-content, .card-details") ||
      (event.target.closest(".node") && !space && $("pan").getAttribute("aria-pressed") !== "true"))) return;
  if (event.target.closest(".view-tools")) return;
  event.preventDefault();
  pointer = { id: event.pointerId, x: event.clientX - view.x, y: event.clientY - view.y };
  canvas.setPointerCapture(event.pointerId);
  canvas.classList.add("dragging");
});
canvas.addEventListener("pointermove", event => {
  if (pointer?.id !== event.pointerId) return;
  view.x = event.clientX - pointer.x;
  view.y = event.clientY - pointer.y;
  updateView();
});
for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(name, () => {
  pointer = null;
  canvas.classList.remove("dragging");
});
window.addEventListener("keydown", event => {
  if (event.code === "Space" && !event.target.closest("input, textarea, button, a, summary") && !$("inspector").open) {
    space = true;
    event.preventDefault();
  }
});
window.addEventListener("keyup", event => { if (event.code === "Space") space = false; });
$("pan").onclick = () => {
  const active = $("pan").getAttribute("aria-pressed") !== "true";
  $("pan").setAttribute("aria-pressed", String(active));
  canvas.classList.toggle("pan-mode", active);
};
$("zoom-in").onclick = () => zoom(view.scale * 1.15);
$("zoom-out").onclick = () => zoom(view.scale / 1.15);
$("fit").onclick = () => frame();
$("follow").onclick = () => locate(savedRows.get(activeRowKey())?.element || rows.lastElementChild);

function ports(card) {
  card.dataset.wire = "";
  card.append(node("i", "port-in"), node("i", "port"));
  return card;
}
function previewModule() { return demoModule ??= import("/preview.js"); }
function media({ url, sample, kind }, label) {
  const element = node("div", "media");
  if (url && kind !== "model" && kind !== "video") {
    const image = node("img");
    image.src = url;
    image.alt = label;
    element.append(image);
  } else if (sample) {
    element.append(icon(kind === "photo" ? "photo" : "model"));
    void previewModule().then(module => {
      if (!element.isConnected) return;
      const src = module.thumbnail(sample);
      if (!src) return;
      const img = node("img");
      img.alt = label;
      img.src = src;
      element.replaceChildren(img);
    }).catch(() => {});
  } else element.append(icon(kind || "model"));
  return element;
}

function imagePreviewButton(evidence, content, className = "media-button", label = `查看大图 · ${evidence.title}`) {
  const control = button("", () => inspect(evidence), `image-preview-button ${className}`);
  control.setAttribute("aria-label", label);
  control.setAttribute("aria-haspopup", "dialog");
  control.title = "查看大图";
  control.append(content);
  return control;
}

function previewBadge(evidence) {
  const label = `打开 3D 预览 · ${evidence.title}`;
  const launch = button("", () => inspect(evidence), "preview-launch");
  launch.append(icon("window"));
  launch.setAttribute("aria-label", label);
  launch.setAttribute("aria-haspopup", "dialog");
  launch.title = "打开 3D 预览";
  return launch;
}

function detailsTrigger(control) {
  control.classList.add("card-toggle");
  control.setAttribute("aria-expanded", "false");
  control.setAttribute("aria-controls", "detail-workflow");
  return control;
}

function tile({ name, subtitle, url, model, sample, kind = "model", empty, detail, onClick, nodeId, unavailable, baseline, wired = true, key, viewer, downloadName }) {
  const card = node("article", `node tile${empty ? " empty" : ""}`);
  const imageOnly = kind === "photo" && !model && !baseline && !unavailable && Boolean(url || sample);
  const video = kind === "video" ? url : undefined;
  const evidence = { title: name, note: detail || subtitle, image: kind === "photo" ? url : undefined, model, sample, nodeId, unavailable, baseline, viewer };
  const activate = imageOnly || video ? () => inspect({ title: name, note: subtitle, image: imageOnly ? url : undefined, imageSample: sample, video, downloadName }) :
    () => openCardDetails({ key }, true);
  const face = button("", onClick ?? activate, "tile-trigger");
  face.setAttribute("aria-label", name);
  const thumbnail = media({ url, sample, kind }, name);
  if (kind === "photo" && url && !imageOnly) {
    card.append(imagePreviewButton({ title: name, note: subtitle, image: url }, thumbnail));
  } else face.append(thumbnail);
  face.append(node("strong", "tile-name", name), node("span", "tile-meta", subtitle));
  card.append(face);
  if (imageOnly || video) face.setAttribute("aria-haspopup", "dialog");
  else if (key) {
    card.dataset.detailKey = key;
    card.previewEvidence = evidence;
    detailsTrigger(face);
  }
  if (key || imageOnly || video) {
    card.addEventListener("click", event => {
      if (event.target.closest("button, a, .card-details")) return;
      event.stopPropagation();
      face.click();
    });
  }
  if (model || sample && kind === "model" || baseline) card.append(previewBadge(evidence));
  return wired ? ports(card) : card;
}
function resetInspectionView() {
  closePreview?.();
  closePreview = undefined;
  return ++inspectionVersion;
}
async function pluginViewerUrl(path) {
  const url = new URL(path, location.href);
  const ports = location.port === "4370" ? ["4370", "4371"] : [location.port];
  for (const port of ports) {
    url.port = port;
    try {
      const response = await fetch(`${url.href}/state`, { signal: AbortSignal.timeout(3500) });
      if (response.ok && response.headers.get("Content-Type")?.includes("application/json")) return url.href;
    } catch { /* A running workspace can use the newer local Studio viewer service. */ }
  }
}

function inspect({ title, note, image, imageSample, video, model, sample, views = [], nodeId, baseline, delivery, viewer, downloadName }) {
  const dialog = $("inspector");
  const target = $("detail-body");
  const help = $("preview-help");
  help.textContent = "拖动旋转 · 滚轮或双指缩放 · WASD 移动";
  $("detail-title").textContent = title;
  $("detail-note").textContent = note || "";
  const actions = $("detail-actions");
  actions.hidden = false;
  actions.replaceChildren();
  if (video) {
    resetInspectionView();
    help.hidden = true;
    const player = node("video");
    player.controls = true;
    player.playsInline = true;
    player.preload = "metadata";
    player.setAttribute("aria-label", title);
    player.addEventListener("error", () => {
      if (player.isConnected) target.replaceChildren(node("p", "", "浏览器无法播放此视频，可以下载原视频查看。"));
    });
    player.src = video;
    const download = node("a", "quiet", "下载原视频");
    download.href = video;
    download.download = downloadName ?? title;
    actions.append(download);
    target.replaceChildren(player);
    closePreview = () => player.pause();
    if (!dialog.open) dialog.showModal();
    return;
  }
  let modelPreview;
  const fit = button("适应模型", () => modelPreview?.fit());
  const renderCamera = button("回到渲染视角", () => modelPreview?.resetCamera?.());
  const hasModel = Boolean(model || sample);
  const resume3D = button(hasModel && baseline ? "查看本轮 3D" : "查看 3D", () => void showModel(hasModel ? undefined : baseline));
  fit.hidden = true;
  renderCamera.hidden = true;
  resume3D.hidden = true;
  if (!dialog.open) dialog.showModal();
  function showImage(url, label = title) {
    resetInspectionView();
    fit.hidden = true;
    renderCamera.hidden = true;
    resume3D.hidden = false;
    help.hidden = true;
    $("detail-note").textContent = note || "";
    const img = node("img");
    img.src = url;
    img.alt = label;
    target.replaceChildren(img);
  }
  async function showModel(source = { model, sample, nodeId, delivery, viewer }) {
    const version = resetInspectionView();
    fit.hidden = true;
    renderCamera.hidden = true;
    resume3D.hidden = !(hasModel && source === baseline);
    help.hidden = true;
    $("detail-note").textContent = source.note || note || "";
    const viewport = node("div", "preview-viewport");
    viewport.append(node("p", "", "正在加载 3D 预览"));
    target.replaceChildren(viewport);
    try {
      if (source.viewer) {
        const url = await pluginViewerUrl(source.viewer);
        if (version !== inspectionVersion) return;
        if (url) {
          const frame = node("iframe", "plugin-preview");
          frame.title = `${title} · UniBlenderScene 3D 预览`;
          frame.src = url;
          target.replaceChildren(frame);
          const origin = new URL(url).origin;
          const close = event => {
            if (event.origin === origin && event.source === frame.contentWindow && event.data === "unistudio:close-preview") dialog.close();
          };
          window.addEventListener("message", close);
          closePreview = () => {
            window.removeEventListener("message", close);
            frame.remove();
          };
          actions.hidden = true;
          return;
        }
        help.textContent = "快速预览 · 拖动旋转 · 滚轮或双指缩放 · WASD 移动";
      }
      const module = await previewModule();
      if (version !== inspectionVersion) return;
      const preview = await module.openPreview(viewport, source);
      if (version !== inspectionVersion) preview.dispose();
      else {
        closePreview = preview.dispose;
        modelPreview = preview;
        fit.hidden = false;
        renderCamera.hidden = !preview.resetCamera;
        help.hidden = false;
        viewport.querySelector("canvas")?.focus({ preventScroll: true });
      }
    } catch {
      if (version === inspectionVersion) viewport.replaceChildren(node("p", "", "无法加载 3D 预览"));
    }
  }
  const primaryImage = image || views.find(view => view.name === "review-main.png")?.url;
  if (!hasModel && !baseline) {
    if (primaryImage) showImage(primaryImage);
    else {
      resetInspectionView();
      help.hidden = true;
      target.replaceChildren(media({ sample: imageSample, kind: "photo" }, title));
    }
    return;
  }
  void showModel(hasModel ? undefined : baseline);
  actions.append(fit, renderCamera);
  if (baseline) {
    if (hasModel) actions.append(button(`修正前第 ${baseline.iteration} 版`, () => void showModel(baseline)));
  }
  if (primaryImage || views.length || hasModel && baseline) actions.append(resume3D);
  if (primaryImage) actions.append(button(
    delivery ? "Blender 渲染图" : views.length ? "主视图" : "查看渲染图", () => showImage(primaryImage)));
  const labels = { "review-main.png": "主视图", "review-front.png": "正视图", "review-side.png": "侧视图",
    "review-top.png": "俯视图", "review-perspective.png": "透视图" };
  views.filter(view => view.name !== "review-main.png").forEach(view => {
    const label = labels[view.name] || view.name;
    actions.append(button(label, () => showImage(view.url, label)));
  });
}
$("close").onclick = () => $("inspector").close();
$("inspector").addEventListener("close", resetInspectionView);

function fileLabel(asset) {
  const format = asset.extension.slice(1).toUpperCase();
  if (!asset.size) return format;
  const size = asset.size < 1024 ** 2 ? `${Math.max(1, Math.round(asset.size / 1024))} KB` : `${(asset.size / 1024 ** 2).toFixed(1)} MB`;
  return `${format} · ${size}`;
}

const videoAsset = asset => videoExtensions.has(asset.extension);
const videoCopySuffix = /\s+\([1-9]\d*\)(?=\.[^.]+$)/;
function assetDisplayName(asset) {
  if (!videoAsset(asset)) return asset.name;
  const name = asset.name.replace(videoCopySuffix, "");
  const ambiguous = name !== asset.name && assets.some(other => other !== asset && videoAsset(other) &&
    other.name.replace(videoCopySuffix, "") === name);
  return ambiguous ? asset.name : name;
}

function assetRow() {
  const group = node("section", "row group");
  const cards = node("div", "cards");
  for (let index = 0; index < 4; index++) {
    const asset = assets[index];
    if (!asset && (state || example)) {
      const empty = node("div", "node tile empty");
      empty.append(media({ kind: "plus" }, ""), node("strong", "tile-name", "空置"), node("span", "tile-meta", "资产槽位"));
      cards.append(ports(empty));
    } else if (!asset) {
      cards.append(tile({ name: "添加资产", subtitle: "可用槽位", kind: "plus", empty: true, onClick: () => $("files").click() }));
    } else {
      const model = asset.extension === ".glb";
      const name = assetDisplayName(asset);
      const card = tile({ name, subtitle: fileLabel(asset), url: model ? undefined : asset.url, model: model ? asset.url : undefined,
        sample: asset.sample, kind: model ? "model" : videoAsset(asset) ? "video" : "photo", downloadName: asset.name,
        key: `input:${index}:${asset.url ?? asset.name}` });
      if (!state && !example) {
        const wrap = node("div", "asset-wrap");
        const remove = button("×", () => {
          if (submitting) return;
          URL.revokeObjectURL(asset.url);
          assets.splice(index, 1);
          videoReview.confirmed = false;
          if (!asset.sampling) discardVideo(asset.videoId);
          render();
          if (!assets.length) { initial = true; frame(); }
        }, "remove");
        remove.setAttribute("aria-label", `移除 ${name}`);
        wrap.append(card, remove);
        cards.append(wrap);
      } else cards.append(card);
    }
  }
  group.append(cards, node("div", "asset-summary", `输入资产 · ${assets.length} 份`));
  return group;
}

const imageCount = () => assets.filter(asset => !videoAsset(asset) && asset.extension !== ".glb").length;
const videoFrameLimit = () => maxReferenceViews - imageCount();
const selectedVideoFrames = (videos = assets) => videos.flatMap(asset => state ? asset.frames ?? [] :
  (asset.frames ?? []).filter(frame => asset.selectedFrameIds?.includes(frame.frameId)).map(frame => ({ ...frame, name: assetDisplayName(asset) })));

function primaryVideoFrame(frames) {
  if (imageCount()) return undefined;
  const id = state ? state.videoReview?.primaryFrameId : videoReview.primaryFrameId;
  return frames.find(frame => frame.frameId === id)?.frameId ?? frames[0]?.frameId;
}

const timestampLabel = seconds => `${Number(seconds.toFixed(3))} 秒`;

function videoReferenceRow(videos, previous) {
  const group = node("section", "row group");
  const card = ports(node("article", "node video-review"));
  const selected = selectedVideoFrames(videos);
  const primary = primaryVideoFrame(selected);
  const readOnly = Boolean(state || videoReview.confirmed);
  const ready = videos.every(asset => asset.frames?.length && !asset.sampling);
  const heading = node("div", "video-review-heading");
  heading.append(node("h2", "", "视频参考视角"), node("span", "", readOnly ? `已确认 ${selected.length} 张` :
    `已选 ${selected.length} / ${videoFrameLimit()} 张`));
  card.append(heading);
  if (!readOnly) card.append(node("p", "", "选用要用于构图的画面。也可以按时间点重新提取。"));

  const body = node("div", "video-review-body");
  const scrollTop = previous?.querySelector(".video-review-body")?.scrollTop;
  if (scrollTop) requestAnimationFrame(() => { body.scrollTop = scrollTop; });
  for (const asset of videos) {
    const section = node("section", "video-review-file");
    const name = assetDisplayName(asset);
    section.append(node("h3", "", name));
    const status = node("p", asset.sampleError ? "problem" : "", asset.sampling ? "正在提取画面……" : asset.sampleError || "");
    status.setAttribute("role", asset.sampleError ? "alert" : "status");
    if (status.textContent) section.append(status);
    const frames = (asset.frames ?? []).filter(frame => !readOnly || selected.some(item => item.frameId === frame.frameId));
    if (frames.length) {
      const grid = node("div", "video-frame-grid");
      for (const { frameId, timestampSeconds, url } of frames) {
        const isSelected = selected.some(frame => frame.frameId === frameId);
        const time = timestampLabel(timestampSeconds);
        const frame = tile({ name: time, subtitle: frameId === primary ? "主视角" : "", url, kind: "photo", wired: false });
        frame.classList.toggle("selected-video-frame", isSelected);
        if (!readOnly) {
          const pick = button(isSelected ? "已选" : "选用", event => {
            asset.selectedFrameIds = isSelected ? asset.selectedFrameIds.filter(id => id !== frameId) : [...asset.selectedFrameIds, frameId];
            const restoreFocus = event.currentTarget === document.activeElement;
            render();
            if (restoreFocus) rows.querySelector(`[data-video-pick="${frameId}"]`)?.focus({ preventScroll: true });
          }, "quiet video-frame-pick");
          pick.dataset.videoPick = frameId;
          pick.setAttribute("aria-label", `选用 ${name}的 ${time}画面`);
          pick.setAttribute("aria-pressed", String(isSelected));
          pick.disabled = asset.sampling || (!isSelected && selected.length >= videoFrameLimit());
          frame.append(pick);
        }
        grid.append(frame);
      }
      section.append(grid);
    } else if (readOnly) section.append(node("p", "", "未选用此视频的画面"));

    if (!readOnly && !asset.sampling) {
      if (asset.frames) {
        const form = node("form", "video-time-form");
        const label = node("label", "", "时间点（秒）");
        const input = node("input");
        input.placeholder = "例如 2.5, 10, 18";
        input.value = asset.timestamps ?? "";
        input.maxLength = 160;
        input.required = true;
        input.oninput = () => { asset.timestamps = input.value; };
        label.append(input);
        const submit = node("button", "quiet", "按时间点重取");
        submit.type = "submit";
        form.append(label, submit);
        form.onsubmit = event => {
          event.preventDefault();
          const entries = input.value.trim().split(/[，、,\s]+/);
          input.setCustomValidity(entries.length <= 12 && entries.every(entry => /^\d+(?:\.\d+)?$/.test(entry) && Number.isFinite(Number(entry)))
            ? "" : "请输入 1–12 个非负秒数，用逗号分隔。");
          if (!input.reportValidity()) return;
          input.blur();
          void sampleVideoAsset(asset, entries.map(Number));
        };
        input.addEventListener("input", () => input.setCustomValidity(""));
        section.insertBefore(form, section.querySelector(".video-frame-grid"));
      } else section.append(button("重试抽帧", () => void sampleVideoAsset(asset)));
    }
    body.append(section);
  }
  card.append(body);

  if (readOnly) {
    const note = state ? state.videoReview?.note : videoReview.note;
    if (note) card.append(node("p", "video-review-note", note));
    if (!state) {
      const actions = node("div", "action-line video-review-actions");
      const adjust = button("调整参考视角", () => { videoReview.confirmed = false; render(); });
      const start = button(submitting ? "正在启动 Agent…" : "启动 Agent", () => composer.requestSubmit(), "primary video-review-start");
      adjust.disabled = start.disabled = submitting;
      actions.append(adjust, start);
      card.append(actions);
    }
  } else {
    if (primary) {
      const label = node("label", "", "主视角");
      const choices = node("select");
      choices.setAttribute("aria-label", "主视角");
      for (const frame of selected) choices.add(new Option(`${frame.name} · ${timestampLabel(frame.timestampSeconds)}`, frame.frameId));
      choices.value = primary;
      choices.onchange = () => { videoReview.primaryFrameId = choices.value; render(); };
      label.append(choices);
      card.append(label);
    }
    const label = node("label", "", "视角调整要求（可选）");
    const note = node("textarea");
    note.value = videoReview.note;
    note.maxLength = 2000;
    note.placeholder = "例如，希望补充从入口看向室内的角度";
    note.oninput = () => { videoReview.note = note.value; };
    label.append(note);
    const confirm = button("确认参考视角", () => {
      videoReview = { confirmed: true, primaryFrameId: primary, note: note.value.trim() };
      note.blur();
      render();
      savedRows.get("video-references")?.element.querySelector(".video-review-start")?.focus({ preventScroll: true });
    }, "primary");
    confirm.disabled = !ready || !selected.length || selected.length > videoFrameLimit();
    card.append(label, confirm);
  }
  group.append(card);
  group.addEventListener("focusout", () => requestAnimationFrame(render));
  return group;
}

function hasGlb(stage) {
  return stage?.files?.some(file => file.name === "final.glb") || Boolean(example && stage?.purpose === "delivery");
}
function exporting(stage) {
  return startingExport || state?.exportStarting || (stage?.jobKind === "export" && ["queued", "running"].includes(stage.job));
}
function rowKey(lane, phase) { return lane === "main" ? phase : `${lane}:${phase}`; }
function activeLane() { return state?.branchId ?? "main"; }
function activeRowKey() { return rowKey(activeLane(), state?.phase || "agent"); }
function laneStages(lane = state?.branchId ?? "main") {
  return lane === "main" ? state?.stages : state?.branches?.find(branch => branch.id === lane)?.stages;
}
function previousStage(lane, phase) {
  if (lane === "main") return;
  let parent = state.branches?.find(branch => branch.id === lane)?.sourceBranchId ?? "main";
  for (;;) {
    const stage = laneStages(parent)?.[phase];
    if (stage?.iteration !== undefined && stage.revisionId !== lane) return { lane: parent, stage };
    if (parent === "main") return;
    parent = state.branches?.find(branch => branch.id === parent)?.sourceBranchId ?? "main";
  }
}
function selectedStage() { return laneStages()?.[state?.phase]; }

function workflowActivity(stage = selectedStage()) {
  if (!state) return undefined;
  if (state.error) return { kind: "failed", text: "连接异常" };
  if (exporting(stage)) return { kind: "working", text: "Blender 正在导出" };
  if (stage?.exportIssue && !hasGlb(stage)) return { kind: "failed", text: "导出未完成" };
  if (stage?.job === "failed") return { kind: "failed", text: "场景操作失败" };
  if (state.permissions?.length) return { kind: "waiting", text: "等待你授权" };
  if (stage?.job === "running") return { kind: "working", text: "Blender 正在生成" };
  if (stage?.job === "queued") return { kind: "working", forming: false, text: "Blender 任务排队中" };
  if (stage?.ready && !state.busy) return { kind: "waiting", text: "等待你确认" };
  if (state.status === "connecting") return { kind: "working", text: "正在连接 Agent" };
  if (state.status === "stopped") return { kind: "waiting", text: "已停止" };
  if (state.busy) {
    const text = stage?.ready ? "Agent 正在准备审阅" : stage?.status === "review" ? "Agent 正在检查" :
      stage ? "Agent 正在处理" : "Agent 正在规划";
    return { kind: "working", text };
  }
  if (stage?.purpose === "delivery") {
    return hasGlb(stage) ? { kind: "done", text: "已交付" } : { kind: "waiting", text: "待导出" };
  }
  const reply = !example && state.connected;
  if (!reply) return { kind: "waiting", text: "等待继续" };
  const answer = agentText(state.text);
  const asksUser = /[？?]\s*$|(?:^|\n|[。！])\s*(?:请(?:明确)?确认|请回复|需要你确认|需要你回复)/m.test(answer);
  const revision = stage?.revision;
  const resumeRevision = !asksUser && revision?.active &&
    (stage.status === "review" || stage.status === "edit" && revision.spent < revision.budget);
  return { kind: "waiting", reply: !resumeRevision, asksUser, resumeRevision,
    text: asksUser ? "等待你的回复" : resumeRevision ? "可继续本次修订" : "Agent 已暂停" };
}

function activityBadge(activity, className = "phase-state") {
  const badge = node("span", className, activity.text);
  badge.dataset.flow = activity.kind;
  return badge;
}

function markForming(card, activity) {
  if (activity?.kind !== "working" || activity.forming === false) return;
  card.classList.add("forming");
  // Polling can replace a card. Keep its sweep in phase with the page clock.
  card.style.setProperty("--forming-offset", `${-(performance.now() % 2400)}ms`);
}

function agentText(value = "") {
  const reference = /^(?:第\s*)?(?:(?:\d+|[一二三四五六]+)\s*(?:张(?:图)?|号参考图)|(?:主|辅助)?参考图|原图|附图|图片)$/;
  return value
    .replace(/Warning: Codex could not update marketplace[^\n]*(?:\n[ \t]*fatal:[^\n]*)?/g, "")
    .replace(/^[ \t]*\[[^\]\n]+\]:[ \t]*<?(?:https?:|file:|blob:|data:|\/|\.{1,2}\/)[^\n]*$/gm, "")
    .replace(/(!?)\[([^\]\n]*)\][ \t]*\([ \t]*((?:\\.|[^()\\\n]|\([^()\n]*\))*)\)?/g, (_, image, label, destination) =>
      image || reference.test(label.trim()) || /\.(?:png|jpe?g|webp|gif|svg|bmp|heic|avif|tiff?|glb|blend)(?=[?#>\s'\"]|$)/i.test(destination) ? "" : label)
    .replace(/!\[[^\]\n]*\](?:\[[^\]\n]*\])?/g, "")
    .replace(/\[([^\]\n]+)\](?:\[[^\]\n]*\])?/g, (match, label) => reference.test(label.trim()) ? "" : match.replace(/\]\[[^\]\n]*\]$/, "]"))
    .replace(/<\/?(?:img|a)\b[^>]*>/gi, "")
    .replace(/(?:file:\/\/)?(?:[A-Z]:[\\/]|\/(?:Users|Volumes|home|tmp|private|var|mnt|api|artifacts)\/|(?:\.\/|\.\.\/|~\/)?\.canova\/)[^\n<>`，。；）]*?\.(?:png|jpe?g|webp|gif|svg|bmp|heic|avif|tiff?|glb|blend)(?:\?[^\s)]+)?/gi, "")
    .replace(/(['"`])(?:file:\/\/)?(?:[A-Z]:[\\/]|\/(?:Users|Volumes|home|tmp|private|var|mnt|api|artifacts)\/)[^'"`\n]*\1/gi, "")
    .replace(/(?:[A-Z]:[\\/]|\/(?:Users|Volumes|home|tmp|private|var|mnt|api|artifacts)\/)[^\s<>`'"\])，。；）]*/gi, "")
    .replace(/<?\b(?:https?|file|blob|data):[^\s<>）。，、；！？\]]+>?/gi, "")
    .replace(/(\*\*|__)(.+?)\1/g, "$2")
    .replace(/`([^`\n]*)`|\(\s*\)/g, "$1")
    .replace(/[ \t]+(?:[·|][ \t]*)+(?=$)/gm, "")
    .replace(/^[ \t·|、，-]+$/gm, "")
    .trim();
}

function appendAgentText(parent, text) {
  let list;
  for (const line of text.split("\n").map(line => line.trim()).filter(Boolean)) {
    const item = /^(?:[-*•]|\d+[.)、])\s+(.+)$/.exec(line);
    const observation = /^([^\s，。；：:！？]{2,12})(?:　+|[：:]\s*)(\S.*)$/.exec(item?.[1] ?? line);
    if (observation) {
      list = undefined;
      const block = node("section", "scene-observation");
      block.append(node("h4", "", observation[1]), node("p", "", observation[2]));
      parent.append(block);
    } else if (item) {
      if (!list) { list = node("ul"); parent.append(list); }
      list.append(node("li", "", item[1]));
    } else {
      list = undefined;
      const heading = /^#{1,6}\s+(.+)$/.exec(line);
      parent.append(node(heading ? "h3" : "p", "", heading?.[1] ?? line));
    }
  }
}

function sceneMap(regions, layout) {
  const figure = node("figure", "agent-layout");
  const caption = layout === "reference" ? "主参考图中的布局" : "计划中的主视角构图";
  const frame = node("div", "scene-map");
  frame.setAttribute("aria-hidden", "true");
  const legend = node("div", "scene-map-legend");
  figure.append(node("figcaption", "", caption), frame, legend);
  const entries = regions.flatMap(({ box, label, layer, id }) => {
    const name = agentText(label);
    if (!name || box?.length !== 4 || !box.every(value => Number.isFinite(value) && value >= 0 && value <= 1)) return [];
    const [left, top, right, bottom] = box;
    if (left >= right || top >= bottom) return [];
    return [{ id, name, layer, left, top, width: right - left, height: bottom - top }];
  });
  if (!entries.length) return;
  const marks = entries.map((entry, index) => {
    const number = String(index + 1);
    const box = node("div", "scene-box");
    box.dataset.layer = entry.layer ?? "subject";
    for (const property of ["left", "top", "width", "height"]) box.style[property] = `${entry[property] * 100}%`;
    box.append(node("span", "", number));
    const key = button("", () => select(entry.id), "scene-key");
    key.append(node("span", "scene-key-number", number), node("span", "scene-key-label", entry.name));
    frame.append(box);
    legend.append(key);
    return { id: entry.id, box, key };
  });
  function select(id) {
    selectedSceneRegion = id;
    for (const mark of marks) {
      mark.box.classList.toggle("selected", mark.id === id);
      mark.key.setAttribute("aria-pressed", String(mark.id === id));
    }
  }
  select(entries.some(entry => entry.id === selectedSceneRegion) ? selectedSceneRegion : entries[0].id);
  return figure;
}

function sceneUnderstandingImage() {
  const lane = laneStages() ?? {};
  for (const phase of Object.keys(stages).reverse()) {
    const stage = lane[phase];
    const image = stage?.render || stage?.views?.find(view => view.name === "review-main.png")?.url;
    if (image) return { image, title: `主视角渲染 · ${stages[phase]}` };
  }
  const reference = assets.find(asset => asset.url && !videoAsset(asset) && asset.extension !== ".glb");
  if (reference) return { image: reference.url, title: "主参考图" };
  const frames = selectedVideoFrames();
  const primaryId = primaryVideoFrame(frames);
  const primary = frames.find(frame => frame.frameId === primaryId);
  if (primary?.url) return { image: primary.url, title: `主参考帧 · ${timestampLabel(primary.timestampSeconds)}` };
}

function agentUnderstanding(preview) {
  const content = node("div", "agent-content");
  const plan = state.understanding;
  const summary = agentText(plan?.summary);
  const note = agentText(state.text || (state.busy && !state.phase ? state.activity : ""));
  content.append(node("h3", "", "场景理解"));
  if (summary) appendAgentText(content, summary);
  const map = plan?.regions?.length && sceneMap(plan.regions, plan.layout);
  if (preview) {
    const figure = node("figure", "agent-layout");
    const image = node("img");
    image.alt = preview.title;
    image.loading = "lazy";
    figure.append(node("figcaption", "", preview.title), imagePreviewButton(preview, image, "agent-scene-image"));
    content.append(figure);
    const annotations = map && node("details", "scene-annotations");
    if (annotations) {
      annotations.append(node("summary", "", "查看构图标注"), map);
      content.append(annotations);
    }
    image.addEventListener("error", () => {
      figure.hidden = true;
      if (annotations) annotations.open = true;
    });
    image.src = preview.image;
  } else if (map) content.append(map);
  const objectNames = (plan?.objects ?? (state.stages.geometry?.objects ?? []).map(item => item.label)).map(agentText).filter(Boolean);
  if (!map && objectNames.length) {
    const list = node("div", "scene-objects");
    for (const name of objectNames) list.append(node("span", "scene-object", name));
    content.append(node("h3", "", "场景对象"), list);
  }
  const relations = node("ul", "scene-relations");
  for (const relation of plan?.relations ?? []) {
    const names = relation.objects.map(agentText).filter(Boolean);
    const description = agentText(relation.description);
    if (names.length < 2 || !description) continue;
    const item = node("li");
    const participants = node("div", "relation-objects");
    for (const name of names) participants.append(node("span", "scene-object", name));
    item.append(participants, node("p", "", description));
    relations.append(item);
  }
  if (relations.childElementCount) content.append(node("h3", "", "对象关系"), relations);
  if (note && note !== summary) {
    if (summary || preview || map || objectNames.length || relations.childElementCount) content.append(node("h3", "", "Agent 回复"));
    appendAgentText(content, note);
  } else if (content.childElementCount === 1) content.append(node("p", "", "等待 Agent 提供场景描述"));
  return content;
}

function appendAgentReply(actions) {
  const reply = node("input", "agent-reply");
  reply.placeholder = "回复 Agent";
  reply.setAttribute("aria-label", "回复 Agent");
  const send = () => {
    const text = reply.value.trim();
    if (!text || submit.disabled || state.busy) return;
    submit.disabled = true;
    reply.blur();
    void act({ action: "message", text }).finally(() => { submit.disabled = false; });
  };
  const submit = button("发送", send, "primary");
  reply.addEventListener("keydown", event => { if (event.key === "Enter" && !event.isComposing) send(); });
  actions.append(reply, submit);
}

function appendPermission(container, actions, permission) {
  const detail = node("details", "inline-message");
  detail.append(node("summary", "", permission.title));
  if (permission.details) detail.append(node("pre", "", permission.details));
  container.append(detail);
  for (const option of permission.options) {
    actions.append(button(option.name, () => void act({ action: "permission", id: permission.id, optionId: option.optionId })));
  }
}

function agentRow(preview) {
  const group = node("section", "row");
  const card = node("article", "node agent");
  card.setAttribute("aria-label", "Agent 状态");
  const disclosure = node("details", "agent-details");
  const title = node("summary", "node-head");
  const name = node("span", "stage-label");
  name.append(node("span", "stage-title", "Agent"));
  const phase = stages[state.phase] || "准备";
  const currentStage = selectedStage();
  const activity = workflowActivity(currentStage);
  if (state.busy || !state.phase) markForming(card, activity);
  const finished = currentStage?.purpose === "delivery" && hasGlb(currentStage);
  let message = "正在理解任务";
  if (!example && !state.busy && !state.phase) message = activity.asksUser ? "请查看 Agent 的问题" : "可以给 Agent 发消息";
  if (state.phase) message = `当前阶段 · ${phase}`;
  if (finished) message = "已生成交付产物";
  name.append(node("span", "stage-subtitle", message));
  title.append(icon("spark", "stamp"), name, activityBadge(activity, "agent-phase"));
  disclosure.append(title, agentUnderstanding(preview));
  card.append(disclosure);
  const budget = budgetDisplay(currentStage);
  if (budget) card.append(budget);
  if (state.stageBudgets?.length) {
    const overview = node("details", "agent-budgets");
    overview.append(node("summary", "", "查看各阶段轮数"));
    for (const planned of state.stageBudgets) {
      const row = node("div", "agent-budget-row");
      row.append(node("span", "", stages[planned.phase]), budgetDisplay(planned));
      overview.append(row);
    }
    card.append(overview);
  }
  if (state.error) card.append(node("p", "inline-message", agentText(state.error)));
  const actions = node("div", "action-line");
  if (state.permissions?.length) {
    appendPermission(card, actions, state.permissions[0]);
  } else if (state.busy && !example && state.status === "running") {
    actions.append(button("停止 Agent", () => void act({ action: "cancel" })));
  } else if (state.error && !state.sceneId && !state.connected && !state.busy) {
    actions.append(button("重新连接", () => void act({ action: "start" })));
  } else if (!example && state.connected && !finished && !state.busy && !exporting(currentStage)) {
    appendAgentReply(actions);
  }
  card.append(actions);
  group.append(ports(card));
  return group;
}

function budgetDisplay(stage) {
  if (!stage?.allowance && !stage?.revision) return undefined;
  const group = node("div", "budget-list");
  for (const [label, entry, kind] of [
    [stage.revision ? "阶段" : "", stage.allowance, ""],
    [stage.revision?.active ? "本次修订" : "最近修订", stage.revision, "revision"],
  ]) {
    if (!entry) continue;
    const exhausted = entry.spent !== null && entry.spent >= entry.budget;
    const line = node("div", `budget-line ${kind}${exhausted ? " exhausted" : ""}`);
    const meter = node("span", "budget-meter");
    const fill = node("i");
    fill.style.width = `${entry.budget ? Math.min(100, 100 * (entry.spent ?? 0) / entry.budget) : 0}%`;
    meter.setAttribute("aria-hidden", "true");
    meter.append(fill);
    if (entry.spent === null) meter.hidden = true;
    const usage = entry.spent === null ? `上限 ${entry.budget} 轮，已用未记录` :
      `已用 ${entry.spent} / ${entry.budget} 轮`;
    line.append(meter, node("span", "budget-count", label ? `${label} · ${usage}` : usage));
    group.append(line);
  }
  return group;
}

function stageHeading(card, glyph, name, subtitle, activity, open, key) {
  const head = node("div", "node-head");
  const label = node("div", "stage-label");
  const heading = node("h2", "stage-title");
  const trigger = detailsTrigger(button(name, open, "stage-trigger"));
  heading.append(trigger);
  label.append(heading, node("span", "stage-subtitle", subtitle));
  head.append(icon(glyph, "stamp"), label);
  if (activity) head.append(activityBadge(activity));
  card.append(head);
  card.dataset.detailKey = key;
  card.classList.add("stage-clickable");
  card.addEventListener("click", event => {
    if (event.target.closest("[data-detail-key]") === card && !event.target.closest("button, a, input, summary, .card-details")) open();
  });
}

function geometryRow(stage, structuralPreview, activity, open, previous, original, key, lane) {
  const group = node("section", "row");
  const models = stage.objects ?? [];
  const visible = models.filter(model => model.progress || model.status !== "planned");
  const built = models.filter(model => model.status === "built").length;
  const sceneModel = structuralPreview?.glb;
  const scenePreview = stage.render || sceneModel;
  const frame = node("article", `node phase geometry-stage${activity ? " current" : ""}`);
  frame.setAttribute("aria-label", "几何阶段");
  frame.style.setProperty("--geometry-columns", Math.min(4, Math.max(2, visible.length + Number(Boolean(scenePreview)))));
  stageHeading(frame, "model", stages.geometry, models.length ? `已构建 ${built} / ${models.length}` : "场景结构", activity, open, key);
  markForming(frame, activity);
  const budget = budgetDisplay(stage);
  if (budget) frame.append(budget);
  const cards = node("div", "geometry-cards");
  const oldCards = new Map([...previous?.querySelectorAll("[data-geometry-id]") ?? []].map(card => [card.dataset.geometryId, card.dataset.lifecycle]));
  if (scenePreview) cards.append(tile({ name: "结构预览", subtitle: `第 ${structuralPreview?.iteration ?? stage.iteration} 版`,
    url: stage.render, model: sceneModel, viewer: stageViewer(structuralPreview, lane), kind: "photo", key: `${key}:structure`, wired: false }));
  const targets = new Map();
  const originalPreview = original && geometryPreview(original.stage, laneStages(original.lane)?.composition, false);
  const originalIds = new Set((original?.stage.objects ?? []).filter(item => item.status === "built").map(item => item.id));
  for (const model of visible) {
    const lifecycle = model.progress ?? model.status;
    const complete = lifecycle === "built" || lifecycle === "generated";
    const canPreview = sceneModel && model.status === "built" && lifecycle !== "building";
    const sourceNote = canPreview ? structuralPreview.phase === "composition"
      ? `预览来自第 ${structuralPreview.iteration} 版构图白模` : `几何第 ${structuralPreview.iteration} 版` : undefined;
    const card = tile({
      name: model.label, subtitle: objects[lifecycle] ?? lifecycle, wired: false, key: `${key}:object:${model.id}`,
      detail: [model.description, sourceNote].filter(Boolean).join(" · "),
      model: canPreview ? sceneModel : undefined,
      nodeId: canPreview ? model.id : undefined,
      baseline: originalPreview?.glb && originalIds.has(model.id) ? {
        model: originalPreview.glb, nodeId: model.id, iteration: originalPreview.iteration,
        note: `修正前 · 第 ${originalPreview.iteration} 版`,
      } : undefined,
      unavailable: lifecycle === "building" ? "资产正在生成，3D 预览尚未就绪" : "此资产的 3D 预览尚未就绪",
      sample: model.sample, ...(model.url ? { url: model.url, kind: "photo" } : {}),
    });
    card.classList.add("geometry-object");
    card.dataset.geometryId = model.id;
    card.dataset.lifecycle = lifecycle;
    if (lifecycle === "building") {
      card.setAttribute("aria-busy", "true");
      if (!oldCards.has(model.id)) card.classList.add("geometry-entering");
    }
    if (complete) {
      const mark = node("span", "geometry-complete", "✓");
      mark.setAttribute("aria-hidden", "true");
      card.append(mark);
      if (previous && oldCards.get(model.id) !== lifecycle) card.classList.add("geometry-settled");
    }
    if (canPreview) {
      const display = card.querySelector(".media");
      display.title = sourceNote || `第 ${structuralPreview.iteration} 版几何预览`;
      targets.set(model.id, { display, label: model.label });
    }
    cards.append(card);
  }
  if (targets.size) void previewModule()
    .then(module => module.objectThumbnails(structuralPreview.glb, [...targets.keys()]))
    .then(thumbnails => {
      for (const [id, src] of thumbnails) {
        const { display, label } = targets.get(id);
        if (!display.isConnected) continue;
        const image = node("img");
        image.src = src;
        image.alt = label;
        display.replaceChildren(image);
      }
    }).catch(() => {});
  if (cards.children.length) {
    frame.append(cards);
    const scrollTop = previous?.querySelector(".geometry-cards")?.scrollTop;
    if (scrollTop) requestAnimationFrame(() => { cards.scrollTop = scrollTop; });
  } else frame.append(node("p", "geometry-empty", stage.revision?.active ? "本次修订基于现有几何" : "等待首个资产开始生成"));
  group.append(ports(frame));
  return group;
}
const sampleLabel = {
  geometry: "场景结构", composition: "白模场景", materials: "材质预览", materials_base: "材质预览",
  lighting: "灯光预览", lighting_base: "灯光预览", appearance: "外观预览", final: "交付预览",
};
const phaseDescription = {
  geometry: "构建场景中的物体和结构。",
  composition: "审阅镜头取景、物体摆位和遮挡关系。",
  materials: "检查物体的材质和表面细节。",
  materials_base: "为物体建立基础材质。",
  lighting: "检查场景光线和阴影。",
  lighting_base: "建立场景的主光、环境光和发光表面。",
  appearance: "结合场景渲染调整材质和灯光。",
  final: "查看交付预览和可下载的场景文件。",
  planning_patch: "审阅回溯修订所需的规划变更。",
};
const isMaterialStage = phase => phase === "materials_base" || phase === "materials";
function materialDiagnostic(stage) {
  if (isMaterialStage(stage.phase)) {
    return stage.attachments?.find(asset => asset.name === `iteration-${stage.iteration}-material-diagnostic.png` && asset.url);
  }
}

function stageEvidence(stage, structure) {
  const diagnostic = materialDiagnostic(stage);
  const views = diagnostic && stage.render
    ? [{ name: "场景渲染图", url: stage.render }, ...(stage.views ?? [])]
    : stage.views;
  return { title: stages[stage.phase], note: stage.iteration === undefined ? undefined : `第 ${stage.iteration} 版`,
    image: diagnostic?.url ?? stage.render, primaryLabel: diagnostic && "中性光材质检查",
    model: structure?.glb ?? stage.glb, sample: stage.sample, views, files: stage.files,
    delivery: stage.phase === "final" && stage.purpose === "delivery" && stage.glb ?
      { iteration: stage.iteration, assets: stage.previewAssets } : undefined };
}

function stageViewer(stage, lane) {
  if (!state?.sceneId || !stage?.glb || !["geometry", "composition", "final"].includes(stage.phase) ||
      !Number.isSafeInteger(stage.iteration)) return;
  return `/api/runs/${state.id}/viewer/${lane}/${stage.phase}/${stage.iteration}`;
}

function stageRow(stage, activity, open, key, lane) {
  const { phase } = stage;
  const group = node("section", "row");
  const card = node("article", `node phase${activity ? " current" : ""}`);
  const evidence = stageEvidence(stage);
  const image = evidence.image || stage.views?.find(view => view.name === "review-main.png")?.url;
  const previewLabel = evidence.primaryLabel ?? (isMaterialStage(phase) && image ? "场景渲染图" : sampleLabel[phase]);
  const hasPreview = image || stage.glb || stage.sample;
  const subtitle = hasPreview ? `${previewLabel} · 第 ${stage.iteration} 版` :
    phase === "planning_patch" ? "审阅规划补丁" : "预览生成后将在这里显示";
  stageHeading(card, phase === "composition" ? "model" : "photo", stages[phase], subtitle,
    activity ?? { kind: "done", text: "已完成" }, open, key);
  markForming(card, activity);
  if (phase !== "geometry") {
    const budget = budgetDisplay(stage);
    if (budget) card.append(budget);
  }
  if (hasPreview) {
    const mediaFrame = node("div", "card-preview");
    const thumbnail = media({ url: image, sample: stage.sample, kind: "photo" }, previewLabel);
    const label = `查看${previewLabel}`;
    const preview = image || stage.sample
      ? imagePreviewButton({ title: evidence.primaryLabel ?? evidence.title, note: evidence.note, image, imageSample: stage.sample }, thumbnail, "media-button", label)
      : detailsTrigger(button("", open, "media-button"));
    if (!image && !stage.sample) {
      preview.setAttribute("aria-label", label);
      preview.append(thumbnail);
    }
    mediaFrame.append(preview);
    if (stage.glb || stage.sample) mediaFrame.append(previewBadge({ ...evidence, viewer: stageViewer(stage, lane) }));
    card.append(mediaFrame);
  }
  group.append(ports(card));
  return group;
}

function plainReviewRemark(evidence = "") {
  return agentText(evidence)
    .replace(/(?:\s*\(fix:[^)]*\))/gi, "")
    .replace(/(?:高机位|俯视)复核(.+?)的可见框，[^。！？]*?达到(?:辅助)?容差/g, "$1在这个角度的位置和大小已接近参考图")
    .replace(/(.*?)(?:的)?轮廓误差比第\s*(\d+)\s*轮增加/g, "$1的形状比第 $2 版更偏离参考图")
    .replace(/仍有已告知的轮廓差异/g, "的形状和参考图还有差别")
    .replace(/仍有既有差异/g, "和参考图仍有差别")
    .replace(/(?:达到(?:辅助)?容差|达标)/g, "已接近参考图")
    .replace(/仍超出容差/g, "和参考图还有差别")
    .replace(/边界更接近参考(?!图)/g, "露出的部分更接近参考图")
    .replace(/主参考(?!图)/g, "主参考图");
}

function reviewSummary(stage) {
  const { decision } = stage;
  const issues = decision.checkpointIssues?.length ? decision.checkpointIssues : decision.issues ?? [];
  if (!issues.length) return {};
  const summary = node("section", "review-summary");
  if (stage.iteration !== undefined && decision.reviewedIteration !== undefined && stage.iteration !== decision.reviewedIteration) {
    summary.append(node("p", "review-version", `当前显示第 ${stage.iteration} 版。最近一次审阅的是第 ${decision.reviewedIteration} 版。`));
  }
  const readable = ({ evidence, id }) => evidence && !/\b(?:Measured error|Visual score|failed)\b|\b[\w-]+-mask\b|(?:^|[^\w])\.\d+\s*→|\/(?:Users|home)\//i.test(evidence) &&
    !id.startsWith("reference_check:");
  const views = issues.filter(issue => issue.id.startsWith("reference_view:") && readable(issue));
  if (views.length) {
    const list = node("dl", "review-views");
    for (const issue of views) {
      list.append(node("dt", "", referenceLabel(issue.id.split(":")[1])), node("dd", "", plainReviewRemark(issue.evidence)));
    }
    summary.append(list);
  } else {
    const findings = [...new Set(issues.filter(issue => !issue.id.startsWith("regression:") && readable(issue))
      .map(issue => plainReviewRemark(issue.evidence)))].filter(Boolean).slice(0, 3);
    if (findings.length) {
      const list = node("ul", "review-findings");
      findings.forEach(finding => list.append(node("li", "", finding)));
      summary.append(list);
    } else summary.append(node("p", "", "这一版和参考图还有差别。请查看预览，确认是否需要再调整。"));
  }
  const setback = issues.find(issue => issue.id.startsWith("regression:") && readable(issue) && /轮廓误差比第\s*\d+\s*轮增加/.test(issue.evidence));
  if (setback) summary.append(node("p", "review-note", plainReviewRemark(setback.evidence)));
  const records = node("details", "review-records");
  records.dataset.review = decision.reviewId ?? String(decision.reviewedIteration);
  records.append(node("summary", "", "查看技术检查记录"));
  const list = node("ul");
  for (const issue of issues) list.append(node("li", "", issue.evidence || issue.id));
  records.append(list);
  return { summary, records };
}

function appendStageActions(card, stage, activity) {
  if (activity && stage.purpose === "delivery" && !hasGlb(stage) && !exporting(stage)) {
    const issue = exportMessage || (stage.exportIssue === "disk_full" ? "上次导出时磁盘空间不足。释放空间后可继续导出。" :
      stage.exportIssue === "failed" ? "上次导出未完成，可以从已审阅的版本继续。" : "");
    if (issue) card.append(node("p", "inline-message", issue));
  } else if (stage.error && stage.purpose !== "delivery") {
    card.append(node("p", "inline-message", "场景操作失败，等待 Agent 检查。"));
  }
  const actions = node("div", "action-line");
  let records;
  if (activity?.reply) appendAgentReply(actions);
  if (activity?.resumeRevision) {
    card.append(node("p", "difference-meta", "Agent 会在已授权的范围和剩余轮数内继续，完成后提交检查结果。"));
    const resume = button("继续本次修订", () => {
      if (resume.disabled || state.busy) return;
      resume.disabled = true;
      const text = [
        `继续已授权的${stages[stage.phase]}修订并完成复核。先用 scene_get 核对当前阶段和第 ${stage.iteration} 版是否仍对应此修订，再按现有授权范围和剩余轮数执行。`,
        "先检查现有结果，只修正仍有差异的项目，按工作流提交复核证据。",
        "需要新的授权或必须由用户决定时，明确说明要用户确认什么，并在回复最后提出问题。",
      ].join("\n");
      void act({ action: "message", text }).finally(() => { resume.disabled = false; });
    }, "primary");
    actions.append(resume);
  }
  if (stage.ready && activity) {
    if (stage.decision) {
      const explanation = reviewSummary(stage);
      if (explanation.summary) card.append(explanation.summary);
      records = explanation.records;
    }
    const confirm = button(stage.decision ? "保留这版并继续" : "确认构图", () => void review(stage, true), "primary");
    const reviewLocked = state.status === "recovered" && !state.connected;
    confirm.disabled = state.busy || reviewLocked;
    const modify = button("要求修改", () => showFeedback(actions, stage));
    modify.disabled = confirm.disabled;
    if (reviewLocked) card.append(node("p", "inline-message", "审阅需要连接 Agent"));
    if (example && stage.proposedRevision) {
      const { budget } = stage.proposedRevision;
      card.append(node("p", "inline-message", `示例修订范围为木屋主体，共 ${budget} 轮。`));
      actions.append(button("取消修订", () => {
        delete stage.proposedRevision;
        render();
      }), button(`授权 ${budget} 轮修订`, () => {
        stage.revision = { budget, spent: 1, active: false };
        state.stageBudgets.find(item => item.phase === stage.phase).revision = stage.revision;
        stage.iteration++;
        delete stage.proposedRevision;
        state.text = "已完成 1 轮示例修订，可以审阅白模。";
        render();
      }, "primary"));
    } else {
      const assessment = reviewAssessment(stage);
      if (assessment && state.connected) {
        const iterate = button("按评估反馈修改", () => showFeedback(actions, stage, assessment));
        iterate.disabled = confirm.disabled;
        actions.append(iterate);
      }
      actions.append(modify, confirm);
    }
  }
  if (!example && stage.purpose === "delivery" && activity && !hasGlb(stage)) {
    const resume = button(exporting(stage) ? "正在导出" : "继续导出", () => void retryExport(stage), "primary");
    resume.disabled = Boolean(state.busy || startingExport || exporting(stage) || ["queued", "running"].includes(stage.job));
    actions.append(resume);
  }
  if (actions.childElementCount) card.append(actions);
  if (records) card.append(records);
}

function showFeedback(actions, stage, assessment) {
  const previous = [...actions.childNodes];
  const form = node("form", "feedback-form");
  let field;
  if (assessment) {
    const source = `Agent 会按第 ${assessment.iteration} 版的评估反馈继续迭代，完成后停下来等你审阅。`;
    form.append(node("p", "", source));
  } else {
    field = node("input");
    field.required = true;
    field.maxLength = 4000;
    field.placeholder = "例如，从主参考图看，把右侧的物体往左移一点";
    const fieldLabel = node("label", "", "修改要求");
    fieldLabel.append(field);
    form.append(fieldLabel);
  }

  const needsBudget = stage.modification === "scoped" || stage.modification === "grant";
  let round;
  if (needsBudget) {
    const roundLabel = node("label", "round-input", stage.modification === "scoped" ? "本次修订轮数" : "追加轮数");
    round = node("input");
    round.type = "number";
    round.min = 1;
    round.max = 8;
    round.required = true;
    if (assessment) round.value = "1";
    roundLabel.append(round);
    form.append(roundLabel, node("p", "", stage.modification === "scoped"
      ? "填写 1–8 轮。Agent 会列出受影响的对象，确认范围和轮数后开始修订。"
      : "本阶段的轮数已用完，可明确追加 1–8 轮。"));
  } else if (stage.decision?.remainingRounds > 0) {
    form.append(node("p", "", `本阶段还可修改 ${stage.decision.remainingRounds} 轮。`));
  }
  const controls = node("div", "feedback-controls");
  const submit = node("button", "primary", stage.modification === "scoped" ? "提交修订提议" :
    assessment ? "开始迭代" : "提交修改");
  submit.type = "submit";
  controls.append(button("取消", () => actions.replaceChildren(...previous)), submit);
  form.append(controls);
  form.onsubmit = event => {
    event.preventDefault();
    if (submit.disabled || state.busy) return;
    if (field && !field.value.trim()) { field.focus(); return; }
    const feedback = assessment ? assessmentFeedback(stage, assessment) : field.value;
    field?.blur();
    round?.blur();
    submit.disabled = true;
    void review(stage, false, feedback, round?.valueAsNumber).finally(() => { submit.disabled = false; });
  };
  actions.replaceChildren(form);
  if (assessment && !needsBudget) form.requestSubmit();
  else (field ?? round).focus();
}

function syncRow(key, data, create) {
  const signature = JSON.stringify(data);
  const entry = savedRows.get(key);
  if (entry?.signature === signature) return entry.element;
  if (entry?.element.contains(document.activeElement) && document.activeElement.matches("input, textarea")) return entry.element;
  const element = create(entry?.element);
  for (const disclosure of element.querySelectorAll(".agent-details, .agent-budgets, .scene-annotations")) {
    const previous = entry?.element.querySelector(`.${disclosure.className}`);
    disclosure.open = Boolean(previous?.open);
    const scrollTop = previous?.lastElementChild.scrollTop;
    if (scrollTop) requestAnimationFrame(() => { disclosure.lastElementChild.scrollTop = scrollTop; });
    if (previous?.firstElementChild === document.activeElement) {
      requestAnimationFrame(() => { if (document.activeElement === document.body) disclosure.firstElementChild.focus({ preventScroll: true }); });
    }
  }
  element.dataset.row = key;
  if (!entry) element.classList.add("new-node");
  savedRows.set(key, { signature, element });
  return element;
}

const assessmentTitle = "阶段评估";
const heatmapTitle = "热力图差异对比";
const heatmapDescription = "从左到右依次是参考图、场景渲染和差异热力图。红色表示亮度或高光差异，绿色表示细节缺失，蓝色表示暗部或饱和度差异。";
const gapLayers = { plan_asset: "资产规划", macro_geometry: "几何", macro_composition: "构图", macro_structure: "场景结构",
  elastic_detail_medium: "局部细节", surface_material: "材质", lighting_tone: "灯光与色调" };
const hotspotReasons = { missing_highlight: "高光不足", excess_highlight: "高光过强", low_contrast: "对比度偏低",
  washed_dark_floor: "暗部泛灰", crushed_shadows: "暗部压黑", low_detail: "细节不足",
  color_drift: "颜色偏差", structure_drift: "图像结构差异", tone_drift: "色调差异" };
const referenceLabel = key => key === "reference" ? "主参考图" : `参考图 ${key.split("-").at(-1)}`;
function heatmapRefs(stage) {
  return Object.entries(stage.comparison?.views ?? {}).sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }));
}

function hasAssessmentFindings(differences) {
  return Boolean(differences?.gaps?.length || differences?.measurements?.length);
}

function reviewAssessment(stage) {
  if (!stage.decision) return;
  const iteration = stage.decision.reviewedIteration ?? stage.iteration;
  const differences = stage.differences?.iteration === iteration ? stage.differences : undefined;
  const references = stage.comparison?.iteration === iteration ? heatmapRefs(stage) : [];
  if (references.length || hasAssessmentFindings(differences)) return { iteration, differences, references };
}

function assessmentFeedback(stage, assessment) {
  const prefix = `/api/runs/${state.id}/previews/`;
  const references = assessment.references.map(([reference, url]) => {
    const file = typeof url === "string" && url.startsWith(prefix) ? url.slice(prefix.length) : "";
    return /^[a-f0-9]{64}\.png$/.test(file) ? `${reference}（工作区归档 ./${file}）` : reference;
  });
  const observations = (assessment.differences?.gaps ?? []).map(gap =>
    [gap.reference && referenceLabel(gap.reference), agentText(gap.observation), gap.correction && `建议：${agentText(gap.correction)}`]
      .filter(Boolean).join(" · "));
  const measurements = (assessment.differences?.measurements ?? []).map(check =>
    [check.reference && referenceLabel(check.reference), agentText(check.label), "投影检查未通过"].filter(Boolean).join(" · "));
  return [
    `请按第 ${assessment.iteration} 版阶段评估反馈继续迭代${stages[stage.phase]}。`,
    assessment.iteration !== stage.iteration &&
      `Studio 当前展示第 ${stage.iteration} 版检查点。第 ${assessment.iteration} 版是最近一次评估的对象，核对最新场景状态和实际编辑基线后再修改。`,
    references.length > 0 && `评估视角：${references.join("、")}。先查看对应的评估归档，再用 scene_get 的 images=global_diff 和对应 referenceName 检查场景的参考图、配对渲染和差异。`,
    "只修正当前阶段能处理的差异，保留已通过的对象、构图和其他视角。需要回溯其他阶段或扩大授权时，先提出建议并等待确认。",
    "在已授权轮数内修改并重新渲染，使用同一组视角复查。按阶段规则提交审阅，说明改善和剩余差异，然后等待用户决定。",
    ...observations, ...measurements,
  ].filter(Boolean).join("\n").slice(0, 4000);
}

function comparisonEvidence(stage, branch) {
  if (!branch) return stage;
  const evidence = branch.evidence;
  const sameVersion = stage.comparison?.iteration === branch.sourceIteration ? stage.comparison : undefined;
  const history = evidence?.comparison;
  return {
    comparison: sameVersion || history ? { iteration: branch.sourceIteration,
      views: { ...sameVersion?.views, ...history?.views }, hotspots: { ...sameVersion?.hotspots, ...history?.hotspots } } : undefined,
    differences: evidence?.differences ?? (stage.differences?.iteration === branch.sourceIteration ? stage.differences : undefined),
  };
}

function appendDifferences(panel, stage, recommendation) {
  const differences = stage.differences;
  const gaps = differences?.gaps ?? [];
  const measurements = differences?.measurements ?? [];
  if (gaps.length || measurements.length) {
    const findings = node("section", "difference-details");
    findings.append(node("h3", "", stage.comparison && stage.comparison.iteration !== differences.iteration ?
      `第 ${differences.iteration} 版的审阅发现` : "审阅发现"));
    if (gaps.length) {
      const list = node("ul", "difference-findings");
      for (const gap of [...gaps.filter(item => item.selected), ...gaps.filter(item => !item.selected)]) {
        const item = node("li", gap.selected ? "in-scope" : "");
        const meta = [gap.reference && referenceLabel(gap.reference), gapLayers[gap.layer],
          { blocker: "阻断", major: "主要差异", minor: "轻微差异" }[gap.severity],
          gap.selected ? "本轮涉及" : recommendation?.gapIds?.includes(gap.id) && "建议修正"].filter(Boolean);
        item.append(node("span", "difference-meta", meta.join(" · ")), node("p", "", agentText(gap.observation)));
        if (gap.scope?.length) item.append(node("p", "difference-meta", gap.scope.join("、")));
        if (gap.correction) item.append(node("p", "difference-meta", `建议修正：${agentText(gap.correction)}`));
        list.append(item);
      }
      findings.append(list);
    }
    if (measurements.length) {
      const checks = node("details", "difference-checks");
      checks.open = true;
      checks.append(node("summary", "", `授权范围内的投影检查（${measurements.length} 项未通过）`));
      const list = node("ul");
      for (const check of measurements) {
        const kind = { silhouette: "可见轮廓偏差", box: "画面位置或范围偏差" }[check.kind] ?? "投影偏差";
        const context = Number.isFinite(check.iou) ? `，与参考轮廓重合 ${(check.iou * 100).toFixed(1)}%` :
          Number.isFinite(check.maxError) && Number.isFinite(check.tolerance) ?
            `，最大边界偏移 ${(check.maxError * 100).toFixed(1)}%（容差 ${(check.tolerance * 100).toFixed(1)}%）` : "";
        list.append(node("li", "", `${check.reference ? referenceLabel(check.reference) + " · " : ""}${check.label}${kind}${context}`));
      }
      checks.append(list);
      findings.append(checks);
    }
    panel.append(findings);
  }
  const hotspots = { ...(stage.comparison?.iteration === differences?.iteration ? differences?.hotspots : undefined), ...stage.comparison?.hotspots };
  const views = heatmapRefs(stage).filter(([reference]) => hotspots[reference]?.length);
  if (!views.length) return;
  const section = node("details", "difference-hotspots");
  section.open = true;
  section.append(node("summary", "", "热力图热点"));
  const groups = node("div", "hotspot-views");
  for (const [reference] of views) {
    const group = node("section");
    const list = node("ul");
    group.append(node("h4", "", referenceLabel(reference)), list);
    for (const [index, spot] of hotspots[reference].entries()) {
      const label = node("li", "", hotspotReasons[spot.reason] ?? "局部图像差异");
      label.dataset.hotspot = String(index);
      list.append(label);
    }
    groups.append(group);
  }
  section.append(groups);
  panel.append(section);
}

function geometryPreview(stage, composition, current) {
  if (stage.glb) return stage;
  if (!current && composition?.glb && composition.iteration >= stage.iteration && composition.revisionId === stage.revisionId) return composition;
}

function detailTriggers(card) {
  return [...card.querySelectorAll(".card-toggle")].filter(control => control.closest("[data-detail-key]") === card);
}

function openCardDetails(descriptor, toggle = false) {
  if (toggle && expandedCard?.key === descriptor.key) {
    expandedCard = undefined;
    syncCardDetails();
    return;
  }
  expandedCard = descriptor;
  syncCardDetails();
  requestAnimationFrame(() => {
    if (expandedCard !== descriptor || detailPanel.hidden) return;
    const viewport = canvas.getBoundingClientRect();
    const card = detailPanel.parentElement;
    if (view.scale < .72) {
      const top = card.getBoundingClientRect();
      zoom(.8, top.left + top.width / 2 - viewport.left, top.top - viewport.top);
    }
    const geometry = card.closest(".geometry-cards");
    if (geometry) {
      const box = detailPanel.getBoundingClientRect();
      const bounds = geometry.getBoundingClientRect();
      geometry.scrollTop += Math.max(0, box.top + Math.min(box.height, bounds.height - 45) - bounds.bottom + 6) / view.scale;
    }
    if (!toggle) locate(card);
    const box = detailPanel.getBoundingClientRect();
    const right = Math.min(box.right, box.left + (viewport.width - 32));
    view.x += box.left < viewport.left + 16 ? viewport.left + 16 - box.left :
      Math.min(0, viewport.right - 16 - right);
    view.y += Math.min(0, viewport.bottom - 73 - box.top - Math.min(box.height, viewport.height - 120));
    updateView();
    wire();
  });
}

function syncCardDetails() {
  const former = detailPanel.parentElement;
  const card = expandedCard && rows.querySelector(`[data-detail-key="${CSS.escape(expandedCard.key)}"]`);
  const lane = card?.closest("[data-row]").style.gridRowStart;
  const laneRows = lane ? [...(lane === "1" ? [composer] : []), ...[...rows.children].filter(row => row.style.gridRowStart === lane)] : [];
  const realign = former !== card || !detailPanel.contains(document.activeElement) &&
    (alignedRows.length !== laneRows.length || alignedRows.some((row, index) => row !== laneRows[index]));
  const scrollTop = realign && former === card ? detailPanel.scrollTop : 0;
  if (realign) {
    for (const row of alignedRows) {
      row.classList.remove("align-expanded-lane");
      row.style.removeProperty("--lane-offset");
    }
    alignedRows = [];
    detailPanel.hidden = true;
  }
  if (former !== card && former?.matches("[data-detail-key]")) {
    former.classList.remove("details-open");
    former.style.removeProperty("--port-top");
    detailTriggers(former).forEach(control => control.setAttribute("aria-expanded", "false"));
  }
  if (!card) {
    expandedCard = undefined;
    detailPanel.hidden = true;
    detailPanel.replaceChildren();
    if (former !== document.body) document.body.append(detailPanel);
    return;
  }
  if (realign) {
    alignedRows = laneRows;
    const laneHeight = Math.max(...alignedRows.map(row => row.offsetHeight));
    for (const row of alignedRows) {
      row.style.setProperty("--lane-offset", `${(laneHeight - row.offsetHeight) / 2}px`);
      row.classList.add("align-expanded-lane");
    }
  }
  if (former !== card) {
    card.append(detailPanel);
    card.classList.add("details-open");
    detailTriggers(card).forEach(control => control.setAttribute("aria-expanded", "true"));
  }
  detailPanel.hidden = false;
  if (realign) detailPanel.scrollTop = scrollTop;
  if (expandedCard.phase) syncWorkflowDetails();
  else if (expandedCard.tile !== card.previewEvidence) {
    expandedCard.tile = card.previewEvidence;
    detailPanel.replaceChildren();
    const evidence = card.previewEvidence;
    if (evidence.note) detailPanel.append(node("p", "", evidence.note));
    appendInlineEvidence(detailPanel, evidence, true);
  }
  card.style.setProperty("--port-top", `${(detailPanel.offsetTop - 10) / 2}px`);
}

function appendInlineEvidence(panel, evidence, showImage) {
  const selected = expandedCard.image;
  const primary = evidence.image || evidence.views?.find(view => view.name === "review-main.png")?.url;
  const label = evidence.primaryLabel ?? (evidence.delivery ? "Blender 渲染图" : "查看渲染图");
  const choices = [...(primary ? [{ url: primary, name: label }] : []),
    ...(evidence.views ?? []).filter(view => view.name !== "review-main.png")];
  const labels = { "review-front.png": "正视图", "review-side.png": "侧视图",
    "review-top.png": "俯视图", "review-perspective.png": "透视图" };
  const current = choices.find(choice => choice.name === selected) ?? (showImage ? choices[0] : undefined);
  if (current) {
    const image = node("img", "inline-evidence-image");
    image.src = current.url;
    image.alt = current === choices[0] ? evidence.title : labels[current.name] ?? current.name;
    panel.append(imagePreviewButton({ title: image.alt, note: evidence.note, image: current.url }, image));
  } else if (evidence.unavailable && !evidence.model && !evidence.sample) {
    panel.append(node("p", "difference-meta", evidence.unavailable));
  }
  const actions = node("div", "inline-evidence-actions");
  if (choices.length > 1 || choices.length && !showImage) {
    for (const choice of choices) {
      const toggle = button(labels[choice.name] ?? choice.name, () => {
        expandedCard.image = choice.name;
        expandedCard.detailKey = undefined;
        syncCardDetails();
        detailPanel.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
      });
      toggle.setAttribute("aria-pressed", String(choice === current));
      actions.append(toggle);
    }
  }
  for (const file of evidence.files ?? []) {
    const link = node("a", "quiet", `下载 ${file.name.split(".").at(-1).toUpperCase()}`);
    link.href = file.url;
    link.download = file.name;
    actions.append(link);
  }
  if (actions.childElementCount) panel.append(actions);
}

function openWorkflowDetails({ lane, phase, description, comparison, evidenceId, key }, toggle = false) {
  if (lane !== activeLane() && !expandedHistory.has(lane)) {
    expandedHistory.add(lane);
    render();
  }
  const source = evidenceId && [...rows.children].find(row => row.dataset.evidenceId === evidenceId)?.dataset.row;
  openCardDetails({ lane, phase, description, comparison, evidenceId,
    key: key ?? source ?? rowKey(lane, comparison ? `${phase}-comparison` : phase) }, toggle);
}

function syncWorkflowDetails() {
  if (!state) return;
  const panel = detailPanel;
  if (panel.contains(document.activeElement) && document.activeElement.matches("input, textarea")) return;
  const { lane, phase, description, comparison, evidenceId } = expandedCard;
  const evidenceBranch = state.branches?.find(branch => branch.id === evidenceId);
  const revision = state.branches?.find(branch => branch.id === lane && branch.targetPhase === phase && branch.sourcePhase !== phase);
  const items = laneStages(lane);
  const stage = items?.[phase] ?? { phase };
  const active = rowKey(lane, phase) === activeRowKey();
  const activity = active ? workflowActivity(stage) : undefined;
  let evidence;
  const review = comparison && comparisonEvidence(stage, evidenceBranch);
  if (comparison) {
    const [[, image] = [], ...auxiliary] = heatmapRefs(review);
    const iteration = evidenceBranch?.sourceIteration ?? review.comparison?.iteration ?? review.differences?.iteration;
    evidence = { title: evidenceBranch && !image ? "回溯依据" : heatmapTitle,
      note: iteration === undefined ? undefined : `${stages[phase]}第 ${iteration} 版`, image, primaryLabel: "主参考图",
      unavailable: !image && !hasAssessmentFindings(review.differences) ? (evidenceBranch?.evidence ? "此版本未保存热力图" :
        evidenceBranch ? "热力图暂未加载" : "等待热力图生成") : undefined,
      views: auxiliary.map(([reference, url]) => ({ name: referenceLabel(reference), url })) };
  } else {
    const structure = phase === "geometry" ? geometryPreview(stage, items?.composition, active) : undefined;
    evidence = stageEvidence(stage, structure);
  }
  const answer = active ? agentText(state.text) : "";
  const permission = active ? state.permissions?.[0] : undefined;
  const prior = previousStage(lane, phase);
  const detailKey = JSON.stringify({ stage, activity, answer, permission, prior, evidenceBranch, revision: revision?.id,
    busy: active && state.busy, connected: state.connected, exportMessage });
  if (expandedCard.detailKey === detailKey) return;
  expandedCard.detailKey = detailKey;
  const previousRecords = panel.querySelector(".review-records[open][data-review]");
  panel.replaceChildren();
  const head = node("div", "workflow-detail-head");
  head.append(node("h3", "", comparison ? "评估详情" : "阶段详情"));
  if (activity && comparison && !evidenceBranch) head.append(activityBadge(activity));
  panel.append(head);
  if (evidence.note && (comparison || phase === "geometry")) panel.append(node("p", "difference-meta", evidence.note));
  if (comparison && evidence.image) {
    panel.append(node("h3", "", "热力图差异对比说明"), node("p", "difference-meta", heatmapDescription));
  }
  appendInlineEvidence(panel, evidence, comparison || Boolean(evidence.primaryLabel));
  if (evidenceBranch) {
    const authorization = node("section", "revision-evidence");
    authorization.append(node("h3", "", `本轮回溯到${stages[evidenceBranch.targetPhase]}`));
    if (evidenceBranch.reason) authorization.append(node("p", "", agentText(evidenceBranch.reason)));
    if (evidenceBranch.evidence?.scope?.length) authorization.append(node("p", "difference-meta", `授权范围：${evidenceBranch.evidence.scope.join("、")}`));
    if (evidenceBranch.evidence?.allowCameraEdit) authorization.append(node("p", "difference-meta", "包含相机调整"));
    panel.append(authorization);
  }
  if (comparison) appendDifferences(panel, review, evidenceBranch ? undefined : stage.recommendation);
  else panel.append(node("p", "", phaseDescription[phase]));
  if (description) for (const line of description) panel.append(node("p", "", line));
  if (revision) panel.append(button("查看回溯依据", () =>
    openWorkflowDetails({ lane: revision.sourceBranchId ?? "main", phase: revision.sourcePhase, comparison: true, evidenceId: revision.id })));
  if (prior) {
    const baseline = node("div", "workflow-baseline");
    baseline.append(button(`查看修正前第 ${prior.stage.iteration} 版`, () => openWorkflowDetails({ lane: prior.lane, phase })));
    panel.append(baseline);
  }
  let messageBody;
  if (answer && !evidenceBranch) {
    const message = node("section", "workflow-message");
    messageBody = node("div", "workflow-message-body");
    appendAgentText(messageBody, answer);
    message.append(node("h3", "", activity?.asksUser ? "Agent 的问题" : "Agent 消息"), messageBody);
    if (stage.ready && stage.decision && !comparison && !activity?.reply) {
      const more = node("details", "review-records");
      more.append(node("summary", "", "查看 Agent 原文"), messageBody);
      messageBody = undefined;
      panel.append(more);
    } else panel.append(message);
  }
  const controls = node("section", "workflow-controls");
  if (evidenceBranch) return;
  if (permission) {
    const actions = node("div", "action-line");
    appendPermission(controls, actions, permission);
    controls.append(actions);
  } else if (comparison) appendBackpropDetails(controls, stage, active);
  else appendStageActions(controls, stage, activity);
  if (controls.childElementCount) {
    const awaitingReview = !comparison && active && stage.ready && stage.decision && !permission;
    controls.prepend(node("h3", "", comparison ? "回溯建议" : awaitingReview ? "确认这一版" : activity?.asksUser ? "回复 Agent" :
      activity?.reply ? "给 Agent 发消息" : activity?.resumeRevision ? "下一步" : "人工操作"));
    if (awaitingReview) {
      const records = controls.querySelector(".review-records");
      if (records && previousRecords?.dataset.review === records.dataset.review) records.open = true;
      panel.insertBefore(controls, panel.querySelector(".review-records"));
    } else panel.append(controls);
  }
  if (messageBody && activity?.reply) messageBody.scrollTop = messageBody.scrollHeight;
}

function assessmentRow(stage, open, branch, key) {
  const group = node("section", "row");
  const card = node("article", "node phase comparison");
  const review = comparisonEvidence(stage, branch);
  const [[, image] = []] = heatmapRefs(review);
  const title = branch && !image ? "回溯依据" : assessmentTitle;
  const iteration = branch?.sourceIteration ?? review.comparison?.iteration ?? review.differences?.iteration;
  const subtitle = iteration === undefined ? "等待评估" : `第 ${iteration} 版评估`;
  stageHeading(card, "photo", title, subtitle, undefined, open, key);
  if (image) {
    const thumbnail = media({ url: image, kind: "photo" }, "三栏对比：参考图、场景渲染和差异热力图");
    card.append(node("p", "assessment-heatmap-label", heatmapTitle),
      imagePreviewButton({ title: heatmapTitle, note: subtitle, image }, thumbnail, "media-button", `查看${heatmapTitle}`));
  }
  if (branch) card.append(node("p", "backprop-target", `已回溯到${stages[branch.targetPhase]}`));
  else if (stage.recommendation) card.append(node("p", "backprop-target", `建议回溯到${stages[stage.recommendation.targetPhase]}`));
  group.append(ports(card));
  return group;
}

function appendBackpropDetails(card, stage, active) {
  const { comparison, recommendation } = stage;
  if (recommendation) {
    const target = stages[recommendation.targetPhase];
    card.append(node("p", "backprop-target", `建议回溯到${target}`));
    if (comparison && recommendation.reviewedIteration !== undefined && recommendation.reviewedIteration !== comparison.iteration) {
      card.append(node("p", "backprop-reason", `回溯建议来自第 ${recommendation.reviewedIteration} 版审阅`));
    }
    card.append(node("p", "backprop-reason", recommendation.reason));
    if (recommendation.scope?.length) card.append(node("p", "backprop-reason", `涉及 ${recommendation.scope.join("、")}`));
    if (recommendation.allowCameraEdit) card.append(node("p", "backprop-reason", "包含相机调整"));
    if (!recommendation.remainingHops) card.append(node("p", "backprop-reason", "回溯次数已用完"));
    if (active && recommendation.actionable && state.connected) {
      const form = node("form", "backprop-form");
      const rounds = node("input");
      Object.assign(rounds, { type: "number", min: 1, max: 8, required: true, value: 1 });
      const label = node("label", "round-input", "修订轮数");
      label.append(rounds);
      const submit = node("button", "primary", `授权回溯到${target}`);
      submit.disabled = state.busy;
      form.append(label, submit);
      form.onsubmit = event => {
        event.preventDefault();
        if (submit.disabled) return;
        submit.disabled = true;
        rounds.blur();
        void act({ action: "backprop", key: recommendation.key, additionalBudget: rounds.valueAsNumber })
          .finally(() => { submit.disabled = Boolean(state?.busy); });
      };
      card.append(form);
    }
  }
}

function toggleHistory(lane, open) {
  if (open) expandedHistory.add(lane);
  else expandedHistory.delete(lane);
  render();
  requestAnimationFrame(() => {
    const row = [...rows.children].find(item => item.dataset.round === lane);
    if (!row) return;
    locate(row);
    const control = open ? roundFrames.get(lane)?.title : row.querySelector(".round-summary");
    control?.focus({ preventScroll: true });
  });
}

function syncRoundFrames(rounds) {
  for (const [lane, frame] of roundFrames) {
    if (rounds.has(lane)) continue;
    frame.box.remove();
    roundFrames.delete(lane);
  }
  for (const [lane, { number, members }] of rounds) {
    let frame = roundFrames.get(lane);
    if (!frame) {
      const box = node("div", "round-frame");
      box.dataset.roundFrame = lane;
      const title = button("", () => toggleHistory(lane, false), "round-frame-title");
      title.setAttribute("aria-expanded", "true");
      box.append(title);
      $("round-frames").append(box);
      frame = { box, title };
      roundFrames.set(lane, frame);
    }
    frame.members = members;
    const label = `第 ${number} 轮`;
    if (frame.title.textContent !== label) {
      frame.title.textContent = label;
      frame.title.setAttribute("aria-label", `收起${label}`);
    }
  }
}

function measureRoundFrames(origin) {
  for (const frame of roundFrames.values()) {
    const bounds = frame.members.map(row => row.getBoundingClientRect());
    const left = (Math.min(...bounds.map(box => box.left)) - origin.left) / view.scale - 14;
    const top = (Math.min(...bounds.map(box => box.top)) - origin.top) / view.scale - 32;
    const width = (Math.max(...bounds.map(box => box.right)) - origin.left) / view.scale + 14 - left;
    const height = (Math.max(...bounds.map(box => box.bottom)) - origin.top) / view.scale + 14 - top;
    frame.bounds = { left, top, width, height, titleWidth: frame.title.offsetWidth, titleHeight: frame.title.offsetHeight };
    Object.assign(frame.box.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` });
  }
  positionRoundTitles();
}

function positionRoundTitles() {
  const labelScale = Math.max(1, .82 / view.scale);
  for (const frame of roundFrames.values()) {
    if (!frame.bounds) continue;
    const { left, top, width, height, titleWidth, titleHeight } = frame.bounds;
    const x = Math.max(8, Math.min(width - titleWidth * labelScale - 8, (14 - view.x) / view.scale - left));
    const halfLabel = titleHeight * labelScale / 2;
    const y = Math.max(-halfLabel, Math.min(height - halfLabel * 2 - 4, (44 - view.y) / view.scale - top));
    frame.title.style.translate = `${x}px ${y}px`;
    frame.title.style.scale = labelScale;
  }
}

function roundSummary(lane, number, { description, image, outcome }) {
  const group = node("section", "row");
  const title = `第 ${number} 轮`;
  const card = button("", () => toggleHistory(lane, true), "node round-summary");
  card.setAttribute("aria-label", `展开${title}`);
  card.setAttribute("aria-expanded", "false");
  const head = node("div", "round-summary-head");
  const text = node("div");
  text.append(node("strong", "", title));
  if (description) text.append(node("span", "", description));
  head.append(image ? media({ url: image }, "") : icon("model", "stamp"), text);
  const cue = node("span", "round-summary-cue", "展开流程");
  cue.setAttribute("aria-hidden", "true");
  card.append(head, cue);
  if (outcome) card.append(node("span", "round-outcome", outcome === "reverted" ? "已撤回" : "已恢复修正前版本"));
  group.append(ports(card));
  return group;
}

function render() {
  const layout = [];
  const rounds = new Map();
  const progress = workflowActivity();
  const announcement = state ? `${stages[state.phase] ?? "工作流"} · ${progress.text}` : "";
  const live = $("workflow-status");
  if (live.textContent !== announcement) live.textContent = announcement;
  let column = 2;
  function place(element, x, y, lane) {
    element.style.gridColumn = x;
    element.style.gridRow = y;
    element.dataset.lane = lane;
    layout.push(element);
  }
  if (assets.length) place(syncRow("assets", { assets, locked: Boolean(state) }, assetRow), column++, 1, "main");
  const videos = assets.filter(asset => videoAsset(asset) && (!state || asset.frames));
  if (videos.length) place(syncRow("video-references", { videos, videoReview: state?.videoReview ?? videoReview,
    locked: Boolean(state), images: imageCount(), submitting }, previous => videoReferenceRow(videos, previous)), column++, 1, "main");
  if (state) {
    const { phase, status, connected, busy, error, activity, text, permissions, stageBudgets, branches = [] } = state;
    const active = selectedStage();
    const preview = sceneUnderstandingImage();
    const agent = syncRow("agent", { phase, status, connected, busy, error, activity, text, permissions, active, stageBudgets, progress,
      understanding: state.understanding, geometry: state.stages.geometry?.objects, preview }, () => agentRow(preview));
    place(agent, column++, 1, "main");
    const main = { ...state.stages };
    for (const target of [...branches.map(branch => branch.targetPhase), active?.recommendation?.targetPhase]) {
      if (target && target !== "planning_patch") main[target] ??= { phase: target };
    }
    const mainStages = Object.keys(stages).flatMap(key => main[key] ? [main[key]] : []);
    const feedbackSources = new Map();
    const summaries = new Map();
    let pending;
    function visibleStage(lane, phase) {
      const row = summaries.get(lane) ?? savedRows.get(rowKey(lane, phase))?.element;
      return layout.includes(row) ? row : undefined;
    }
    function branchAnchor(branch) {
      const prior = previousStage(branch.id, branch.targetPhase);
      return visibleStage(prior?.lane ?? branch.sourceBranchId ?? "main", branch.targetPhase) ??
        visibleStage("main", branch.targetPhase) ?? agent;
    }
    function connectBranch(element, anchor, source) {
      if (!anchor) return;
      element.dataset.fork = anchor.dataset.row;
      if (source) element.dataset.feedback = source.dataset.row;
      else delete element.dataset.feedback;
    }
    function placeLane(items, lane, x, y, branch, anchor) {
      if (!items.length) return;
      const source = branch && (feedbackSources.get(branch.id) ?? visibleStage(branch.sourceBranchId ?? "main", branch.sourcePhase));
      const historical = lane !== activeLane();
      if (historical && !expandedHistory.has(lane)) {
        const next = branches.findLast(item => (item.sourceBranchId ?? "main") === lane);
        const last = next ? items.find(stage => stage.phase === next.sourcePhase) : items.at(-1);
        const phase = next?.sourcePhase ?? last?.phase;
        const iteration = next?.sourceIteration ?? last?.iteration;
        const details = {
          description: [stages[phase], iteration === undefined ? undefined : `第 ${iteration} 版`].filter(Boolean).join(" · "),
          image: (last?.iteration === iteration ? last?.render : undefined) ?? next?.evidence?.comparison?.views?.reference,
          outcome: branch?.outcome,
        };
        const summary = syncRow(rowKey(lane, "round-history"), { y, details }, () => roundSummary(lane, y, details));
        summaries.set(lane, summary);
        summary.dataset.round = lane;
        connectBranch(summary, anchor, source);
        place(summary, x, y, lane);
        return;
      }
      const first = layout.length;
      const composition = items.find(stage => stage.phase === "composition");
      for (const [index, stage] of items.entries()) {
        const key = rowKey(lane, stage.phase);
        const current = key === activeRowKey();
        const badge = current ? progress : undefined;
        const preview = stage.phase === "geometry" && geometryPreview(stage, composition, current);
        const original = stage.phase === "geometry" && previousStage(lane, stage.phase);
        const entry = index === 0 && branch;
        let description;
        if (entry) {
          const from = entry.sourceIteration === undefined ? stages[entry.sourcePhase] : `${stages[entry.sourcePhase]}第 ${entry.sourceIteration} 版`;
          description = [`第 ${y - 1} 次${entry.sourcePhase === entry.targetPhase ? "修订" : "回溯"}`, `反馈来自${from}`];
          if (entry.reason) description.push(entry.reason);
          if (entry.outcome) description.push(entry.outcome === "regressed" ? "差异扩大，已恢复修订前版本" : "规划补丁已撤回");
        }
        const open = () => openWorkflowDetails({ lane, phase: stage.phase, description, key }, true);
        const element = syncRow(key, { stage, previewUrl: preview?.glb, original, badge, busy: current && busy, connected,
          exportMessage: current && exportMessage, exporting: current && exporting(stage), description }, previous =>
          stage.phase === "geometry" ? geometryRow(stage, preview, badge, open, previous, original, key, lane) : stageRow(stage, badge, open, key, lane));
        if (entry) connectBranch(element, anchor, source);
        if (historical && index === 0) element.dataset.round = lane;
        else delete element.dataset.round;
        place(element, x++, y, lane);
        const diagnostic = materialDiagnostic(stage);
        const attachments = stage.attachments?.filter(asset => asset !== diagnostic);
        if (attachments?.length) place(syncRow(`${key}-assets`, attachments, () => {
          const group = node("section", "row group");
          const cards = node("div", "cards");
          for (const [index, asset] of attachments.entries()) cards.append(tile({
            name: asset.label, subtitle: "阶段预览", kind: "photo", url: asset.url, sample: asset.sample, key: `${key}:attachment:${index}`,
          }));
          group.append(cards);
          return group;
        }), x++, y, lane);
        const history = branches.filter(item => (item.sourceBranchId ?? "main") === lane && item.sourcePhase === stage.phase &&
          item.sourcePhase !== item.targetPhase);
        function placeComparison(suffix, revision) {
          const comparisonKey = `${key}-comparison${suffix}`;
          const descriptor = { lane, phase: stage.phase, comparison: true, evidenceId: revision?.id, key: comparisonKey };
          const heatmap = syncRow(comparisonKey, { comparison: stage.comparison, differences: stage.differences,
            recommendation: stage.recommendation, revisionId: revision?.id, evidence: revision?.evidence }, () =>
            assessmentRow(stage, () => openWorkflowDetails(descriptor, true), revision, comparisonKey));
          delete heatmap.dataset.feedbackTarget;
          if (revision) {
            heatmap.dataset.evidenceId = revision.id;
            feedbackSources.set(revision.id, heatmap);
          }
          else if (current && stage.recommendation) pending = heatmap;
          place(heatmap, x++, y, lane);
        }
        const liveComparison = current && (stage.recommendation || reviewAssessment(stage));
        const version = stage.comparison?.iteration ?? stage.recommendation?.reviewedIteration ?? stage.differences?.iteration ?? stage.iteration;
        const primary = !liveComparison && history.find(item => item.sourceIteration === version);
        if (stage.comparison || stage.recommendation || hasAssessmentFindings(stage.differences) || primary) placeComparison("", primary || undefined);
        for (const revision of history) if (revision !== primary) placeComparison(`-${revision.id}`, revision);
      }
      if (historical) rounds.set(lane, { number: y, members: layout.slice(first) });
    }
    placeLane(mainStages, "main", column, 1);
    branches.forEach((branch, index) => {
      const anchor = branchAnchor(branch);
      placeLane(Object.values(branch.stages), branch.id, Number(anchor.style.gridColumnStart), index + 2, branch, anchor);
    });
    if (pending) {
      const lane = state.branchId ?? "main";
      const target = active.recommendation.targetPhase;
      const prior = previousStage(lane, target);
      const node = visibleStage(lane, target) ?? visibleStage(prior?.lane ?? "main", target);
      pending.dataset.feedbackTarget = (node ?? agent).dataset.row;
    }
  }
  for (const [index, element] of layout.entries()) {
    if (rows.children[index] !== element) rows.insertBefore(element, rows.children[index] || null);
  }
  for (const child of [...rows.children]) if (!layout.includes(child)) child.remove();
  composer.classList.toggle("running", Boolean(state));
  prompt.readOnly = Boolean(state);
  $("start").disabled = submitting || (!state && videos.length > 0 && !videoReview.confirmed);
  $("review-video").hidden = Boolean(state) || !videos.length;
  $("file-count").textContent = assets.length ? `${assets.length}/4` : "";
  $("demo").hidden = Boolean(state);
  $("new").hidden = !state;
  $("follow").hidden = !state;
  $("project-name").textContent = example ? "高山木屋" : state ? state.prompt.trim().split("\n")[0] : "未命名场景";
  const connection = $("connection");
  connection.className = `connection${example ? " demo" : state?.status === "running" || state?.status === "idle" ? " live" : ""}`;
  connection.lastChild.textContent = example ? "示例模式" : connection.classList.contains("live") ? "Agent 已连接" : "本地工作区";
  syncCardDetails();
  syncRoundFrames(rounds);
  requestAnimationFrame(wire);
}

function problem(value) {
  $("problem").textContent = value || "";
  $("problem").hidden = !value;
}
function discardVideo(id) {
  if (id) void fetch(`/api/video-inputs/${id}`, { method: "DELETE" }).catch(() => {});
}

function showVideoReferences() {
  const group = savedRows.get("video-references")?.element;
  if (!group) return;
  if (canvas.clientWidth < 610) {
    view.scale = Math.min(view.scale, (canvas.clientWidth - 34) / group.offsetWidth);
    updateView();
  }
  locate(group);
}

async function sampleVideoAsset(asset, timestamps) {
  if (asset.sampling) return;
  asset.sampling = true;
  asset.sampleError = "";
  videoReview.confirmed = false;
  render();
  try {
    if (asset.videoId) {
      try {
        const result = await api(`/api/video-inputs/${asset.videoId}`, post({ timestamps }));
        asset.frames = result.frames;
      } catch (cause) {
        if (cause.status !== 404) throw cause;
        asset.videoId = undefined;
        asset.frames = undefined;
      }
    }
    if (!asset.videoId) {
      const { id, frames } = await api(`/api/video-inputs?name=${encodeURIComponent(asset.name)}`, { method: "POST", body: asset.file });
      asset.videoId = id;
      asset.frames = timestamps ? (await api(`/api/video-inputs/${id}`, post({ timestamps }))).frames : frames;
    }
    const remaining = videoFrameLimit() - selectedVideoFrames(assets.filter(item => item !== asset)).length;
    const count = Math.max(0, Math.min(timestamps?.length ?? 3, remaining, asset.frames.length));
    asset.selectedFrameIds = Array.from({ length: count }, (_, index) => asset.frames[Math.round(index *
      (asset.frames.length - 1) / Math.max(1, count - 1))].frameId);
  } catch (cause) {
    asset.sampleError = cause.message;
  } finally {
    asset.sampling = false;
    if (assets.includes(asset)) render();
    else discardVideo(asset.videoId);
  }
}

function addFiles(incoming) {
  if (state || submitting) return;
  let warning = "";
  const videos = [];
  for (const file of incoming) {
    const extension = file.name.match(/\.[^.]+$/)?.[0].toLowerCase();
    if (assets.length >= 4) { warning = "最多添加 4 个文件"; break; }
    if (!assetExtensions.has(extension) || !file.size || file.size > 32 * 1024 * 1024) {
      warning = "支持 PNG、JPG、WebP、GLB、MP4、MOV、WebM 和 MKV，每个文件最大 32 MB。";
      continue;
    }
    const asset = { name: file.name, size: file.size, extension, file, url: URL.createObjectURL(file) };
    assets.push(asset);
    videoReview.confirmed = false;
    if (videoAsset(asset)) videos.push(asset);
  }
  problem(warning);
  render();
  if (videos.length || initial && assets.length) requestAnimationFrame(() => {
    if (videos.length && canvas.clientWidth < 610) showVideoReferences();
    else frame(true);
    initial = false;
  });
  for (const video of videos) void sampleVideoAsset(video);
}
$("attach").onclick = () => $("files").click();
$("review-video").onclick = showVideoReferences;
$("files").onchange = event => { addFiles(event.target.files); event.target.value = ""; };
composer.addEventListener("dragover", event => {
  if (state || !event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  composer.classList.add("drag-target");
});
composer.addEventListener("dragleave", event => {
  if (!composer.contains(event.relatedTarget)) composer.classList.remove("drag-target");
});
composer.addEventListener("drop", event => {
  event.preventDefault();
  composer.classList.remove("drag-target");
  addFiles(event.dataTransfer.files);
});
prompt.addEventListener("keydown", event => {
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") composer.requestSubmit();
});

async function api(path, request) {
  const response = await fetch(path, request);
  const value = await response.json();
  if (!response.ok) throw Object.assign(new Error(value.error || "请求失败"), { status: response.status });
  return value;
}
function post(body) {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}
function restoreLiveEvidence(snapshot) {
  // The original Agent server remains open while it is running. Its snapshots may predate archive indexing.
  if (location.port !== "4370" || !snapshot.connected) return;
  for (const branch of snapshot.branches ?? []) {
    if (branch.evidence || branch.sourcePhase === branch.targetPhase) continue;
    const key = `${snapshot.id}/${branch.id}`;
    const cached = liveEvidence.get(key);
    if (cached?.evidence) {
      branch.evidence = cached.evidence;
      continue;
    }
    if (cached?.retryAfter > Date.now()) continue;
    const lookup = { retryAfter: Date.now() + 10_000 };
    liveEvidence.set(key, lookup);
    const url = new URL(`/api/runs/${snapshot.id}/evidence/${branch.id}`, location.origin);
    url.port = "4371";
    void api(url, { signal: AbortSignal.timeout(5000) }).then(evidence => {
      if (evidence.comparison?.iteration !== branch.sourceIteration) return;
      lookup.evidence = evidence;
      const visible = state?.id === snapshot.id && state.branches?.find(item => item.id === branch.id);
      if (visible && !visible.evidence) {
        visible.evidence = evidence;
        render();
      }
    }).catch(() => {});
  }
}
function accept(snapshot) {
  const newBranch = state?.id === snapshot.id && snapshot.branchId && snapshot.branchId !== state.branchId &&
    !state.branches?.some(branch => branch.id === snapshot.branchId);
  const branch = newBranch && snapshot.branches?.find(item => item.id === snapshot.branchId);
  if (state?.id !== snapshot.id) expandedHistory.clear();
  if (branch) {
    expandedHistory.delete(activeLane());
    expandedHistory.delete(branch.sourceBranchId ?? "main");
  }
  if (branch && expandedCard?.phase === branch.sourcePhase && expandedCard.lane === (branch.sourceBranchId ?? "main")) {
    expandedCard = undefined;
  }
  if (snapshot.id && state?.id !== snapshot.id) {
    const url = new URL(location.href);
    url.searchParams.delete("new");
    url.searchParams.set("run", snapshot.id);
    history.replaceState(history.state, "", url);
  }
  if (snapshot.sceneId && (state?.id !== snapshot.id || !state?.sceneId)) localStorage.setItem(runKey, snapshot.id);
  state = snapshot;
  restoreLiveEvidence(snapshot);
  if (snapshot.assets.every(asset => asset.uploaded)) {
    for (const asset of assets) if (asset.url?.startsWith("blob:")) URL.revokeObjectURL(asset.url);
    assets = snapshot.assets;
  }
  prompt.value = snapshot.prompt;
  render();
  if (branch) requestAnimationFrame(() => locate(savedRows.get(rowKey(branch.id, branch.targetPhase))?.element ?? savedRows.get(activeRowKey())?.element));
}
async function poll(id) {
  try {
    const snapshot = await api(`/api/runs/${id}`);
    if (state?.id !== id) return;
    accept(snapshot);
    pollTimer = setTimeout(() => void poll(id), 1000);
  } catch {
    if (state?.id !== id) return;
    state.error = "Studio 连接中断，正在重新连接。";
    render();
    pollTimer = setTimeout(() => void poll(id), 2500);
  }
}
async function act(input) {
  const id = state.id;
  try {
    const snapshot = await api(`/api/runs/${id}/action`, post(input));
    if (id === state?.id) accept(snapshot);
  } catch (cause) {
    if (id !== state?.id) return;
    window.alert(cause.message);
  }
}
async function retryExport(stage) {
  if (startingExport) return;
  const id = state.id;
  startingExport = true;
  exportMessage = "";
  render();
  try {
    const snapshot = await api(`/api/runs/${id}/action`, post({
      action: "export", iteration: stage.iteration, revisionId: stage.revisionId ?? null,
    }));
    if (state?.id === id) accept(snapshot);
  } catch (cause) {
    if (state?.id === id) exportMessage = cause.message;
  } finally {
    startingExport = false;
    render();
  }
}

async function review(stage, approved, feedback, additionalBudget) {
  if (example) {
    if (!approved) {
      stage.proposedRevision = { budget: additionalBudget };
      state.text = `已记录修改要求。请确认示例修订范围和轮数。\n${feedback}`;
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      render();
      return;
    }
    Object.assign(stage, { ready: false });
    demoAdvance("materials_base");
    return;
  }
  await act({ action: "review", phase: stage.phase, iteration: stage.iteration,
    reviewId: stage.decision?.reviewId ?? null, revisionId: stage.revisionId, approved, feedback, additionalBudget });
}
composer.addEventListener("submit", async event => {
  event.preventDefault();
  if (state || $("start").disabled) return;
  if (!prompt.value.trim()) {
    problem("输入场景描述后再启动 Agent");
    locate(composer);
    prompt.focus({ preventScroll: true });
    return;
  }
  submitting = true;
  render();
  problem("");
  try {
    const uploads = assets;
    const draft = await api("/api/runs", post({
      prompt: prompt.value,
      assets: uploads.map(({ name, size, videoId, selectedFrameIds }) => ({
        name, size, video: videoId ? { id: videoId, frameIds: selectedFrameIds ?? [] } : undefined,
      })),
      videoReview: videoReview.confirmed ? { primaryFrameId: videoReview.primaryFrameId, note: videoReview.note } : undefined,
    }));
    await Promise.all(uploads.map((asset, index) => draft.assets[index].uploaded ? undefined :
      api(`/api/runs/${draft.id}/files/${index}`, { method: "PUT", body: asset.file })));
    accept(await api(`/api/runs/${draft.id}/action`, post({ action: "start" })));
    for (const asset of uploads) discardVideo(asset.videoId);
    sessionStorage.setItem(runKey, state.id);
    initial = false;
    void poll(state.id);
    requestAnimationFrame(() => locate(rows.querySelector("[data-row=agent]")));
  } catch (cause) {
    problem(cause.message);
    locate(composer);
  }
  finally { submitting = false; render(); }
});

function demoAdvance(phase) {
  const sample = { composition: "clay", materials_base: "material", lighting_base: "light", appearance: "color", final: "color" }[phase];
  const planned = state.stageBudgets.find(item => item.phase === phase);
  const stage = { phase, iteration: Math.max(0, ...Object.values(state.stages).map(stage => stage.iteration)) + 1, sample,
    status: "edit", ready: phase === "composition", modification: "scoped",
    allowance: planned.allowance };
  planned.allowance.spent = phase === "geometry" ? 2 : 1;
  if (phase === "geometry") stage.objects = [
    { id: "terrain", label: "山地地形", status: "planned" },
    { id: "cabin", label: "木屋主体", status: "planned" },
    { id: "trees", label: "针叶林", status: "planned" },
  ];
  if (phase === "materials_base") stage.attachments = [
    { label: "木材与岩石", sample: "material" }, { label: "中性光材质检查", sample: "clay" },
  ];
  if (phase === "lighting_base") stage.attachments = [{ label: "山口晨光", sample: "light" }];
  if (phase === "final") stage.purpose = "delivery";
  Object.assign(state, { phase, busy: !["composition", "final"].includes(phase), text: "" });
  state.stages[phase] = stage;
  render();
  if (phase === "geometry") {
    let index = 0;
    const advance = () => {
      const previous = stage.objects[index - 1];
      if (previous) Object.assign(previous, { status: "built", progress: undefined, sample: previous.id });
      const current = stage.objects[index++];
      if (current) current.progress = "building";
      render();
      demoTimer = setTimeout(current ? advance : () => demoAdvance("composition"), 620);
    };
    demoTimer = setTimeout(advance, 280);
    return;
  }
  if (phase === "composition") requestAnimationFrame(() => frame());
  const next = { materials_base: "lighting_base", lighting_base: "appearance", appearance: "final" }[phase];
  if (next) demoTimer = setTimeout(() => demoAdvance(next), 1600);
}
function reset() {
  clearTimeout(pollTimer);
  clearTimeout(demoTimer);
  expandedCard = undefined;
  expandedHistory.clear();
  if ($("inspector").open) $("inspector").close();
  startingExport = false;
  exportMessage = "";
  selectedSceneRegion = undefined;
  for (const asset of assets) {
    if (asset.url?.startsWith("blob:")) URL.revokeObjectURL(asset.url);
    if (!asset.sampling) discardVideo(asset.videoId);
  }
  videoReview = { confirmed: false, note: "" };
  example = false;
  assets = [];
  state = undefined;
  savedRows.clear();
  prompt.value = "";
  initial = true;
  problem("");
  render();
  requestAnimationFrame(() => frame());
}
function demo() {
  reset();
  example = true;
  initial = false;
  assets = demoAssets;
  const text = "在高山峡谷里建一座木屋。保留起伏的山地和针叶林，清晨的光从左侧山口照进来。";
  prompt.value = text;
  const budgets = { geometry: 3, composition: 2, materials_base: 2, lighting_base: 2, appearance: 3, final: 1 };
  const stageBudgets = Object.entries(budgets).map(([phase, budget]) => ({ phase, allowance: { spent: 0, budget } }));
  state = { prompt: text, phase: null, stages: {}, stageBudgets, status: "running", busy: true, text: "" };
  render();
  requestAnimationFrame(() => frame(true));
  demoTimer = setTimeout(() => demoAdvance("geometry"), 850);
}
$("new").onclick = () => location.assign("/?new");
$("demo").onclick = demo;

render();
const params = new URLSearchParams(location.search);
const prior = !params.has("new") && (params.get("run") || sessionStorage.getItem(runKey) || localStorage.getItem(runKey));
if (params.has("example")) demo();
else if (prior) {
  void api(`/api/runs/${prior}`).then(snapshot => {
    if (state) return;
    initial = false;
    accept(snapshot);
    requestAnimationFrame(() => frame(true));
    void poll(prior);
  }).catch(cause => {
    if (cause.status !== 404) return;
    if (sessionStorage.getItem(runKey) === prior) sessionStorage.removeItem(runKey);
    if (localStorage.getItem(runKey) === prior) localStorage.removeItem(runKey);
  });
}
requestAnimationFrame(() => { if (initial) frame(); });
