const $ = id => document.getElementById(id);
const canvas = $("canvas");
const graph = $("graph");
const composer = $("composer");
const prompt = $("prompt");
const edges = $("edges");
const flow = $("flow");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const rows = $("rows");
const savedRows = new Map();
const stages = {
  geometry: "几何", composition: "构图", materials: "材质", materials_base: "基础材质",
  lighting: "灯光", lighting_base: "基础灯光", appearance: "外观", final: "最终交付",
};
const objects = {
  planned: "待构建", built: "已构建", hidden: "隐藏", unsupported: "待解决", effect_only: "效果",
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
let demoModule;
let flowFrame;
let startingExport = false;
let exportMessage = "";
const runKey = "unistudio-run";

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
    prompt: [[[3, 5], [19, 5], [19, 16], [10, 16], [6, 19], [6, 16], [3, 16], [3, 5]], [[7, 9], [15, 9]], [[7, 12], [12, 12]]],
    spark: [[[11, 2], [13.5, 8.5], [20, 11], [13.5, 13.5], [11, 20], [8.5, 13.5], [2, 11], [8.5, 8.5], [11, 2]]],
    model: [[[11, 2], [19, 6.5], [19, 15.5], [11, 20], [3, 15.5], [3, 6.5], [11, 2]], [[3, 6.5], [11, 11], [19, 6.5]], [[11, 11], [11, 20]]],
    photo: [[[3, 4], [19, 4], [19, 18], [3, 18], [3, 4]], [[3, 15], [8, 10], [13, 15], [16, 12], [19, 15]], [[14, 7], [15, 7]]],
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
    return [((outgoing ? box.right : box.left) - rect.left) / view.scale,
      (box.top + box.height / 2 - rect.top) / view.scale];
  }
  const groups = [{ cards: [composer] }, ...[...rows.children].map(row => ({
    key: row.dataset.row, cards: [...row.querySelectorAll("[data-wire]")],
  })).filter(group => group.cards.length)];
  const activeKey = workflowActivity()?.kind === "working" ? state.phase || "agent" : undefined;
  for (let index = 1; index < groups.length; index++) {
    const previous = groups[index - 1];
    const next = groups[index];
    const sources = previous.cards.map(card => point(card, true));
    const destinations = next.cards.map(card => point(card, false));
    const trunk = (Math.max(...sources.map(([x]) => x)) + Math.min(...destinations.map(([x]) => x))) / 2;
    const center = (height - 6) / 2;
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
}
reducedMotion.addEventListener("change", wire);
rows.addEventListener("animationend", event => { if (event.animationName === "reveal") wire(); });
new ResizeObserver(wire).observe(graph);
new ResizeObserver(() => { if (initial) frame(); }).observe(canvas);

