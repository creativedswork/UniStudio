import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tempRoot = await mkdtemp(join(tmpdir(), "unistudio-blind-eval-test-"));
const fakePluginRoot = join(tempRoot, "plugin");
await mkdir(join(fakePluginRoot, "scripts"), { recursive: true });
await mkdir(join(fakePluginRoot, "node_modules", "tsx"), { recursive: true });
await writeFile(join(fakePluginRoot, "node_modules", "tsx", "package.json"), JSON.stringify({ name: "tsx", type: "module", main: "index.mjs" }));
await writeFile(join(fakePluginRoot, "node_modules", "tsx", "index.mjs"), "");
await writeFile(join(fakePluginRoot, "scripts", "start-local.ts"), "process.exit(0);\n");

const fakeAgy = join(tempRoot, "fake-agy-blind.mjs");
await writeFile(fakeAgy, `#!/usr/bin/env node
import { createInterface } from "node:readline";
import { writeFileSync } from "node:fs";

const logFile = process.env.FAKE_AGY_LOG;
const record = entry => {
  if (logFile) writeFileSync(logFile, JSON.stringify(entry) + "\\n", { flag: "a" });
};
if (process.argv[2] === "conversations") {
  record({ event: "conversations_clean", argv: process.argv.slice(2) });
  process.exit(0);
}
const send = msg => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\\n");

let nextSessionNum = 0;
const sessions = new Map();

createInterface({ input: process.stdin }).on("line", async line => {
  const msg = JSON.parse(line);
  if (msg.method === "initialize") {
    return send({ id: msg.id, result: { protocolVersion: 1, agentCapabilities: { mcpCapabilities: { http: true } } } });
  }
  if (msg.method === "session/new") {
    const sid = "sess-" + (++nextSessionNum);
    const mcpUrl = msg.params.mcpServers[0].url;
    sessions.set(sid, { mcpUrl, prompts: 0 });
    record({ event: "session_new", sid, mcpUrl });
    return send({ id: msg.id, result: { sessionId: sid } });
  }
  if (msg.method === "session/prompt") {
    const sid = msg.params.sessionId;
    const info = sessions.get(sid);
    const promptText = msg.params?.prompt?.[0]?.text || "";
    info.prompts++;
    record({ event: "prompt", sid, mcpUrl: info.mcpUrl, promptPreview: promptText.slice(0, 260), hasRefFirst: promptText.includes("原始参考图"), hasDepthLift: promptText.includes("build_depth_lifted_terrain") });

    const callMcp = async (method, params) => {
      const res = await fetch(info.mcpUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      });
      return res.json();
    };

    if (info.mcpUrl.endsWith("/evaluator")) {
      // Verify tools/list only exposes read-only tools
      const listed = await callMcp("tools/list", {});
      const toolNames = (listed.result?.tools ?? []).map(t => t.name).sort();
      // Attempt forbidden scene_edit -> must be rejected with -32601
      const blockedEdit = await callMcp("tools/call", { name: "scene_edit", arguments: { sceneId: "scene_11111111-1111-1111-1111-111111111111", code: "pass" } });
      // Perform valid scene_review
      const reviewed = await callMcp("tools/call", { name: "scene_review", arguments: { sceneId: "scene_11111111-1111-1111-1111-111111111111" } });
      record({ event: "evaluator_run", sid, toolNames, blockedEditCode: blockedEdit.error?.code ?? null, reviewOk: !reviewed.result?.isError });
      return send({ id: msg.id, result: { stopReason: "end_turn" } });
    }

    // Generator session
    if (info.prompts === 1 && sid === "sess-1") {
      // First wave: create scene, attempt forbidden self-review (must be blocked), then scene_edit
      await callMcp("tools/call", { name: "scene_create", arguments: { prompt: "复刻城堡" } });
      const selfReview = await callMcp("tools/call", { name: "scene_review", arguments: { sceneId: "scene_11111111-1111-1111-1111-111111111111" } });
      const genTools = await callMcp("tools/list", {});
      const genToolNames = (genTools.result?.tools ?? []).map(t => t.name);
      await callMcp("tools/call", { name: "scene_edit", arguments: { sceneId: "scene_11111111-1111-1111-1111-111111111111", code: "# edit 1" } });
      record({ event: "generator_wave1", sid, selfReviewBlocked: Boolean(selfReview.result?.isError), genHasSceneReview: genToolNames.includes("scene_review") });
      return send({ id: msg.id, result: { stopReason: "end_turn" } });
    }

    // Subsequent generator wave: run another scene_edit
    await callMcp("tools/call", { name: "scene_edit", arguments: { sceneId: "scene_11111111-1111-1111-1111-111111111111", code: "# edit next" } });
    record({ event: "generator_next_wave", sid });
    return send({ id: msg.id, result: { stopReason: "end_turn" } });
  }
});
`);
await chmod(fakeAgy, 0o755);

