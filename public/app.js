const $ = id => document.getElementById(id);
const canvas = $("canvas");
const graph = $("graph");
const composer = $("composer");
const prompt = $("prompt");
const agentProvider = $("agent-provider");
const assetProvider = $("asset-provider");
const defaultAgentProvider = document.querySelector('meta[name="studio-agent"]')?.content || "codex";
const agentLabels = { codex: "Codex", antigravity: "Antigravity" };
agentProvider.value = defaultAgentProvider;
const edges = $("edges");
const flow = $("flow");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const rows = $("rows");
const detailPanel = $("detail-workflow");
const savedRows = new Map();
const liveEvidence = new Map();
const expandedHistory = new Set();
let historyStackOpen = false;
const roundFrames = new Map();
const geometryUiState = new Map();
const pendingRoutingChanges = new Map();
const geometryCategoryInfo = {
  image_to_3d: { label: "图生 3D", badge: "Image-to-3D", hint: "从参考图裁切后由 3D 生成服务建模" },
  procedural: { label: "程序化建模", badge: "Procedural", hint: "在 Blender 中通过程序化结构、建筑或散布构建" },
};
const assetKindLabels = {
  object: "独立资产",
  prototype: "原型资产",
  procedural_architecture: "程序化建筑",
  procedural_asset: "程序化资产",
  procedural_scatter: "程序化散布",
  structure: "程序化结构",
  existing: "已有模型",
  holon: "子区域",
};
const layerLabels = { foreground: "前景", midground: "中景", background: "背景" };
const stages = {
  layout: "布局", geometry: "几何", composition: "构图", materials: "材质", materials_base: "基础材质",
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
let deleting = false;
let deleteTarget = null;
let canvasListItems = [];
let canvasListLoaded = false;
let canvasListLoading = false;
let canvasDrawerOpen = false;
let tripoStudioAuth = { authorized: false, loaded: false };
let authorizingTripo = false;
let liveStageController;
let liveStageBooting = false;
const cameraFirstPhases = new Set(["composition", "materials_base", "lighting_base", "appearance", "materials", "lighting", "final"]);
const defaultStageViewMode = phase => (cameraFirstPhases.has(phase) ? "camera" : "orbit");
let liveStageMode = "orbit";
let liveStageModeManual = false;
let lastAppliedStageMode = "orbit";
let lastObservedStagePhase = null;
let liveStageVisible = true;
let liveStageInteractive = false;
let liveStagePeek = false;
let liveStageFocused = null; // { nodeId, nodeIds, label }
let liveStageHoveredIds = [];
let pinnedStagePreview = null; // { lane, phase, key } — null means auto-follow latest active stage
let liveStageShowRender = false;
let lastLiveStageRunId = null;
let activeGeometryFocusHandler = null;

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
  const rowY = element => Number(element.style.gridRowStart || 1);
  for (const groups of lanes.values()) {
    ctx.strokeStyle = groups[0].key === "input" ? "#a28acb" : "#8755ca";
    for (let index = 1; index < groups.length; index++) {
      if (rowY(groups[index - 1].row) === rowY(groups[index].row)) connect(groups[index - 1], groups[index]);
    }
    for (const group of groups) {
      const anchor = byKey.get(group.row.dataset.fork);
      if (!anchor) continue;
      if (rowY(anchor.row) === rowY(group.row)) {
        connect(anchor, group);
      } else {
        const [ax, ay] = vertical(anchor.cards.length === 1 ? anchor.cards[0] : anchor.row, true);
        const [bx, by] = vertical(group.row, false);
        const mid = (ay + by) / 2;
        const path = new Path2D();
        path.moveTo(ax, ay);
        path.bezierCurveTo(ax, mid, bx, mid, bx, by);
        ctx.stroke(path);
        if (group.key === activeKey) animateFlow(path, [[ax, ay], [bx, by]], dpr);
      }
      feedback(byKey.get(group.row.dataset.feedback), anchor);
    }
  }
  const pending = rows.querySelector("[data-feedback-target]");
  if (pending) {
    const src = byKey.get(pending.dataset.row);
    const dst = byKey.get(pending.dataset.feedbackTarget);
    if (src && dst && !(dst.key === "history-stack" && rowY(src.row) === rowY(dst.row))) feedback(src, dst);
  }
}
reducedMotion.addEventListener("change", wire);
rows.addEventListener("animationend", event => { if (["reveal", "round-reveal"].includes(event.animationName)) wire(); });
rows.addEventListener("toggle", event => { if (event.target.matches(".agent-details, .agent-budgets")) wire(); }, true);
new ResizeObserver(wire).observe(graph);
new ResizeObserver(() => { if (initial) frame(); }).observe(canvas);