canvas.addEventListener("wheel", event => {
  if (event.target.closest("textarea, .agent-note")) return;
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
  if (event.button !== 1 && (event.button !== 0 || event.target.closest("button, input, textarea, a, .agent-note") ||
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
  if (event.code === "Space" && !event.target.closest("input, textarea, button, a") && !$("inspector").open) {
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
$("follow").onclick = () => locate(rows.querySelector(`[data-row="${state?.phase || "agent"}"] [data-wire]`) || rows.lastElementChild);

function ports(card) {
  card.dataset.wire = "";
  card.append(node("i", "port-in"), node("i", "port"));
  return card;
}
function previewModule() { return demoModule ??= import("/preview.js"); }
function media({ url, sample, kind }, label) {
  const element = node("div", "media");
  if (url && kind !== "model") {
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
function tile({ name, subtitle, url, model, sample, kind = "model", empty, detail, onClick, nodeId }) {
  const card = node("button", `node tile${empty ? " empty" : ""}`);
  card.type = "button";
  card.append(media({ url, sample, kind }, name), node("strong", "tile-name", name), node("span", "tile-meta", subtitle));
  card.onclick = onClick ?? (() => inspect({ title: name, note: detail || subtitle, image: kind === "photo" ? url : undefined, model, sample, nodeId }));
  return ports(card);
}
function inspect({ title, note, image, model, sample, views = [], files = [], nodeId }) {
  if (closePreview) closePreview();
  const version = ++inspectionVersion;
  const dialog = $("inspector");
  const target = $("detail-body");
  $("detail-title").textContent = title;
  $("detail-note").textContent = note || "";
  target.replaceChildren();
  const actions = $("detail-actions");
  actions.replaceChildren();
  if (!dialog.open) dialog.showModal();
  function showImage(url, label = title) {
    closePreview?.();
    closePreview = undefined;
    const img = node("img");
    img.src = url;
    img.alt = label;
    target.replaceChildren(img);
  }
  async function showModel() {
    target.replaceChildren(node("p", "", "正在加载 3D 预览"));
    try {
      const module = await previewModule();
      if (version !== inspectionVersion) return;
      const dispose = await module.openPreview(target, { model, sample, nodeId });
      if (version !== inspectionVersion) dispose();
      else closePreview = dispose;
    } catch {
      if (version === inspectionVersion) target.replaceChildren(node("p", "", "无法加载 3D 预览"));
    }
  }
  if (image) showImage(image);
  else if (model || sample) void showModel();
  else target.append(node("p", "", note || "此节点尚未生成可预览的产物"));
  if (model || sample) actions.append(button("查看 3D", showModel));
  if (image && views.length) actions.append(button("主视图", () => showImage(image)));
  const labels = { "review-main.png": "主视图", "review-front.png": "正视图", "review-side.png": "侧视图",
    "review-top.png": "俯视图", "review-perspective.png": "透视图" };
  views.filter(view => view.name !== "review-main.png").forEach(view => {
    const label = labels[view.name] || view.name;
    actions.append(button(label, () => showImage(view.url, label)));
  });
  files.forEach(file => {
    const link = node("a", "quiet", `下载 ${file.name.split(".").at(-1).toUpperCase()}`);
    link.href = file.url;
    link.download = file.name;
    actions.append(link);
  });
}
$("close").onclick = () => $("inspector").close();
$("inspector").addEventListener("close", () => {
  inspectionVersion++;
  closePreview?.();
  closePreview = undefined;
});

function fileLabel(asset) {
  const format = asset.extension.slice(1).toUpperCase();
  if (!asset.size) return format;
  const size = asset.size < 1024 ** 2 ? `${Math.max(1, Math.round(asset.size / 1024))} KB` : `${(asset.size / 1024 ** 2).toFixed(1)} MB`;
  return `${format} · ${size}`;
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
      const card = tile({ name: asset.name, subtitle: fileLabel(asset), url: model ? undefined : asset.url, model: model ? asset.url : undefined,
        sample: asset.sample, kind: model ? "model" : "photo" });
      if (!state && !example) {
        const wrap = node("div", "asset-wrap");
        const remove = button("×", () => {
          URL.revokeObjectURL(asset.url);
          assets.splice(index, 1);
          render();
          if (!assets.length) { initial = true; frame(); }
        }, "remove");
        remove.setAttribute("aria-label", `移除 ${asset.name}`);
        wrap.append(card, remove);
        cards.append(wrap);
      } else cards.append(card);
    }
  }
  group.append(cards, node("div", "asset-summary", `输入资产 · ${assets.length} 份`));
  return group;
}

function hasGlb(stage) {
  return stage?.files?.some(file => file.name === "final.glb") || Boolean(example && stage?.purpose === "delivery");
}
function exporting(stage) {
  return startingExport || state?.exportStarting || (stage?.jobKind === "export" && ["queued", "running"].includes(stage.job));
}

function workflowActivity(stage = state?.stages[state.phase]) {
  if (!state) return undefined;
  if (state.error) return { kind: "failed", text: "连接异常" };
  if (exporting(stage)) return { kind: "working", text: "Blender 正在导出" };
  if (stage?.exportIssue && !hasGlb(stage)) return { kind: "failed", text: "导出未完成" };
  if (stage?.job === "failed") return { kind: "failed", text: "场景操作失败" };
  if (state.permissions?.length) return { kind: "waiting", text: "等待你授权" };
  if (stage?.job === "running") return { kind: "working", text: "Blender 正在生成" };
  if (stage?.job === "queued") return { kind: "working", text: "Blender 任务排队中" };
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
  return { kind: "waiting", text: state.connected ? "等待你的回复" : "等待继续" };
}

function activityBadge(activity, className = "phase-state") {
  const badge = node("span", className, activity.text);
  badge.dataset.flow = activity.kind;
  return badge;
}

function agentRow() {
  const group = node("section", "row");
  const card = node("article", "node agent");
  card.setAttribute("aria-label", "Agent 状态");
  const title = node("div", "node-head");
  const name = node("div");
  name.append(node("h2", "", "Agent"));
  const phase = stages[state.phase] || "准备";
  const currentStage = state.stages[state.phase];
  const finished = currentStage?.purpose === "delivery" && hasGlb(currentStage);
  let message = "正在理解任务";
  if (!example && !state.busy && !state.phase) message = "可以回复 Agent";
  if (state.phase) message = `当前阶段 · ${phase}`;
  if (finished) message = "已生成交付产物";
  name.append(node("p", "", message));
  title.append(icon("spark", "stamp"), name, activityBadge(workflowActivity(currentStage), "agent-phase"));
  card.append(title);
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
  card.append(node("div", "agent-note", state.error || state.text || (state.busy && !state.phase ? state.activity : "")));
  const actions = node("div", "action-line");
  if (state.permissions?.length) {
    const permission = state.permissions[0];
    const detail = node("details", "inline-message");
    detail.append(node("summary", "", permission.title));
    if (permission.details) detail.append(node("pre", "", permission.details));
    card.append(detail);
    for (const option of permission.options) {
      actions.append(button(option.name, () => void act({ action: "permission", id: permission.id, optionId: option.optionId })));
    }
  } else if (state.busy && !example && state.status === "running") {
    actions.append(button("停止 Agent", () => void act({ action: "cancel" })));
  } else if (state.error && !state.sceneId && !state.connected && !state.busy) {
    actions.append(button("重新连接", () => void act({ action: "start" })));
  } else if (!example && state.connected && !finished && !state.busy && !exporting(currentStage)) {
    const reply = node("input");
    reply.placeholder = "回复 Agent";
    reply.setAttribute("aria-label", "回复 Agent");
    const send = () => { if (reply.value.trim()) void act({ action: "message", text: reply.value }); };
    reply.addEventListener("keydown", event => { if (event.key === "Enter") send(); });
    actions.append(reply, button("发送", send, "primary"));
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

function geometryRow(stage, structuralPreview, activity) {
  const group = node("section", "row group");
  const title = node("div", "section-title", "几何");
  const models = stage.objects ?? [];
  title.append(node("span", "", models.length ? `${models.length} 个对象` : "结构预览"));
  const cards = node("div", "cards geometry-cards");
  if (stage.render) cards.append(tile({ name: "结构预览", subtitle: `第 ${stage.iteration} 版`, url: stage.render, model: stage.glb, kind: "photo" }));
  const targets = new Map();
  for (const model of models) {
    const canPreview = structuralPreview && model.status === "built";
    const sourceNote = canPreview && structuralPreview.phase === "composition"
      ? `预览来自第 ${structuralPreview.iteration} 版构图白模` : undefined;
    const card = tile({
      name: model.label, subtitle: objects[model.status] || model.status,
      detail: [model.description, sourceNote].filter(Boolean).join(" · "),
      model: canPreview ? structuralPreview.glb : undefined,
      nodeId: canPreview ? model.id : undefined,
      sample: model.sample, ...(model.url ? { url: model.url, kind: "photo" } : {}),
    });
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
  if (!cards.children.length) cards.append(tile({ name: "正在构建几何", subtitle: "等待首个结构产物" }));
  group.append(title);
  if (activity && !stage.ready) group.append(activityBadge(activity));
  const budget = budgetDisplay(stage);
  if (budget) {
    const summary = node("div", "geometry-budget");
    summary.append(budget);
    group.append(summary);
  }
  group.append(cards);
  if (stage.ready && state.phase === stage.phase) {
    const reviewCard = stageRow(stage, activity).firstElementChild;
    reviewCard.removeAttribute("data-wire");
    reviewCard.querySelectorAll(".port-in, .port").forEach(port => port.remove());
    group.append(reviewCard);
  }
  return group;
}
const sampleLabel = {
  geometry: "场景结构", composition: "白模场景", materials: "材质预览", materials_base: "材质预览",
  lighting: "灯光预览", lighting_base: "灯光预览", appearance: "外观预览", final: "交付预览",
};
function stageRow(stage, activity) {
  const { phase } = stage;
  const group = node("section", "row");
  const card = node("article", `node phase${state.phase === phase ? " current" : ""}`);
  const head = node("div", "node-head");
  const text = node("div");
  const hasPreview = stage.render || stage.glb || stage.sample;
  text.append(node("h2", "", stages[phase]), node("p", "", hasPreview
    ? `${sampleLabel[phase]} · 第 ${stage.iteration} 版` : "预览生成后将在这里显示"));
  const badge = activityBadge(activity ?? { kind: "done", text: "已完成" });
  head.append(icon(phase === "composition" ? "model" : "photo", "stamp"), text, badge);
  if (activity?.kind === "working") card.classList.add("working");
  card.append(head);
  if (phase !== "geometry") {
    const budget = budgetDisplay(stage);
    if (budget) card.append(budget);
  }
  if (hasPreview) {
    const preview = node("button", "media-button");
    preview.type = "button";
    preview.setAttribute("aria-label", `查看${sampleLabel[phase]}`);
    preview.append(media({ url: stage.render, sample: stage.sample, kind: "photo" }, sampleLabel[phase]));
    preview.onclick = () => inspect({ title: sampleLabel[phase], note: `${stages[phase]} · 第 ${stage.iteration} 版`,
      image: stage.render, model: stage.glb, sample: stage.sample, views: stage.views, files: stage.files });
    card.append(preview);
  }
  if (phase === state.phase && stage.purpose === "delivery" && !hasGlb(stage) && !exporting(stage)) {
    const issue = exportMessage || (stage.exportIssue === "disk_full" ? "上次导出时磁盘空间不足。释放空间后可继续导出。" :
      stage.exportIssue === "failed" ? "上次导出未完成，可以从已审阅的版本继续。" : "");
    if (issue) card.append(node("p", "inline-message", issue));
  } else if (stage.error && stage.purpose !== "delivery") {
    card.append(node("p", "inline-message", "场景操作失败，等待 Agent 检查。"));
  }
  const actions = node("div", "action-line");
  if (stage.ready && state.phase === phase) {
    if (stage.decision?.issues?.length) {
      const summary = node("details", "inline-message");
      summary.append(node("summary", "", "查看待解决项"));
      const list = node("ul");
      const carried = stage.decision.checkpointIssues || stage.decision.issues;
      if (stage.iteration !== stage.decision.reviewedIteration) {
        summary.append(node("p", "", `当前展示第 ${stage.iteration} 版，最近一次审阅为第 ${stage.decision.reviewedIteration} 版。`));
      }
      carried.forEach(issue => list.append(node("li", "", issue.evidence || issue.id)));
      summary.append(list);
      card.append(summary);
    }
    const confirm = button(stage.decision ? "接受差异并继续" : "确认构图", () => void review(stage, true), "primary");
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
    } else actions.append(modify, confirm);
  }
  if (stage.files?.length) {
    stage.files.forEach(file => {
      const link = node("a", "quiet", `下载 ${file.name.split(".").at(-1).toUpperCase()}`);
      link.href = file.url;
      link.download = file.name;
      actions.append(link);
    });
  }
  if (!example && stage.purpose === "delivery" && phase === state.phase && !hasGlb(stage)) {
    const resume = button(exporting(stage) ? "正在导出" : "继续导出", () => void retryExport(stage), "primary");
    resume.disabled = Boolean(state.busy || startingExport || exporting(stage) || ["queued", "running"].includes(stage.job));
    actions.append(resume);
  }
  card.append(actions);
  group.append(ports(card));
  return group;
}

function showFeedback(actions, stage) {
  const previous = [...actions.childNodes];
  const form = node("form", "feedback-form");
  const field = node("input");
  field.required = true;
  field.maxLength = 4000;
  field.placeholder = "例如，把木屋往左移一些";
  const fieldLabel = node("label", "", "修改要求");
  fieldLabel.append(field);
  form.append(fieldLabel);

  const needsBudget = stage.modification === "scoped" || stage.modification === "grant";
  let round;
  if (needsBudget) {
    const roundLabel = node("label", "round-input", stage.modification === "scoped" ? "本次修订轮数" : "追加轮数");
    round = node("input");
    round.type = "number";
    round.min = 1;
    round.max = 8;
    round.required = true;
    roundLabel.append(round);
    form.append(roundLabel, node("p", "", stage.modification === "scoped"
      ? "填写 1–8 轮。Agent 会列出受影响的对象，确认范围和轮数后开始修订。"
      : "本阶段的轮数已用完，可明确追加 1–8 轮。"));
  } else if (stage.decision?.remainingRounds > 0) {
    form.append(node("p", "", `本阶段还可修改 ${stage.decision.remainingRounds} 轮。`));
  }
  const controls = node("div", "feedback-controls");
  const submit = node("button", "primary", stage.modification === "scoped" ? "提交修订提议" : "提交修改");
  submit.type = "submit";
  controls.append(button("取消", () => actions.replaceChildren(...previous)), submit);
  form.append(controls);
  form.onsubmit = event => {
    event.preventDefault();
    if (!field.value.trim()) { field.focus(); return; }
    field.blur();
    round?.blur();
    submit.disabled = true;
    void review(stage, false, field.value, round?.valueAsNumber).finally(() => { submit.disabled = false; });
  };
  actions.replaceChildren(form);
  field.focus();
}

function syncRow(key, data, create) {
  const signature = JSON.stringify(data);
  const entry = savedRows.get(key);
  if (entry?.signature === signature) return entry.element;
  if (entry?.element.contains(document.activeElement) && document.activeElement.matches("input, textarea")) return entry.element;
  const element = create();
  element.dataset.row = key;
  if (!entry) element.classList.add("new-node");
  savedRows.set(key, { signature, element });
  return element;
}
function render() {
  const layout = [];
  const progress = workflowActivity();
  const announcement = state ? `${stages[state.phase] ?? "工作流"} · ${progress.text}` : "";
  const live = $("workflow-status");
  if (live.textContent !== announcement) live.textContent = announcement;
  if (assets.length) layout.push(syncRow("assets", { assets, locked: Boolean(state) }, assetRow));
  if (state) {
    const { phase, status, connected, busy, error, activity, text, permissions, stageBudgets } = state;
    const active = state.stages[phase];
    const budgetsOpen = rows.querySelector(".agent-budgets")?.open;
    const agent = syncRow("agent", { phase, status, connected, busy, error, activity, text, permissions, active, stageBudgets, progress }, agentRow);
    if (budgetsOpen && agent.querySelector(".agent-budgets")) agent.querySelector(".agent-budgets").open = true;
    layout.push(agent);
    for (const stage of Object.values(state.stages)) {
      const composition = state.stages.composition;
      const preview = stage.phase === "geometry" && (stage.glb ? stage :
        (state.phase !== "geometry" && composition?.glb && composition.iteration >= stage.iteration &&
          composition.revisionId === stage.revisionId ? composition : undefined));
      const active = state.phase === stage.phase;
      const activity = active ? progress : undefined;
      layout.push(syncRow(stage.phase, { stage, previewUrl: preview?.glb, activity, busy: active && state.busy,
        exportMessage: active && exportMessage, exporting: active && exporting(stage) },
        () => stage.phase === "geometry" ? geometryRow(stage, preview, activity) : stageRow(stage, activity)));
      if (stage.attachments?.length) layout.push(syncRow(`${stage.phase}-assets`, stage.attachments, () => {
        const group = node("section", "row group");
        const cards = node("div", "cards");
        for (const asset of stage.attachments) cards.append(tile({ name: asset.label, subtitle: "阶段预览", kind: "photo", url: asset.url, sample: asset.sample }));
        group.append(cards);
        return group;
      }));
    }
  }
  for (const [index, element] of layout.entries()) {
    if (rows.children[index] !== element) rows.insertBefore(element, rows.children[index] || null);
  }
  for (const child of [...rows.children]) if (!layout.includes(child)) child.remove();
  composer.classList.toggle("running", Boolean(state));
  prompt.readOnly = Boolean(state);
  $("file-count").textContent = assets.length ? `${assets.length}/4` : "";
  $("demo").hidden = Boolean(state);
  $("new").hidden = !state;
  $("new").disabled = Boolean(state && !example && (state.busy || exporting(state.stages[state.phase])));
  $("follow").hidden = !state;
  $("project-name").textContent = example ? "高山木屋" : state ? state.prompt.trim().split("\n")[0] : "未命名场景";
  const connection = $("connection");
  connection.className = `connection${example ? " demo" : state?.status === "running" || state?.status === "idle" ? " live" : ""}`;
  connection.lastChild.textContent = example ? "示例模式" : connection.classList.contains("live") ? "Agent 已连接" : "本地工作区";
  requestAnimationFrame(wire);
}

function problem(value) {
  $("problem").textContent = value || "";
  $("problem").hidden = !value;
}
function addFiles(incoming) {
  if (state || $("start").disabled) return;
  let warning = "";
  for (const file of incoming) {
    const extension = file.name.match(/\.[^.]+$/)?.[0].toLowerCase();
    if (assets.length >= 4) { warning = "最多添加 4 个文件"; break; }
    if (![".png", ".jpg", ".jpeg", ".webp", ".glb"].includes(extension) || !file.size || file.size > 32 * 1024 * 1024) {
      warning = "支持不超过 32 MB 的 PNG、JPG、WebP 和 GLB 文件";
      continue;
    }
    assets.push({ name: file.name, size: file.size, extension, file, url: URL.createObjectURL(file) });
  }
  problem(warning);
  render();
  if (initial && assets.length) requestAnimationFrame(() => { frame(true); initial = false; });
}
$("attach").onclick = () => $("files").click();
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
function accept(snapshot) {
  if (snapshot.sceneId && (state?.id !== snapshot.id || !state?.sceneId)) localStorage.setItem(runKey, snapshot.id);
  state = snapshot;
  if (snapshot.assets.every(asset => asset.uploaded)) {
    for (const asset of assets) if (asset.url?.startsWith("blob:")) URL.revokeObjectURL(asset.url);
    assets = snapshot.assets;
  }
  prompt.value = snapshot.prompt;
  render();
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
  if (!prompt.value.trim()) { problem("输入场景描述后再启动 Agent"); prompt.focus(); return; }
  $("start").disabled = true;
  problem("");
  try {
    const draft = await api("/api/runs", post({
      prompt: prompt.value, assets: assets.map(({ name, size }) => ({ name, size })),
    }));
    await Promise.all(assets.map((asset, index) => api(`/api/runs/${draft.id}/files/${index}`, { method: "PUT", body: asset.file })));
    accept(await api(`/api/runs/${draft.id}/action`, post({ action: "start" })));
    sessionStorage.setItem(runKey, state.id);
    initial = false;
    void poll(state.id);
    requestAnimationFrame(() => locate(rows.querySelector("[data-row=agent]")));
  } catch (cause) { problem(cause.message); }
  finally { $("start").disabled = false; }
});

function demoAdvance(phase) {
  const sample = { composition: "clay", materials_base: "material", lighting_base: "light", appearance: "color", final: "color" }[phase];
  const planned = state.stageBudgets.find(item => item.phase === phase);
  const stage = { phase, iteration: Math.max(0, ...Object.values(state.stages).map(stage => stage.iteration)) + 1, sample,
    status: "edit", ready: phase === "composition", modification: "scoped",
    allowance: planned.allowance };
  planned.allowance.spent = phase === "geometry" ? 2 : 1;
  if (phase === "geometry") stage.objects = [
    { id: "terrain", label: "山地地形", status: "built", sample: "terrain" },
    { id: "cabin", label: "木屋主体", status: "built", sample: "cabin" },
    { id: "trees", label: "针叶林", status: "built", sample: "trees" },
  ];
  if (phase === "materials_base") stage.attachments = [
    { label: "木材与岩石", sample: "material" }, { label: "中性光材质检查", sample: "clay" },
  ];
  if (phase === "lighting_base") stage.attachments = [{ label: "山口晨光", sample: "light" }];
  if (phase === "final") stage.purpose = "delivery";
  Object.assign(state, { phase, busy: !["composition", "final"].includes(phase), text: "" });
  state.stages[phase] = stage;
  render();
  if (phase === "composition") requestAnimationFrame(() => frame());
  const next = { geometry: "composition", materials_base: "lighting_base", lighting_base: "appearance", appearance: "final" }[phase];
  if (next) demoTimer = setTimeout(() => demoAdvance(next), 1600);
}
function reset(forget = true) {
  clearTimeout(pollTimer);
  clearTimeout(demoTimer);
  if (forget) {
    if (localStorage.getItem(runKey) === state?.id) localStorage.removeItem(runKey);
    sessionStorage.removeItem(runKey);
  }
  startingExport = false;
  exportMessage = "";
  for (const asset of assets) if (asset.url?.startsWith("blob:")) URL.revokeObjectURL(asset.url);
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
  reset(false);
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
$("new").onclick = () => reset();
$("demo").onclick = demo;

render();
const prior = new URLSearchParams(location.search).get("run") || sessionStorage.getItem(runKey) || localStorage.getItem(runKey);
if (new URLSearchParams(location.search).has("example")) demo();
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