const sceneId = "scene_11111111-1111-1111-1111-111111111111";
let sceneStage = "planning";
let scenePhase = "composition";
let iteration = 0;
let reviewCount = 0;
let autoReviseCalls = [];
const reviews = [];

function makeSnapshot() {
  const recBackprop = scenePhase === "composition" && reviewCount === 2
    ? {
        action: "revise",
        targetPhase: "geometry",
        scopeNodeIds: ["castle_gate"],
        gapIds: ["gate-box"],
        allowCameraEdit: false,
        remainingHops: 2,
        reason: "构图盲审发现双拱门楼单体几何退化为平板白盒，需要回溯几何重塑。",
      }
    : undefined;
  return {
    id: sceneId,
    prompt: "复刻城堡",
    stage: sceneStage,
    iteration,
    updatedAt: `2026-12-14T20:40:0${iteration}Z`,
    workflowState: {
      phase: scenePhase,
      status: sceneStage === "awaiting_review" ? "awaiting_review" : sceneStage === "review" ? "review" : "edit",
      presentation: { mode: "structural", purpose: "work", source: "checkpoint", iteration },
      ...(recBackprop ? { recommendedBackprop: recBackprop } : {}),
    },
    plan: {
      summary: "test",
      graph: [
        { id: "valley_terrain", label: "Terrain", kind: "object", sceneRole: "terrain" },
        { id: "castle_gate", label: "Castle Gate", kind: "object", sceneRole: "architecture" },
      ],
      workflow: {
        stages: [
          { name: "geometry", budget: 3, criterionIds: ["c1"] },
          { name: "composition", budget: 3, criterionIds: ["c2"] },
        ],
      },
      excludedRegions: [{ reference: "reference-3", box: [0.2, 0.1, 0.4, 0.4], reason: "AI conflict" }],
    },
    reviews,
    reviewFeedback: reviews.length ? "Objective replication gate capped visualScore from 88 to 65 (reference: severe_depth_mismatch)." : undefined,
  };
}

const mcpServer = createServer((req, res) => {
  let body = "";
  req.on("data", chunk => { body += chunk; });
  req.on("end", () => {
    const rpc = JSON.parse(body);
    res.writeHead(200, { "Content-Type": "application/json" });
    if (rpc.method === "tools/list") {
      return res.end(JSON.stringify({
        jsonrpc: "2.0",
        id: rpc.id,
        result: {
          tools: [
            { name: "scene_create" }, { name: "scene_get" }, { name: "scene_edit" },
            { name: "scene_review" }, { name: "scene_plan_review" }, { name: "scene_view" }, { name: "scene_export" },
          ],
        },
      }));
    }
    if (rpc.method === "tools/call") {
      const name = rpc.params?.name;
      if (name === "scene_create") {
        sceneStage = "edit";
      } else if (name === "scene_edit") {
        iteration++;
        sceneStage = "review";
      } else if (name === "scene_revise") {
        autoReviseCalls.push(rpc.params?.arguments ?? {});
        scenePhase = rpc.params?.arguments?.targetPhase || "geometry";
        sceneStage = "edit";
      } else if (name === "scene_review") {
        reviewCount++;
        reviews.push({
          iteration,
          phase: scenePhase,
          visualScore: 65,
          objectiveScoreCap: { cap: 65, rawScore: 88, reasons: ["reference: severe_depth_mismatch"] },
          compositionDepthMetrics: [{ reference: "reference", isStructuredDepth: true, severity: "severe_mismatch", mae: 0.08, siLogRmse: 0.64, depthEdgeMetrics: { edgeF1: 0.40, refEdgeCount: 120 } }],
          nextAction: "Re-lift U-valley terrain from reference depth.",
        });
        // Wave 1 stays in composition edit, Wave 2 pauses composition with recommendedBackprop->geometry (triggering auto-backprop!), Wave 3 finishes geometry revision
        sceneStage = reviewCount === 1 ? "edit" : "awaiting_review";
      }
      return res.end(JSON.stringify({
        jsonrpc: "2.0",
        id: rpc.id,
        result: { structuredContent: makeSnapshot() },
      }));
    }
    res.end(JSON.stringify({ jsonrpc: "2.0", id: rpc.id, result: {} }));
  });
});

await new Promise(resolve => mcpServer.listen(0, "127.0.0.1", resolve));
const mcpPort = mcpServer.address().port;
const studioPort = 4475 + Math.floor(Math.random() * 200);
const logFile = join(tempRoot, "agy.jsonl");