canvas.addEventListener("wheel", event => {
  if (event.target.closest("#canvas-drawer, #canvas-drawer-backdrop")) return;
  if (event.target.closest("textarea, select, .agent-content, .card-details, .video-review-body, .history-stack-list") && !event.ctrlKey && !event.metaKey) return;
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
  if (event.target.closest("#canvas-drawer, #canvas-drawer-backdrop")) return;
  if (event.button !== 1 && (event.button !== 0 || event.target.closest("button, input, textarea, select, a, summary, .agent-content, .card-details") ||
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
  if (event.code === "Space" && !event.target.closest("input, textarea, select, button, a, summary") && !$("inspector").open) {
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

function tile({ name, subtitle, url, model, sample, kind = "model", empty, detail, onClick, nodeId, nodeIds, unavailable, baseline, wired = true, key, viewer, downloadName, referenceAssociation, navigation }) {
  const card = node("article", `node tile${empty ? " empty" : ""}`);
  const imageOnly = kind === "photo" && !model && !baseline && !unavailable && Boolean(url || sample);
  const video = kind === "video" ? url : undefined;
  const evidence = { title: name, note: detail || subtitle, image: kind === "photo" && !referenceAssociation ? url : undefined, model, sample, nodeId, nodeIds, unavailable, baseline, viewer, referenceAssociation, navigation };
  const activate = imageOnly || video ? () => inspect({ title: name, note: subtitle, image: imageOnly ? url : undefined, imageSample: sample, video, downloadName }) :
    () => openCardDetails({ key }, true);
  const face = button("", onClick ?? activate, "tile-trigger");
  face.setAttribute("aria-label", name);
  const thumbnail = media({ url, sample, kind }, name);
  if (kind === "photo" && url && !imageOnly && !referenceAssociation) {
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

let activeInspectorNav = null;

function inspect({ title, note, image, imageSample, video, model, sample, views = [], nodeId, nodeIds, baseline, delivery, viewer, downloadName, referenceAssociation, coverageMap, navigation }) {
  const dialog = $("inspector");
  const target = $("detail-body");
  const help = $("preview-help");
  const navItems = Array.isArray(navigation?.items) && navigation.items.length > 1 ? navigation.items : null;
  const navIndex = navItems ? Math.max(0, Math.min(navItems.length - 1, Number(navigation.index ?? 0))) : -1;
  const navBox = $("detail-nav");
  const prevBtn = $("detail-prev");
  const nextBtn = $("detail-next");
  const navCount = $("detail-nav-count");
  if (navItems && navIndex >= 0) {
    const goTo = targetIndex => {
      if (targetIndex < 0 || targetIndex >= navItems.length) return;
      inspect({ ...navItems[targetIndex], navigation: { items: navItems, index: targetIndex } });
    };
    activeInspectorNav = {
      prev: () => goTo(navIndex - 1),
      next: () => goTo(navIndex + 1),
      canPrev: () => navIndex > 0,
      canNext: () => navIndex < navItems.length - 1,
      goToModelId: id => {
        const found = navItems.findIndex(item => item.referenceAssociation?.model?.id === id || item.nodeId === id);
        if (found >= 0) {
          goTo(found);
          return true;
        }
        return false;
      },
    };
    navBox.hidden = false;
    navCount.textContent = `${navIndex + 1} / ${navItems.length}`;
    prevBtn.disabled = navIndex <= 0;
    nextBtn.disabled = navIndex >= navItems.length - 1;
    prevBtn.title = navIndex > 0 ? `上一个：${navItems[navIndex - 1].title} (←)` : "已是第一个模型";
    nextBtn.title = navIndex < navItems.length - 1 ? `下一个：${navItems[navIndex + 1].title} (→)` : "已是最后一个模型";
    prevBtn.onclick = () => goTo(navIndex - 1);
    nextBtn.onclick = () => goTo(navIndex + 1);
  } else {
    activeInspectorNav = null;
    navBox.hidden = true;
    prevBtn.onclick = null;
    nextBtn.onclick = null;
  }
  help.textContent = navItems
    ? "拖动旋转 · 滚轮或双指缩放 · WASD 移动 · ← / → 切换模型"
    : "拖动旋转 · 滚轮或双指缩放 · WASD 移动";
  $("detail-title").textContent = title;
  $("detail-note").textContent = note || "";
  const actions = $("detail-actions");
  actions.hidden = false;
  actions.replaceChildren();
  dialog.classList.toggle("with-reference", Boolean(referenceAssociation));
  dialog.classList.toggle("with-coverage", Boolean(coverageMap));
  if (coverageMap) {
    resetInspectionView();
    help.hidden = true;
    target.replaceChildren(buildCoverageExplorer(coverageMap, {
      expanded: true,
      onSelectNode: id => {
        dialog.close();
        coverageMap.onSelectNode?.(id);
      },
    }));
    if (!dialog.open) dialog.showModal();
    return;
  }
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
  let primaryTarget = target;
  if (referenceAssociation) {
    const split = node("div", "inspector-split");
    primaryTarget = node("div", "inspector-primary");
    const refPane = node("div", "inspector-reference");
    refPane.append(buildModelReferencePanel({
      ...referenceAssociation,
      onJumpNode: id => {
        if (activeInspectorNav?.goToModelId(id)) return;
        dialog.close();
        referenceAssociation.onJumpNode?.(id);
      },
    }, {
      mode: "modal",
    }));
    split.append(primaryTarget, refPane);
    target.replaceChildren(split);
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
    resume3D.hidden = !hasModel && !baseline;
    help.hidden = true;
    $("detail-note").textContent = note || "";
    const img = node("img");
    img.src = url;
    img.alt = label;
    primaryTarget.replaceChildren(img);
  }
  async function showModel(source = { model, sample, nodeId, nodeIds, delivery, viewer }) {
    const version = resetInspectionView();
    fit.hidden = true;
    renderCamera.hidden = true;
    resume3D.hidden = !(hasModel && source === baseline);
    help.hidden = true;
    $("detail-note").textContent = source.note || note || "";
    const viewport = node("div", "preview-viewport");
    viewport.append(node("p", "", "正在加载 3D 预览"));
    primaryTarget.replaceChildren(viewport);
    try {
      if (source.viewer) {
        const url = await pluginViewerUrl(source.viewer);
        if (version !== inspectionVersion) return;
        if (url) {
          const frame = node("iframe", "plugin-preview");
          frame.title = `${title} · UniBlenderScene 3D 预览`;
          frame.src = url;
          primaryTarget.replaceChildren(frame);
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
  const preflightUrl = referenceAssociation?.model?.preflight?.url;
  const primaryImage = image || views.find(view => view.name === "review-main.png")?.url;
  if (!hasModel && !baseline) {
    if (primaryImage) showImage(primaryImage);
    else if (referenceAssociation) {
      resetInspectionView();
      help.hidden = true;
      const placeholder = node("div", "inspector-empty-model");
      const lifecycle = referenceAssociation.model.progress ?? referenceAssociation.model.status;
      placeholder.append(
        icon("model", "stamp"),
        node("strong", "", objects[lifecycle] ?? "待构建"),
        node("p", "", referenceAssociation.unavailable || "该模型尚未生成 3D 资产，右侧展示其在参考图中的建模范围与关联信息。"),
      );
      primaryTarget.replaceChildren(placeholder);
      if (preflightUrl) actions.append(button("四视预检图", () => showImage(preflightUrl, `${title} · 四视预检图`)));
    } else {
      resetInspectionView();
      help.hidden = true;
      primaryTarget.replaceChildren(media({ sample: imageSample, kind: "photo" }, title));
    }
    return;
  }
  void showModel(hasModel ? undefined : baseline);
  actions.append(fit, renderCamera);
  if (baseline) {
    if (hasModel) actions.append(button(`修正前第 ${baseline.displayVersion ?? baseline.iteration} 版`, () => void showModel(baseline)));
  }
  if (primaryImage || views.length || preflightUrl || hasModel && baseline) actions.append(resume3D);
  if (preflightUrl) actions.append(button("四视预检图", () => showImage(preflightUrl, `${title} · 四视预检图`)));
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
$("inspector").addEventListener("close", () => {
  activeInspectorNav = null;
  $("detail-nav").hidden = true;
  $("inspector").classList.remove("with-reference", "with-coverage");
  resetInspectionView();
});
$("inspector").addEventListener("keydown", event => {
  if (!activeInspectorNav || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.target?.closest?.("input, textarea, select")) return;
  if (event.key === "ArrowLeft" && activeInspectorNav.canPrev()) {
    event.preventDefault();
    activeInspectorNav.prev();
  } else if (event.key === "ArrowRight" && activeInspectorNav.canNext()) {
    event.preventDefault();
    activeInspectorNav.next();
  }
});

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
  if ((state || example) && assets.length && assets.every(asset => asset && asset.extension !== ".glb" && !videoAsset(asset))) {
    const group = node("section", "row group assets-compact");
    const deck = node("div", "node asset-deck");
    const head = node("div", "asset-deck-head");
    head.append(node("span", "asset-deck-title", "参考图"), node("span", "asset-deck-count", `${assets.length} 份`));
    const grid = node("div", `asset-deck-grid${assets.length === 1 ? " is-single" : ""}`);
    for (const asset of assets.slice(0, 4)) {
      const name = assetDisplayName(asset);
      const thumb = media({ url: asset.url, sample: asset.sample, kind: "photo" }, name);
      const btn = imagePreviewButton({ title: name, note: fileLabel(asset), image: asset.url, imageSample: asset.sample }, thumb, "asset-deck-thumb", `查看 ${name}`);
      btn.title = `${name} · ${fileLabel(asset)}`;
      grid.append(btn);
    }
    deck.append(head, grid);
    group.append(ports(deck));
    return group;
  }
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
  const freshRevision = Boolean(stage?.revision?.active && stage.revision.spent === 0);
  if (stage?.job === "failed" && stage.jobKind !== "preview" && !(freshRevision && state.busy)) {
    if (state.busy) return { kind: "working", text: "脚本报错 · Agent 自动修复中" };
    const canAct = !example && state.connected && !state.busy;
    const revision = stage.revision;
    const resumeRevision = canAct && Boolean(revision?.active &&
      (stage.status === "review" || stage.status === "edit" && revision.spent < revision.budget));
    return { kind: "failed", text: "场景操作失败", reply: canAct && !resumeRevision, resumeRevision };
  }
  if (state.authRequired) return { kind: "waiting", text: "等待账号授权" };
  if (state.permissions?.length) return { kind: "waiting", text: "等待你授权" };
  if (stage?.job === "running") return { kind: "working", text: stage.jobKind === "preview" ? "正在导出 3D 预览" : stage.jobKind === "revision_revalidation" ? "正在更新构图白模" : "Blender 正在生成" };
  if (stage?.job === "queued") return { kind: "working", forming: false, text: stage.jobKind === "preview" ? "3D 预览排队中" : "Blender 任务排队中" };
  if (stage?.ready && !state.busy) return { kind: "waiting", text: stage.phase === "geometry" ? "等待自动推进构图" : "等待你确认" };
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
  const canContinueReview = !example && Boolean(state.sceneId) && stage?.status === "review" && !stage?.ready && stage?.purpose !== "delivery";
  if (!reply) return { kind: "waiting", canContinue: canContinueReview, text: "等待继续" };
  const answer = agentText(state.text);
  const answerTail = answer.slice(-420);
  const asksUser = /[？?]\s*$|(?:是否(?:确认|同意|继续|使用)|请(?:明确)?确认|请回复|需要你确认|需要你回复)[^\n]{0,120}[？?]?/m.test(answerTail);
  const revision = stage?.revision;
  const resumeRevision = !asksUser && revision?.active &&
    (stage.status === "review" || stage.status === "edit" && revision.spent < revision.budget);
  const canContinue = !asksUser && !resumeRevision && Boolean(state.sceneId) && !stage?.ready && stage?.purpose !== "delivery";
  return { kind: "waiting", reply: !resumeRevision, asksUser, resumeRevision, canContinue,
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
    .replace(/Warning: Codex could not update marketplace[^\n]*(?:\n[ \t]*(?:fatal:|error:|remote:|致命错误[:：]|错误[:：]|远程[:：]|正克隆到|Cloning into)[^\n]*)*/gi, "")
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
  const reply = agentText(state.text);
  const progressNote = !reply && state.busy && !state.phase ? agentText(state.activity) : "";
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
  if (reply && reply !== summary) {
    if (summary || preview || map || objectNames.length || relations.childElementCount) content.append(node("h3", "", "Agent 回复"));
    appendAgentText(content, reply);
  } else if (progressNote) {
    if (summary || preview || map || objectNames.length || relations.childElementCount) content.append(node("h3", "", "当前进度"));
    content.append(node("p", "", progressNote));
  } else if (content.childElementCount === 1) content.append(node("p", "", "等待 Agent 提供场景描述"));
  return content;
}

function agentQuestionSnippet(text = "") {
  const cleaned = agentText(text)
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*/g, "")
    .trim();
  if (!cleaned) return "";
  const paragraphs = cleaned.split(/\n+/).map(line => line.trim()).filter(Boolean);
  for (let i = paragraphs.length - 1; i >= 0; i--) {
    const p = paragraphs[i];
    if (/[？?]|是否(?:确认|同意|继续|使用)|请(?:明确)?确认|需要你确认|请回复/.test(p)) {
      return p.length > 220 ? `${p.slice(0, 220)}…` : p;
    }
  }
  const last = paragraphs.at(-1) ?? cleaned;
  return last.length > 200 ? `${last.slice(0, 200)}…` : last;
}

function appendAgentReply(actions, { showQuickConfirm = false } = {}) {
  const reply = node("input", "agent-reply");
  reply.placeholder = showQuickConfirm ? "输入回复，或点击右侧确认" : "回复 Agent";
  reply.setAttribute("aria-label", "回复 Agent");
  const sendText = text => {
    const clean = text.trim();
    if (!clean || submit.disabled || state.busy) return;
    submit.disabled = true;
    if (confirmBtn) confirmBtn.disabled = true;
    reply.blur();
    void act({ action: "message", text: clean }).finally(() => {
      submit.disabled = false;
      if (confirmBtn) confirmBtn.disabled = false;
    });
  };
  const send = () => sendText(reply.value);
  let confirmBtn;
  if (showQuickConfirm) {
    confirmBtn = button("确认继续", () => sendText("确认，请按此方案继续执行。"), "primary");
  }
  const submit = button("发送", send, showQuickConfirm ? "quiet" : "primary");
  reply.addEventListener("keydown", event => { if (event.key === "Enter" && !event.isComposing) send(); });
  actions.append(reply, submit);
  if (confirmBtn) actions.append(confirmBtn);
}

function triggerAgentRetry() {
  if (!state || state.busy || state.status === "connecting" || example) return;
  if (!state.sceneId) {
    void act({ action: "start" });
    return;
  }
  const activeStage = selectedStage();
  const canAutoContinue = Boolean((!activeStage?.ready || activeStage?.phase === "geometry") && activeStage?.purpose !== "delivery");
  void act({ action: canAutoContinue ? "continue" : "resume" });
}

function buildStageReconnectBar() {
  if (example || !state || state.busy || state.connected || state.status === "connecting") return undefined;
  if (!state.error && state.status !== "failed") return undefined;
  const bar = node("div", "stage-question-bar is-error");
  bar.addEventListener("click", event => event.stopPropagation());
  const head = node("div", "stage-question-head");
  head.append(
    node("span", "stage-question-badge is-error", "连接异常"),
    node("p", "stage-question-text", agentText(state.error) || "Agent 连接已断开，可点击重试从当前进度续跑。"),
  );
  const controls = node("div", "stage-question-actions");
  const retryBtn = button(state.sceneId ? "重试连接并继续" : "重新连接", () => {
    retryBtn.disabled = true;
    triggerAgentRetry();
  }, "primary");
  controls.append(retryBtn);
  bar.append(head, controls);
  return bar;
}

const submittedFeedbackByStage = new Map(); // rowKey -> last user feedback text submitted in this session

function extractHumanFeedback(text = "") {
  const raw = String(text || "").trim();
  if (!raw) return "";
  const match = raw.match(/【(?:人工反馈[^】]*|[^】]{1,12}阶段用户反馈)】\s*([\s\S]*?)(?:\n\n|$)/);
  return match ? match[1].trim() : "";
}

function compactAutoSupplement(baseFeedback = "") {
  const lines = String(baseFeedback || "")
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(Boolean)
    .filter(line =>
      !/^评估视角：/.test(line) &&
      !/^只修正当前阶段/.test(line) &&
      !/^在已授权轮数内/.test(line) &&
      !/^Studio 当前展示/.test(line) &&
      !/^请按第 \d+ 版阶段评估/.test(line) &&
      !/·\s*G\d+\s*·/.test(line)
    );
  return lines.slice(0, 4).join("\n").slice(0, 600);
}

function combinePriorityFeedback(humanNote, baseFeedback = "") {
  const human = String(humanNote || "").trim();
  const base = String(baseFeedback || "").trim();
  if (!human) return base.slice(0, 4000);
  const supplement = compactAutoSupplement(base);
  if (!supplement) return `【人工反馈（最高优先级 · 必须优先满足）】${human}`.slice(0, 4000);
  return `【人工反馈（最高优先级 · 必须优先满足）】${human}\n\n【自动评估补充建议（仅在不与人工反馈冲突时参考）】\n${supplement}`.slice(0, 4000);
}

function stageHumanFeedback(stage, lane) {
  if (!state || !stage) return "";
  const branch = lane && lane !== "main" ? state.branches?.find(item => item.id === lane) : undefined;
  const fromStage = extractHumanFeedback(stage.userFeedback) || extractHumanFeedback(stage.feedback);
  if (fromStage) return fromStage;
  if (branch && branch.targetPhase === stage.phase) {
    const fromBranch = extractHumanFeedback(branch.reason);
    if (fromBranch) return fromBranch;
  }
  if (stage.revisionId) {
    const rev = state.branches?.find(item => item.id === stage.revisionId);
    if (rev && rev.targetPhase === stage.phase) {
      const fromRev = extractHumanFeedback(rev.reason);
      if (fromRev) return fromRev;
    }
  }
  const key = rowKey(lane ?? activeLane(), stage.phase);
  return submittedFeedbackByStage.get(key) || "";
}

function buildAppliedFeedbackNote(text, { compact = false, onReuse = null } = {}) {
  if (!text) return undefined;
  const box = node("div", `applied-feedback-note${compact ? " is-compact" : ""}`);
  if (compact) box.title = `本版已执行你的人工反馈：${text}`;
  const head = node("div", "applied-feedback-head");
  head.append(node("span", "applied-feedback-tag", compact ? "已执行反馈" : "本版已执行你的人工反馈"));
  if (onReuse) {
    const btn = button("继续补充", event => {
      event.stopPropagation();
      onReuse(text);
    }, "quiet applied-feedback-reuse");
    head.append(btn);
  }
  box.append(head, node("p", "applied-feedback-body", text));
  return box;
}

function phaseFeedbackPlaceholder(phase) {
  if (phase === "layout") return "例如：城堡整体再往右移一点，前景山坡再低一些，主相机稍微退远";
  if (phase === "geometry") return "例如：城堡主塔再高一点，风车扇叶加宽，把断掉的小径接通";
  if (phase === "composition") return "例如：镜头再拉远一点，把前景野花和右侧风车完整露出来";
  if (phase === "materials_base" || phase === "materials") return "例如：草地偏黄请调翠绿，城堡砖墙质感更明显，野花颜色更丰富";
  if (phase === "lighting_base" || phase === "lighting") return "例如：整体光线再暖一点，阳光斜射感更强，阴影不要太死黑";
  if (phase === "appearance") return "例如：天空云层更柔和，远山增加一点空气透视，整体饱和度略降";
  if (phase === "final") return "例如：局部细节微调要求，或导出前的最后修改意见";
  return "输入你对当前阶段的修改建议，将优先交给 Agent 处理";
}

function buildInlineStageFeedback(stage, { onClose }) {
  const form = node("form", "stage-inline-feedback");
  form.addEventListener("click", event => event.stopPropagation());
  for (const evt of ["pointerdown", "wheel", "touchstart"]) {
    form.addEventListener(evt, event => event.stopPropagation(), { passive: true });
  }
  const textarea = node("textarea");
  textarea.rows = 2;
  textarea.maxLength = 4000;
  textarea.required = true;
  textarea.placeholder = phaseFeedbackPlaceholder(stage.phase);
  textarea.setAttribute("aria-label", `${stages[stage.phase] ?? "当前阶段"}用户反馈`);
  form.append(textarea);

  const footer = node("div", "stage-inline-feedback-footer");
  const isReview = Boolean(stage.ready && stage.status === "awaiting_review");
  const needsRounds = isReview && (stage.modification === "grant" || stage.modification === "scoped");
  let roundInput;
  if (needsRounds) {
    const rl = node("label", "stage-inline-round");
    rl.append(node("span", "", "轮数"));
    roundInput = node("input");
    roundInput.type = "number";
    roundInput.min = 1;
    roundInput.max = 8;
    roundInput.required = true;
    roundInput.value = stage.phase === "geometry" ? "2" : "1";
    rl.append(roundInput);
    footer.append(rl);
  }
  const btns = node("div", "stage-inline-feedback-actions");
  const cancelBtn = button("取消", () => onClose?.(), "quiet");
  const submitLabel = isReview
    ? (stage.modification === "scoped" ? "提交修订提议" : "提交并修改")
    : "发送反馈";
  const submitBtn = node("button", "primary", submitLabel);
  submitBtn.type = "submit";
  btns.append(cancelBtn, submitBtn);
  footer.append(btns);
  form.append(footer);

  const submitNow = () => {
    const text = textarea.value.trim();
    if (!text) { textarea.focus(); return; }
    if (submitBtn.disabled || state?.busy) return;
    if (!isReview && !state?.connected) return;
    submitBtn.disabled = true;
    cancelBtn.disabled = true;
    textarea.blur();
    roundInput?.blur();
    const phaseName = stages[stage.phase] ?? "当前";
    submittedFeedbackByStage.set(rowKey(activeLane(), stage.phase), text);
    const task = isReview
      ? review(stage, false, `【${phaseName}阶段用户反馈】${text}`.slice(0, 4000), roundInput?.valueAsNumber)
      : act({ action: "message", text: `【${phaseName}阶段用户反馈】${text}`.slice(0, 4000) });
    void task.then(
      () => onClose?.(),
      () => { submitBtn.disabled = false; cancelBtn.disabled = false; },
    );
  };
  form.onsubmit = event => {
    event.preventDefault();
    submitNow();
  };
  textarea.addEventListener("keydown", event => {
    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      submitNow();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose?.();
    }
  });
  return { form, textarea };
}

function toggleInlineStageFeedback(host, stage, anchorBtn) {
  const existing = host.querySelector(":scope > .stage-inline-feedback");
  if (existing) {
    existing.remove();
    anchorBtn?.setAttribute("aria-expanded", "false");
    return;
  }
  const { form, textarea } = buildInlineStageFeedback(stage, {
    onClose: () => {
      form.remove();
      anchorBtn?.setAttribute("aria-expanded", "false");
    },
  });
  host.append(form);
  anchorBtn?.setAttribute("aria-expanded", "true");
  requestAnimationFrame(() => textarea.focus());
}

function buildStageQuestionBar(activity) {
  const reconnectBar = buildStageReconnectBar();
  if (reconnectBar) return reconnectBar;
  if (!activity?.asksUser || state?.busy || example || !state?.connected) return undefined;
  const question = agentQuestionSnippet(state.text);
  if (!question) return undefined;
  const bar = node("div", "stage-question-bar");
  bar.addEventListener("click", event => event.stopPropagation());
  const head = node("div", "stage-question-head");
  head.append(node("span", "stage-question-badge", "等待你的确认"), node("p", "stage-question-text", question));
  const controls = node("div", "stage-question-actions");
  appendAgentReply(controls, { showQuickConfirm: true });
  bar.append(head, controls);
  return bar;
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
  name.append(node("span", "stage-title", example ? "Agent" : agentLabels[state.agentProvider] || "Agent"));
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
  if (!example && state.connected && !finished && !state.busy && activity.asksUser) {
    const q = agentQuestionSnippet(state.text);
    if (q) card.append(node("p", "agent-question-callout", q));
  }
  const actions = node("div", "action-line");
  if (state.authRequired && !example) {
    card.append(node("p", "inline-message", state.authRequired.message || "需要登录 Tripo Studio 授权后才能继续生成 3D 资产。"));
    const authButton = button(authorizingTripo ? "正在授权…" : "前往 Tripo Studio 授权", () => void authorizeTripoStudioAndResume(), "primary");
    authButton.disabled = authorizingTripo;
    actions.append(authButton);
  } else if (state.permissions?.length) {
    appendPermission(card, actions, state.permissions[0]);
  } else if (state.busy && !example && state.status === "running") {
    actions.append(button("停止 Agent", () => void act({ action: "cancel" })));
  } else if (state.error && !state.sceneId && !state.connected && !state.busy) {
    actions.append(button("重新连接", () => void act({ action: "start" })));
  } else if (!example && state.sceneId && !state.connected && !state.busy && state.status !== "connecting") {
    const label = state.error ? "重试连接并继续" : "重连 Agent 继续";
    actions.append(button(label, () => triggerAgentRetry(), "primary"));
  } else if (!example && state.connected && !finished && !state.busy && !exporting(currentStage)) {
    appendAgentReply(actions, { showQuickConfirm: Boolean(activity.asksUser) });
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
    if (event.target.closest("[data-detail-key]") === card && !event.target.closest("button, a, input, summary, .card-details, .geometry-coverage, .geometry-summary-bar, .geometry-group-head")) open();
  });
}

function svgNode(tag, attrs = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value !== undefined && value !== null) element.setAttribute(key, String(value));
  }
  return element;
}

function providerDisplayName(provider = "") {
  if (!provider) return "";
  if (/tripo[_-]?studio/i.test(provider)) return "Tripo Studio";
  if (/tripo/i.test(provider)) return "Tripo";
  if (/meshy/i.test(provider)) return "Meshy";
  if (/canova/i.test(provider)) return "Canova 3D";
  return provider.replace(/^(?:mcp__[^_]+__|skill:)/, "");
}

function modelBuildCategory(model) {
  if (model?.buildCategory === "image_to_3d" || model?.buildCategory === "procedural") return model.buildCategory;
  if (model?.model || model?.referenceCrop || model?.provider || ["object", "prototype"].includes(model?.assetKind)) {
    return "image_to_3d";
  }
  return "procedural";
}

function boxArea(box) {
  return Array.isArray(box) && box.length === 4 ? Math.max(0, box[2] - box[0]) * Math.max(0, box[3] - box[1]) : 0;
}

function isBackdropRegion(region) {
  if (region?.sceneRole === "volume_effect") return true;
  if (region?.sceneRole === "terrain" || region?.sceneRole === "background_envelope") return false;
  return !region?.polygon?.length && boxArea(region?.box) >= 0.7;
}

const refImageCache = new Map();
const refCutoutCache = new Map();

function loadRefImage(url) {
  if (!url) return Promise.resolve(null);
  if (refImageCache.has(url)) return refImageCache.get(url);
  const promise = new Promise(resolve => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
    img.onerror = () => resolve(null);
    img.src = url;
  });
  refImageCache.set(url, promise);
  return promise;
}

function normalizeFocusRegions(focusRegion) {
  if (!focusRegion) return [];
  const list = Array.isArray(focusRegion.regions) && focusRegion.regions.length
    ? focusRegion.regions
    : [{ box: focusRegion.box, polygon: focusRegion.polygon }];
  return list.filter(item => item?.polygon?.length >= 3 || (Array.isArray(item?.box) && item.box.length === 4));
}

async function extractReferenceCutout(imageUrl, regions, category = "procedural") {
  const valid = (regions ?? []).filter(item => item?.polygon?.length >= 3 || (Array.isArray(item?.box) && item.box.length === 4));
  if (!imageUrl || !valid.length) return null;
  const key = `${imageUrl}|${category}|${JSON.stringify(valid.map(item => item.polygon?.length >= 3 ? item.polygon : item.box))}`;
  if (refCutoutCache.has(key)) return refCutoutCache.get(key);
  const img = await loadRefImage(imageUrl);
  if (!img) return null;

  let minX = 1, minY = 1, maxX = 0, maxY = 0;
  let hasPolygon = false;
  for (const item of valid) {
    if (item.polygon?.length >= 3) {
      hasPolygon = true;
      for (const [x, y] of item.polygon) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    } else if (Array.isArray(item.box)) {
      minX = Math.min(minX, item.box[0]);
      minY = Math.min(minY, item.box[1]);
      maxX = Math.max(maxX, item.box[2]);
      maxY = Math.max(maxY, item.box[3]);
    }
  }
  if (maxX <= minX || maxY <= minY) return null;

  const pad = 0.015;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(1, maxX + pad);
  maxY = Math.min(1, maxY + pad);

  const nw = img.naturalWidth;
  const nh = img.naturalHeight;
  const sx = minX * nw;
  const sy = minY * nh;
  const sw = Math.max(1, (maxX - minX) * nw);
  const sh = Math.max(1, (maxY - minY) * nh);
  const scale = Math.min(1, 480 / sw, 320 / sh);
  const outW = Math.max(2, Math.round(sw * scale));
  const outH = Math.max(2, Math.round(sh * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const traceRegions = () => {
    ctx.beginPath();
    for (const item of valid) {
      if (item.polygon?.length >= 3) {
        item.polygon.forEach(([x, y], index) => {
          const px = (x * nw - sx) * scale;
          const py = (y * nh - sy) * scale;
          if (index === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
      } else if (Array.isArray(item.box)) {
        const rx = (item.box[0] * nw - sx) * scale;
        const ry = (item.box[1] * nh - sy) * scale;
        const rw = (item.box[2] - item.box[0]) * nw * scale;
        const rh = (item.box[3] - item.box[1]) * nh * scale;
        ctx.rect(rx, ry, rw, rh);
      }
    }
  };

  ctx.save();
  traceRegions();
  ctx.clip();
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outW, outH);
  ctx.restore();

  traceRegions();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = category === "image_to_3d" ? "rgba(13, 148, 136, 0.6)" : "rgba(109, 40, 217, 0.5)";
  ctx.stroke();

  try {
    const result = { url: canvas.toDataURL("image/png"), isPolygon: hasPolygon, regionCount: valid.length };
    refCutoutCache.set(key, result);
    return result;
  } catch {
    return null;
  }
}

function resolveReferenceViews(stage) {
  const map = new Map();
  const uploadedImages = assets.filter(asset => asset.url && !videoAsset(asset) && asset.extension !== ".glb")
    .map(asset => ({ name: asset.name, url: asset.url }));
  const frames = selectedVideoFrames();
  const primaryId = primaryVideoFrame(frames);
  const primary = frames.find(frame => frame.frameId === primaryId);
  const orderedFrames = primary && !uploadedImages.length ? [primary, ...frames.filter(frame => frame !== primary)] : frames;
  const fallback = [...uploadedImages, ...orderedFrames.map(frame => ({
    name: frame.name || timestampLabel(frame.timestampSeconds ?? 0),
    url: frame.url,
  }))];
  fallback.forEach((entry, index) => {
    const reference = index === 0 ? "reference" : `reference-${index + 1}`;
    map.set(reference, { reference, name: entry.name, url: entry.url });
  });
  for (const view of stage?.referenceCoverage?.views ?? []) {
    const existing = map.get(view.reference);
    map.set(view.reference, {
      reference: view.reference,
      name: view.name || existing?.name || referenceLabel(view.reference),
      url: view.url || existing?.url,
    });
  }
  return map;
}

function buildGeometryCoverageViews(stage, models) {
  const viewUrls = resolveReferenceViews(stage);
  const modelById = new Map(models.map(item => [item.id, item]));
  if (stage?.referenceCoverage?.views?.length) {
    return stage.referenceCoverage.views.map(view => ({
      ...view,
      url: view.url || viewUrls.get(view.reference)?.url,
      regions: (view.regions ?? []).map(region => {
        const model = modelById.get(region.nodeId);
        return {
          ...region,
          buildCategory: region.buildCategory || (model ? modelBuildCategory(model) : "procedural"),
          lifecycle: model ? (model.progress ?? model.status) : "planned",
          sceneRole: region.sceneRole ?? model?.sceneRole,
        };
      }),
    })).filter(view => view.url || view.regions.length);
  }
  const byRef = new Map();
  for (const model of models) {
    const category = modelBuildCategory(model);
    const lifecycle = model.progress ?? model.status;
    for (const link of model.referenceLinks ?? []) {
      if (!link.reference || !Array.isArray(link.box)) continue;
      const list = byRef.get(link.reference) ?? [];
      const subRegions = Array.isArray(link.regions) && link.regions.length
        ? link.regions
        : [{ box: link.box, polygon: link.polygon, traits: link.traits, layer: link.layer }];
      subRegions.forEach((sub, idx) => {
        if (!Array.isArray(sub.box)) return;
        list.push({
          id: subRegions.length > 1 ? `${link.reference}:${model.id}:${idx + 1}` : `${link.reference}:${model.id}`,
          nodeId: model.id,
          label: model.label,
          layer: sub.layer ?? link.layer ?? "midground",
          box: sub.box,
          polygon: sub.polygon,
          cropBox: idx === 0 ? link.cropBox : undefined,
          isCropSource: Boolean(link.cropBox),
          traits: sub.traits ?? link.traits,
          buildCategory: category,
          assetKind: model.assetKind,
          sceneRole: model.sceneRole,
          lifecycle,
        });
      });
      byRef.set(link.reference, list);
    }
  }
  return [...byRef.entries()].sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }))
    .map(([reference, regions]) => ({
      reference,
      name: viewUrls.get(reference)?.name ?? referenceLabel(reference),
      url: viewUrls.get(reference)?.url,
      regions,
    }));
}

function polygonToSvgPath(polygon) {
  return polygon.map(([x, y], index) => `${index === 0 ? "M" : "L"}${(x * 1000).toFixed(1)},${(y * 1000).toFixed(1)}`).join(" ") + " Z";
}

function boxToSvgPath([left, top, right, bottom]) {
  const x1 = (left * 1000).toFixed(1), y1 = (top * 1000).toFixed(1);
  const x2 = (right * 1000).toFixed(1), y2 = (bottom * 1000).toFixed(1);
  return `M${x1},${y1} L${x2},${y1} L${x2},${y2} L${x1},${y2} Z`;
}

function createReferenceOverlay({ imageUrl, alt, mode = "coverage", regions = [], excluded = [], focusRegion, parts = [], showBackdrop = false, onSelect, onHover, onOpenZoom }) {
  const wrap = node("div", `ref-stage-wrap mode-${mode}`);
  const stageEl = node("div", "ref-stage");
  if (imageUrl) {
    const img = node("img", "ref-stage-img");
    img.src = imageUrl;
    img.alt = alt || "参考图";
    img.loading = "lazy";
    stageEl.append(img);
  } else {
    stageEl.classList.add("ref-stage-fallback");
  }
  const svg = svgNode("svg", { class: "ref-stage-svg", viewBox: "0 0 1000 1000", preserveAspectRatio: "none", "aria-hidden": mode === "focus" ? "true" : undefined });
  const labelsLayer = node("div", "ref-stage-labels");
  stageEl.append(svg, labelsLayer);
  wrap.append(stageEl);

  if (mode === "focus" && focusRegion) {
    const focusRegions = normalizeFocusRegions(focusRegion);
    const shapePaths = focusRegions.map(sub =>
      sub.polygon?.length >= 3 ? polygonToSvgPath(sub.polygon) : boxToSvgPath(sub.box)
    );
    if (shapePaths.length) {
      svg.append(svgNode("path", {
        class: "ref-spotlight-veil",
        d: `M0,0 L1000,0 L1000,1000 L0,1000 Z ${shapePaths.join(" ")}`,
        "fill-rule": "evenodd",
      }));
      for (const sub of focusRegions) {
        const outline = sub.polygon?.length >= 3
          ? svgNode("polygon", {
              class: "ref-focus-shape",
              points: sub.polygon.map(([x, y]) => `${(x * 1000).toFixed(1)},${(y * 1000).toFixed(1)}`).join(" "),
              "data-category": focusRegion.buildCategory || "procedural",
              "data-role": focusRegion.sceneRole || "",
              "vector-effect": "non-scaling-stroke",
            })
          : svgNode("rect", {
              class: "ref-focus-shape",
              x: sub.box[0] * 1000, y: sub.box[1] * 1000,
              width: (sub.box[2] - sub.box[0]) * 1000,
              height: (sub.box[3] - sub.box[1]) * 1000,
              "data-category": focusRegion.buildCategory || "procedural",
              "data-role": focusRegion.sceneRole || "",
              "vector-effect": "non-scaling-stroke",
            });
        svg.append(outline);
      }
    }
    if (Array.isArray(focusRegion.cropBox)) {
      const [l, t, r, b] = focusRegion.cropBox;
      svg.append(svgNode("rect", {
        class: "ref-crop-shape",
        x: l * 1000, y: t * 1000, width: (r - l) * 1000, height: (b - t) * 1000,
        "vector-effect": "non-scaling-stroke",
      }));
      const cropTag = node("span", "ref-crop-badge", "图生 3D 裁图");
      cropTag.style.left = `${Math.min(72, l * 100)}%`;
      cropTag.style.top = `${Math.max(1, t * 100)}%`;
      labelsLayer.append(cropTag);
    }
    const partShapes = new Map();
    const partTags = new Map();
    for (const part of parts) {
      if (!part?.box && !part?.polygon) continue;
      const shape = part.polygon?.length >= 3
        ? svgNode("polygon", {
            class: "ref-part-shape",
            points: part.polygon.map(([x, y]) => `${(x * 1000).toFixed(1)},${(y * 1000).toFixed(1)}`).join(" "),
            "vector-effect": "non-scaling-stroke",
          })
        : svgNode("rect", {
            class: "ref-part-shape",
            x: part.box[0] * 1000, y: part.box[1] * 1000,
            width: (part.box[2] - part.box[0]) * 1000, height: (part.box[3] - part.box[1]) * 1000,
            "vector-effect": "non-scaling-stroke",
          });
      shape.dataset.partId = part.id;
      svg.append(shape);
      partShapes.set(part.id, shape);
      const anchor = part.box ?? [0, 0, 0, 0];
      const tag = node("span", "ref-part-tag", part.label);
      tag.style.left = `${Math.min(78, anchor[0] * 100)}%`;
      tag.style.top = `${Math.max(2, anchor[1] * 100)}%`;
      labelsLayer.append(tag);
      partTags.set(part.id, tag);
    }
    if (onOpenZoom) {
      stageEl.classList.add("ref-stage-clickable");
      stageEl.addEventListener("click", event => {
        event.stopPropagation();
        onOpenZoom();
      });
    }
    return {
      element: wrap,
      setActivePart(partId) {
        for (const [id, shape] of partShapes) shape.classList.toggle("active", id === partId);
        for (const [id, tag] of partTags) tag.classList.toggle("active", id === partId);
      },
    };
  }

  // Coverage mode: sort largest area first so small foreground/midground boxes stay on top and clickable.
  const sorted = [...regions].sort((a, b) => boxArea(b.box) - boxArea(a.box));
  const shapesByNode = new Map();
  const tagsByNode = new Map();

  for (const item of excluded ?? []) {
    if (!Array.isArray(item.box)) continue;
    const [l, t, r, b] = item.box;
    svg.append(svgNode("rect", {
      class: "ref-excluded-shape",
      x: l * 1000, y: t * 1000, width: (r - l) * 1000, height: (b - t) * 1000,
      "vector-effect": "non-scaling-stroke",
    }));
  }

  const placedTags = [];
  for (const region of sorted) {
    if (!Array.isArray(region.box)) continue;
    const backdrop = isBackdropRegion(region);
    const ready = region.lifecycle === "built" || region.lifecycle === "generated";
    const shape = region.polygon?.length >= 3
      ? svgNode("polygon", {
          class: `ref-region-shape${backdrop ? " is-backdrop" : ""}`,
          points: region.polygon.map(([x, y]) => `${(x * 1000).toFixed(1)},${(y * 1000).toFixed(1)}`).join(" "),
          "data-node-id": region.nodeId,
          "data-category": region.buildCategory,
          "data-role": region.sceneRole || "",
          "data-ready": String(ready),
          "vector-effect": "non-scaling-stroke",
        })
      : svgNode("rect", {
          class: `ref-region-shape${backdrop ? " is-backdrop" : ""}`,
          x: region.box[0] * 1000, y: region.box[1] * 1000,
          width: (region.box[2] - region.box[0]) * 1000,
          height: (region.box[3] - region.box[1]) * 1000,
          "data-node-id": region.nodeId,
          "data-category": region.buildCategory,
          "data-role": region.sceneRole || "",
          "data-ready": String(ready),
          "vector-effect": "non-scaling-stroke",
        });
    if (backdrop && !showBackdrop) shape.classList.add("is-muted");
    shape.setAttribute("tabindex", backdrop && !showBackdrop ? "-1" : "0");
    shape.setAttribute("role", "button");
    shape.setAttribute("aria-label", `${region.label} · ${geometryCategoryInfo[region.buildCategory]?.label ?? "建模"}`);
    shape.addEventListener("mouseenter", () => onHover?.(region.nodeId));
    shape.addEventListener("mouseleave", () => onHover?.(undefined));
    shape.addEventListener("focus", () => onHover?.(region.nodeId));
    shape.addEventListener("blur", () => onHover?.(undefined));
    shape.addEventListener("click", event => {
      event.stopPropagation();
      onSelect?.(region.nodeId);
    });
    shape.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        event.stopPropagation();
        onSelect?.(region.nodeId);
      }
    });
    svg.append(shape);
    const shapeList = shapesByNode.get(region.nodeId) ?? [];
    shapeList.push(shape);
    shapesByNode.set(region.nodeId, shapeList);

    const isSecondaryTag = tagsByNode.has(region.nodeId);
    const tag = node("span", `ref-region-tag${backdrop ? " is-backdrop" : ""}${isSecondaryTag ? " is-secondary-tag" : ""}`, region.label);
    tag.dataset.category = region.buildCategory;
    tag.dataset.role = region.sceneRole || "";
    tag.dataset.nodeId = region.nodeId;
    let leftPct = Math.min(82, Math.max(1, region.box[0] * 100));
    let topPct = Math.min(90, Math.max(1, region.box[1] * 100));
    if (!backdrop && !isSecondaryTag) {
      let guard = 0;
      while (guard < 4 && placedTags.some(([pl, pt]) => Math.abs(pl - leftPct) < 18 && Math.abs(pt - topPct) < 7)) {
        topPct = topPct + 7.5 <= 90 ? topPct + 7.5 : Math.max(1, topPct - 7.5);
        guard += 1;
      }
      placedTags.push([leftPct, topPct]);
    }
    tag.style.left = `${leftPct.toFixed(1)}%`;
    tag.style.top = `${topPct.toFixed(1)}%`;
    labelsLayer.append(tag);
    const tagList = tagsByNode.get(region.nodeId) ?? [];
    tagList.push(tag);
    tagsByNode.set(region.nodeId, tagList);
  }

  return {
    element: wrap,
    setHighlight(nodeId) {
      wrap.classList.toggle("has-highlight", Boolean(nodeId));
      for (const [id, list] of shapesByNode) {
        const active = id === nodeId;
        for (const el of list) el.classList.toggle("is-highlighted", active);
      }
      for (const [id, list] of tagsByNode) {
        const active = id === nodeId;
        for (const el of list) el.classList.toggle("is-highlighted", active);
      }
    },
  };
}

function buildCoverageExplorer({ views, models, ui, onSelectNode, onHoverNode, onExpand }, { expanded = false } = {}) {
  const container = node("div", `coverage-explorer${expanded ? " is-expanded" : ""}`);
  if (!views?.length) return container;
  const modelById = new Map(models.map(item => [item.id, item]));
  const stateObj = ui ?? { view: views[0].reference, filter: "all", showBackdrop: false };
  if (!views.some(view => view.reference === stateObj.view)) stateObj.view = views[0].reference;

  let overlayApi;
  let legendButtons = new Map();
  let statusLine;

  const controls = node("div", "coverage-controls");
  const viewTabs = node("div", "coverage-tabs");
  viewTabs.setAttribute("role", "tablist");
  viewTabs.setAttribute("aria-label", "选择参考图视角");
  const filterTabs = node("div", "coverage-filters");
  const stageSlot = node("div", "coverage-stage-slot");
  const legendSlot = node("div", "coverage-legend");

  function setHighlight(nodeId, notify = true) {
    overlayApi?.setHighlight(nodeId);
    for (const [id, btn] of legendButtons) btn.classList.toggle("is-highlighted", id === nodeId);
    if (statusLine) {
      if (nodeId && modelById.has(nodeId)) {
        const m = modelById.get(nodeId);
        const cat = geometryCategoryInfo[modelBuildCategory(m)]?.label ?? "";
        const kind = assetKindLabels[m.assetKind] ?? "";
        const life = objects[m.progress ?? m.status] ?? m.status;
        statusLine.textContent = `${m.label} · ${cat}${kind ? `（${kind}）` : ""} · ${life} — 点击查看与参考图关联`;
      } else {
        const activeView = views.find(view => view.reference === stateObj.view) ?? views[0];
        const visibleRegions = filteredRegions(activeView);
        const distinctNodes = new Map();
        for (const r of visibleRegions) if (!distinctNodes.has(r.nodeId)) distinctNodes.set(r.nodeId, r);
        const i23dCount = [...distinctNodes.values()].filter(r => r.buildCategory === "image_to_3d").length;
        const procCount = [...distinctNodes.values()].filter(r => r.buildCategory === "procedural").length;
        const areaNote = visibleRegions.length > distinctNodes.size ? `（含 ${visibleRegions.length} 处分区）` : "";
        statusLine.textContent = `${referenceLabel(activeView.reference)}共标注 ${distinctNodes.size} 个建模对象${areaNote}（图生 3D ${i23dCount} · 程序化 ${procCount}），悬停或点击区域定位模型`;
      }
    }
    if (notify) onHoverNode?.(nodeId);
  }

  function filteredRegions(view) {
    return (view?.regions ?? []).filter(region => stateObj.filter === "all" || region.buildCategory === stateObj.filter);
  }

  function renderView() {
    const activeView = views.find(view => view.reference === stateObj.view) ?? views[0];
    viewTabs.replaceChildren();
    if (views.length > 1) {
      for (const view of views) {
        const distinctCount = new Set((view.regions ?? []).map(r => r.nodeId)).size;
        const tab = button(`${referenceLabel(view.reference)} (${distinctCount})`, () => {
          stateObj.view = view.reference;
          renderView();
        }, "coverage-tab");
        tab.setAttribute("role", "tab");
        tab.setAttribute("aria-selected", String(view.reference === activeView.reference));
        viewTabs.append(tab);
      }
    }
    filterTabs.replaceChildren();
    for (const [value, label] of [["all", "全部"], ["image_to_3d", "图生 3D"], ["procedural", "程序化"]]) {
      const chip = button(label, () => {
        stateObj.filter = value;
        renderView();
      }, `coverage-filter${value !== "all" ? ` cat-${value}` : ""}`);
      chip.setAttribute("aria-pressed", String(stateObj.filter === value));
      filterTabs.append(chip);
    }
    if ((activeView.regions ?? []).some(isBackdropRegion)) {
      const backdropToggle = button(stateObj.showBackdrop ? "隐藏氛围/全幅框" : "显示氛围/全幅框", () => {
        stateObj.showBackdrop = !stateObj.showBackdrop;
        renderView();
      }, "coverage-filter coverage-backdrop-toggle");
      backdropToggle.setAttribute("aria-pressed", String(Boolean(stateObj.showBackdrop)));
      filterTabs.append(backdropToggle);
    }
    if (!expanded && onExpand) {
      const zoomBtn = button("放大查看", event => {
        event.stopPropagation();
        onExpand();
      }, "coverage-filter");
      filterTabs.append(zoomBtn);
    }

    const regions = filteredRegions(activeView);
    overlayApi = createReferenceOverlay({
      imageUrl: activeView.url,
      alt: `${referenceLabel(activeView.reference)}建模范围标注`,
      mode: "coverage",
      regions,
      excluded: activeView.excluded,
      showBackdrop: stateObj.showBackdrop,
      onSelect: id => onSelectNode?.(id),
      onHover: id => setHighlight(id, true),
    });
    stageSlot.replaceChildren(overlayApi.element);

    legendSlot.replaceChildren();
    legendButtons = new Map();
    const regionCountsByNode = new Map();
    for (const region of regions) {
      regionCountsByNode.set(region.nodeId, (regionCountsByNode.get(region.nodeId) ?? 0) + 1);
    }
    for (const region of regions) {
      if (legendButtons.has(region.nodeId)) continue;
      const ready = region.lifecycle === "built" || region.lifecycle === "generated";
      const regionCount = regionCountsByNode.get(region.nodeId) ?? 1;
      const chip = button("", event => {
        event.stopPropagation();
        onSelectNode?.(region.nodeId);
      }, `coverage-chip cat-${region.buildCategory}${ready ? " is-ready" : ""}${isBackdropRegion(region) ? " is-backdrop" : ""}${region.sceneRole === "terrain" ? " role-terrain" : ""}`);
      chip.dataset.nodeId = region.nodeId;
      chip.append(
        node("i", "coverage-dot"),
        node("span", "", region.label),
        ...(regionCount > 1 ? [node("em", "coverage-split-mark", `${regionCount}区`)] : []),
        ...(region.isCropSource ? [node("em", "coverage-crop-mark", "裁图")] : []),
      );
      chip.addEventListener("mouseenter", () => setHighlight(region.nodeId, true));
      chip.addEventListener("mouseleave", () => setHighlight(undefined, true));
      legendSlot.append(chip);
      legendButtons.set(region.nodeId, chip);
    }
    if (activeView.excluded?.length) {
      legendSlot.append(node("span", "coverage-excluded-note", `已排除 ${activeView.excluded.length} 处视角冲突区域`));
    }
    setHighlight(undefined, false);
  }

  statusLine = node("p", "coverage-status");
  if (views.length > 1) controls.append(viewTabs);
  controls.append(filterTabs);
  container.append(controls, stageSlot, statusLine, legendSlot);
  renderView();
  container.setHighlight = nodeId => setHighlight(nodeId, false);
  return container;
}

function canSwitchModelRouting(model, stage, lane) {
  if (example || !state?.id || state.phase !== "geometry" || lane !== activeLane()) return false;
  if (model.status === "effect_only") return false;
  const current = modelBuildCategory(model);
  if (current === "image_to_3d") return true;
  return !["architecture", "terrain", "background_envelope", "volume_effect"].includes(model.sceneRole ?? "") &&
    model.assetKind !== "procedural_architecture";
}

function toggleModelRouting(model) {
  const current = modelBuildCategory(model);
  const target = current === "image_to_3d" ? "procedural" : "image_to_3d";
  if (pendingRoutingChanges.get(model.id) === target) pendingRoutingChanges.delete(model.id);
  else pendingRoutingChanges.set(model.id, target);
  render();
}

function buildModelReferencePanel({ model, referenceViews, onJumpNode, onInspectModal, canSwitchRouting }, { mode = "inline" } = {}) {
  const panel = node("div", `model-ref-panel mode-${mode}`);
  const category = modelBuildCategory(model);
  const catInfo = geometryCategoryInfo[category];
  const lifecycle = model.progress ?? model.status;
  const providerName = providerDisplayName(model.provider);
  const kindLabel = assetKindLabels[model.assetKind];
  const pendingTarget = pendingRoutingChanges.get(model.id);

  const meta = node("div", "model-ref-badges");
  const catPill = node("span", `category-pill cat-${category}`, `${catInfo.label}${providerName ? ` · ${providerName}` : kindLabel ? ` · ${kindLabel}` : ""}`);
  const statusPill = node("span", `lifecycle-pill status-${lifecycle}`, objects[lifecycle] ?? lifecycle);
  meta.append(catPill, statusPill);
  if (canSwitchRouting) {
    const switchLabel = pendingTarget
      ? `撤销：拟改${geometryCategoryInfo[pendingTarget].label}`
      : category === "image_to_3d" ? "改用程序化" : "改用图生 3D";
    const switchBtn = button(switchLabel, event => {
      event.stopPropagation();
      toggleModelRouting(model);
    }, `quiet model-ref-switch-btn${pendingTarget ? " is-pending" : ""}`);
    meta.append(switchBtn);
  }
  if (mode === "inline" && onInspectModal) {
    const compareBtn = button(model.model || lifecycle === "built" ? "对比 3D 与参考图" : "放大查看参考关联", event => {
      event.stopPropagation();
      onInspectModal();
    }, "quiet model-ref-compare-btn");
    meta.append(compareBtn);
  }
  panel.append(meta);

  if (model.description) panel.append(node("p", "model-ref-desc", model.description));
  if (model.assetReason && model.assetReason !== model.description) {
    panel.append(node("p", "difference-meta", `建模方式依据：${model.assetReason}`));
  }

  const links = model.referenceLinks ?? [];
  const defaultRef = model.referenceCrop?.reference && links.some(link => link.reference === model.referenceCrop.reference)
    ? model.referenceCrop.reference
    : links.find(link => link.reference === "reference")?.reference ?? links[0]?.reference;
  let activeRef = defaultRef;
  let activePartId;

  if (links.length) {
    const refSection = node("section", "model-ref-section");
    const headingRow = node("div", "model-ref-section-head");
    headingRow.append(node("h4", "", `参考图关联（出现在 ${links.length} 张参考图）`));
    refSection.append(headingRow);

    const tabs = node("div", "coverage-tabs");
    const visualGrid = node("div", "model-ref-visual");
    const stageHolder = node("div", "model-ref-stage");
    const sideHolder = node("div", "model-ref-side");
    visualGrid.append(stageHolder, sideHolder);
    refSection.append(tabs, visualGrid);

    const partsSection = node("div", "model-ref-parts");
    let overlayApi;
    let renderToken = 0;

    function renderSelectedRef() {
      renderToken += 1;
      const currentToken = renderToken;
      const link = links.find(item => item.reference === activeRef) ?? links[0];
      const viewMeta = referenceViews?.get(link.reference);
      const focusRegions = normalizeFocusRegions({
        box: link.box,
        polygon: link.polygon,
        regions: link.regions,
      });
      tabs.replaceChildren();
      if (links.length > 1) {
        for (const item of links) {
          const isCrop = model.referenceCrop?.reference === item.reference;
          const tab = button(`${referenceLabel(item.reference)}${isCrop ? " · 裁图" : ""}`, event => {
            event.stopPropagation();
            activeRef = item.reference;
            activePartId = undefined;
            renderSelectedRef();
          }, "coverage-tab");
          tab.setAttribute("aria-selected", String(item.reference === link.reference));
          tabs.append(tab);
        }
      }
      const partsInView = (model.parts ?? []).flatMap(part => {
        const match = part.references?.find(ref => ref.reference === link.reference);
        return match ? [{ id: part.id, label: part.label, box: match.box, polygon: match.polygon }] : [];
      });
      overlayApi = createReferenceOverlay({
        imageUrl: viewMeta?.url,
        alt: `${model.label}在${referenceLabel(link.reference)}中的位置`,
        mode: "focus",
        focusRegion: {
          box: link.box,
          polygon: link.polygon,
          regions: focusRegions,
          cropBox: link.cropBox || (model.referenceCrop?.reference === link.reference ? model.referenceCrop.box : undefined),
          buildCategory: category,
          sceneRole: model.sceneRole,
        },
        parts: partsInView,
        onOpenZoom: mode === "inline" ? onInspectModal : undefined,
      });
      stageHolder.replaceChildren(overlayApi.element);

      sideHolder.replaceChildren();
      const metaList = node("div", "model-ref-meta-list");
      const locBits = [referenceLabel(link.reference)];
      if (link.layer) locBits.push(layerLabels[link.layer] ?? link.layer);
      if (link.distinctIdentity) locBits.push("独立主体");
      if (focusRegions.some(r => r.polygon?.length >= 3)) locBits.push("多边形轮廓");
      if (focusRegions.length > 1) locBits.push(`${focusRegions.length} 处分离区域`);
      metaList.append(node("p", "model-ref-loc", locBits.join(" · ")));
      if (link.traits) metaList.append(node("p", "model-ref-traits", link.traits));
      sideHolder.append(metaList);

      const hasMatchingCrop = Boolean(model.referenceCrop?.url && model.referenceCrop.reference === link.reference);
      if (model.referenceCrop?.url) {
        const cropBox = node("figure", "model-ref-crop");
        const cropImg = node("img");
        cropImg.src = model.referenceCrop.url;
        cropImg.alt = `${model.label} 图生 3D 输入裁图`;
        cropBox.append(
          cropImg,
          node("figcaption", "", `图生 3D 输入裁图（${referenceLabel(model.referenceCrop.reference)}）`),
        );
        sideHolder.append(cropBox);
      }
      if (!hasMatchingCrop && viewMeta?.url && focusRegions.length) {
        const cutoutBox = node("figure", "model-ref-cutout is-loading");
        const cutoutCaption = node("figcaption", "", "正在提取参考图抠图…");
        cutoutBox.append(cutoutCaption);
        sideHolder.append(cutoutBox);
        void extractReferenceCutout(viewMeta.url, focusRegions, category).then(cutout => {
          if (currentToken !== renderToken || !cutoutBox.isConnected) return;
          if (!cutout) {
            cutoutBox.remove();
            return;
          }
          cutoutBox.classList.remove("is-loading");
          cutoutBox.dataset.cutoutType = cutout.isPolygon ? "polygon" : "box";
          const imgWrap = node("div", "model-ref-cutout-canvas");
          const cutoutImg = node("img");
          cutoutImg.src = cutout.url;
          cutoutImg.alt = `${model.label} ${cutout.isPolygon ? "参考图多边形抠图" : "参考图区域提取"}`;
          imgWrap.append(cutoutImg);
          const captionText = cutout.isPolygon
            ? `参考图多边形抠图${cutout.regionCount > 1 ? `（${cutout.regionCount} 处）` : ""}`
            : `参考图区域提取${cutout.regionCount > 1 ? `（${cutout.regionCount} 处）` : ""}`;
          cutoutCaption.textContent = captionText;
          if (mode === "inline") {
            imgWrap.classList.add("is-zoomable");
            imgWrap.title = "点击放大查看抠图";
            imgWrap.addEventListener("click", event => {
              event.stopPropagation();
              inspect({
                title: `${model.label} · ${captionText}`,
                note: `${referenceLabel(link.reference)}${link.traits ? ` — ${link.traits}` : ""}`,
                image: cutout.url,
              });
            });
          }
          cutoutBox.replaceChildren(imgWrap, cutoutCaption);
        });
      }
      if (activePartId) overlayApi.setActivePart(activePartId);
    }

    if (model.parts?.length) {
      partsSection.append(node("h5", "", `包含子部件（${model.parts.length}）`));
      const partList = node("div", "model-part-list");
      const partDesc = node("p", "difference-meta");
      const partButtons = [];
      for (const part of model.parts) {
        const btn = button(`${part.label} · ${objects[part.status] ?? part.status}`, event => {
          event.stopPropagation();
          activePartId = activePartId === part.id ? undefined : part.id;
          for (const item of partButtons) item.el.setAttribute("aria-pressed", String(item.id === activePartId));
          overlayApi?.setActivePart(activePartId);
          focusLiveStageNode(activePartId ?? model.id);
          partDesc.textContent = activePartId ? (part.description || "") : "";
        }, "model-part-chip");
        btn.setAttribute("aria-pressed", "false");
        btn.addEventListener("mouseenter", () => {
          overlayApi?.setActivePart(part.id);
          hoverLiveStageNode(part.id);
        });
        btn.addEventListener("mouseleave", () => {
          overlayApi?.setActivePart(activePartId);
          hoverLiveStageNode(undefined);
        });
        partButtons.push({ id: part.id, el: btn });
        partList.append(btn);
      }
      partsSection.append(partList, partDesc);
      refSection.append(partsSection);
    }
    renderSelectedRef();
    panel.append(refSection);
  } else {
    panel.append(node("p", "difference-meta", "当前参考图中暂无此模型的定位框（可能由整体环境或文本描述补充）。"));
  }

  if (model.relations?.length) {
    const relSection = node("section", "model-ref-section");
    relSection.append(node("h4", "", "空间与结构关联"));
    const relList = node("ul", "model-rel-list");
    for (const rel of model.relations) {
      const li = node("li");
      if (rel.peers?.length) {
        const peers = node("div", "model-rel-peers");
        for (const peer of rel.peers) {
          const peerBtn = button(peer.label, event => {
            event.stopPropagation();
            onJumpNode?.(peer.id);
          }, "model-peer-btn");
          peers.append(peerBtn);
        }
        li.append(peers);
      }
      li.append(node("p", "", rel.description));
      relList.append(li);
    }
    relSection.append(relList);
    panel.append(relSection);
  }

  if (model.preflight || model.evidence) {
    const health = node("section", "model-ref-section model-preflight");
    health.append(node("h4", "", "模型体检与生成记录"));
    if (model.preflight) {
      const stats = [];
      if (Number.isFinite(model.preflight.polygonCount)) stats.push(`${model.preflight.polygonCount.toLocaleString()} 面`);
      if (Number.isFinite(model.preflight.meshCount)) stats.push(`${model.preflight.meshCount} 网格`);
      if (typeof model.preflight.isWatertight === "boolean") {
        const ratio = Number.isFinite(model.preflight.openBoundaryRatio)
          ? `（开放边 ${(model.preflight.openBoundaryRatio * 100).toFixed(1)}%）` : "";
        stats.push(model.preflight.isWatertight ? "封闭水密" : `非完全封闭${ratio}`);
      }
      if (stats.length) {
        const badge = node("p", `preflight-stats${model.preflight.isWatertight === false ? " has-warning" : ""}`, stats.join(" · "));
        health.append(badge);
      }
    }
    if (model.evidence) health.append(node("p", "difference-meta", model.evidence));
    panel.append(health);
  }

  return panel;
}

function geometryRow(stage, structuralPreview, activity, open, previous, original, key, lane) {
  const group = node("section", "row");
  const models = stage.objects ?? [];
  const hasRevisionRoles = models.some(model => model.revisionRole);
  const built = models.filter(model => model.status === "built").length;
  const generated = models.filter(model => model.status !== "built" && model.progress === "generated").length;
  const building = models.filter(model => model.status !== "built" && model.progress === "building").length;
  const modifiedCount = models.filter(model => model.revisionRole === "modified").length;
  const unchangedCount = models.length - modifiedCount;
  const sceneModel = structuralPreview?.glb;
  const frame = node("article", `node phase geometry-stage${activity ? " current" : ""}${hasRevisionRoles ? " revision-branch" : ""}`);
  frame.setAttribute("aria-label", "几何阶段");
  const hasCategories = models.some(model => model.buildCategory || model.assetKind || model.provider || model.referenceCrop);
  const proceduralPriority = item => {
    if (item.assetKind === "procedural_architecture" || item.sceneRole === "architecture") return 0;
    if (item.sceneRole === "subject") return 1;
    if (item.sceneRole === "detail_dressing") return 2;
    if (item.sceneRole === "terrain") return 3;
    if (item.assetKind === "procedural_scatter" || item.sceneRole === "scatter_layer") return 4;
    if (item.sceneRole === "background_envelope") return 5;
    if (item.sceneRole === "volume_effect" || item.status === "effect_only") return 6;
    return 3;
  };
  const imageTo3D = models.filter(model => modelBuildCategory(model) === "image_to_3d");
  const procedural = models.filter(model => modelBuildCategory(model) === "procedural")
    .sort((a, b) => proceduralPriority(a) - proceduralPriority(b));
  const coverageViews = buildGeometryCoverageViews(stage, models);
  const referenceViews = resolveReferenceViews(stage);
  const hasCoverage = coverageViews.length > 0;
  const visibleCount = hasRevisionRoles && modifiedCount > 0 ? modifiedCount : models.length;
  frame.style.setProperty("--geometry-columns", Math.min(4, Math.max(2, hasCoverage ? Math.max(visibleCount, 4) : visibleCount)));

  const progressParts = models.length ? [`已构建 ${built} / ${models.length}`] : ["场景结构"];
  if (generated) progressParts.push(`待组装 ${generated}`);
  if (building) progressParts.push(`生成中 ${building}`);
  const subtitle = hasRevisionRoles && modifiedCount > 0 ? `本次修改 ${modifiedCount} 项` : hasRevisionRoles ? `修改 ${modifiedCount} 项` : progressParts.join(" · ");
  stageHeading(frame, "model", stages.geometry, subtitle, activity, open, key);
  markForming(frame, activity);
  const budget = budgetDisplay(stage);
  if (budget) frame.append(budget);
  const isCurrentStage = key === activeRowKey();
  if (isCurrentStage) {
    const questionBar = buildStageQuestionBar(activity);
    if (questionBar) frame.append(questionBar);
  }
  if (isCurrentStage && stage.ready && stage.status === "awaiting_review" && !state?.busy && !example) {
    const decisionBar = node("div", "geometry-decision-bar is-pointer");
    decisionBar.addEventListener("click", event => event.stopPropagation());
    decisionBar.append(node("span", "geometry-decision-note", "几何阶段无需人工确认，将自动进入构图阶段更新白模并统一评估确认。"));
    const continueBtn = button("继续进入构图", () => triggerAgentRetry(), "primary");
    decisionBar.append(continueBtn);
    frame.append(decisionBar);
  } else if (isCurrentStage && !stage.ready && !state?.busy && !example && state?.connected && !activity?.asksUser && stage.purpose !== "delivery") {
    const fbBar = node("div", "stage-decision-bar stage-feedback-only");
    fbBar.addEventListener("click", event => event.stopPropagation());
    const feedbackBtn = button("提交用户反馈", () => toggleInlineStageFeedback(fbBar, stage, feedbackBtn), "quiet");
    feedbackBtn.setAttribute("aria-expanded", "false");
    fbBar.append(feedbackBtn);
    frame.append(fbBar);
  }
  if (stage.error && stage.purpose !== "delivery") {
    const detail = agentText(stage.error);
    frame.append(node("p", "inline-message", state?.busy
      ? "Blender 脚本报错，Agent 正在自动检查修复。"
      : detail ? `场景操作失败：${detail}` : "场景操作失败。"));
    if (state?.busy && detail) frame.append(node("p", "difference-meta", detail));
  } else if (stage.previewError && stage.purpose !== "delivery" && !hasGlb(stage)) {
    frame.append(node("p", "difference-meta", `3D 白模预览暂未生成：${agentText(stage.previewError)}`));
  }

  if (hasCategories || hasCoverage) {
    const summaryBar = node("div", "geometry-summary-bar");
    if (hasCategories) {
      const i23dReady = imageTo3D.filter(m => m.status === "built" || m.progress === "generated").length;
      const procReady = procedural.filter(m => m.status === "built").length;
      summaryBar.append(
        node("span", "geometry-cat-pill cat-image_to_3d", `图生 3D · ${i23dReady}/${imageTo3D.length}`),
        node("span", "geometry-cat-pill cat-procedural", `程序化 · ${procReady}/${procedural.length}`),
      );
    }
    if (hasCoverage) {
      const mapped = stage.referenceCoverage?.mappedCount ?? new Set(coverageViews.flatMap(v => v.regions.map(r => r.nodeId))).size;
      const total = stage.referenceCoverage?.totalObjects ?? models.length;
      summaryBar.append(node("span", "geometry-cat-pill cat-coverage", `参考图覆盖 ${mapped}/${total}`));
      const unmapped = stage.referenceCoverage?.unmappedNodeIds?.length ?? Math.max(0, total - mapped);
      if (unmapped > 0) summaryBar.append(node("span", "geometry-cat-pill cat-warning", `未标注 ${unmapped} 项`));
    }
    frame.append(summaryBar);
  }

  let ui = geometryUiState.get(key);
  if (!ui) {
    ui = { view: coverageViews[0]?.reference ?? "reference", filter: "all", showBackdrop: false, collapsed: false };
    geometryUiState.set(key, ui);
  }

  const cardByNodeId = new Map();
  let coverageExplorer;

  function highlightNode(nodeId, fromCard = false) {
    for (const [id, el] of cardByNodeId) el.classList.toggle("is-highlighted", id === nodeId);
    if (fromCard) coverageExplorer?.setHighlight?.(nodeId);
    hoverLiveStageNode(nodeId);
  }

  function focusAndOpenNode(nodeId) {
    const card = cardByNodeId.get(nodeId);
    focusLiveStageNode(nodeId);
    if (!card) return;
    openCardDetails({ key: `${key}:object:${nodeId}` }, false);
    requestAnimationFrame(() => card.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  }
  if (lane === activeLane()) {
    activeGeometryFocusHandler = nodeId => {
      const direct = models.find(m => m.id === nodeId);
      const owner = direct ?? models.find(m => m.parts?.some(p => p.id === nodeId));
      const targetId = owner?.id ?? nodeId;
      highlightNode(targetId, true);
      focusAndOpenNode(targetId);
    };
  }

  if (hasCoverage) {
    const coverageBox = node("section", "geometry-coverage");
    coverageBox.addEventListener("click", event => event.stopPropagation());
    const coverageHead = node("div", "geometry-coverage-head");
    const headingGroup = node("div", "geometry-coverage-title");
    headingGroup.append(
      node("strong", "", "参考图建模范围"),
      node("span", "", "青色 = 图生 3D · 紫色 = 程序化 · 绿色 = 地形 · 虚线 = 待构建"),
    );
    const collapseBtn = button(ui.collapsed ? "展开标注" : "收起", () => {
      ui.collapsed = !ui.collapsed;
      coverageBody.hidden = ui.collapsed;
      collapseBtn.textContent = ui.collapsed ? "展开标注" : "收起";
      wire();
    }, "quiet coverage-collapse-btn");
    coverageHead.append(headingGroup, collapseBtn);
    const coverageBody = node("div", "geometry-coverage-body");
    coverageBody.hidden = Boolean(ui.collapsed);
    coverageExplorer = buildCoverageExplorer({
      views: coverageViews,
      models,
      ui,
      onSelectNode: focusAndOpenNode,
      onHoverNode: id => highlightNode(id, false),
      onExpand: () => inspect({
        title: "参考图建模范围",
        note: `共 ${models.length} 个计划建模对象（图生 3D ${imageTo3D.length} · 程序化 ${procedural.length}）`,
        coverageMap: { views: coverageViews, models, ui: { ...ui }, onSelectNode: focusAndOpenNode },
      }),
    });
    coverageBody.append(coverageExplorer);
    coverageBox.append(coverageHead, coverageBody);
    frame.append(coverageBox);
  }

  // Prune any pending routing override that the backend plan has already satisfied.
  for (const model of models) {
    if (pendingRoutingChanges.get(model.id) === modelBuildCategory(model)) {
      pendingRoutingChanges.delete(model.id);
    }
  }
  const activePending = models.filter(model => pendingRoutingChanges.has(model.id));
  if (activePending.length && state?.phase === "geometry" && lane === activeLane() && !example) {
    const bar = node("div", "geometry-routing-bar");
    bar.addEventListener("click", event => event.stopPropagation());
    const toProc = activePending.filter(m => pendingRoutingChanges.get(m.id) === "procedural").map(m => m.label);
    const toI23d = activePending.filter(m => pendingRoutingChanges.get(m.id) === "image_to_3d").map(m => m.label);
    const parts = [];
    if (toProc.length) parts.push(`${toProc.join("、")} → 程序化`);
    if (toI23d.length) parts.push(`${toI23d.join("、")} → 图生 3D`);
    const summary = node("span", "geometry-routing-summary", `已调整 ${activePending.length} 项构建方式：${parts.join("；")}`);
    const controls = node("div", "geometry-routing-actions");
    const cancelBtn = button("撤销", () => {
      for (const m of activePending) pendingRoutingChanges.delete(m.id);
      render();
    }, "quiet");
    const applyBtn = button(state.busy ? "Agent 处理中…" : "发送给 Agent 执行", () => {
      const changes = activePending.map(m => ({
        nodeId: m.id, label: m.label, category: pendingRoutingChanges.get(m.id),
        ...(m.sceneRole ? { sceneRole: m.sceneRole } : {}),
      }));
      applyBtn.disabled = true;
      for (const m of activePending) pendingRoutingChanges.delete(m.id);
      render();
      void act({ action: "apply_routing", changes });
    }, "primary");
    applyBtn.disabled = Boolean(state.busy);
    controls.append(cancelBtn, applyBtn);
    bar.append(summary, controls);
    frame.append(bar);
  }

  const cards = node("div", "geometry-cards");
  const oldCards = new Map([...previous?.querySelectorAll("[data-geometry-id]") ?? []].map(card => [card.dataset.geometryId, card.dataset.lifecycle]));
  const targets = new Map();
  const originalTargets = new Map();
  const standaloneTargets = [];
  const inspectSequence = [];
  const originalPreview = original && geometryPreview(original.stage, laneStages(original.lane)?.composition, false);
  const originalObjects = new Map((original?.stage.objects ?? []).map(item => [item.id, item]));
  const originalIds = new Set((original?.stage.objects ?? []).filter(item => item.status === "built").map(item => item.id));

  function buildGeometryTile(model) {
    const lifecycle = model.progress ?? model.status;
    const category = modelBuildCategory(model);
    const role = model.revisionRole;
    const originalObj = originalObjects.get(model.id);
    const branchHasEdits = !stage.revision || (stage.revision.spent ?? 0) > 0;
    const isBranchWorking = Boolean(isCurrentStage && (activity?.kind === "working" || stage.job === "running" || stage.job === "queued"));
    const isModifying = role === "modified" && (lifecycle === "building" || (isBranchWorking && stage.status === "edit"));
    const revisedDone = role === "modified" && !isModifying && branchHasEdits && model.status === "built" &&
      (stage.iteration > (original?.stage.iteration ?? 0) || stage.status === "review" || stage.status === "awaiting_review");
    const complete = lifecycle === "built" || lifecycle === "generated";
    const ownBuiltPreview = Boolean(sceneModel && model.status === "built" && lifecycle !== "building");
    const canInheritOriginal = role === "unchanged" || (role === "modified" && !branchHasEdits);
    const inheritedPreview = Boolean(!ownBuiltPreview && canInheritOriginal &&
      (model.status === "built" || originalIds.has(model.id)) && lifecycle !== "building" &&
      originalPreview?.glb && originalIds.has(model.id));
    const builtPreview = ownBuiltPreview || inheritedPreview;
    const effectiveGlb = ownBuiltPreview ? sceneModel : inheritedPreview ? originalPreview.glb : undefined;
    const assetModel = !builtPreview && model.model && lifecycle !== "building" ? model.model : undefined;
    const structVer = structuralPreview ? stageVersion(structuralPreview.phase === "composition" ? (laneStages(lane)?.composition ?? stage) : stage, structuralPreview.iteration, lane) : undefined;
    const curStageVer = stageVersion(stage, stage.iteration, lane);
    const origStageVer = originalPreview ? stageVersion(original?.stage ?? stage, originalPreview.iteration, original?.lane) : undefined;
    const sourceNote = ownBuiltPreview ? (structuralPreview.phase === "composition"
      ? `预览来自第 ${structVer} 版构图白模`
      : structuralPreview.isFallbackGlb
        ? `暂用几何第 ${structVer} 版预览（第 ${curStageVer} 版更新中）`
        : `几何第 ${structVer} 版`)
      : inheritedPreview ? `沿用原版 · 第 ${origStageVer} 版几何预览`
      : assetModel ? "已生成 3D 资产预览" : undefined;
    const cardSubtitle = role === "unchanged" ? "沿用原版"
      : role === "modified" ? (isModifying ? "修改中…" : revisedDone ? "已修改" : "待修改")
      : (objects[lifecycle] ?? lifecycle);
    const unavailableText = lifecycle === "building"
      ? "资产正在生成，3D 预览尚未就绪"
      : model.status === "built" && stage.jobKind === "preview" && ["queued", "running"].includes(stage.job)
        ? "模型已构建，正在导出 3D 预览…"
        : model.status === "built"
          ? "模型已构建，正在等待 3D 预览导出"
          : "此资产的 3D 预览尚未就绪";
    const hasRefInfo = Boolean(model.referenceLinks?.length || model.referenceCrop || model.parts?.length || model.relations?.length || model.preflight || model.buildCategory);
    const canSwitchRouting = canSwitchModelRouting(model, stage, lane);
    const pendingTarget = pendingRoutingChanges.get(model.id);
    const referenceAssociation = hasRefInfo ? {
      model,
      referenceViews,
      unavailable: unavailableText,
      canSwitchRouting,
      onJumpNode: focusAndOpenNode,
    } : undefined;
    const fallbackThumb = canInheritOriginal ? originalObj?.thumbnail : undefined;
    const cachedThumb = lifecycle !== "building" ? (model.thumbnail || fallbackThumb) : undefined;
    const tileUrl = cachedThumb || (!builtPreview && !assetModel ? (model.url || model.referenceCrop?.url) : undefined);
    const navIndex = inspectSequence.length;
    const navContext = { items: inspectSequence, index: navIndex };
    const modelNodeIds = [...new Set([model.id, ...(model.parts ?? []).map(part => part.id).filter(Boolean)])];
    const inspectPayload = {
      title: model.label,
      note: [model.description, role === "unchanged" ? "本次分支未修改，沿用原版几何" : role === "modified" ? "本次分支修改对象" : undefined, sourceNote].filter(Boolean).join(" · ") || cardSubtitle,
      model: builtPreview ? effectiveGlb : assetModel,
      sample: model.sample,
      nodeId: builtPreview ? model.id : undefined,
      nodeIds: builtPreview ? modelNodeIds : undefined,
      baseline: originalPreview?.glb && originalIds.has(model.id) && role !== "unchanged" ? {
        model: originalPreview.glb, nodeId: model.id, nodeIds: modelNodeIds, iteration: originalPreview.iteration,
        displayVersion: origStageVer,
        note: `修正前 · 第 ${origStageVer} 版`,
      } : undefined,
      referenceAssociation,
    };
    inspectSequence.push(inspectPayload);
    const tileObj = {
      name: model.label, subtitle: cardSubtitle, wired: false, key: `${key}:object:${model.id}`,
      detail: [model.description, role === "unchanged" ? "本次分支未修改，沿用原版几何" : role === "modified" ? "本次分支修改对象" : undefined, sourceNote].filter(Boolean).join(" · "),
      model: inspectPayload.model,
      nodeId: inspectPayload.nodeId,
      nodeIds: inspectPayload.nodeIds,
      baseline: inspectPayload.baseline,
      unavailable: unavailableText,
      sample: model.sample,
      ...(tileUrl ? { url: tileUrl, kind: "photo" } : {}),
      ...(referenceAssociation ? { referenceAssociation } : {}),
      navigation: navContext,
    };
    if (referenceAssociation) {
      referenceAssociation.onInspectModal = () => inspect({
        ...inspectPayload,
        navigation: navContext,
      });
    }
    const card = tile(tileObj);
    card.classList.add("geometry-object");
    card.dataset.geometryId = model.id;
    card.dataset.lifecycle = lifecycle;
    if (hasCategories) card.dataset.category = category;
    if (hasCategories || model.referenceLinks?.length) {
      const tags = node("div", "geometry-tile-tags");
      if (hasCategories) {
        const providerShort = providerDisplayName(model.provider);
        const kindTag = category === "image_to_3d"
          ? (providerShort || assetKindLabels[model.assetKind] || "图生 3D")
          : (assetKindLabels[model.assetKind] || "程序化");
        tags.append(node("span", `geometry-mini-tag cat-${category}`, kindTag));
      }
      if (model.referenceLinks?.length) {
        const refTagText = model.referenceCrop?.reference
          ? `${referenceLabel(model.referenceCrop.reference).replace("参考图", "图")}裁图`
          : model.referenceLinks.length === 1
            ? referenceLabel(model.referenceLinks[0].reference).replace("主参考图", "主图").replace("参考图 ", "图")
            : `${model.referenceLinks.length}张参考图`;
        tags.append(node("span", "geometry-mini-tag cat-ref", refTagText));
      }
      card.querySelector(".tile-trigger")?.append(tags);
    }
    if (canSwitchRouting && hasCategories) {
      const switchBar = node("div", "geometry-tile-switch");
      const btnText = pendingTarget
        ? `拟改${geometryCategoryInfo[pendingTarget].label}（撤销）`
        : category === "image_to_3d" ? "改用程序化" : "改用图生 3D";
      const switchBtn = button(btnText, event => {
        event.stopPropagation();
        toggleModelRouting(model);
      }, `geometry-switch-btn${pendingTarget ? " is-pending" : ""}`);
      switchBar.append(switchBtn);
      card.append(switchBar);
      if (pendingTarget) card.classList.add("has-routing-override");
    }
    if (role) {
      card.dataset.revisionRole = role;
      if (role === "modified") {
        const pillText = isModifying ? "修改中" : revisedDone ? "已修改" : "需修改";
        const pill = node("span", `revision-pill modified${isModifying ? " is-modifying" : revisedDone ? " is-done" : ""}`);
        if (isModifying) pill.append(node("i", "revision-pill-dot"));
        pill.append(node("span", "", pillText));
        card.append(pill);
      }
    }
    if (isModifying) {
      card.classList.add("is-modifying");
      card.setAttribute("aria-busy", "true");
    }
    if (lifecycle === "building") {
      card.setAttribute("aria-busy", "true");
      if (!oldCards.has(model.id)) card.classList.add("geometry-entering");
    }
    if (complete && !role) {
      const mark = node("span", "geometry-complete", "✓");
      mark.setAttribute("aria-hidden", "true");
      card.append(mark);
      if (previous && oldCards.get(model.id) !== lifecycle) card.classList.add("geometry-settled");
    }
    const setThumbSpinner = (display, labelText, stateName) => {
      display.classList.add("is-thumb-loading");
      display.dataset.thumbState = stateName;
      display.title = labelText;
      const wrap = node("div", "thumb-loading-state");
      const ring = node("span", "thumb-spinner");
      ring.setAttribute("aria-hidden", "true");
      wrap.append(ring, node("span", "thumb-loading-label", labelText));
      display.replaceChildren(wrap);
    };
    const display = card.querySelector(".media");
    if (cachedThumb) {
      const thumbImg = display.querySelector("img");
      if (thumbImg) thumbImg.classList.add("cached-thumb");
      display.title = sourceNote || `${model.label} 几何缩略图`;
    } else if (ownBuiltPreview) {
      setThumbSpinner(display, "加载缩略图…", "loading");
      display.title = sourceNote || `第 ${structVer ?? structuralPreview.iteration} 版几何预览`;
      targets.set(model.id, { display, label: model.label, nodeIds: modelNodeIds });
    } else if (inheritedPreview) {
      setThumbSpinner(display, "加载缩略图…", "loading");
      display.title = sourceNote;
      originalTargets.set(model.id, { display, label: model.label, nodeIds: modelNodeIds });
    } else if (assetModel) {
      setThumbSpinner(display, "加载缩略图…", "loading");
      display.title = sourceNote;
      standaloneTargets.push({ model: assetModel, display, label: model.label });
    } else if (!tileUrl && model.status === "built" && lifecycle !== "building") {
      const exportingPreview = Boolean(activity) && stage.jobKind === "preview" && ["queued", "running"].includes(stage.job);
      const activeBuilding = Boolean(activity && (state?.busy || ["queued", "running"].includes(stage.job)));
      if (exportingPreview) setThumbSpinner(display, "导出预览中…", "generating");
      else if (activeBuilding) setThumbSpinner(display, "预览生成中…", "generating");
      else display.title = "暂无 3D 缩略图";
    }
    card.addEventListener("mouseenter", () => highlightNode(model.id, true));
    card.addEventListener("mouseleave", () => highlightNode(undefined, true));
    cardByNodeId.set(model.id, card);
    return card;
  }

  function appendCategorySection(categoryKey, items) {
    if (!items.length) return;
    const info = geometryCategoryInfo[categoryKey];
    const head = node("div", `geometry-group-head cat-${categoryKey}`);
    head.dataset.geometryGroup = categoryKey;
    const readyCount = items.filter(m => m.status === "built" || (categoryKey === "image_to_3d" && m.progress === "generated")).length;
    const builtCount = items.filter(m => m.status === "built").length;
    const progressText = categoryKey === "image_to_3d"
      ? (builtCount === items.length ? `已构建 ${builtCount}/${items.length}` : `已就绪 ${readyCount}/${items.length}`)
      : `已构建 ${builtCount}/${items.length}`;
    head.append(
      node("span", "geometry-group-title", `${info.label}（${info.badge}）`),
      node("span", "geometry-group-count", `${items.length} 项 · ${progressText}`),
    );
    cards.append(head);
    for (const model of items) cards.append(buildGeometryTile(model));
  }

  if (hasCategories && !hasRevisionRoles) {
    appendCategorySection("image_to_3d", imageTo3D);
    appendCategorySection("procedural", procedural);
  } else if (hasRevisionRoles && modifiedCount > 0) {
    const modifiedModels = models.filter(m => m.revisionRole === "modified");
    const unchangedModels = models.filter(m => m.revisionRole !== "modified");
    for (const model of modifiedModels) cards.append(buildGeometryTile(model));
    if (unchangedModels.length) {
      const collapse = node("details", "geometry-unchanged-collapse");
      collapse.addEventListener("click", event => event.stopPropagation());
      collapse.append(node("summary", "", `其余 ${unchangedModels.length} 项沿用原版`));
      const grid = node("div", "geometry-unchanged-grid");
      for (const model of unchangedModels) grid.append(buildGeometryTile(model));
      collapse.append(grid);
      cards.append(collapse);
    }
  } else {
    for (const model of models) cards.append(buildGeometryTile(model));
  }

  const finishThumbLoading = (display, src, label) => {
    if (!display.isConnected) return;
    display.classList.remove("is-thumb-loading");
    delete display.dataset.thumbState;
    if (src) {
      const image = node("img");
      image.src = src;
      image.alt = label;
      display.replaceChildren(image);
    } else if (!display.querySelector("img")) {
      display.replaceChildren(icon("model"));
    }
  };
  if (targets.size) void previewModule()
    .then(module => module.objectThumbnails(structuralPreview.glb, [...targets.entries()].map(([id, item]) => ({ id, nodeIds: item.nodeIds }))))
    .then(thumbnails => {
      for (const [id, { display, label }] of targets) {
        finishThumbLoading(display, thumbnails.get(id), label);
      }
    }).catch(() => {
      for (const { display, label } of targets.values()) finishThumbLoading(display, undefined, label);
    });
  if (originalTargets.size && originalPreview?.glb) void previewModule()
    .then(module => module.objectThumbnails(originalPreview.glb, [...originalTargets.entries()].map(([id, item]) => ({ id, nodeIds: item.nodeIds }))))
    .then(thumbnails => {
      for (const [id, { display, label }] of originalTargets) {
        finishThumbLoading(display, thumbnails.get(id), label);
      }
    }).catch(() => {
      for (const { display, label } of originalTargets.values()) finishThumbLoading(display, undefined, label);
    });
  if (standaloneTargets.length) void previewModule()
    .then(async module => {
      for (const { model, display, label } of standaloneTargets) {
        if (!display.isConnected) continue;
        const src = await module.modelThumbnail(model).catch(() => undefined);
        finishThumbLoading(display, src, label);
      }
    }).catch(() => {
      for (const { display, label } of standaloneTargets) finishThumbLoading(display, undefined, label);
    });
  if (cards.children.length) {
    frame.append(cards);
    const scrollTop = previous?.querySelector(".geometry-cards")?.scrollTop;
    if (scrollTop) requestAnimationFrame(() => { cards.scrollTop = scrollTop; });
  } else frame.append(node("p", "geometry-empty", stage.revision?.active ? "本次修订基于现有几何" : "等待规划场景资产"));
  group.append(ports(frame));
  return group;
}
const sampleLabel = {
  layout: "灰盒布局", geometry: "场景结构", composition: "白模场景", materials: "材质预览", materials_base: "材质预览",
  lighting: "灯光预览", lighting_base: "灯光预览", appearance: "外观预览", final: "交付预览",
};
const phaseDescription = {
  layout: "快速建立 3D 粗体块布局、世界尺度与初始机位，为几何建模锚定尺寸与朝向。",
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

function stageMaxGlobalIteration(stage) {
  if (!stage) return undefined;
  const nums = [
    stage.iteration,
    stage.comparison?.iteration,
    stage.recommendation?.reviewedIteration,
    stage.decision?.reviewedIteration,
    stage.differences?.iteration,
  ].filter(v => Number.isFinite(v));
  return nums.length ? Math.max(...nums) : undefined;
}

function stageBaseIteration(stage, lane, refIter) {
  if (!state || !stage) return 0;
  const phase = stage.phase;
  const effectiveLane = lane ?? stage.revisionId ?? activeLane();
  if (effectiveLane && effectiveLane !== "main") {
    const branch = state.branches?.find(item => item.id === effectiveLane);
    if (branch && branch.targetPhase === phase && Number.isFinite(branch.openedAtIteration)) {
      return branch.openedAtIteration;
    }
  }
  const order = state.stageBudgets?.length
    ? state.stageBudgets.map(item => item.phase)
    : ["layout", "geometry", "composition", "materials_base", "lighting_base", "appearance", "final"];
  const phaseIndex = order.indexOf(phase);
  if (phaseIndex <= 0) return 0;
  const upperBound = Math.max(
    Number.isFinite(refIter) ? Number(refIter) : -Infinity,
    stageMaxGlobalIteration(stage) ?? -Infinity,
  );
  const visited = new Set();
  let curLane = effectiveLane || "main";
  let prevMax = 0;
  while (curLane && !visited.has(curLane)) {
    visited.add(curLane);
    const stagesMap = laneStages(curLane) ?? {};
    for (let i = 0; i < phaseIndex; i++) {
      const earlier = stagesMap[order[i]];
      const val = stageMaxGlobalIteration(earlier);
      if (val !== undefined && val <= upperBound && val > prevMax) prevMax = val;
    }
    if (curLane === "main") break;
    const br = state.branches?.find(item => item.id === curLane);
    if (br && Number.isFinite(br.sourceIteration) && order.indexOf(br.sourcePhase) < phaseIndex &&
        br.sourceIteration <= upperBound && br.sourceIteration > prevMax) {
      prevMax = br.sourceIteration;
    }
    curLane = br?.sourceBranchId ?? "main";
  }
  return prevMax;
}

function stageVersion(stage, globalIter = stage?.iteration, lane) {
  if (globalIter === undefined || globalIter === null || !Number.isFinite(Number(globalIter))) return undefined;
  const base = stageBaseIteration(stage, lane, Number(globalIter));
  const delta = Number(globalIter) - base;
  return delta > 0 ? delta : 1;
}

function stageEvidence(stage, structure, lane) {
  const diagnostic = materialDiagnostic(stage);
  const views = diagnostic && stage.render
    ? [{ name: "场景渲染图", url: stage.render }, ...(stage.views ?? [])]
    : stage.views;
  const ver = stageVersion(stage, stage.iteration, lane);
  return { title: stages[stage.phase], note: ver === undefined ? undefined : `第 ${ver} 版`,
    image: diagnostic?.url ?? stage.render, primaryLabel: diagnostic && "中性光材质检查",
    model: structure?.glb ?? stage.glb ?? stage.fallbackGlb?.url, sample: stage.sample, views, files: stage.files,
    delivery: stage.phase === "final" && stage.purpose === "delivery" && stage.glb ?
      { iteration: stage.iteration, assets: stage.previewAssets } : undefined };
}

function stageViewer(stage, lane) {
  if (!state?.sceneId || !stage?.glb || !["layout", "geometry", "composition", "final"].includes(stage.phase) ||
      !Number.isSafeInteger(stage.iteration)) return;
  return `/api/runs/${state.id}/viewer/${lane}/${stage.phase}/${stage.iteration}`;
}

function nextPhaseLabel(stage) {
  const decided = stage?.decision?.nextPhase;
  if (decided === "delivery") return "最终交付";
  if (decided && stages[decided]) return stages[decided];
  const order = state?.stageBudgets?.length
    ? state.stageBudgets.map(item => item.phase)
    : ["layout", "geometry", "composition", "materials_base", "lighting_base", "appearance", "final"];
  const index = order.indexOf(stage?.phase);
  const next = index >= 0 ? order[index + 1] : undefined;
  return next ? (stages[next] ?? next) : undefined;
}

function advanceStageLabel(stage) {
  if (stage?.phase === "final") return "确认最终交付";
  if (stage?.decision?.nextPhase && stage.decision.nextPhase === stage.phase) {
    return `确认本轮修订并复核${stages[stage.phase] ?? ""}`;
  }
  const next = nextPhaseLabel(stage);
  return next ? `进入${next}阶段` : "确认并进入下一阶段";
}

function stageRow(stage, activity, open, key, lane) {
  const { phase } = stage;
  const group = node("section", "row");
  const card = node("article", `node phase${activity ? " current" : ""}`);
  const evidence = stageEvidence(stage, undefined, lane);
  const image = evidence.image || stage.views?.find(view => view.name === "review-main.png")?.url;
  const previewLabel = evidence.primaryLabel ?? (isMaterialStage(phase) && image ? "场景渲染图" : sampleLabel[phase]);
  const hasPreview = image || stage.glb || stage.fallbackGlb?.url || stage.sample;
  const stageVer = stageVersion(stage, stage.iteration, lane);
  const subtitle = hasPreview && stageVer !== undefined ? `${previewLabel} · 第 ${stageVer} 版` :
    phase === "planning_patch" ? "审阅规划补丁" : "等待生成预览";
  stageHeading(card, phase === "composition" || phase === "layout" ? "model" : "photo", stages[phase], subtitle,
    activity ?? { kind: "done", text: "已完成" }, open, key);
  markForming(card, activity);
  const isCurrentStage = key === activeRowKey();
  if (phase !== "geometry") {
    const budget = budgetDisplay(stage);
    if (budget) card.append(budget);
    if (isCurrentStage) {
      const questionBar = buildStageQuestionBar(activity);
      if (questionBar) card.append(questionBar);
    }
  }
  if (phase === "layout" && stage.layoutAnchors?.nodes) {
    const anchorCount = Object.keys(stage.layoutAnchors.nodes).length;
    if (anchorCount > 0) {
      const bar = node("div", "branch-scope-bar");
      bar.append(node("span", "branch-scope-unchanged", `已锚定 ${anchorCount} 个对象的 3D 尺度与朝向`));
      if (stage.layoutAnchors.primaryCamera?.name) {
        bar.append(node("span", "branch-scope-unchanged", `主相机 ${stage.layoutAnchors.primaryCamera.name}`));
      }
      card.append(bar);
    }
  }
  const appliedFeedback = stageHumanFeedback(stage, lane);
  if (appliedFeedback) {
    const fbNote = buildAppliedFeedbackNote(appliedFeedback, { compact: true });
    if (fbNote) card.append(fbNote);
  }
  const branchInfo = lane && lane !== "main" ? state?.branches?.find(item => item.id === lane && item.targetPhase === phase) : undefined;
  if (branchInfo && (branchInfo.scope?.length || branchInfo.allowCameraEdit)) {
    const bar = node("div", "branch-scope-bar");
    const scopeList = branchInfo.scope ?? [];
    const modifiedParts = [...scopeList, ...(branchInfo.allowCameraEdit ? ["相机视角"] : [])];
    if (modifiedParts.length) {
      const label = modifiedParts.length > 2
        ? `修改 ${scopeList.length} 项${branchInfo.allowCameraEdit ? " + 相机" : ""}`
        : `修改：${modifiedParts.join("、")}`;
      const pill = node("span", "branch-scope-modified", label);
      pill.title = `已授权修改：${modifiedParts.join("、")}`;
      bar.append(pill);
    }
    if (phase === "composition") bar.append(node("span", "branch-scope-unchanged", "几何保持原版"));
    else if (branchInfo.unchangedScope?.length) bar.append(node("span", "branch-scope-unchanged", `未修改 ${branchInfo.unchangedScope.length} 项`));
    card.append(bar);
  }
  const isWorking = Boolean(activity?.kind === "working" || stage.job === "running" || stage.job === "queued");
  const hasImage = Boolean(image || stage.sample);
  const workingText = agentText(state?.activity || "").trim() || `正在生成${previewLabel}…`;
  if (hasPreview || isWorking) {
    const mediaFrame = node("div", `card-preview${isWorking ? " is-generating" : ""}`);
    const thumbnail = media({ url: image, sample: stage.sample, kind: "photo" }, previewLabel);
    const label = `查看${previewLabel}`;
    const preview = hasImage
      ? imagePreviewButton({ title: evidence.primaryLabel ?? evidence.title, note: evidence.note, image, imageSample: stage.sample }, thumbnail, "media-button", label)
      : detailsTrigger(button("", open, "media-button"));
    if (!hasImage) {
      preview.setAttribute("aria-label", label);
      preview.append(thumbnail);
    }
    mediaFrame.append(preview);
    if (isWorking) {
      if (!hasImage) {
        const overlay = node("div", "card-preview-generating");
        overlay.setAttribute("aria-hidden", "true");
        const spinner = node("span", "thumb-spinner");
        const title = node("span", "card-preview-generating-title", workingText.length > 22 ? `${workingText.slice(0, 22)}…` : workingText);
        const isFirstStageRound = Boolean(stage.allowance?.spent === 0 || (stage.revision?.active && stage.revision.spent === 0));
        const renderingVer = isFirstStageRound
          ? 1
          : (stage.iteration !== undefined ? Math.max(1, Number(stage.iteration) - stageBaseIteration(stage, lane, stage.iteration)) : 1);
        const sub = node("span", "card-preview-generating-sub", `第 ${renderingVer} 版渲染中，完成后自动更新`);
        overlay.append(spinner, title, sub);
        mediaFrame.append(overlay);
      } else {
        const pill = node("div", "card-preview-generating-pill");
        pill.setAttribute("aria-hidden", "true");
        pill.append(node("span", "thumb-spinner"), node("span", "", `正在更新${previewLabel}…`));
        mediaFrame.append(pill);
      }
    }
    if (stage.glb || stage.fallbackGlb?.url || stage.sample) mediaFrame.append(previewBadge({ ...evidence, viewer: stageViewer(stage, lane) }));
    card.append(mediaFrame);
  }
  if (isCurrentStage && stage.ready && stage.status === "awaiting_review" && !state?.busy && !example && phase !== "geometry") {
    const bar = node("div", "stage-decision-bar is-pointer");
    bar.addEventListener("click", event => event.stopPropagation());
    const gotoBtn = button("前往评估与决策 →", () => {
      const targetRow = savedRows.get(`${key}-comparison`)?.element;
      if (targetRow) {
        locate(targetRow);
        requestAnimationFrame(() => targetRow.querySelector("textarea")?.focus());
      } else {
        openWorkflowDetails({ lane, phase, comparison: true, key: `${key}-comparison` }, false);
      }
    }, "primary");
    bar.append(gotoBtn);
    card.append(bar);
  } else if (isCurrentStage && !stage.ready && !state?.busy && !example && state?.connected && !activity?.asksUser && phase !== "geometry" && stage.purpose !== "delivery") {
    const wrap = node("div", "stage-decision-wrap");
    wrap.addEventListener("click", event => event.stopPropagation());
    const bar = node("div", "stage-decision-bar");
    const feedbackBtn = button("提交用户反馈", () => toggleInlineStageFeedback(wrap, stage, feedbackBtn), "quiet");
    feedbackBtn.setAttribute("aria-expanded", "false");
    bar.append(feedbackBtn);
    wrap.append(bar);
    card.append(wrap);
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

function readableReviewRemark(evidence) {
  const remark = plainReviewRemark(evidence);
  const diagnostics = /\b(?:Measured error|Visual score|failed|IoU|Spearman|referenceChecks)\b|\b[\w-]+-mask\b|\b\w+_\w+\b|(?:^|[^\w])\.\d+\s*→|[<>]=/i;
  return remark.length <= 100 && /\p{Script=Han}/u.test(remark) && !diagnostics.test(remark) ? remark : "";
}

const gapSeverity = { blocker: "需要修正的差异", major: "明显差异", minor: "轻微差异" };

function gapReviewRemark(gap) {
  const view = gap.reference ? `${referenceLabel(gap.reference)}有` : "发现";
  const scope = (gap.scope ?? []).map(name => agentText(name)).filter(Boolean);
  const names = scope.slice(0, 3).map(name => `「${name}」`).join("、");
  const more = scope.length > 3 ? `等 ${scope.length} 个对象` : "";
  return `${view}一处${gapSeverity[gap.severity] ?? "差异"}${names ? `，涉及${names}${more}` : ""}。`;
}

function technicalReviewRecords(evidence) {
  const records = node("details", "review-records");
  records.append(node("summary", "", "查看技术检查记录"));
  const list = node("ul");
  for (const item of new Set(evidence.filter(Boolean))) list.append(node("li", "", item));
  records.append(list);
  return records;
}

function reviewSummary(stage) {
  const { decision } = stage;
  const issues = decision.checkpointIssues?.length ? decision.checkpointIssues : decision.issues ?? [];
  const reviewedIteration = decision.reviewedIteration ?? stage.iteration;
  const gaps = stage.differences?.iteration === reviewedIteration ? stage.differences?.gaps ?? [] : [];
  if (!issues.length && !gaps.length) return {};
  const summary = node("section", "review-summary");
  if (stage.iteration !== undefined && decision.reviewedIteration !== undefined && stage.iteration !== decision.reviewedIteration) {
    const shownVer = stageVersion(stage, stage.iteration);
    const revVer = stageVersion(stage, decision.reviewedIteration);
    summary.append(node("p", "review-version", `当前显示第 ${shownVer} 版。最近一次审阅的是第 ${revVer} 版。`));
  }
  const readable = ({ evidence, id }) => !id.startsWith("reference_check:") && readableReviewRemark(evidence);
  const views = issues.filter(issue => issue.id.startsWith("reference_view:") && readable(issue));
  if (views.length) {
    const list = node("dl", "review-views");
    for (const issue of views) {
      list.append(node("dt", "", referenceLabel(issue.id.split(":")[1])), node("dd", "", readable(issue)));
    }
    summary.append(list);
  } else {
    const remarks = gaps.length ? gaps.map(gap => readableReviewRemark(gap.observation) || gapReviewRemark(gap))
      : issues.filter(issue => !issue.id.startsWith("regression:")).map(readable);
    const findings = [...new Set(remarks.filter(Boolean))].slice(0, 3);
    if (findings.length) {
      const list = node("ul", "review-findings");
      findings.forEach(finding => list.append(node("li", "", finding)));
      summary.append(list);
    } else summary.append(node("p", "", "这一版和参考图还有差别。"));
  }
  const setback = issues.find(issue => issue.id.startsWith("regression:") && readable(issue) && /轮廓误差比第\s*\d+\s*轮增加/.test(issue.evidence));
  if (setback) summary.append(node("p", "review-note", readable(setback)));
  summary.append(node("p", "", "请对照预览，决定保留这版还是要求修改。"));
  const records = technicalReviewRecords([...issues.map(issue => issue.evidence || issue.id),
    ...gaps.flatMap(gap => [gap.observation, gap.correction])]);
  records.dataset.review = decision.reviewId ?? String(decision.reviewedIteration);
  return { summary, records };
}

function appendStageActions(card, stage, activity) {
  if (activity && stage.purpose === "delivery" && !hasGlb(stage) && !exporting(stage)) {
    const issue = exportMessage || (stage.exportIssue === "disk_full" ? "上次导出时磁盘空间不足。释放空间后可继续导出。" :
      stage.exportIssue === "failed" ? "上次导出未完成，可以从已审阅的版本继续。" : "");
    if (issue) card.append(node("p", "inline-message", issue));
  } else if (stage.error && stage.purpose !== "delivery") {
    const detail = agentText(stage.error);
    card.append(node("p", "inline-message", state.busy
      ? "场景操作失败，等待 Agent 检查。"
      : detail ? `场景操作失败：${detail}` : "场景操作失败。"));
    if (state.busy && detail) card.append(node("p", "difference-meta", detail));
  } else if (stage.previewError && stage.purpose !== "delivery" && !hasGlb(stage)) {
    card.append(node("p", "difference-meta", `3D 白模预览暂未生成：${agentText(stage.previewError)}`));
  }
  const actions = node("div", "action-line");
  let records;
  const hasConnError = Boolean(state.error && !state.connected && !state.busy && state.status !== "connecting" && !example);
  if ((hasConnError || (stage.error && stage.purpose !== "delivery" && !stage.ready && !example && !state.connected && state.sceneId && !state.busy && state.status !== "connecting"))) {
    if (hasConnError && !stage.error) {
      card.append(node("p", "inline-message", agentText(state.error)));
    }
    actions.append(button(state.sceneId ? "重试连接并继续" : "重新连接", () => triggerAgentRetry(), "primary"));
  }
  if (activity?.canContinue) {
    const label = stage.status === "review" ? (state.connected ? "重新盲审并继续" : "重连并重新盲审") : "继续执行";
    const cont = button(label, () => {
      if (cont.disabled || state.busy) return;
      cont.disabled = true;
      void act({ action: "continue" }).finally(() => { cont.disabled = false; });
    }, "primary");
    actions.append(cont);
  }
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
  if (stage.ready && activity && stage.phase === "geometry") {
    card.append(node("p", "difference-meta", "几何阶段无需人工确认，评估完成后会自动进入构图阶段更新白模并统一确认。"));
    if (!state.busy && !example && !activity.canContinue) {
      actions.append(button("继续进入构图", () => triggerAgentRetry(), "primary"));
    }
  } else if (stage.ready && activity) {
    if (stage.decision) {
      const explanation = reviewSummary(stage);
      if (explanation.summary) card.append(explanation.summary);
      records = explanation.records;
    }
    const confirm = button(stage.decision ? "保留这版并继续" : "确认构图", () => void review(stage, true), "primary");
    const reviewLocked = !example && !state.connected;
    confirm.disabled = state.busy || reviewLocked;
    const modify = button("要求修改", () => showFeedback(actions, stage));
    modify.disabled = confirm.disabled;
    if (reviewLocked) {
      card.append(node("p", "inline-message", state.status === "connecting" ? "正在重连 Agent…" : "审阅需要连接 Agent"));
      if (state.sceneId && !state.busy && state.status !== "connecting") {
        actions.append(button("重连 Agent 继续", () => void act({ action: "resume" }), "primary"));
      }
    }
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
      if (assessment && !example) {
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
  if (assessment && !example && stage.modification === "scoped" && stage.recommendation?.availableTargets?.length) {
    const form = buildBranchRevisionForm({
      stage,
      recommendation: stage.recommendation,
      assessment,
      onCancel: () => actions.replaceChildren(...previous),
    });
    actions.replaceChildren(form);
    form.querySelector("select, input[type=number]")?.focus();
    return;
  }
  const form = node("form", "feedback-form");
  const field = node("textarea");
  field.rows = 3;
  field.maxLength = 4000;
  if (assessment) {
    const source = `Agent 会按第 ${stageVersion(stage, assessment.iteration)} 版的评估反馈继续迭代，完成后停下来等你审阅。`;
    form.append(node("p", "", source));
    field.placeholder = "可选：补充你希望优先修改的内容（将置顶合并到本轮反馈中）";
    const fieldLabel = node("label", "", "人工反馈（可选）");
    fieldLabel.append(field);
    form.append(fieldLabel);
  } else {
    field.required = true;
    field.placeholder = "例如：草地偏黄请调绿一点；从主参考图看把右侧物体往左移一点";
    const fieldLabel = node("label", "", "人工反馈 / 修改要求");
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
    const humanNote = field.value.trim();
    if (!assessment && !humanNote) { field.focus(); return; }
    const baseFeedback = assessment ? assessmentFeedback(stage, assessment) : "";
    const feedback = assessment
      ? combinePriorityFeedback(humanNote, baseFeedback)
      : humanNote;
    field?.blur();
    round?.blur();
    submit.disabled = true;
    void review(stage, false, feedback, round?.valueAsNumber).finally(() => { submit.disabled = false; });
  };
  actions.replaceChildren(form);
  field.focus();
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
const depthHeatmapTitle = "深度差异对比";
const heatmapDescription = "从左到右依次是参考图、场景渲染和差异热力图。红色表示亮度或高光差异，绿色表示细节缺失，蓝色表示暗部或饱和度差异。";
const depthHeatmapDescription = "从左到右依次是参考图估计深度、Blender 渲染深度和有符号深度残差热力图。红色表示场景几何偏近，青蓝色表示偏远或缺失。";
const gapLayers = { plan_asset: "资产规划", macro_geometry: "几何", macro_composition: "构图", macro_structure: "场景结构",
  elastic_detail_medium: "局部细节", surface_material: "材质", lighting_tone: "灯光与色调" };
const hotspotReasons = { missing_highlight: "高光不足", excess_highlight: "高光过强", low_contrast: "对比度偏低",
  washed_dark_floor: "暗部泛灰", crushed_shadows: "暗部压黑", low_detail: "细节不足",
  color_drift: "颜色偏差", structure_drift: "图像结构差异", tone_drift: "色调差异",
  too_close: "几何偏近", too_far: "几何偏远", slope_mismatch: "坡度起伏不匹配",
  excess_foreground_occlusion: "前景过度遮挡", skyline_mismatch: "天际线轮廓偏差", missing: "深度缺失" };
const depthSeverityLabels = { aligned: "深度对齐", moderate_drift: "中度偏移", severe_mismatch: "严重偏差" };
const depthRegimeLabels = { open_sky: "开放天空", enclosed_or_tabletop: "封闭室内/静物", overhead: "俯视/微缩" };
const depthNodeStatusLabels = { too_close: "偏近", too_far: "偏远", missing: "缺失" };
const isDepthComparison = stage => stage?.comparison?.kind === "depth" ||
  (!stage?.comparison?.kind && Boolean(stage?.differences?.depthMetrics?.length));
const comparisonTitle = stage => isDepthComparison(stage) ? depthHeatmapTitle : heatmapTitle;
const comparisonDescription = stage => isDepthComparison(stage) ? depthHeatmapDescription : heatmapDescription;
const referenceLabel = key => key === "reference" ? "主参考图" : `参考图 ${key.split("-").at(-1)}`;
function heatmapRefs(stage) {
  return Object.entries(stage.comparison?.views ?? {}).sort(([a], [b]) => a.localeCompare(b, "en", { numeric: true }));
}

function hasAssessmentFindings(differences) {
  return Boolean(differences?.gaps?.length || differences?.measurements?.length || differences?.depthMetrics?.length);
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
  const depthNotes = (assessment.differences?.depthMetrics ?? [])
    .filter(item => item.severity !== "aligned" || item.nodes?.length || item.perspective || item.orderingViolations?.length || item.tJunctionViolations?.length)
    .map(item => [
      referenceLabel(item.reference),
      item.regime && (depthRegimeLabels[item.regime] ?? item.regime),
      depthSeverityLabels[item.severity] ?? item.severity,
      Number.isFinite(item.spearman) && `Spearman ${item.spearman.toFixed(3)}`,
      Number.isFinite(item.mae) && `MAE ${item.mae.toFixed(3)}`,
      Number.isFinite(item.normalCos) && `法线余弦 ${item.normalCos.toFixed(3)}`,
      Number.isFinite(item.depthEdgeF1) && `深度边F1 ${item.depthEdgeF1.toFixed(3)}`,
      item.perspective?.status === "compressed_telephoto_or_high_camera" && `透视压缩（近景p10=${item.perspective.nearP10 ?? "?"}m/纵深比${item.perspective.zRatio ?? "?"}x，需降机位高度并换更广角镜头）`,
      item.perspective?.status === "exaggerated_wide_or_low_camera" && `广角透视过强（纵深比${item.perspective.zRatio ?? "?"}x，需略抬机位或加长焦距）`,
      item.orderingViolations?.length && `深度序反转：${item.orderingViolations.map(v => `${v.back}(${v.backZ}m)近于${v.front}(${v.frontZ}m)`).join("、")}`,
      item.tJunctionViolations?.length && `T-Junction遮挡反转：${item.tJunctionViolations.map(v => `${v.back}遮挡了${v.front}`).join("、")}`,
      item.causalRouting?.action && `优先建议：${item.causalRouting.action}`,
      item.nodes?.length && item.nodes.map(n => `${n.label}${depthNodeStatusLabels[n.status] ?? n.status}`).join("、"),
    ].filter(Boolean).join(" · "));
  const hotspotNotes = Object.entries(assessment.differences?.hotspots ?? {})
    .flatMap(([reference, spots]) => (spots ?? []).slice(0, 3).map(spot =>
      [referenceLabel(reference), spot.id, spot.reason, spot.nodes?.length && spot.nodes.join("/")].filter(Boolean).join(" · ")));
  const isGeometry = stage.phase === "geometry";
  const diffMode = isDepthComparison(stage) ? "depth_diff" : "global_diff";
  const inspectGuide = isGeometry
    ? `先查看对应的评估归档，再用 scene_get 的 images=local_crops（1:1 局部造型对比）、images=alignment 和 images=${diffMode}（配合对应 referenceName）全面核对参考图、配对渲染与几何形态差异。`
    : `先查看对应的评估归档，再用 scene_get 的 images=${diffMode} 和对应 referenceName 检查场景的参考图、配对渲染和差异。`;
  const editGuide = isGeometry
    ? "不要因为粗轮廓 IoU 或深度指标高分就只做小修小补：对照参考图与 local_crops 重点修正授权范围内的真实三维造型、建筑层级结构、地形坡度/悬崖地貌和轮廓细节，必要时重构粗模；未授权对象与其他视角保持稳定。需要回溯其他阶段或扩大授权范围时，先提出建议并等待确认。"
    : "只修正当前阶段能处理的差异，保留已通过的对象、构图和其他视角。需要回溯其他阶段或扩大授权时，先提出建议并等待确认。";
  return [
    `请按第 ${assessment.iteration} 版阶段评估反馈继续迭代${stages[stage.phase]}。`,
    assessment.iteration !== stage.iteration &&
      `Studio 当前展示第 ${stage.iteration} 版检查点。第 ${assessment.iteration} 版是最近一次评估的对象，核对最新场景状态和实际编辑基线后再修改。`,
    references.length > 0 && `评估视角：${references.join("、")}。${inspectGuide}`,
    editGuide,
    "在已授权轮数内修改并重新渲染，使用同一组视角复查。按阶段规则提交审阅，说明改善和剩余差异，然后等待用户决定。",
    ...observations, ...measurements, ...depthNotes, ...hotspotNotes,
  ].filter(Boolean).join("\n").slice(0, 4000);
}

function comparisonEvidence(stage, branch) {
  if (!branch) return stage;
  const evidence = branch.evidence;
  const sameVersion = stage.comparison?.iteration === branch.sourceIteration ? stage.comparison : undefined;
  const history = evidence?.comparison;
  const kind = history?.kind ?? sameVersion?.kind;
  return {
    comparison: sameVersion || history ? { ...(kind ? { kind } : {}), iteration: branch.sourceIteration,
      views: { ...sameVersion?.views, ...history?.views }, hotspots: { ...sameVersion?.hotspots, ...history?.hotspots } } : undefined,
    differences: evidence?.differences ?? (stage.differences?.iteration === branch.sourceIteration ? stage.differences : undefined),
  };
}

function appendDifferences(panel, stage, recommendation) {
  const differences = stage.differences;
  const gaps = differences?.gaps ?? [];
  const measurements = differences?.measurements ?? [];
  const depthMetrics = differences?.depthMetrics ?? [];
  if (depthMetrics.length) {
    const section = node("details", "difference-checks depth-metrics");
    section.open = true;
    section.append(node("summary", "", `深度评估指标（${depthMetrics.length} 个视角）`));
    const list = node("ul", "depth-metric-list");
    for (const metric of depthMetrics) {
      const item = node("li", `depth-metric-item ${metric.severity ?? ""}`);
      const stats = [
        metric.regime && (depthRegimeLabels[metric.regime] ?? metric.regime),
        depthSeverityLabels[metric.severity] ?? metric.severity,
        Number.isFinite(metric.spearman) && `Spearman ${metric.spearman.toFixed(3)}`,
        Number.isFinite(metric.mae) && `MAE ${metric.mae.toFixed(3)}`,
        Number.isFinite(metric.normalCos) && `法线余弦 ${metric.normalCos.toFixed(3)}`,
        Number.isFinite(metric.depthEdgeF1) && `深度边 F1 ${metric.depthEdgeF1.toFixed(3)}`,
        Number.isFinite(metric.gradR) && `梯度相关性 ${metric.gradR.toFixed(2)}`,
        Number.isFinite(metric.skylineMae) && `天际线 MAE ${metric.skylineMae.toFixed(3)}`,
      ].filter(Boolean).join(" · ");
      item.append(node("strong", "", referenceLabel(metric.reference)), node("span", "difference-meta", stats));
      if (metric.perspective) {
        const pLabel = metric.perspective.status === "compressed_telephoto_or_high_camera"
          ? `透视压缩/机位偏高（近景 p10=${metric.perspective.nearP10 ?? "?"}m，纵深比 ${metric.perspective.zRatio ?? "?"}x，层差 ${metric.perspective.spread >= 0 ? "+" : ""}${metric.perspective.spread}）`
          : `广角透视过强（纵深比 ${metric.perspective.zRatio ?? "?"}x，层差 ${metric.perspective.spread}）`;
        item.append(node("p", "difference-meta", `透视诊断：${pLabel}`));
      }
      if (metric.orderingViolations?.length) {
        const orderText = metric.orderingViolations
          .map(v => `${v.back}(${v.backZ ?? "?"}m) 反而近于 ${v.front}(${v.frontZ ?? "?"}m)`)
          .join("；");
        item.append(node("p", "difference-meta", `前后顺序反转：${orderText}`));
      }
      if (metric.tJunctionViolations?.length) {
        const tjText = metric.tJunctionViolations
          .map(v => `${v.back} 在共享边界处错误遮挡了 ${v.front}`)
          .join("；");
        item.append(node("p", "difference-meta", `T-Junction 边界反转：${tjText}`));
      }
      if (metric.sensitivityHints?.length) {
        const sensText = metric.sensitivityHints.map(h => h.hint).join("；");
        item.append(node("p", "difference-meta", `参数灵敏度提示：${sensText}`));
      }
      if (metric.nodes?.length) {
        const drift = metric.nodes.map(n => {
          const delta = Number.isFinite(n.signedDelta) ? ` (${n.signedDelta >= 0 ? "+" : ""}${n.signedDelta.toFixed(2)})` : "";
          const meters = Number.isFinite(n.medianRenderMeters) ? ` @${n.medianRenderMeters.toFixed(1)}m` : "";
          return `${n.label} ${depthNodeStatusLabels[n.status] ?? n.status}${delta}${meters}`;
        }).join("、");
        item.append(node("p", "difference-meta", `节点偏移：${drift}`));
      }
      list.append(item);
    }
    section.append(list);
    panel.append(section);
  }
  if (gaps.length || measurements.length) {
    const findings = node("section", "difference-details");
    findings.append(node("h3", "", stage.comparison && stage.comparison.iteration !== differences.iteration ?
      `第 ${stageVersion(stage, differences.iteration)} 版的审阅发现` : "审阅发现"));
    if (gaps.length) {
      const list = node("ul", "difference-findings");
      for (const gap of [...gaps.filter(item => item.selected), ...gaps.filter(item => !item.selected)]) {
        const item = node("li", gap.selected ? "in-scope" : "");
        const observation = readableReviewRemark(gap.observation);
        const correction = readableReviewRemark(gap.correction);
        const meta = [observation && gap.reference && referenceLabel(gap.reference), gapLayers[gap.layer],
          observation && gapSeverity[gap.severity],
          gap.selected ? "本轮涉及" : recommendation?.gapIds?.includes(gap.id) && "建议修正"].filter(Boolean);
        if (meta.length) item.append(node("span", "difference-meta", meta.join(" · ")));
        item.append(node("p", "", observation || gapReviewRemark(gap)));
        if (observation && gap.scope?.length) item.append(node("p", "difference-meta", gap.scope.join("、")));
        if (correction) item.append(node("p", "difference-meta", `建议修正：${correction}`));
        const technical = [!observation && gap.observation, !correction && gap.correction].filter(Boolean);
        if (technical.length) item.append(technicalReviewRecords(technical));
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
  section.append(node("summary", "", isDepthComparison(stage) ? "深度残差热点" : "热力图热点"));
  const groups = node("div", "hotspot-views");
  for (const [reference] of views) {
    const group = node("section");
    const list = node("ul");
    group.append(node("h4", "", referenceLabel(reference)), list);
    for (const [index, spot] of hotspots[reference].entries()) {
      const base = hotspotReasons[spot.reason] ?? "局部图像差异";
      const extra = spot.nodes?.length ? `（${spot.nodes.slice(0, 2).join("、")}）` : "";
      const label = node("li", "", `${base}${extra}`);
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
  if (stage.fallbackGlb?.url) {
    return { ...stage, glb: stage.fallbackGlb.url, iteration: stage.fallbackGlb.iteration ?? stage.iteration, isFallbackGlb: true };
  }
  if (!current && composition?.glb && composition.iteration >= stage.iteration && composition.revisionId === stage.revisionId) return composition;
  if (!current && stage.revisionId && state?.stages?.composition?.glb && state.stages.composition.iteration >= stage.iteration) {
    return state.stages.composition;
  }
}

function detailTriggers(card) {
  return [...card.querySelectorAll(".card-toggle")].filter(control => control.closest("[data-detail-key]") === card);
}

function openCardDetails(descriptor, toggle = false) {
  if (toggle && expandedCard?.key === descriptor.key) {
    expandedCard = undefined;
    syncCardDetails();
    if (/:object:/.test(descriptor.key)) focusLiveStageNode(null);
    return;
  }
  expandedCard = descriptor;
  syncCardDetails();
  const objectMatch = /:object:([^:]+)$/.exec(descriptor.key ?? "");
  if (objectMatch) focusLiveStageNode(objectMatch[1]);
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
    if (evidence.referenceAssociation) {
      detailPanel.append(buildModelReferencePanel(evidence.referenceAssociation, { mode: "inline" }));
      if (evidence.unavailable && !evidence.model && !evidence.sample) {
        detailPanel.append(node("p", "difference-meta", evidence.unavailable));
      }
    } else {
      if (evidence.note) detailPanel.append(node("p", "", evidence.note));
      appendInlineEvidence(detailPanel, evidence, true);
    }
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

function pinLiveStagePreview(lane, phase) {
  if (!state || !phase || !stages[phase] || phase === "planning_patch") return;
  const isLatest = lane === activeLane() && phase === state.phase;
  const nextPin = isLatest ? null : { lane, phase, key: rowKey(lane, phase) };
  const changed = (pinnedStagePreview?.key ?? null) !== (nextPin?.key ?? null);
  pinnedStagePreview = nextPin;
  if (changed && liveStageFocused) {
    liveStageFocused = null;
    liveStageController?.setFocusNode?.([], { frame: false });
  }
  // Entering composition or any downstream appearance/delivery stage uses the primary reference camera;
  // earlier structural stages (layout/geometry) use orbit unless the user manually toggled camera mode.
  const targetMode = defaultStageViewMode(phase);
  if (changed && !liveStageModeManual && liveStageMode !== targetMode) {
    liveStageMode = targetMode;
    liveStageController?.setViewMode(targetMode);
    lastAppliedStageMode = targetMode;
  } else if (changed && cameraFirstPhases.has(phase) && !liveStageModeManual) {
    liveStageMode = "camera";
    liveStageController?.setViewMode("camera");
    lastAppliedStageMode = "camera";
  }
  if (changed || cameraFirstPhases.has(phase)) syncLiveStage();
}

function openWorkflowDetails({ lane, phase, description, comparison, evidenceId, key }, toggle = false) {
  if (lane !== activeLane() && !expandedHistory.has(lane)) {
    expandedHistory.add(lane);
    render();
  }
  if (phase && stages[phase]) pinLiveStagePreview(lane, phase);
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
  const revision = state.branches?.find(branch => branch.id === lane && branch.targetPhase === phase);
  const items = laneStages(lane);
  const stage = items?.[phase] ?? { phase };
  const active = rowKey(lane, phase) === activeRowKey();
  const activity = active ? workflowActivity(stage) : undefined;
  let evidence;
  const reviewEvidence = comparison && comparisonEvidence(stage, evidenceBranch);
  if (comparison) {
    const [[, image] = [], ...auxiliary] = heatmapRefs(reviewEvidence);
    const iteration = evidenceBranch?.sourceIteration ?? reviewEvidence.comparison?.iteration ?? reviewEvidence.differences?.iteration;
    const displayVer = stageVersion(stage, iteration, lane);
    const label = comparisonTitle(reviewEvidence);
    evidence = { title: evidenceBranch && !image ? "回溯依据" : label,
      note: displayVer === undefined ? undefined : `${stages[phase]}第 ${displayVer} 版`, image, primaryLabel: "主参考图",
      unavailable: !image && !hasAssessmentFindings(reviewEvidence.differences) ? (evidenceBranch?.evidence ? "此版本未保存热力图" :
        evidenceBranch ? "热力图暂未加载" : phase === "geometry" ? "等待几何单体验收" : "等待热力图生成") : undefined,
      views: auxiliary.map(([reference, url]) => ({ name: referenceLabel(reference), url })) };
  } else {
    const structure = phase === "geometry" ? geometryPreview(stage, items?.composition, active) : undefined;
    evidence = stageEvidence(stage, structure, lane);
  }
  const answer = active ? agentText(state.text) : "";
  const permission = active ? state.permissions?.[0] : undefined;
  const prior = previousStage(lane, phase);
  const detailKey = JSON.stringify({ stage, activity, answer, permission, prior, evidenceBranch, revision: revision?.id,
    busy: active && state.busy, liveActivity: active && state.busy ? state.activity : "", connected: state.connected, exportMessage });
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
    panel.append(node("h3", "", `${comparisonTitle(reviewEvidence)}说明`), node("p", "difference-meta", comparisonDescription(reviewEvidence)));
  }
  appendInlineEvidence(panel, evidence, comparison || Boolean(evidence.primaryLabel));
  if (evidenceBranch) {
    const authorization = node("section", "revision-evidence");
    const heading = evidenceBranch.sourcePhase === evidenceBranch.targetPhase
      ? `本轮从${stages[evidenceBranch.targetPhase]}分叉修订`
      : `本轮回溯到${stages[evidenceBranch.targetPhase]}`;
    authorization.append(node("h3", "", heading));
    if (evidenceBranch.reason) authorization.append(node("p", "", agentText(evidenceBranch.reason)));
    const scopeLabels = evidenceBranch.evidence?.scope ?? evidenceBranch.scope;
    if (scopeLabels?.length) authorization.append(node("p", "difference-meta", `修改范围：${scopeLabels.join("、")}`));
    if (evidenceBranch.unchangedScope?.length) authorization.append(node("p", "difference-meta", `未修改（保持原版）：${evidenceBranch.unchangedScope.join("、")}`));
    if (evidenceBranch.evidence?.allowCameraEdit ?? evidenceBranch.allowCameraEdit) authorization.append(node("p", "difference-meta", "包含相机调整"));
    panel.append(authorization);
  }
  const appliedFeedback = stageHumanFeedback(stage, lane);
  if (appliedFeedback && !evidenceBranch) {
    const fbNote = buildAppliedFeedbackNote(appliedFeedback, {
      onReuse: text => {
        const ta = detailPanel.querySelector("textarea");
        if (!ta) return;
        ta.value = ta.value.trim() ? `${text}\n${ta.value}` : text;
        ta.focus();
      },
    });
    if (fbNote) panel.append(fbNote);
  }
  if (comparison) appendDifferences(panel, reviewEvidence, evidenceBranch ? undefined : stage.recommendation);
  else panel.append(node("p", "", phaseDescription[phase]));
  if (description) for (const line of description) panel.append(node("p", "", line));
  if (revision) panel.append(button(revision.sourcePhase === revision.targetPhase ? "查看修订依据" : "查看回溯依据", () =>
    openWorkflowDetails({ lane: revision.sourceBranchId ?? "main", phase: revision.sourcePhase, comparison: true, evidenceId: revision.id })));
  if (prior) {
    const baseline = node("div", "workflow-baseline");
    baseline.append(button(`查看修正前第 ${stageVersion(prior.stage, prior.stage.iteration, prior.lane)} 版`, () => openWorkflowDetails({ lane: prior.lane, phase })));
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
    controls.prepend(node("h3", "", comparison
      ? (active && stage.ready && !state.busy && !example ? "下一步选择" : "回溯建议")
      : awaitingReview ? "确认这一版" : activity?.asksUser ? "回复 Agent" :
      activity?.reply ? "给 Agent 发消息" : activity?.resumeRevision ? "下一步" : "人工操作"));
    if (awaitingReview) {
      const records = controls.querySelector(".review-records");
      if (records && previousRecords?.dataset.review === records.dataset.review) records.open = true;
      panel.insertBefore(controls, panel.querySelector(".review-records"));
    } else panel.append(controls);
  }
  if (messageBody && activity?.reply) messageBody.scrollTop = messageBody.scrollHeight;
}

function assessmentRow(stage, open, branch, key, { processing = false, activityText = "", canFeedback = false, openFeedback = null, lane } = {}) {
  const group = node("section", "row");
  const card = node("article", `node phase comparison${processing ? " processing" : ""}`);
  const reviewEvidence = comparisonEvidence(stage, branch);
  const [[, image] = []] = heatmapRefs(reviewEvidence);
  const title = branch && !image ? "回溯依据" : assessmentTitle;
  const iteration = branch?.sourceIteration ?? reviewEvidence.comparison?.iteration ?? reviewEvidence.differences?.iteration;
  const displayVer = stageVersion(stage, iteration, lane);
  const subtitle = displayVer === undefined ? "等待评估" : `第 ${displayVer} 版评估`;
  const assessBadge = canFeedback
    ? { kind: "waiting", text: "等待决策" }
    : processing
      ? { kind: "working", text: "评估中" }
      : (branch || stage.recommendation || hasAssessmentFindings(stage.differences) || image)
        ? { kind: "done", text: branch ? "已执行" : "已完成" }
        : undefined;
  stageHeading(card, "photo", title, subtitle, assessBadge, open, key);
  if (processing) markForming(card, { kind: "working" });
  if (image) {
    const label = comparisonTitle(reviewEvidence);
    const alt = isDepthComparison(reviewEvidence) ? "三栏对比：参考图估计深度、渲染深度和深度残差热力图" : "三栏对比：参考图、场景渲染和差异热力图";
    const thumbnail = media({ url: image, kind: "photo" }, alt);
    card.append(node("p", "assessment-heatmap-label", label),
      imagePreviewButton({ title: label, note: subtitle, image }, thumbnail, "media-button", `查看${label}`));
  }
  if (branch) {
    card.append(node("p", "backprop-target", branch.sourcePhase === branch.targetPhase
      ? `已从${stages[branch.targetPhase]}分叉修订`
      : `已回溯到${stages[branch.targetPhase]}`));
    const branchHuman = extractHumanFeedback(branch.reason);
    if (branchHuman) {
      const note = buildAppliedFeedbackNote(branchHuman, { compact: true });
      if (note) card.append(note);
    }
  } else if (stage.recommendation) {
    const targetName = stages[stage.recommendation.targetPhase] ?? stages[stage.phase];
    if (processing) {
      const liveText = agentText(activityText);
      const status = node("p", "backprop-target is-processing");
      status.append(node("i", "processing-dot"), node("span", "", liveText ? `${targetName}修改处理中 · ${liveText}` : `${targetName}修改处理中`));
      card.append(status);
    } else {
      card.append(node("p", "backprop-target", stage.recommendation.targetPhase === stage.phase
        ? `建议从${stages[stage.phase]}分叉修改`
        : `建议回溯到${targetName}`));
    }
  }
  if (canFeedback && !branch && !processing) {
    const unified = node("div", "assessment-unified-decision");
    unified.addEventListener("click", event => event.stopPropagation());
    for (const evt of ["pointerdown", "wheel", "touchstart"]) {
      unified.addEventListener(evt, event => event.stopPropagation(), { passive: true });
    }
    const rec = stage.recommendation;
    const summaryText = agentText(rec?.reason || stage.decision?.nextAction || `${stages[stage.phase] ?? "当前阶段"}评估已完成，可按建议继续优化或直接进入下一阶段。`);
    const summary = node("p", "assessment-unified-summary", summaryText);
    summary.title = summaryText;
    unified.append(summary);

    const fbLabel = node("label", "assessment-unified-label");
    fbLabel.append(
      node("span", "", "人工反馈"),
      node("span", "priority-pill", "最高优先级 · 可选补充"),
    );
    const fbInput = node("textarea");
    fbInput.rows = 2;
    fbInput.maxLength = 4000;
    fbInput.placeholder = phaseFeedbackPlaceholder(stage.phase);
    fbLabel.append(fbInput);
    unified.append(fbLabel);

    const disconnected = !example && !state?.connected;
    const actions = node("div", "assessment-unified-actions");
    const hasActionableRec = Boolean(rec?.actionable);
    const baseFeedback = rec?.reason || stage.decision?.nextAction || `请继续完善${stages[stage.phase] ?? "当前"}阶段。`;
    const assessment = reviewAssessment(stage);

    const isStructuralStage = ["layout", "geometry", "composition"].includes(stage.phase);
    const defaultTargetPhase = rec?.targetPhase ?? stage.phase;
    const defaultScopeIds = rec?.scopeNodeIds ?? [];
    const defaultAllowCam = Boolean(rec?.allowCameraEdit ?? ["layout", "composition"].includes(defaultTargetPhase));
    const allNodeIds = (rec?.nodeOptions ?? []).map(item => item.id).slice(0, 32);
    const totalNodes = allNodeIds.length;
    const isRestrictedRec = hasActionableRec && (
      (isStructuralStage && !defaultAllowCam) ||
      (totalNodes > 0 && defaultScopeIds.length < totalNodes) ||
      (rec?.availableTargets?.includes(stage.phase) && defaultTargetPhase !== stage.phase)
    );
    const unlockTargetPhase = rec?.availableTargets?.includes(stage.phase) ? stage.phase : defaultTargetPhase;
    let unlockCheck;
    let unlockWrap;
    let scopeMeta;
    const resolveRevisionParams = humanNote => {
      const unlock = Boolean(humanNote && isRestrictedRec && unlockCheck?.checked);
      if (unlock) {
        return {
          targetPhase: unlockTargetPhase,
          scopeNodeIds: allNodeIds.length ? allNodeIds : defaultScopeIds,
          allowCameraEdit: ["layout", "geometry", "composition"].includes(unlockTargetPhase) ? true : defaultAllowCam,
          unlocked: true,
        };
      }
      return {
        targetPhase: defaultTargetPhase,
        scopeNodeIds: defaultScopeIds,
        allowCameraEdit: defaultAllowCam,
        unlocked: false,
      };
    };
    const updateScopeMeta = () => {
      if (!hasActionableRec || !scopeMeta) return;
      const humanNote = fbInput.value.trim();
      if (unlockWrap) unlockWrap.hidden = !(isRestrictedRec && humanNote.length > 0);
      const { targetPhase, scopeNodeIds, allowCameraEdit, unlocked } = resolveRevisionParams(humanNote);
      const targetLabel = stages[targetPhase] ?? targetPhase;
      const camLabel = ["layout", "geometry", "composition"].includes(targetPhase)
        ? (allowCameraEdit ? "相机可调" : "相机锁定")
        : null;
      const scopeLabel = totalNodes > 0
        ? (scopeNodeIds.length >= totalNodes ? `全部 ${totalNodes} 项对象` : `${scopeNodeIds.length}/${totalNodes} 项对象`)
        : (scopeNodeIds.length ? `${scopeNodeIds.length} 项对象` : "不限对象");
      scopeMeta.textContent = `执行范围：${targetLabel} · ${[camLabel, scopeLabel].filter(Boolean).join(" · ")}${unlocked ? "（已按人工反馈放宽）" : ""}`;
      scopeMeta.classList.toggle("is-locked", !unlocked && isRestrictedRec);
    };
    if (hasActionableRec) {
      scopeMeta = node("p", "assessment-scope-meta");
      unified.append(scopeMeta);
      if (isRestrictedRec) {
        unlockWrap = node("label", "assessment-unlock-check");
        unlockWrap.hidden = true;
        unlockCheck = node("input");
        unlockCheck.type = "checkbox";
        unlockCheck.checked = true;
        unlockCheck.addEventListener("change", updateScopeMeta);
        const unlockDesc = ["layout", "geometry", "composition"].includes(unlockTargetPhase)
          ? `按人工反馈放宽授权（在「${stages[unlockTargetPhase] ?? unlockTargetPhase}」执行，解锁相机与全部对象）`
          : `按人工反馈放宽授权（在「${stages[unlockTargetPhase] ?? unlockTargetPhase}」执行，解锁全部对象）`;
        unlockWrap.append(unlockCheck, node("span", "", unlockDesc));
        unified.append(unlockWrap);
      }
      fbInput.addEventListener("input", updateScopeMeta);
      updateScopeMeta();
    }

    const applyBtn = button(hasActionableRec ? "按反馈修改" : "按反馈继续", () => {
      if (applyBtn.disabled || state?.busy) return;
      const humanNote = fbInput.value.trim();
      const combined = combinePriorityFeedback(humanNote, assessment ? assessmentFeedback(stage, assessment) : baseFeedback);
      if (humanNote) submittedFeedbackByStage.set(rowKey(activeLane(), stage.phase), humanNote);
      applyBtn.disabled = true;
      fbInput.blur();
      if (hasActionableRec) {
        const { targetPhase, scopeNodeIds, allowCameraEdit } = resolveRevisionParams(humanNote);
        const minHumanRounds = humanNote && ["materials_base", "lighting_base", "appearance", "final"].includes(targetPhase) ? 2 : 1;
        const rounds = Math.max(minHumanRounds, Math.min(8, Number(rec.recommendedBudget) || minHumanRounds));
        const payload = !humanNote && !rec.fromAssessment
          ? { action: "backprop", key: rec.key, additionalBudget: rounds }
          : {
            action: "revise",
            targetPhase,
            additionalBudget: rounds,
            scopeNodeIds,
            allowCameraEdit,
            feedback: combined,
          };
        void act(payload).finally(() => { applyBtn.disabled = false; });
      } else {
        const defaultRounds = stage.modification === "grant" || stage.modification === "scoped"
          ? (stage.phase === "geometry" || (humanNote && ["materials_base", "lighting_base", "appearance", "final"].includes(stage.phase)) ? 2 : 1)
          : undefined;
        void review(stage, false, combined, defaultRounds).finally(() => { applyBtn.disabled = false; });
      }
    }, hasActionableRec ? "primary" : "quiet");
    if (disconnected && hasActionableRec) applyBtn.disabled = true;

    const advanceBtn = button(advanceStageLabel(stage), () => {
      if (advanceBtn.disabled || state?.busy) return;
      const latestStage = selectedStage()?.phase === stage.phase ? selectedStage() : stage;
      advanceBtn.disabled = true;
      void review(latestStage, true).finally(() => { advanceBtn.disabled = false; });
    }, hasActionableRec ? "quiet" : "primary");

    const tuneBtn = button("调整范围", () => {
      const draft = fbInput.value;
      if (openFeedback) openFeedback(draft);
      else open();
    }, "quiet assessment-tune-btn");

    actions.append(applyBtn, advanceBtn);
    if (hasActionableRec) actions.append(tuneBtn);
    unified.append(actions);

    if (disconnected && hasActionableRec) {
      const reconBtn = button("重连 Agent 后执行修改", () => void triggerAgentRetry(), "primary assessment-reconnect-btn");
      unified.append(reconBtn);
    }
    card.append(unified);
  }
  group.append(ports(card));
  return group;
}

const branchTargetHint = {
  layout: "布局（并行拉出布局节点，重新调整宏观尺度与机位）",
  geometry: "几何（并行拉出几何节点，修正选定几何）",
  composition: "构图（并行拉出构图节点，几何保持原版）",
  materials_base: "基础材质（并行拉出材质节点）",
  lighting_base: "基础灯光（并行拉出灯光节点）",
  appearance: "外观精修（并行拉出外观节点）",
  final: "最终交付（并行拉出交付节点）",
};

function buildBranchRevisionForm({ stage, recommendation, assessment, onCancel }) {
  const form = node("form", "feedback-form branch-revision-form");
  const targets = recommendation.availableTargets?.length ? recommendation.availableTargets : [recommendation.targetPhase];
  const nodeOptions = recommendation.nodeOptions ?? [];
  const defaultScope = new Set(recommendation.scopeNodeIds ?? []);

  const targetField = node("label", "", "分叉目标节点");
  const targetSelect = node("select");
  for (const phase of targets) {
    const option = node("option", "", branchTargetHint[phase] ?? stages[phase]);
    option.value = phase;
    option.selected = phase === recommendation.targetPhase;
    targetSelect.append(option);
  }
  targetField.append(targetSelect);
  form.append(targetField);

  let cameraCheckbox;
  let cameraWrap;
  if (targets.includes("layout") || targets.includes("composition") || targets.includes("geometry")) {
    cameraWrap = node("label", "branch-check-inline");
    cameraCheckbox = node("input");
    cameraCheckbox.type = "checkbox";
    cameraCheckbox.checked = Boolean(recommendation.allowCameraEdit ?? (recommendation.targetPhase === "composition" || recommendation.targetPhase === "layout"));
    cameraWrap.append(cameraCheckbox, node("span", "", "允许调整相机视角"));
    form.append(cameraWrap);
  }

  const scopeCheckboxes = [];
  let scopeSummary;
  if (nodeOptions.length) {
    const scopeBox = node("fieldset", "branch-scope-picker");
    const legend = node("legend", "", "需要修改的对象");
    scopeSummary = node("span", "branch-scope-count");
    legend.append(scopeSummary);
    scopeBox.append(legend);
    const chips = node("div", "branch-scope-chips");
    for (const item of nodeOptions) {
      const chip = node("label", "branch-scope-chip");
      const box = node("input");
      box.type = "checkbox";
      box.value = item.id;
      box.checked = defaultScope.has(item.id);
      scopeCheckboxes.push(box);
      chip.append(box, node("span", "", item.label));
      chips.append(chip);
    }
    scopeBox.append(chips);
    form.append(scopeBox);
  }

  const roundLabel = node("label", "round-input", "修订轮数");
  const rounds = node("input");
  const appearanceStageDefault = ["materials_base", "lighting_base", "appearance", "final"].includes(targetSelect.value || recommendation.targetPhase) ? 2 : 1;
  const defaultRounds = Math.max(appearanceStageDefault, Math.min(8, Number(recommendation.recommendedBudget) || appearanceStageDefault));
  Object.assign(rounds, { type: "number", min: 1, max: 8, required: true, value: defaultRounds });
  roundLabel.append(rounds);
  form.append(roundLabel);

  const feedbackLabel = node("label", "assessment-unified-label", "");
  feedbackLabel.append(
    node("span", "assessment-unified-label-inline", "人工反馈"),
    node("span", "priority-pill", "最高优先级 · 可选补充"),
  );
  const feedbackInput = node("textarea");
  feedbackInput.rows = 3;
  feedbackInput.maxLength = 4000;
  feedbackInput.placeholder = stage.phase === "materials_base" || stage.phase === "materials"
    ? "例如：草地颜色偏黄请调翠绿，城堡墙砖质感再明显一点，野花颜色更丰富"
    : stage.phase === "lighting_base" || stage.phase === "lighting" || stage.phase === "appearance"
      ? "例如：整体再暖一点，阳光斜射感更强，阴影不要太死黑"
      : stage.phase === "composition"
        ? "例如：镜头再拉远一点，把前景野花和右侧风车完整露出来"
        : "例如：补充你想重点修改的问题，会优先于自动评估建议交给 Agent";
  feedbackLabel.append(feedbackInput);
  form.append(feedbackLabel);

  const controls = node("div", "feedback-controls");
  if (onCancel) controls.append(button("取消", onCancel));
  const submit = node("button", "primary");
  submit.type = "submit";
  controls.append(submit);
  const busyHint = node("p", "backprop-reason");
  busyHint.hidden = true;
  form.append(controls, busyHint);

  const syncFormState = () => {
    const target = targetSelect.value;
    if (cameraWrap) cameraWrap.hidden = !["layout", "composition", "geometry"].includes(target);
    const selectedCount = scopeCheckboxes.filter(box => box.checked).length;
    if (scopeSummary) {
      scopeSummary.textContent = ` · 修改 ${selectedCount} 项 / 未修改 ${nodeOptions.length - selectedCount} 项`;
    }
    submit.textContent = target === stage.phase ? `从${stages[target]}分叉修改` : `从${stages[target]}节点分叉修改`;
    const missingScope = (target === "geometry" && nodeOptions.length > 0 && selectedCount === 0) ||
      ((target === "composition" || target === "layout") && !cameraCheckbox?.checked && selectedCount === 0);
    const disconnected = !example && !state.connected;
    submit.disabled = Boolean(state.busy || disconnected || missingScope);
    busyHint.hidden = !(state.busy || disconnected);
    if (state.busy) busyHint.textContent = "Agent 正在自动执行当前轮次，等待暂停或点击停止后可手动分叉修改。";
    else if (disconnected) busyHint.textContent = "请先点击上方「重连 Agent 继续」后再提交分叉修改与人工反馈。";
  };
  let cameraUserTouched = false;
  targetSelect.onchange = () => {
    if (cameraCheckbox && !cameraUserTouched && ["composition", "layout"].includes(targetSelect.value)) {
      cameraCheckbox.checked = true;
    }
    syncFormState();
  };
  cameraCheckbox?.addEventListener("change", () => {
    cameraUserTouched = true;
    syncFormState();
  });
  for (const box of scopeCheckboxes) box.addEventListener("change", syncFormState);
  syncFormState();

  form.onsubmit = event => {
    event.preventDefault();
    if (submit.disabled) return;
    const targetPhase = targetSelect.value;
    const scopeNodeIds = scopeCheckboxes.filter(box => box.checked).map(box => box.value);
    const allowCameraEdit = ["layout", "composition", "geometry"].includes(targetPhase) ? Boolean(cameraCheckbox?.checked) : false;
    const additionalBudget = rounds.valueAsNumber;
    const humanNote = feedbackInput.value.trim();
    const sameRecommendation = !humanNote &&
      !recommendation.fromAssessment &&
      targetPhase === recommendation.targetPhase &&
      scopeNodeIds.length === (recommendation.scopeNodeIds?.length ?? 0) &&
      scopeNodeIds.every(id => defaultScope.has(id)) &&
      Boolean(allowCameraEdit) === Boolean(recommendation.allowCameraEdit);
    submit.disabled = true;
    rounds.blur();
    feedbackInput.blur();
    const baseFeedback = assessment ? assessmentFeedback(stage, assessment) : (recommendation.reason || `按阶段评估从${stages[targetPhase]}分叉修改`);
    const combinedFeedback = combinePriorityFeedback(humanNote, baseFeedback);
    if (humanNote) submittedFeedbackByStage.set(rowKey(activeLane(), stage.phase), humanNote);
    const payload = sameRecommendation
      ? { action: "backprop", key: recommendation.key, additionalBudget }
      : {
        action: "revise",
        targetPhase,
        additionalBudget,
        scopeNodeIds,
        allowCameraEdit,
        feedback: combinedFeedback,
      };
    void act(payload).finally(() => syncFormState());
  };
  return form;
}

function appendBackpropDetails(card, stage, active) {
  const { comparison, recommendation } = stage;
  const requiresUserDecision = stage.phase !== "geometry";
  if (recommendation) {
    const target = stages[recommendation.targetPhase] ?? stages[stage.phase];
    const processing = Boolean(active && state.busy);
    if (processing) {
      const liveText = agentText(state.activity);
      const heading = node("p", "backprop-target is-processing");
      heading.append(node("i", "processing-dot"), node("span", "", liveText ? `${target}修改处理中 · ${liveText}` : `${target}修改处理中`));
      card.append(heading);
    } else {
      const heading = recommendation.targetPhase === stage.phase
        ? `建议从${target}分叉修改`
        : `建议回溯到${target}`;
      card.append(node("p", "backprop-target", heading));
    }
    if (comparison && recommendation.reviewedIteration !== undefined && recommendation.reviewedIteration !== comparison.iteration) {
      card.append(node("p", "backprop-reason", `建议来自第 ${stageVersion(stage, recommendation.reviewedIteration)} 版审阅`));
    }
    card.append(node("p", "backprop-reason", recommendation.reason));
    if (recommendation.scope?.length) card.append(node("p", "backprop-reason", `涉及 ${recommendation.scope.join("、")}`));
    if (recommendation.allowCameraEdit) card.append(node("p", "backprop-reason", "包含相机调整"));
    if (!recommendation.remainingHops) card.append(node("p", "backprop-reason", "回溯次数已用完"));
    if (processing) {
      card.append(node("p", "difference-meta", "Agent 正在自动执行当前轮次，完成后将自动更新评估结果。"));
      return;
    }
    if (active && requiresUserDecision && stage.ready && !state.busy && !example) {
      const forwardBox = node("div", "two-way-advance");
      const nextLabel = nextPhaseLabel(stage);
      forwardBox.append(node("span", "two-way-advance-copy", nextLabel
        ? `接受当前${stages[stage.phase]}并继续到${nextLabel}`
        : `接受当前${stages[stage.phase]}并继续`));
      const advanceBtn = button(advanceStageLabel(stage), () => {
        advanceBtn.disabled = true;
        void review(stage, true).finally(() => { advanceBtn.disabled = false; });
      }, "primary");
      forwardBox.append(advanceBtn);
      card.append(forwardBox);
    }
    if (active && recommendation.actionable && !state.connected && !state.busy && state.sceneId && state.status !== "connecting") {
      card.append(button("重连 Agent 继续", () => void act({ action: "resume" }), "primary"));
    }
    if (active && requiresUserDecision && recommendation.actionable && !state.busy && !example) {
      if (recommendation.availableTargets?.length) {
        const assessment = reviewAssessment(stage);
        card.append(buildBranchRevisionForm({ stage, recommendation, assessment }));
      } else {
        const form = node("form", "feedback-form backprop-form");
        const rounds = node("input");
        Object.assign(rounds, { type: "number", min: 1, max: 8, required: true, value: 1 });
        const label = node("label", "round-input", "修订轮数");
        label.append(rounds);
        const fbLabel = node("label", "", "人工反馈（可选）");
        const fbInput = node("textarea");
        fbInput.rows = 3;
        fbInput.maxLength = 4000;
        fbInput.placeholder = "可选：补充你希望重点修改的具体问题，会优先交给 Agent";
        fbLabel.append(fbInput);
        const submit = node("button", "primary", `授权回溯到${target}`);
        submit.disabled = state.busy;
        form.append(label, fbLabel, submit);
        form.onsubmit = event => {
          event.preventDefault();
          if (submit.disabled) return;
          submit.disabled = true;
          rounds.blur();
          fbInput.blur();
          const humanNote = fbInput.value.trim();
          const payload = humanNote && recommendation.action !== "plan_patch"
            ? {
              action: "revise",
              targetPhase: recommendation.targetPhase,
              additionalBudget: rounds.valueAsNumber,
              scopeNodeIds: recommendation.scopeNodeIds ?? [],
              allowCameraEdit: Boolean(recommendation.allowCameraEdit),
              feedback: combinePriorityFeedback(humanNote, recommendation.reason || ""),
            }
            : { action: "backprop", key: recommendation.key, additionalBudget: rounds.valueAsNumber };
          void act(payload).finally(() => { submit.disabled = Boolean(state?.busy); });
        };
        card.append(form);
      }
    }
    if (active && requiresUserDecision && stage.ready && stage.status === "awaiting_review" && !recommendation.actionable && state.connected && !state.busy && !example) {
      const actions = node("div", "assessment-manual-feedback");
      showFeedback(actions, stage);
      card.append(actions);
    }
  } else if (active && requiresUserDecision && stage.ready && stage.status === "awaiting_review" && state.connected && !state.busy && !example) {
    const actions = node("div", "assessment-manual-feedback");
    showFeedback(actions, stage);
    card.append(actions);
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

function historyStackRow(entries, open) {
  const group = node("section", "row");
  const card = node("div", `node history-stack${open ? " is-open" : ""}`);
  const head = button("", () => {
    historyStackOpen = !historyStackOpen;
    render();
  }, "history-stack-head");
  head.setAttribute("aria-expanded", String(open));
  head.setAttribute("aria-label", open ? "收起历史迭代列表" : "展开历史迭代列表");

  const thumbs = entries.filter(item => item.image).slice(-3).reverse();
  const fan = node("div", "history-stack-fan");
  if (thumbs.length) {
    for (const item of thumbs) fan.append(media({ url: item.image }, `第 ${item.number} 轮`));
  } else {
    fan.append(icon("model", "stamp"));
  }
  const meta = node("div", "history-stack-meta");
  const titleRow = node("div", "history-stack-title-row");
  titleRow.append(node("strong", "", "历史迭代"), node("span", "history-stack-badge", `${entries.length} 轮`));
  const first = entries[0];
  const latest = entries.at(-1);
  const sub = node("span", "history-stack-sub", `第 ${first.number}–${latest.number} 轮${latest.description ? ` · ${latest.description}` : ""}`);
  meta.append(titleRow, sub);
  const chevron = node("span", "history-stack-chevron");
  chevron.setAttribute("aria-hidden", "true");
  head.append(fan, meta, chevron);
  card.append(head);

  if (open) {
    const list = node("div", "history-stack-list");
    for (const entry of [...entries].reverse()) {
      const item = button("", () => {
        if (!entry.expanded) historyStackOpen = false;
        toggleHistory(entry.lane, !entry.expanded);
      }, `history-stack-item${entry.expanded ? " is-expanded" : ""}`);
      item.append(entry.image ? media({ url: entry.image }, `第 ${entry.number} 轮`) : icon("model", "stamp"));
      const info = node("div", "history-stack-item-info");
      info.append(node("strong", "", `第 ${entry.number} 轮`));
      const descParts = [entry.description, entry.outcome === "reverted" ? "已撤回" : entry.outcome ? "已回退" : ""].filter(Boolean);
      if (descParts.length) info.append(node("span", "", descParts.join(" · ")));
      item.append(info, node("span", "history-stack-item-action", entry.expanded ? "收起" : "查看"));
      list.append(item);
    }
    card.append(list);
  }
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
    const { phase, status, connected, busy, error, activity, text, permissions, authRequired, stageBudgets, branches = [], agentProvider: activeAgent } = state;
    const active = selectedStage();
    const preview = sceneUnderstandingImage();
    const agent = syncRow("agent", { phase, status, connected, busy, error, activity, text, permissions, authRequired, authorizingTripo, active, stageBudgets, progress, activeAgent,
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
        const displayVer = last ? stageVersion(last, iteration, lane) : iteration;
        const details = {
          description: [stages[phase], displayVer === undefined ? undefined : `第 ${displayVer} 版`].filter(Boolean).join(" · "),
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
          const srcLane = entry.sourceBranchId ?? "main";
          const srcStage = laneStages(srcLane)?.[entry.sourcePhase];
          const srcVer = srcStage ? stageVersion(srcStage, entry.sourceIteration, srcLane) : entry.sourceIteration;
          const from = srcVer === undefined ? stages[entry.sourcePhase] : `${stages[entry.sourcePhase]}第 ${srcVer} 版`;
          description = [`第 ${y - 1} 次${entry.sourcePhase === entry.targetPhase ? "修订" : "回溯"}`, `反馈来自${from}`];
          if (entry.reason) description.push(entry.reason);
          if (entry.outcome) description.push(entry.outcome === "regressed" ? "差异扩大，已恢复修订前版本" : "规划补丁已撤回");
        }
        const open = () => openWorkflowDetails({ lane, phase: stage.phase, description, key }, true);
        const pendingRouting = stage.phase === "geometry" ? [...pendingRoutingChanges.entries()] : undefined;
        const element = syncRow(key, { stage, current, previewUrl: preview?.glb, original, badge, busy: current && busy,
          activity: current && busy ? (state?.activity || "") : "",
          stateError: current ? (state?.error || "") : "", connected,
          exportMessage: current && exportMessage, exporting: current && exporting(stage), description, pendingRouting }, previous =>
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
        const history = branches.filter(item => (item.sourceBranchId ?? "main") === lane && item.sourcePhase === stage.phase);
        function placeComparison(suffix, revision) {
          const comparisonKey = `${key}-comparison${suffix}`;
          const descriptor = { lane, phase: stage.phase, comparison: true, evidenceId: revision?.id, key: comparisonKey };
          const processing = Boolean(!revision && current && busy);
          const activityText = processing ? state.activity || "" : "";
          const canFeedback = Boolean(!revision && current && stage.phase !== "geometry" && stage.ready && stage.status === "awaiting_review" && !busy && !example);
          const openFeedback = (draft = "") => {
            openWorkflowDetails(descriptor, false);
            requestAnimationFrame(() => {
              const ta = detailPanel.querySelector("textarea");
              if (ta) {
                if (draft && !ta.value.trim()) ta.value = draft;
                ta.focus();
              }
            });
          };
          const heatmap = syncRow(comparisonKey, { comparison: stage.comparison, differences: stage.differences,
            recommendation: stage.recommendation, decision: stage.decision, revisionId: revision?.id,
            stageIteration: stage.iteration, stageRevisionId: stage.revisionId ?? null, stageReady: Boolean(stage.ready),
            evidence: revision?.evidence, processing, activityText, canFeedback, connected }, () =>
            assessmentRow(stage, () => openWorkflowDetails(descriptor, true), revision, comparisonKey, { processing, activityText, canFeedback, openFeedback, lane }));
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
        const staleBranchAssessment = Boolean(branch && stage.revision?.active && stage.revision.spent === 0 &&
          stage.comparison?.iteration === branch.sourceIteration);
        const needsUnifiedAssessment = Boolean(current && stage.phase !== "geometry" && stage.ready && stage.status === "awaiting_review" && !staleBranchAssessment);
        if (needsUnifiedAssessment || (!staleBranchAssessment && (stage.comparison || stage.recommendation || hasAssessmentFindings(stage.differences) || primary))) placeComparison("", primary || undefined);
        for (const revision of history) if (revision !== primary) placeComparison(`-${revision.id}`, revision);
      }
      if (historical) rounds.set(lane, { number: y, members: layout.slice(first) });
    }
    const allLanes = [
      { lane: "main", number: 1, items: mainStages, branch: undefined },
      ...branches.map((branch, index) => ({ lane: branch.id, number: index + 2, items: Object.values(branch.stages), branch })),
    ].filter(entry => entry.items.length > 0);
    const historicalLanes = allLanes.filter(entry => entry.lane !== activeLane());
    if (historicalLanes.length >= 2) {
      const stackEntries = historicalLanes.map(({ lane, number, items, branch }) => {
        const next = branches.findLast(item => (item.sourceBranchId ?? "main") === lane);
        const last = next ? items.find(stage => stage.phase === next.sourcePhase) : items.at(-1);
        const phase = next?.sourcePhase ?? last?.phase;
        const iteration = next?.sourceIteration ?? last?.iteration;
        const displayVer = last ? stageVersion(last, iteration, lane) : iteration;
        return {
          lane,
          number,
          description: [stages[phase], displayVer === undefined ? undefined : `第 ${displayVer} 版`].filter(Boolean).join(" · "),
          image: (last?.iteration === iteration ? last?.render : undefined) ?? next?.evidence?.comparison?.views?.reference,
          outcome: branch?.outcome,
          expanded: expandedHistory.has(lane),
        };
      });
      const stackRow = syncRow("history-stack", { stackEntries, open: historyStackOpen }, () => historyStackRow(stackEntries, historyStackOpen));
      stackRow.dataset.round = "history-stack";
      delete stackRow.dataset.fork;
      delete stackRow.dataset.feedback;
      place(stackRow, column, 1, "main");
      for (const entry of stackEntries) {
        if (!entry.expanded) summaries.set(entry.lane, stackRow);
      }
      const activeEntry = allLanes.find(entry => entry.lane === activeLane());
      if (activeEntry) {
        placeLane(activeEntry.items, activeEntry.lane, column + 1, 1, activeEntry.branch, stackRow);
      }
      let expandedRowY = 2;
      for (const { lane, number, items, branch } of historicalLanes) {
        if (!expandedHistory.has(lane)) continue;
        const first = layout.length;
        placeLane(items, lane, column, expandedRowY++, branch, stackRow);
        const placedFirst = layout[first];
        if (placedFirst) {
          placedFirst.dataset.round = lane;
          placedFirst.dataset.fork = stackRow.dataset.row;
          delete placedFirst.dataset.feedback;
        }
        rounds.set(lane, { number, members: layout.slice(first) });
      }
    } else {
      placeLane(mainStages, "main", column, 1);
      branches.forEach((branch, index) => {
        const anchor = branchAnchor(branch);
        placeLane(Object.values(branch.stages), branch.id, Number(anchor.style.gridColumnStart), index + 2, branch, anchor);
      });
    }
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
  agentProvider.disabled = submitting || Boolean(state);
  assetProvider.disabled = submitting || Boolean(state);
  $("start").disabled = submitting || authorizingTripo || (!state && videos.length > 0 && !videoReview.confirmed);
  const showTripoAuth = !state && assetProvider.value === "tripo_studio";
  const authBar = $("provider-auth");
  authBar.hidden = !showTripoAuth;
  if (showTripoAuth) {
    authBar.classList.toggle("authorized", tripoStudioAuth.authorized);
    $("provider-auth-status").lastElementChild.textContent = authorizingTripo ? "正在等待 Tripo Studio 登录授权…" :
      tripoStudioAuth.authorized ? "Tripo Studio 网页会员已授权" : "使用网页会员需先授权（启动时会自动打开登录页）";
    const authAction = $("provider-auth-action");
    authAction.disabled = submitting || authorizingTripo;
    authAction.textContent = tripoStudioAuth.authorized ? "退出授权" : "立即登录";
  }
  $("review-video").hidden = Boolean(state) || !videos.length;
  $("file-count").textContent = assets.length ? `${assets.length}/4` : "";
  $("demo").hidden = Boolean(state);
  $("delete").hidden = !state || example;
  $("delete").disabled = deleting;
  $("new").hidden = !state;
  $("follow").hidden = !state;
  $("project-name").textContent = example ? "高山木屋" : state ? state.prompt.trim().split("\n")[0] : "未命名场景";
  const connection = $("connection");
  connection.className = `connection${example ? " demo" : state?.status === "running" || state?.status === "idle" ? " live" : ""}`;
  const connectedLabel = agentLabels[state?.agentProvider] || "Agent";
  connection.lastChild.textContent = example ? "示例模式" : connection.classList.contains("live") ? `${connectedLabel} 已连接` : "本地工作区";
  syncCardDetails();
  syncRoundFrames(rounds);
  syncLiveStage();
  requestAnimationFrame(wire);
}

function buildFallbackLiveStage() {
  if (!state) return null;
  const lane = laneStages(activeLane()) ?? state.stages ?? {};
  const geomObjs = lane.geometry?.objects ?? [];
  const anchors = lane.layout?.layoutAnchors?.nodes ?? {};
  const nodes = geomObjs.map(obj => ({
    id: obj.id,
    label: obj.label || obj.id,
    sceneRole: obj.sceneRole ?? "subject",
    assetKind: obj.assetKind,
    stageState: obj.progress === "building" ? "building" : obj.status === "built" ? "built" : obj.progress === "generated" ? "generated" : anchors[obj.id] ? "massing" : "planned",
    bounds: anchors[obj.id] ?? null,
    refHint: obj.referenceLinks?.[0]?.box ? { layer: obj.referenceLinks[0].layer ?? "midground", box: obj.referenceLinks[0].box } : null,
    modelUrl: obj.model,
  }));
  let sceneGlb = null;
  let renderUrl = null;
  for (const p of ["final", "appearance", "lighting_base", "materials_base", "lighting", "materials", "composition", "geometry", "layout"]) {
    const st = lane[p];
    if (!st) continue;
    if (!sceneGlb) {
      const url = st.glb || st.fallbackGlb?.url;
      if (url) sceneGlb = { url, phase: p, iteration: st.iteration ?? 0 };
    }
    if (!renderUrl && st.render) renderUrl = st.render;
    if (sceneGlb && renderUrl) break;
  }
  return {
    phase: state.phase || "planning",
    status: state.sceneStatus || state.status || "edit",
    iteration: lane[state.phase]?.iteration ?? 0,
    primaryCamera: lane.layout?.layoutAnchors?.primaryCamera ?? null,
    nodes,
    sceneGlb,
    renderUrl,
  };
}

function computeLiveStageProgress(phase, liveData, demoState) {
  const order = ["planning", "layout", "geometry", "composition", "materials_base", "lighting_base", "appearance", "final"];
  const idx = Math.max(0, order.indexOf(phase || "planning"));
  if (phase === "final" && (state?.stages?.final?.purpose === "delivery" || state?.sceneStatus === "completed")) return 100;
  let base = (idx / (order.length - 1)) * 90 + 6;
  if (phase === "geometry") {
    const list = demoState ? (state?.stages?.geometry?.objects ?? []) : (liveData?.nodes ?? []);
    if (list.length) {
      const done = list.filter(n => n.status === "built" || n.stageState === "built" || n.stageState === "generated").length;
      base = 28 + (done / list.length) * 28;
    }
  }
  return Math.max(8, Math.min(98, Math.round(base)));
}

function computeLiveStageTicker(phase, liveData, demoState) {
  if (demoState) {
    if (!phase || phase === "planning") return "展开坐标地基 · 规划空间体块…";
    if (phase === "layout") return "平地起高楼 · 白模占位与主相机定位";
    if (phase === "geometry") {
      const objs = state?.stages?.geometry?.objects ?? [];
      const building = objs.find(o => o.progress === "building");
      const built = objs.filter(o => o.status === "built").length;
      return building ? `正在拔地而起：${building.label}（${built}/${objs.length}）` : `单体白模已就绪（${built}/${objs.length}）`;
    }
    if (phase === "composition") return "整场白模构图对齐 · 等待确认";
    if (phase === "materials_base") return "铺设基础材质与语义分区…";
    if (phase === "lighting_base") return "建立山口清晨主光与环境光…";
    if (phase === "appearance") return "材质与光影联合精修…";
    return "最终交付模型已就绪";
  }
  const nodes = liveData?.nodes ?? [];
  const building = nodes.filter(n => n.stageState === "building");
  const built = nodes.filter(n => n.stageState === "built" || n.stageState === "generated").length;
  const anchored = nodes.filter(n => Boolean(n.bounds)).length;
  if (!phase || phase === "planning") {
    return nodes.length ? `空间蓝图已落位 · 共 ${nodes.length} 个规划主体` : "正在分析参考图并展开 3D 空间蓝图…";
  }
  if (phase === "layout") {
    return anchored
      ? `平地起高楼 · 已锚定 ${anchored}/${nodes.length || anchored} 个白模尺度与机位`
      : "正在搭建粗体块白模与初始相机…";
  }
  if (phase === "geometry") {
    if (building.length) return `正在构建：${building.slice(0, 2).map(n => n.label).join("、")}（已完成 ${built}/${nodes.length}）`;
    return nodes.length ? `单体几何演进中 · 已就绪 ${built}/${nodes.length}` : "正在构建场景单体几何…";
  }
  if (phase === "composition") return liveData?.sceneGlb ? "全场景白模已载入 · 正在校准机位与景深" : "正在汇总全场景白模与多视角相机…";
  if (phase === "materials_base" || phase === "lighting_base" || phase === "appearance") {
    return `${stages[phase] ?? "外观"}演进中 · 可切换「渲染」查看实时成图`;
  }
  if (phase === "final") return "最终场景已交付 · 支持 360° 自由观察";
  return state?.activity || "实时同步场景状态…";
}

function resolveStageNodeBundle(nodeId) {
  if (!nodeId || !state) return null;
  const lane = laneStages(activeLane()) ?? state.stages ?? {};
  const geomObjs = lane.geometry?.objects ?? [];
  const liveNodes = state.liveStage?.nodes ?? [];
  const obj = geomObjs.find(m => m.id === nodeId);
  const ids = new Set([nodeId]);
  if (obj?.parts?.length) {
    for (const part of obj.parts) if (part?.id) ids.add(part.id);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const n of liveNodes) {
      if (n?.id && !ids.has(n.id) && n.parentId && ids.has(n.parentId)) {
        ids.add(n.id);
        changed = true;
      }
    }
  }
  const liveMatch = liveNodes.find(n => n.id === nodeId);
  const label = obj?.label || liveMatch?.label || nodeId;
  return { nodeId, nodeIds: [...ids], label };
}

function hoverLiveStageNode(nodeId) {
  const bundle = nodeId ? resolveStageNodeBundle(nodeId) : null;
  liveStageHoveredIds = bundle ? bundle.nodeIds : [];
  liveStageController?.setHoverNode?.(liveStageHoveredIds);
}

function focusLiveStageNode(nodeId) {
  const bundle = nodeId ? resolveStageNodeBundle(nodeId) : null;
  liveStageFocused = bundle;
  const chip = $("stage-focus-chip");
  if (chip) {
    chip.hidden = !bundle;
    if (bundle) chip.textContent = `◎ ${bundle.label} ×`;
  }
  liveStageController?.setFocusNode?.(bundle ? bundle.nodeIds : [], { frame: true });
}

function stageProfileUrl(stage) {
  return stage?.previewAssets?.find(asset => asset?.name === "render-profile.json")?.url || null;
}

function stageEnvironmentUrl(stage) {
  return stage?.previewAssets?.find(asset => asset?.name === "environment.exr")?.url || null;
}

function resolveInheritedPreviewAsset(lane, phase, getter) {
  const items = laneStages(lane);
  const direct = getter(items?.[phase]);
  if (direct) return direct;
  const litOrder = ["final", "appearance", "lighting_base", "lighting"];
  const idx = litOrder.indexOf(phase);
  if (idx >= 0) {
    for (let i = idx + 1; i < litOrder.length; i++) {
      const p = litOrder[i];
      const url = getter(items?.[p]) || getter(state?.stages?.[p]);
      if (url) return url;
    }
  }
  return null;
}

function resolveInheritedProfileUrl(lane, phase) {
  return resolveInheritedPreviewAsset(lane, phase, stageProfileUrl);
}

function resolveInheritedEnvironmentUrl(lane, phase) {
  return resolveInheritedPreviewAsset(lane, phase, stageEnvironmentUrl);
}

function resolveStageLiveData(baseLiveData) {
  if (!pinnedStagePreview || !state) {
    const lane = activeLane();
    const phase = state?.phase || "planning";
    const profileUrl = resolveInheritedProfileUrl(lane, phase);
    const environmentUrl = resolveInheritedEnvironmentUrl(lane, phase);
    const data = baseLiveData ? { ...baseLiveData, ...(profileUrl ? { profileUrl } : {}), ...(environmentUrl ? { environmentUrl } : {}) } : baseLiveData;
    return { data, pinned: false, phase };
  }
  const { lane, phase } = pinnedStagePreview;
  if (lane === activeLane() && phase === state.phase) {
    pinnedStagePreview = null;
    const profileUrl = resolveInheritedProfileUrl(lane, phase);
    const environmentUrl = resolveInheritedEnvironmentUrl(lane, phase);
    const data = baseLiveData ? { ...baseLiveData, ...(profileUrl ? { profileUrl } : {}), ...(environmentUrl ? { environmentUrl } : {}) } : baseLiveData;
    return { data, pinned: false, phase: state.phase || "planning" };
  }
  const stage = laneStages(lane)?.[phase];
  if (!stage) {
    pinnedStagePreview = null;
    return { data: baseLiveData, pinned: false, phase: state.phase || "planning" };
  }
  const stageGlbUrl = stage.glb || (phase !== "layout" ? stage.fallbackGlb?.url : undefined);
  const sceneGlb = stageGlbUrl
    ? { url: stageGlbUrl, phase, iteration: stage.glb ? (stage.iteration ?? 0) : (stage.fallbackGlb?.iteration ?? stage.iteration ?? 0) }
    : null;
  const geomObjById = phase === "geometry" && Array.isArray(stage.objects)
    ? new Map(stage.objects.map(o => [o.id, o]))
    : null;
  const nodes = (baseLiveData?.nodes ?? []).map(node => {
    if (phase === "layout") {
      const { modelUrl: _m, ...rest } = node;
      return { ...rest, stageState: "massing" };
    }
    if (phase === "geometry" && geomObjById) {
      const go = geomObjById.get(node.id);
      const nextState = go?.status === "built" ? "built" : go?.progress === "generated" ? "generated" : go?.progress === "building" ? "building" : "massing";
      const { modelUrl: _m, ...rest } = node;
      return { ...rest, stageState: nextState, ...(go?.model ? { modelUrl: go.model } : {}) };
    }
    const { modelUrl: _m, ...rest } = node;
    return { ...rest, stageState: "built" };
  });
  const renderUrl = stageEvidence(stage).image || stage.render || null;
  const primaryCamera = stage.primaryCamera ?? baseLiveData?.primaryCamera ?? null;
  const profileUrl = resolveInheritedProfileUrl(lane, phase);
  const environmentUrl = resolveInheritedEnvironmentUrl(lane, phase);
  return {
    pinned: true,
    phase,
    stage,
    data: {
      phase,
      status: stage.status || "done",
      iteration: stage.iteration ?? 0,
      primaryCamera,
      nodes,
      sceneGlb,
      renderUrl,
      ...(profileUrl ? { profileUrl } : {}),
      ...(environmentUrl ? { environmentUrl } : {}),
    },
  };
}

function syncLiveStage() {
  const backdrop = $("stage-backdrop");
  const hud = $("stage-hud");
  if (!backdrop || !hud) return;
  if (!state) {
    pinnedStagePreview = null;
    liveStageShowRender = false;
    lastLiveStageRunId = null;
    backdrop.hidden = true;
    hud.hidden = true;
    canvas.classList.remove("has-live-stage", "stage-interactive", "stage-peek");
    if (liveStageController) {
      liveStageController.dispose();
      liveStageController = undefined;
    }
    liveStageBooting = false;
    return;
  }
  const currentRunId = state.id ?? (example ? "__example__" : null);
  if (currentRunId !== lastLiveStageRunId) {
    lastLiveStageRunId = currentRunId;
    lastObservedStagePhase = null;
    pinnedStagePreview = null;
    liveStageShowRender = false;
    liveStageModeManual = false;
    liveStageMode = defaultStageViewMode(state.phase);
  }
  if (!pinnedStagePreview && state.phase && state.phase !== lastObservedStagePhase) {
    const prevPhase = lastObservedStagePhase;
    lastObservedStagePhase = state.phase;
    if (prevPhase && !liveStageModeManual && defaultStageViewMode(state.phase) !== liveStageMode) {
      liveStageMode = defaultStageViewMode(state.phase);
    }
  }

  const baseLiveData = example ? null : (state.liveStage ?? buildFallbackLiveStage());
  const resolved = example
    ? { data: null, pinned: false, phase: state.phase || "planning" }
    : resolveStageLiveData(baseLiveData);
  const phase = resolved.phase;
  const phaseText = stages[phase] ?? "规划";
  const demoState = example ? {
    phase,
    builtIds: (state.stages?.geometry?.objects ?? []).filter(o => o.status === "built").map(o => o.id),
    buildingIds: (state.stages?.geometry?.objects ?? []).filter(o => o.progress === "building").map(o => o.id),
  } : null;
  const liveData = resolved.data;

  hud.hidden = false;
  $("live-stage-phase").textContent = phaseText;
  hud.classList.toggle("is-idle", !state.busy && !example);
  hud.classList.toggle("is-pinned", resolved.pinned);
  const pinChip = $("stage-pin-chip");
  if (pinChip) {
    pinChip.hidden = !resolved.pinned;
    if (resolved.pinned) {
      const pinVer = resolved.stage ? stageVersion(resolved.stage, resolved.stage.iteration, resolved.lane) : undefined;
      const iterText = pinVer ? ` · 第 ${pinVer} 版` : "";
      pinChip.textContent = `回看${iterText} · 返回最新`;
    }
  }
  $("live-stage-ticker").textContent = resolved.pinned
    ? `正在还原${phaseText}阶段${liveData?.sceneGlb ? "" : "（灰盒占位）"}`
    : computeLiveStageTicker(phase, liveData, demoState);
  $("live-stage-progress-fill").style.width = `${computeLiveStageProgress(phase, liveData, demoState)}%`;

  for (const el of document.querySelectorAll(".node.phase.is-stage-previewed")) {
    el.classList.remove("is-stage-previewed");
  }
  if (resolved.pinned && pinnedStagePreview?.key) {
    const pinnedEl = document.querySelector(`[data-row="${CSS.escape(pinnedStagePreview.key)}"] .node.phase`);
    if (pinnedEl) pinnedEl.classList.add("is-stage-previewed");
  }

  const retryBtn = $("stage-retry-btn");
  if (retryBtn) {
    const showRetry = Boolean(!example && state && !state.connected && !state.busy && state.status !== "connecting" && (state.error || state.status === "failed"));
    retryBtn.hidden = !showRetry;
    retryBtn.textContent = state?.sceneId ? "重试连接" : "重新连接";
  }
  const hasCamera = Boolean(example || liveData?.primaryCamera?.location);
  const renderImg = $("live-stage-render");
  const viewportEl = $("live-stage-viewport");
  const hasRender = Boolean(!example && liveData?.renderUrl);
  const showRenderNow = Boolean(liveStageShowRender && hasRender);
  if (liveStageShowRender && !hasRender) liveStageShowRender = false;
  const renderBtn = $("stage-render-btn");
  const camBtn = $("stage-camera-btn");
  const orbitBtn = $("stage-orbit-btn");
  const peekBtn = $("stage-peek-btn");
  const toggleBtn = $("stage-toggle-btn");

  if (!liveStageVisible) {
    backdrop.hidden = true;
    canvas.classList.remove("has-live-stage", "stage-interactive", "stage-peek");
    liveStageController?.setPaused(true);
    if (renderBtn) renderBtn.hidden = true;
    if (camBtn) camBtn.hidden = true;
    if (orbitBtn) orbitBtn.hidden = true;
    if (peekBtn) peekBtn.hidden = true;
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-pressed", "false");
      toggleBtn.textContent = "显示 3D 背景";
    }
    return;
  }

  backdrop.hidden = false;
  canvas.classList.add("has-live-stage");
  const interactive = !showRenderNow && (liveStageInteractive || liveStagePeek);
  canvas.classList.toggle("stage-interactive", interactive);
  canvas.classList.toggle("stage-peek", liveStagePeek);

  if (renderImg && viewportEl) {
    renderImg.hidden = !showRenderNow;
    viewportEl.hidden = showRenderNow;
    if (showRenderNow && renderImg.getAttribute("src") !== liveData.renderUrl) {
      renderImg.setAttribute("src", liveData.renderUrl);
    }
  }
  if (renderBtn) {
    renderBtn.hidden = !hasRender;
    renderBtn.setAttribute("aria-pressed", String(showRenderNow));
    renderBtn.textContent = showRenderNow ? "3D 场景" : "渲染图";
  }
  if (camBtn) {
    camBtn.hidden = showRenderNow || !hasCamera;
    camBtn.setAttribute("aria-pressed", String(liveStageMode === "camera"));
  }
  if (orbitBtn) {
    orbitBtn.hidden = showRenderNow;
    orbitBtn.setAttribute("aria-pressed", String(liveStageInteractive));
  }
  if (peekBtn) {
    peekBtn.hidden = false;
    peekBtn.setAttribute("aria-pressed", String(liveStagePeek));
    peekBtn.textContent = showRenderNow ? "纯享渲染" : "纯享 3D";
  }
  if (toggleBtn) {
    toggleBtn.setAttribute("aria-pressed", "false");
    toggleBtn.textContent = "隐藏背景";
  }

  if (liveStageController && lastAppliedStageMode !== liveStageMode) {
    lastAppliedStageMode = liveStageMode;
    liveStageController.setViewMode(liveStageMode === "camera" ? "camera" : "orbit");
  }
  if (showRenderNow) {
    liveStageController?.setPaused(true);
  } else if (liveStageController) {
    liveStageController.setPaused(false);
    liveStageController.update(liveData, demoState);
  } else if (!liveStageBooting) {
    liveStageBooting = true;
    const viewport = $("live-stage-viewport");
    void previewModule().then(mod => {
      liveStageBooting = false;
      if (!state || !mod.createLiveStage) return;
      liveStageController = mod.createLiveStage(viewport, {
        onPickNode: pickedId => {
          // Stay in 纯享 3D (peek) mode while inspecting/orbiting; only exit via the HUD button or Esc.
          if (liveStagePeek) return;
          if (activeGeometryFocusHandler) activeGeometryFocusHandler(pickedId);
          else focusLiveStageNode(pickedId);
        },
      });
      liveStageController.setViewMode(liveStageMode === "camera" ? "camera" : "orbit");
      if (liveStageFocused?.nodeIds?.length) {
        liveStageController.setFocusNode?.(liveStageFocused.nodeIds, { frame: true });
      }
      syncLiveStage();
    }).catch(() => {
      liveStageBooting = false;
    });
  }
  const focusChip = $("stage-focus-chip");
  if (focusChip) {
    focusChip.hidden = !liveStageFocused;
    if (liveStageFocused) focusChip.textContent = `◎ ${liveStageFocused.label} ×`;
  }
}

{
  const backdrop = $("stage-backdrop");
  const hud = $("stage-hud");
  if (backdrop) {
    for (const evt of ["pointerdown", "wheel", "touchstart"]) {
      backdrop.addEventListener(evt, event => {
        if (liveStageInteractive || liveStagePeek) event.stopPropagation();
      }, { passive: true });
    }
  }
  if (hud) {
    for (const evt of ["pointerdown", "wheel", "touchstart"]) {
      hud.addEventListener(evt, event => event.stopPropagation(), { passive: true });
    }
  }
  $("stage-retry-btn")?.addEventListener("click", () => {
    triggerAgentRetry();
  });
  $("stage-pin-chip")?.addEventListener("click", () => {
    pinnedStagePreview = null;
    if (!liveStageModeManual) {
      liveStageMode = defaultStageViewMode(state?.phase);
    }
    syncLiveStage();
  });
  $("stage-render-btn")?.addEventListener("click", () => {
    liveStageShowRender = !liveStageShowRender;
    if (liveStageShowRender) liveStageInteractive = false;
    syncLiveStage();
  });
  $("stage-focus-chip")?.addEventListener("click", () => {
    focusLiveStageNode(null);
  });
  $("stage-camera-btn")?.addEventListener("click", () => {
    liveStageMode = liveStageMode === "camera" ? "orbit" : "camera";
    liveStageModeManual = true;
    lastAppliedStageMode = liveStageMode;
    if (liveStageMode === "camera" && liveStageFocused) focusLiveStageNode(null);
    liveStageController?.setViewMode(liveStageMode);
    syncLiveStage();
  });
  $("stage-orbit-btn")?.addEventListener("click", () => {
    liveStageInteractive = !liveStageInteractive;
    if (!liveStageInteractive) liveStagePeek = false;
    syncLiveStage();
  });
  $("stage-peek-btn")?.addEventListener("click", () => {
    liveStagePeek = !liveStagePeek;
    if (liveStagePeek) liveStageInteractive = true;
    syncLiveStage();
  });
  $("stage-toggle-btn")?.addEventListener("click", () => {
    liveStageVisible = !liveStageVisible;
    if (!liveStageVisible) {
      liveStageInteractive = false;
      liveStagePeek = false;
    }
    syncLiveStage();
  });
  window.addEventListener("keydown", event => {
    if (event.key === "Escape") {
      if (liveStagePeek || liveStageInteractive) {
        liveStagePeek = false;
        liveStageInteractive = false;
        syncLiveStage();
      } else if (liveStageFocused) {
        focusLiveStageNode(null);
      } else if (pinnedStagePreview) {
        pinnedStagePreview = null;
        if (!liveStageModeManual) liveStageMode = defaultStageViewMode(state?.phase);
        syncLiveStage();
      }
    }
  });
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
  if (state?.id !== snapshot.id) { expandedHistory.clear(); historyStackOpen = false; }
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
  agentProvider.value = snapshot.agentProvider ?? "codex";
  assetProvider.value = snapshot.assetProvider ?? "auto";
  render();
  if (branch) requestAnimationFrame(() => locate(savedRows.get(rowKey(branch.id, branch.targetPhase))?.element ?? savedRows.get(activeRowKey())?.element));
}
async function poll(id) {
  try {
    const snapshot = await api(`/api/runs/${id}`);
    if (state?.id !== id || deleting) return;
    accept(snapshot);
    pollTimer = setTimeout(() => void poll(id), 1000);
  } catch {
    if (state?.id !== id || deleting) return;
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
    reviewId: stage.decision?.reviewId ?? null, revisionId: stage.revisionId ?? null, approved, feedback, additionalBudget });
}
async function refreshTripoStudioAuth() {
  try {
    const status = await api("/api/oauth/tripo-studio/status");
    tripoStudioAuth = { authorized: Boolean(status.authorized), loaded: true };
  } catch {
    tripoStudioAuth = { authorized: false, loaded: true };
  }
  render();
  return tripoStudioAuth.authorized;
}
function openTripoStudioAuthPopup() {
  const width = 540, height = 720;
  const left = Math.max(0, Math.round(window.screenX + (window.outerWidth - width) / 2));
  const top = Math.max(0, Math.round(window.screenY + (window.outerHeight - height) / 2));
  return window.open("/api/oauth/tripo-studio/start", "unistudio-tripo-auth",
    `width=${width},height=${height},left=${left},top=${top}`);
}
function waitForTripoStudioAuth(popup) {
  if (!popup) return Promise.reject(new Error("授权窗口被浏览器拦截，请允许本机弹窗后点击「立即登录」重试。"));
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (ok, value) => {
      if (settled) return;
      settled = true;
      clearInterval(poller);
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      if (ok) resolve(value);
      else reject(value instanceof Error ? value : new Error(value));
    };
    const onMessage = event => {
      if (event.data?.type !== "unistudio:tripo-studio-auth") return;
      try {
        const sender = new URL(event.origin);
        if (sender.port !== location.port || !["127.0.0.1", "localhost"].includes(sender.hostname)) return;
      } catch { return; }
      if (event.data.ok) void refreshTripoStudioAuth().then(() => finish(true, true));
      else finish(false, new Error(event.data.error || "未完成 Tripo Studio 授权"));
    };
    window.addEventListener("message", onMessage);
    const poller = setInterval(async () => {
      if (settled) return;
      const authorized = await refreshTripoStudioAuth();
      if (authorized) return finish(true, true);
      if (popup.closed) finish(false, new Error("已关闭授权窗口，请完成 Tripo Studio 登录后重试。"));
    }, 1200);
    const timer = setTimeout(() => finish(false, new Error("Tripo Studio 授权超时，请重新点击登录。")), 5 * 60_000);
  });
}
async function authorizeTripoStudio(popup = openTripoStudioAuthPopup()) {
  authorizingTripo = true;
  render();
  try {
    await waitForTripoStudioAuth(popup);
  } finally {
    authorizingTripo = false;
    render();
  }
}
async function authorizeTripoStudioAndResume() {
  if (authorizingTripo || !state?.id || example) return;
  const popup = openTripoStudioAuthPopup();
  const id = state.id;
  try {
    await authorizeTripoStudio(popup);
    if (state?.id !== id) return;
    const snapshot = await api(`/api/runs/${id}`);
    if (state?.id !== id) return;
    accept(snapshot);
    if (!snapshot.busy && snapshot.connected) {
      await act({ action: "message", text: "我已在 Studio 完成 Tripo Studio 网页会员授权，请继续当前 3D 资产生成与场景构建。" });
    }
  } catch (cause) {
    window.alert(cause.message);
  }
}
assetProvider.onchange = () => {
  problem("");
  render();
  if (assetProvider.value === "tripo_studio") void refreshTripoStudioAuth();
};
$("provider-auth-action").onclick = async () => {
  if (submitting || authorizingTripo) return;
  problem("");
  if (tripoStudioAuth.authorized) {
    try {
      await api("/api/oauth/tripo-studio/logout", post({}));
      tripoStudioAuth = { authorized: false, loaded: true };
      render();
    } catch (cause) {
      problem(cause.message);
    }
    return;
  }
  const popup = openTripoStudioAuthPopup();
  try {
    await authorizeTripoStudio(popup);
  } catch (cause) {
    problem(cause.message);
  }
};

composer.addEventListener("submit", async event => {
  event.preventDefault();
  if (state || $("start").disabled) return;
  if (!prompt.value.trim()) {
    problem("输入场景描述后再启动 Agent");
    locate(composer);
    prompt.focus({ preventScroll: true });
    return;
  }
  if (assetProvider.value === "tripo_studio" && !tripoStudioAuth.authorized) {
    const popup = openTripoStudioAuthPopup();
    submitting = true;
    render();
    problem("正在等待 Tripo Studio 网页会员登录授权…");
    try {
      await authorizeTripoStudio(popup);
      problem("");
    } catch (cause) {
      problem(cause.message);
      submitting = false;
      render();
      return;
    }
  }
  submitting = true;
  render();
  problem("");
  try {
    const uploads = assets;
    const draft = await api("/api/runs", post({
      prompt: prompt.value,
      agentProvider: agentProvider.value,
      assetProvider: assetProvider.value,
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
    localStorage.setItem(runKey, state.id);
    history.replaceState(history.state, "", `/?run=${encodeURIComponent(state.id)}`);
    void refreshCanvasList({ silent: true });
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
  historyStackOpen = false;
  geometryUiState.clear();
  pendingRoutingChanges.clear();
  if ($("inspector").open) $("inspector").close();
  if ($("confirm-delete").open) $("confirm-delete").close();
  startingExport = false;
  exportMessage = "";
  selectedSceneRegion = undefined;
  for (const asset of assets) {
    if (asset.url?.startsWith("blob:")) URL.revokeObjectURL(asset.url);
    if (!asset.sampling) discardVideo(asset.videoId);
  }
  videoReview = { confirmed: false, note: "" };
  if (liveStageController) {
    liveStageController.dispose();
    liveStageController = undefined;
  }
  liveStageBooting = false;
  liveStageMode = "orbit";
  liveStageModeManual = false;
  lastAppliedStageMode = "orbit";
  lastObservedStagePhase = null;
  liveStageVisible = true;
  liveStageInteractive = false;
  liveStagePeek = false;
  liveStageFocused = null;
  liveStageHoveredIds = [];
  pinnedStagePreview = null;
  liveStageShowRender = false;
  lastLiveStageRunId = null;
  activeGeometryFocusHandler = null;
  example = false;
  assets = [];
  state = undefined;
  savedRows.clear();
  prompt.value = "";
  agentProvider.value = defaultAgentProvider;
  assetProvider.value = "auto";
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
function formatRelativeTime(iso) {
  const ts = Date.parse(iso || "");
  if (!Number.isFinite(ts)) return "";
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 60) return "刚刚";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} 分钟前`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} 小时前`;
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mi = String(d.getMinutes()).padStart(2, "0");
  return `${mm}-${dd} ${hh}:${mi}`;
}

function canvasStatusBadge(item) {
  if (item.busy) return { text: "处理中", cls: "is-busy" };
  if (item.status === "failed") return { text: "异常", cls: "is-failed" };
  if (item.phase === "final" && item.sceneStatus === "done") return { text: "已完成", cls: "is-done" };
  if (item.connected) return { text: "已连接", cls: "is-live" };
  return { text: "已保存", cls: "" };
}

function renderCanvasList() {
  const countEl = $("canvas-list-count");
  const totalEl = $("canvas-drawer-total");
  const listEl = $("canvas-drawer-list");
  if (!listEl) return;
  const total = canvasListItems.length;
  if (countEl) {
    countEl.textContent = String(total);
    countEl.hidden = !canvasListLoaded || total === 0;
  }
  if (totalEl) totalEl.textContent = String(total);
  if (!canvasDrawerOpen) return;

  const query = ($("canvas-drawer-filter")?.value || "").trim().toLowerCase();
  const filtered = query
    ? canvasListItems.filter(item => {
        const phaseLabel = stages[item.phase] || item.phase || "";
        return (
          item.title.toLowerCase().includes(query) ||
          item.prompt.toLowerCase().includes(query) ||
          phaseLabel.toLowerCase().includes(query) ||
          item.id.toLowerCase().includes(query)
        );
      })
    : canvasListItems;

  if (canvasListLoading && !canvasListLoaded) {
    listEl.replaceChildren(node("div", "canvas-drawer-empty", "正在加载画布列表…"));
    return;
  }
  if (!filtered.length) {
    listEl.replaceChildren(node("div", "canvas-drawer-empty", query ? "没有匹配的画布" : "暂无已保存的画布，点击「+ 新建」开始创建。"));
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const item of filtered) {
    const isActive = Boolean(state?.id && !example && state.id === item.id);
    const card = node("div", `canvas-item${isActive ? " is-active" : ""}`);
    card.setAttribute("role", "listitem");
    card.tabIndex = 0;
    card.addEventListener("click", () => void openCanvas(item.id));
    card.addEventListener("keydown", event => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        void openCanvas(item.id);
      }
    });

    const thumb = node("div", "canvas-item-thumb");
    if (item.thumbnail) {
      const img = node("img");
      img.src = item.thumbnail;
      img.alt = "";
      img.loading = "lazy";
      img.onerror = () => { thumb.textContent = stages[item.phase] || "3D"; };
      thumb.append(img);
    } else {
      thumb.textContent = stages[item.phase] || "新画布";
    }

    const body = node("div", "canvas-item-body");
    const title = node("div", "canvas-item-title", item.title);
    title.title = item.prompt || item.title;

    const meta = node("div", "canvas-item-meta");
    const st = canvasStatusBadge(item);
    const phaseName = stages[item.phase] || "规划";
    const badge = node("span", `canvas-item-badge ${st.cls}`);
    badge.append(node("i"), document.createTextNode(`${phaseName} · ${st.text}`));
    meta.append(badge);
    if (item.iteration > 0) meta.append(node("span", "", `第 ${item.iteration} 版`));
    meta.append(node("span", "canvas-item-time", formatRelativeTime(item.updatedAt)));

    body.append(title, meta);

    const delBtn = node("button", "canvas-item-del", "×");
    delBtn.type = "button";
    delBtn.title = "删除画布";
    delBtn.setAttribute("aria-label", `删除画布 ${item.title}`);
    delBtn.addEventListener("click", event => {
      event.stopPropagation();
      openDeleteConfirm({ id: item.id, title: item.title });
    });

    card.append(thumb, body, delBtn);
    fragment.append(card);
  }
  listEl.replaceChildren(fragment);
}

async function refreshCanvasList({ silent = false } = {}) {
  if (canvasListLoading) return;
  canvasListLoading = true;
  if (!silent) renderCanvasList();
  try {
    const data = await api("/api/runs");
    canvasListItems = Array.isArray(data?.runs) ? data.runs : [];
    canvasListLoaded = true;
  } catch {
    // Keep existing list on transient error.
  } finally {
    canvasListLoading = false;
    renderCanvasList();
  }
}

function openCanvasDrawer() {
  canvasDrawerOpen = true;
  $("canvas-drawer").hidden = false;
  $("canvas-drawer-backdrop").hidden = false;
  $("canvas-list-btn").setAttribute("aria-expanded", "true");
  renderCanvasList();
  void refreshCanvasList();
  requestAnimationFrame(() => $("canvas-drawer-filter")?.focus());
}

function closeCanvasDrawer() {
  if (!canvasDrawerOpen) return;
  canvasDrawerOpen = false;
  $("canvas-drawer").hidden = true;
  $("canvas-drawer-backdrop").hidden = true;
  $("canvas-list-btn").setAttribute("aria-expanded", "false");
}

async function openCanvas(id) {
  if (!id) return;
  if (state?.id === id && !example) {
    closeCanvasDrawer();
    return;
  }
  closeCanvasDrawer();
  reset();
  try {
    const snapshot = await api(`/api/runs/${id}`);
    initial = false;
    accept(snapshot);
    sessionStorage.setItem(runKey, id);
    localStorage.setItem(runKey, id);
    history.replaceState(history.state, "", `/?run=${encodeURIComponent(id)}`);
    requestAnimationFrame(() => frame(true));
    void poll(id);
    renderCanvasList();
  } catch (cause) {
    problem(cause.message || "无法加载该画布");
  }
}

function openDeleteConfirm(target = null) {
  if (deleting) return;
  const resolved = target && target.id
    ? target
    : (state?.id && !example ? { id: state.id, title: state.prompt.trim().split("\n")[0] || "当前画布" } : null);
  if (!resolved) return;
  deleteTarget = resolved;
  $("delete-note").textContent = resolved.title || "当前画布";
  $("delete-problem").textContent = "";
  $("delete-problem").hidden = true;
  $("confirm-delete").showModal();
}
async function deleteCanvas() {
  const target = deleteTarget ?? (state?.id && !example ? { id: state.id } : null);
  if (!target?.id || deleting) return;
  const id = target.id;
  const isCurrent = state?.id === id && !example;
  deleting = true;
  $("delete-problem").hidden = true;
  $("delete-confirm").disabled = true;
  $("delete-confirm").textContent = "正在删除…";
  $("delete-cancel").disabled = true;
  $("delete-close").disabled = true;
  render();
  try {
    if (isCurrent) clearTimeout(pollTimer);
    try {
      await api(`/api/runs/${id}`, { method: "DELETE" });
    } catch (cause) {
      if (cause.status !== 404) throw cause;
    }
    if (sessionStorage.getItem(runKey) === id) sessionStorage.removeItem(runKey);
    if (localStorage.getItem(runKey) === id) localStorage.removeItem(runKey);
    canvasListItems = canvasListItems.filter(item => item.id !== id);
    deleteTarget = null;
    $("confirm-delete").close();
    if (isCurrent) {
      history.replaceState(history.state, "", "/");
      reset();
    }
    renderCanvasList();
    void refreshCanvasList({ silent: true });
  } catch (cause) {
    $("delete-problem").textContent = cause.message || "删除失败，请重试";
    $("delete-problem").hidden = false;
    if (isCurrent && state?.id === id) pollTimer = setTimeout(() => void poll(id), 1000);
  } finally {
    deleting = false;
    $("delete-confirm").disabled = false;
    $("delete-confirm").textContent = "确认删除";
    $("delete-cancel").disabled = false;
    $("delete-close").disabled = false;
    render();
  }
}
$("delete").onclick = () => openDeleteConfirm();
$("delete-cancel").onclick = () => { if (!deleting) { deleteTarget = null; $("confirm-delete").close(); } };
$("delete-close").onclick = () => { if (!deleting) { deleteTarget = null; $("confirm-delete").close(); } };
$("delete-confirm").onclick = () => void deleteCanvas();
$("confirm-delete").addEventListener("cancel", event => {
  if (deleting) event.preventDefault();
  else deleteTarget = null;
});
$("canvas-list-btn").onclick = () => {
  if (canvasDrawerOpen) closeCanvasDrawer();
  else openCanvasDrawer();
};
$("canvas-drawer-close").onclick = closeCanvasDrawer;
$("canvas-drawer-backdrop").onclick = closeCanvasDrawer;
$("canvas-drawer-filter").addEventListener("input", renderCanvasList);
$("canvas-drawer-new").onclick = () => {
  closeCanvasDrawer();
  history.replaceState(history.state, "", "/?new");
  reset();
  requestAnimationFrame(() => prompt.focus());
};
window.addEventListener("keydown", event => {
  if (event.key === "Escape" && canvasDrawerOpen && !$("confirm-delete").open && !$("inspector").open) {
    closeCanvasDrawer();
  }
});
$("new").onclick = () => location.assign("/?new");
$("demo").onclick = demo;

render();
void refreshTripoStudioAuth();
void refreshCanvasList({ silent: true });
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