const studio = spawn(process.execPath, ["server.mjs"], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    STUDIO_PORT: String(studioPort),
    STUDIO_MCP_PORT: String(mcpPort),
    UNIBLENDER_ROOT: fakePluginRoot,
    STUDIO_AGENT: "antigravity",
    STUDIO_ANTIGRAVITY_ACP: fakeAgy,
    STUDIO_BLIND_EVALUATOR: "1",
    FAKE_AGY_LOG: logFile,
  },
  stdio: ["ignore", "pipe", "pipe"],
});

let out = "";
studio.stdout.on("data", d => { out += d; });
studio.stderr.on("data", d => { out += d; });

async function waitFor(fn, label, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const val = await fn();
    if (val) return val;
    await new Promise(r => setTimeout(r, 60));
  }
  throw new Error(`Timed out waiting for ${label}\nStudio output:\n${out}`);
}

const base = `http://127.0.0.1:${studioPort}`;
let runId;
try {
  await waitFor(() => out.includes(base) || studio.exitCode !== null, "studio startup");
  assert.equal(studio.exitCode, null, `Studio exited early: ${out}`);

  const createRes = await fetch(`${base}/api/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "复刻城堡", agentProvider: "antigravity", assetProvider: "auto", assets: [] }),
  });
  assert.equal(createRes.status, 201);
  const run = await createRes.json();
  runId = run.id;

  const startRes = await fetch(`${base}/api/runs/${runId}/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "start" }),
  });
  assert.equal(startRes.status, 200);

  // Wait until all 3 waves complete and studio returns to idle at awaiting_review
  await waitFor(async () => {
    const r = await fetch(`${base}/api/runs/${runId}`).then(res => res.json());
    return !r.busy && r.status === "idle" && reviewCount === 3;
  }, "3 blind-evaluator waves");

  const entries = (await readFile(logFile, "utf8")).trim().split("\n").map(line => JSON.parse(line));
  const wave1 = entries.find(e => e.event === "generator_wave1");
  assert.equal(wave1?.selfReviewBlocked, true, "Generator self-review must be blocked when Blind Evaluator is enabled");
  assert.equal(wave1?.genHasSceneReview, false, "Generator tools/list should hide scene_review");

  const evalRuns = entries.filter(e => e.event === "evaluator_run");
  assert.equal(evalRuns.length, 3, `Expected 3 isolated Blind Evaluator sessions, got ${evalRuns.length}`);
  for (const ev of evalRuns) {
    assert.deepEqual(ev.toolNames, ["scene_get", "scene_plan_review", "scene_review", "scene_view"]);
    assert.equal(ev.blockedEditCode, -32601, "Blind Evaluator must be forbidden from calling scene_edit");
    assert.equal(ev.reviewOk, true);
  }

  // Verify automatic composition -> geometry bounded backprop happened on wave 2!
  assert.equal(autoReviseCalls.length, 1, `Expected 1 automatic composition->geometry scene_revise call, got ${autoReviseCalls.length}`);
  assert.equal(autoReviseCalls[0].targetPhase, "geometry");
  assert.deepEqual(autoReviseCalls[0].scopeNodeIds, ["castle_gate"]);
  assert.equal(autoReviseCalls[0].allowCameraEdit, false);

  // Verify clean-slate Generator session reset happened on auto-backprop!
  const genSessions = entries.filter(e => e.event === "session_new" && !e.mcpUrl.endsWith("/evaluator"));
  assert.equal(genSessions.length, 2, `Expected 2 Generator sessions (initial + clean-slate reset on auto-backprop), got ${genSessions.length}`);

  const resetPrompts = entries.filter(e => e.event === "prompt" && e.sid === genSessions[1].sid);
  assert.equal(resetPrompts.length, 1);
  assert.equal(resetPrompts[0].hasRefFirst, true, "Auto-backprop geometry rebuild prompt must re-ground on original reference images");

  // Verify deleting the canvas cleans up all 5 ACP sessions (2 generator + 3 blind evaluator)
  const delRes = await fetch(`${base}/api/runs/${runId}`, { method: "DELETE" });
  assert.equal(delRes.status, 200);
  runId = "";
  const afterDelEntries = (await readFile(logFile, "utf8")).trim().split("\n").map(line => JSON.parse(line));
  const cleanEvent = afterDelEntries.find(e => e.event === "conversations_clean");
  const allCreatedSids = entries.filter(e => e.event === "session_new").map(e => e.sid);
  assert.equal(allCreatedSids.length, 5);
  assert.deepEqual(cleanEvent?.argv, ["conversations", "clean", "--yes", ...allCreatedSids]);

  console.log("Blind Evaluator 隔离、只读工具拦截、阶段解耦与构图->几何有限自动回溯测试全部通过！");
} finally {
  if (runId) await fetch(`${base}/api/runs/${runId}`, { method: "DELETE" }).catch(() => {});
  studio.kill("SIGTERM");
  mcpServer.close();
  await rm(tempRoot, { recursive: true, force: true });
}
