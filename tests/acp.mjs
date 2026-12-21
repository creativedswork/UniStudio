import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tempRoot = await mkdtemp(join(tmpdir(), "unistudio-acp-test-"));
const fakePluginRoot = join(tempRoot, "plugin");
await mkdir(join(fakePluginRoot, "scripts"), { recursive: true });
await mkdir(join(fakePluginRoot, "node_modules", "tsx"), { recursive: true });
await writeFile(join(fakePluginRoot, "node_modules", "tsx", "package.json"), JSON.stringify({ name: "tsx", type: "module", main: "index.mjs" }));
await writeFile(join(fakePluginRoot, "node_modules", "tsx", "index.mjs"), "");
await writeFile(join(fakePluginRoot, "scripts", "start-local.ts"), "process.exit(0);\n");

const fakeAgy = join(tempRoot, "fake-agy.mjs");
await writeFile(fakeAgy, `#!/usr/bin/env node
import { createInterface } from "node:readline";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const mode = process.env.FAKE_AGY_MODE || "ok";
const sessionId = process.env.FAKE_AGY_SESSION_ID || "agy-session-1";
const logFile = process.env.FAKE_AGY_LOG;
const record = entry => {
  if (logFile) writeFileSync(logFile, JSON.stringify(entry) + "\\n", { flag: "a" });
};
record({ event: "argv", argv: process.argv.slice(2), cwd: process.cwd() });

if (process.argv[2] === "conversations") {
  record({ event: "conversations_clean", argv: process.argv.slice(2) });
  process.exit(0);
}

const send = msg => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\\n");
let mcpUrl = "";
let pendingPromptId = null;

createInterface({ input: process.stdin }).on("line", async line => {
  const msg = JSON.parse(line);
  record({ event: "recv", msg });
  if (msg.method === "initialize") {
    return send({ id: msg.id, result: { protocolVersion: 1, agentCapabilities: { mcpCapabilities: { http: true }, sessionCapabilities: { close: {} } } } });
  }
  if (msg.method === "session/new") {
    if (mode === "unauth") {
      return send({ id: msg.id, error: { code: -32000, message: "Authentication required" } });
    }
    mcpUrl = msg.params.mcpServers[0].url;
    return send({ id: msg.id, result: { sessionId } });
  }
  if (msg.method === "session/close") {
    record({ event: "session_close", sessionId: msg.params?.sessionId });
    return send({ id: msg.id, result: {} });
  }
  if (msg.method === "session/prompt") {
    pendingPromptId = msg.id;
    const promptText = msg.params?.prompt?.[0]?.text || "";
    if (promptText.includes("不要重新调用 scene_create")) {
      const replyId = pendingPromptId;
      pendingPromptId = null;
      send({ method: "session/update", params: { sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "已重连并继续处理已有场景。" } } } });
      return send({ id: replyId, result: { stopReason: "end_turn" } });
    }
    send({ method: "session/update", params: { sessionId, update: { sessionUpdate: "tool_call", kind: "read", title: "File ../../../../../CodexBlenderPlugin/skills/blender-scene/SKILL.md" } } });
    send({ method: "session/update", params: { sessionId, update: { sessionUpdate: "tool_call_update", kind: "execute", title: "python3 -c '\\nimport glob, json, os\\ndef keys_in(obj, out):\\n  pass\\n'" } } });
    send({ method: "session/update", params: { sessionId, update: { sessionUpdate: "agent_message_chunk", content: { type: "text", text: "正在通过 Antigravity 创建场景。" } } } });
    send({
      id: "perm-1",
      method: "session/request_permission",
      params: {
        toolCall: { title: "调用 uni_blender_scene", rawInput: { tool: "scene_create" } },
        options: [
          { optionId: "allow_once", name: "允许一次", kind: "allow_once" },
          { optionId: "allow_always", name: "始终允许", kind: "allow_always" },
        ],
      },
    });
    return;
  }
  if (msg.id === "perm-1" && pendingPromptId !== null) {
    record({ event: "perm_reply", optionId: msg.result?.outcome?.optionId });
    const createRes = await fetch(mcpUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "mcp-protocol-version": "2025-03-26" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "scene_create", arguments: { prompt: "测试木屋" } } }),
    });
    record({ event: "mcp_post", status: createRes.status, sessionHeader: createRes.headers.get("mcp-session-id") });
    const delRes = await fetch(mcpUrl, { method: "DELETE" });
    record({ event: "mcp_delete", status: delRes.status });
    const replyId = pendingPromptId;
    pendingPromptId = null;
    send({ id: replyId, result: { stopReason: "end_turn" } });
  }
});
`);
await chmod(fakeAgy, 0o755);

const fakeCodex = join(tempRoot, "fake-codex.mjs");
await writeFile(fakeCodex, `#!/usr/bin/env node
import { createInterface } from "node:readline";
import { writeFileSync } from "node:fs";

const sessionId = process.env.FAKE_CODEX_SESSION_ID || "codex-session-1";
const logFile = process.env.FAKE_CODEX_LOG;
const record = entry => {
  if (logFile) writeFileSync(logFile, JSON.stringify(entry) + "\\n", { flag: "a" });
};
const send = msg => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\\n");
let mcpUrl = "";

createInterface({ input: process.stdin }).on("line", async line => {
  const msg = JSON.parse(line);
  record({ event: "recv", msg });
  if (msg.method === "initialize") {
    return send({
      id: msg.id,
      result: {
        protocolVersion: 1,
        agentCapabilities: {
          mcpCapabilities: { http: true },
          sessionCapabilities: { delete: {}, close: {} },
        },
      },
    });
  }
  if (msg.method === "session/new") {
    mcpUrl = msg.params.mcpServers[0].url;
    return send({
      id: msg.id,
      result: {
        sessionId,
        modes: {
          currentModeId: "agent",
          availableModes: [
            { id: "agent", name: "Auto review" },
            { id: "agent-full-access", name: "Full access" },
          ],
        },
      },
    });
  }
  if (msg.method === "session/set_mode") {
    record({ event: "session_set_mode", sessionId: msg.params?.sessionId, modeId: msg.params?.modeId });
    return send({ id: msg.id, result: {} });
  }
  if (msg.method === "session/prompt") {
    record({ event: "session_prompt", sessionId: msg.params?.sessionId });
    await fetch(mcpUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", "mcp-protocol-version": "2025-03-26" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "scene_create", arguments: { prompt: "测试木屋" } } }),
    });
    return send({ id: msg.id, result: { stopReason: "end_turn" } });
  }
  if (msg.method === "session/delete") {
    record({ event: "session_delete", sessionId: msg.params?.sessionId });
    return send({ id: msg.id, result: {} });
  }
});
`);
await chmod(fakeCodex, 0o755);

let mcpServer;
let tripoOAuthServer;
let studioServer;
const createdRunIds = [];

async function listen(server) {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  return server.address().port;
}

async function waitFor(fn, label = "condition", timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await fn();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 60));
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function startStudio(env) {
  const port = 4375 + Math.floor(Math.random() * 200);
  const proc = spawn(process.execPath, ["server.mjs"], {
    cwd: process.cwd(),
    env: { ...process.env, STUDIO_PORT: String(port), UNIBLENDER_ROOT: fakePluginRoot, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  proc.stdout.on("data", chunk => { output += chunk; });
  proc.stderr.on("data", chunk => { output += chunk; });
  await waitFor(() => output.includes(`http://127.0.0.1:${port}`) || proc.exitCode !== null);
  assert.equal(proc.exitCode, null, `Studio exited early: ${output}`);
  return { proc, origin: `http://127.0.0.1:${port}` };
}

try {
  let receivedMcpHeaders;
  mcpServer = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    res.writeHead(200, { "Content-Type": "application/json", "mcp-session-id": "mock-mcp-session" });
    if (body.params?.name === "scene_create") {
      receivedMcpHeaders = req.headers;
      const sceneId = body.params.arguments?.parentSceneId
        ? "scene_33333333-3333-3333-3333-333333333333"
        : body.params.arguments?.prompt === "重建测试木屋"
          ? "scene_22222222-2222-2222-2222-222222222222"
          : "scene_11111111-1111-1111-1111-111111111111";
      return res.end(JSON.stringify({
        jsonrpc: "2.0", id: body.id,
        result: {
          structuredContent: {
            id: sceneId,
            updatedAt: "2026-12-11T00:00:00.000Z",
            workflowState: { phase: "geometry", status: "edit", presentation: { iteration: 1, source: "edit", purpose: "review" } },
          },
        },
      }));
    }
    res.end(JSON.stringify({ jsonrpc: "2.0", id: body.id, result: { structuredContent: { id: "scene_11111111-1111-1111-1111-111111111111" } } }));
  });
  const mcpPort = await listen(mcpServer);

  const logFile = join(tempRoot, "agy.log");
  studioServer = await startStudio({
    STUDIO_MCP_PORT: String(mcpPort),
    STUDIO_AGENT: "antigravity",
    STUDIO_ANTIGRAVITY_ACP: fakeAgy,
    STUDIO_ANTIGRAVITY_ACP_ARGS: "--sandbox",
    FAKE_AGY_LOG: logFile,
  });

  // 1. Verify STUDIO_AGENT=antigravity injects meta default on "/"
  const html = await (await fetch(`${studioServer.origin}/`)).text();
  assert.match(html, /<meta name="studio-agent" content="antigravity">/);

  // 2. Full Antigravity ACP run: spawn, initialize, session/new, prompt, update, permission, MCP proxy
  const createRes = await fetch(`${studioServer.origin}/api/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "测试木屋", assetProvider: "tripo", assets: [] }),
  });
  assert.equal(createRes.status, 201);
  const run = await createRes.json();
  createdRunIds.push(run.id);
  assert.equal(run.agentProvider, "antigravity");

  const startRes = await fetch(`${studioServer.origin}/api/runs/${run.id}/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "start" }),
  });
  assert.equal(startRes.status, 200);

  const finished = await waitFor(async () => {
    const state = await (await fetch(`${studioServer.origin}/api/runs/${run.id}`)).json();
    return !state.busy && state.status === "idle" ? state : null;
  });
  assert.equal(finished.activity, "正在检查环境与准备数据");
  assert.doesNotMatch(finished.activity, /python3|import|SKILL\.md/);
  assert.match(finished.text, /通过 Antigravity 创建场景/);
  assert.equal(finished.permissions.length, 0);
  assert.equal(finished.sceneId, "scene_11111111-1111-1111-1111-111111111111");
  assert.equal(finished.phase, "geometry");
  assert.equal(receivedMcpHeaders["mcp-protocol-version"], "2025-03-26");

  const events = (await readFile(logFile, "utf8")).trim().split("\n").map(JSON.parse);
  assert.deepEqual(events[0].argv, ["acp", "--dangerously-skip-permissions", "--add-dir", fakePluginRoot, "--sandbox"]);
  assert.equal(events.find(item => item.event === "perm_reply").optionId, "allow_always");
  const sessionNew = events.find(item => item.event === "recv" && item.msg.method === "session/new").msg.params;
  assert.equal(sessionNew.mcpServers[0].name, "uni_blender_scene");
  assert.equal(sessionNew.mcpServers[0].type, "http");
  assert.deepEqual(sessionNew.mcpServers[0].headers, []);
  assert.equal(sessionNew._meta, undefined);
  const mcpPost = events.find(item => item.event === "mcp_post");
  assert.equal(mcpPost.status, 200);
  assert.equal(mcpPost.sessionHeader, "mock-mcp-session");
  assert.equal(events.find(item => item.event === "mcp_delete").status, 204);

  const agentsMd = await readFile(join(process.cwd(), ".canova/runs/studio/projects", run.id, "AGENTS.md"), "utf8");
  assert.match(agentsMd, /uni_blender_scene/);
  assert.match(agentsMd, /call_mcp_tool/);
  assert.match(agentsMd, /TRIPO_CLIENT_APP=antigravity/);

  // 2b. Child holon scene_create keeps parent binding; second root scene_create rebinds run.sceneId
  const childCreate = await fetch(`${studioServer.origin}/mcp/${run.id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "scene_create", arguments: { prompt: "子区域", parentSceneId: finished.sceneId } } }),
  });
  assert.equal(childCreate.status, 200);
  assert.equal((await (await fetch(`${studioServer.origin}/api/runs/${run.id}`)).json()).sceneId, "scene_11111111-1111-1111-1111-111111111111");

  const rebindCreate = await fetch(`${studioServer.origin}/mcp/${run.id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "scene_create", arguments: { prompt: "重建测试木屋" } } }),
  });
  assert.equal(rebindCreate.status, 200);
  const rebound = await (await fetch(`${studioServer.origin}/api/runs/${run.id}`)).json();
  assert.equal(rebound.sceneId, "scene_22222222-2222-2222-2222-222222222222");

  // 2c. Restarting Studio recovers the persisted run; action="resume" reconnects ACP with scene context
  studioServer.proc.kill("SIGTERM");
  await waitFor(() => studioServer.proc.exitCode !== null);
  const resumeLogFile = join(tempRoot, "agy-resume.log");
  studioServer = await startStudio({
    STUDIO_MCP_PORT: String(mcpPort),
    STUDIO_AGENT: "antigravity",
    STUDIO_ANTIGRAVITY_ACP: fakeAgy,
    FAKE_AGY_LOG: resumeLogFile,
    FAKE_AGY_SESSION_ID: "agy-session-2",
  });
  const recovered = await (await fetch(`${studioServer.origin}/api/runs/${run.id}`)).json();
  assert.equal(recovered.status, "recovered");
  assert.equal(recovered.connected, false);
  assert.equal(recovered.sceneId, "scene_22222222-2222-2222-2222-222222222222");
  const resumeRes = await fetch(`${studioServer.origin}/api/runs/${run.id}/action`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "resume" }),
  });
  assert.equal(resumeRes.status, 200);
  const resumed = await waitFor(async () => {
    const state = await (await fetch(`${studioServer.origin}/api/runs/${run.id}`)).json();
    return state.connected && !state.busy && state.status === "idle" ? state : null;
  });
  assert.equal(resumed.connected, true);
  await fetch(`${studioServer.origin}/api/runs/${run.id}/action`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "message", text: "按深度评估继续修改" }),
  });
  await waitFor(async () => {
    const state = await (await fetch(`${studioServer.origin}/api/runs/${run.id}`)).json();
    return state.connected && !state.busy && state.status === "idle" && state.text.includes("已重连并继续处理已有场景") ? state : null;
  });
  const resumeEvents = (await readFile(resumeLogFile, "utf8")).trim().split("\n").map(JSON.parse);
  const resumePrompt = resumeEvents.find(item => item.event === "recv" && item.msg.method === "session/prompt").msg.params.prompt[0].text;
  assert.match(resumePrompt, /scene_22222222-2222-2222-2222-222222222222/);
  assert.match(resumePrompt, /不要重新调用 scene_create/);
  assert.match(resumePrompt, /按深度评估继续修改/);

  // 2d. Deleting a canvas removes project workspace, active scene workspace, prior abandoned scene workspaces, and all associated ACP sessions
  const persistedBeforeDelete = JSON.parse(await readFile(join(process.cwd(), ".canova/runs/studio/projects", run.id, "studio.json"), "utf8"));
  assert.deepEqual(persistedBeforeDelete.acpSessionIds, ["agy-session-1", "agy-session-2"]);
  const priorSceneDir = join(process.cwd(), ".canova/runs/studio", "scene_11111111-1111-1111-1111-111111111111");
  const mockSceneDir = join(process.cwd(), ".canova/runs/studio", rebound.sceneId);
  await mkdir(priorSceneDir, { recursive: true });
  await mkdir(mockSceneDir, { recursive: true });
  await writeFile(join(mockSceneDir, "state.json"), JSON.stringify({ id: rebound.sceneId }));
  const deleteRes = await fetch(`${studioServer.origin}/api/runs/${run.id}`, { method: "DELETE" });
  assert.equal(deleteRes.status, 200);
  assert.deepEqual(await deleteRes.json(), { deleted: true, id: run.id, sceneId: rebound.sceneId });
  await assert.rejects(stat(join(process.cwd(), ".canova/runs/studio/projects", run.id)), { code: "ENOENT" });
  await assert.rejects(stat(priorSceneDir), { code: "ENOENT" });
  await assert.rejects(stat(mockSceneDir), { code: "ENOENT" });
  const afterDeleteRes = await fetch(`${studioServer.origin}/api/runs/${run.id}`);
  assert.equal(afterDeleteRes.status, 404);
  const deleteEvents = (await readFile(resumeLogFile, "utf8")).trim().split("\n").map(JSON.parse);
  assert.ok(deleteEvents.some(item => item.event === "session_close" && item.sessionId === "agy-session-2"));
  const cleanCall = deleteEvents.find(item => item.event === "conversations_clean");
  assert.deepEqual(cleanCall?.argv, ["conversations", "clean", "--yes", "agy-session-1", "agy-session-2"]);

  studioServer.proc.kill("SIGTERM");
  await waitFor(() => studioServer.proc.exitCode !== null);

  // 2e. Codex live session/delete and recovered offline session/delete
  const codexLiveLog = join(tempRoot, "codex-live.log");
  studioServer = await startStudio({
    STUDIO_MCP_PORT: String(mcpPort),
    STUDIO_CODEX_ACP: fakeCodex,
    FAKE_CODEX_LOG: codexLiveLog,
    FAKE_CODEX_SESSION_ID: "codex-session-live",
  });
  const codexLiveRun = await (await fetch(`${studioServer.origin}/api/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "测试木屋", agentProvider: "codex", assets: [] }),
  })).json();
  createdRunIds.push(codexLiveRun.id);
  await fetch(`${studioServer.origin}/api/runs/${codexLiveRun.id}/action`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start" }),
  });
  await waitFor(async () => {
    const state = await (await fetch(`${studioServer.origin}/api/runs/${codexLiveRun.id}`)).json();
    return !state.busy && state.status === "idle" && state.sceneId ? state : null;
  });
  const codexLiveDel = await fetch(`${studioServer.origin}/api/runs/${codexLiveRun.id}`, { method: "DELETE" });
  assert.equal(codexLiveDel.status, 200);
  const codexLiveEvents = (await readFile(codexLiveLog, "utf8")).trim().split("\n").map(JSON.parse);
  const setModeIdx = codexLiveEvents.findIndex(item => item.event === "session_set_mode" && item.sessionId === "codex-session-live" && item.modeId === "agent-full-access");
  const promptIdx = codexLiveEvents.findIndex(item => item.event === "session_prompt" && item.sessionId === "codex-session-live");
  assert.ok(setModeIdx >= 0 && promptIdx > setModeIdx, "Codex session must switch to agent-full-access before session/prompt");
  assert.ok(codexLiveEvents.some(item => item.event === "session_delete" && item.sessionId === "codex-session-live"));

  // Start another Codex canvas, restart Studio so it becomes recovered (no live ACP), then delete it
  const codexOfflineRun = await (await fetch(`${studioServer.origin}/api/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "测试木屋", agentProvider: "codex", assets: [] }),
  })).json();
  createdRunIds.push(codexOfflineRun.id);
  await fetch(`${studioServer.origin}/api/runs/${codexOfflineRun.id}/action`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start" }),
  });
  await waitFor(async () => {
    const state = await (await fetch(`${studioServer.origin}/api/runs/${codexOfflineRun.id}`)).json();
    return !state.busy && state.status === "idle" && state.sceneId ? state : null;
  });
  studioServer.proc.kill("SIGTERM");
  await waitFor(() => studioServer.proc.exitCode !== null);

  const codexOfflineLog = join(tempRoot, "codex-offline.log");
  studioServer = await startStudio({
    STUDIO_MCP_PORT: String(mcpPort),
    STUDIO_CODEX_ACP: fakeCodex,
    FAKE_CODEX_LOG: codexOfflineLog,
  });
  const codexOfflineDel = await fetch(`${studioServer.origin}/api/runs/${codexOfflineRun.id}`, { method: "DELETE" });
  assert.equal(codexOfflineDel.status, 200);
  const codexOfflineEvents = (await readFile(codexOfflineLog, "utf8")).trim().split("\n").map(JSON.parse);
  assert.ok(codexOfflineEvents.some(item => item.event === "session_delete" && item.sessionId === "codex-session-live"));

  studioServer.proc.kill("SIGTERM");
  await waitFor(() => studioServer.proc.exitCode !== null);

  // 3. Unauthenticated (-32000) shows Antigravity login instructions
  studioServer = await startStudio({
    STUDIO_MCP_PORT: String(mcpPort),
    STUDIO_ANTIGRAVITY_ACP: fakeAgy,
    FAKE_AGY_MODE: "unauth",
  });
  const unauthRun = await (await fetch(`${studioServer.origin}/api/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "未登录测试", agentProvider: "antigravity", assetProvider: "tripo_studio", assets: [] }),
  })).json();
  createdRunIds.push(unauthRun.id);
  assert.equal(unauthRun.assetProvider, "tripo_studio");
  await fetch(`${studioServer.origin}/api/runs/${unauthRun.id}/action`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start" }),
  });
  const unauthState = await waitFor(async () => {
    const state = await (await fetch(`${studioServer.origin}/api/runs/${unauthRun.id}`)).json();
    return state.status === "failed" ? state : null;
  });
  assert.match(unauthState.error, /agy acp --login/);
  const tripoStudioAgents = await readFile(join(process.cwd(), ".canova/runs/studio/projects", unauthRun.id, "AGENTS.md"), "utf8");
  assert.match(tripoStudioAgents, /tripo_studio/);
  assert.match(tripoStudioAgents, /前往 Tripo Studio 授权/);
  assert.match(tripoStudioAgents, /严禁运行本机 `tripo` CLI/);
  assert.doesNotMatch(tripoStudioAgents, /TRIPO_CLIENT_APP/);
  studioServer.proc.kill("SIGTERM");
  await waitFor(() => studioServer.proc.exitCode !== null);

  // 4. Tripo Studio OAuth 2.1 + PKCE + Dynamic Registration + Refresh + Authenticated MCP Proxy
  let expectedChallenge = "";
  let registeredClientId = "";
  let activeAccessToken = "tripo-token-v1";
  let mcpAttempts = 0;
  tripoOAuthServer = createServer(async (req, res) => {
    const url = new URL(req.url, "http://127.0.0.1");
    const base = `http://127.0.0.1:${tripoOAuthServer.address().port}`;
    if (req.method === "GET" && url.pathname === "/.well-known/oauth-protected-resource/mcp") {
      return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
        authorization_servers: [base],
        resource: `${base}/mcp`,
        scopes_supported: ["asset:read", "asset:create"],
      }));
    }
    if (req.method === "GET" && url.pathname === "/.well-known/oauth-authorization-server") {
      return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
        issuer: base,
        authorization_endpoint: `${base}/oauth2/auth`,
        registration_endpoint: `${base}/oauth2/register`,
        token_endpoint: `${base}/oauth2/token`,
        revocation_endpoint: `${base}/oauth2/revoke`,
        scopes_supported: ["offline_access", "asset:read", "asset:create"],
      }));
    }
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString("utf8");
    if (req.method === "POST" && url.pathname === "/oauth2/register") {
      const reg = JSON.parse(raw);
      assert.equal(reg.token_endpoint_auth_method, "none");
      registeredClientId = "dyn-tripo-client-1";
      return res.writeHead(201, { "Content-Type": "application/json" }).end(JSON.stringify({
        client_id: registeredClientId,
        scope: reg.scope,
      }));
    }
    if (req.method === "POST" && url.pathname === "/oauth2/token") {
      const form = new URLSearchParams(raw);
      assert.equal(form.get("client_id"), registeredClientId);
      if (form.get("grant_type") === "authorization_code") {
        assert.equal(form.get("code"), "mock-auth-code-123");
        const computed = createHash("sha256").update(form.get("code_verifier")).digest("base64url");
        assert.equal(computed, expectedChallenge);
        return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
          access_token: activeAccessToken,
          refresh_token: "tripo-refresh-1",
          expires_in: 3600,
        }));
      }
      if (form.get("grant_type") === "refresh_token") {
        assert.equal(form.get("refresh_token"), "tripo-refresh-1");
        activeAccessToken = "tripo-token-v2";
        return res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({
          access_token: activeAccessToken,
          refresh_token: "tripo-refresh-2",
          expires_in: 3600,
        }));
      }
      return res.writeHead(400).end();
    }
    if (req.method === "POST" && url.pathname === "/oauth2/revoke") {
      return res.writeHead(200).end();
    }
    if (req.method === "POST" && url.pathname === "/mcp") {
      mcpAttempts++;
      if (mcpAttempts === 1) {
        // Simulate expired token on first call to test transparent refresh + retry
        return res.writeHead(401, { "Content-Type": "application/json" }).end(JSON.stringify({ error: "invalid_token" }));
      }
      assert.equal(req.headers.authorization, "Bearer tripo-token-v2");
      return res.writeHead(200, { "Content-Type": "application/json", "mcp-session-id": "tripo-sess-1" }).end(JSON.stringify({
        jsonrpc: "2.0", id: 9, result: { tools: [{ name: "generate_3d_model" }] },
      }));
    }
    res.writeHead(404).end();
  });
  const tripoPort = await listen(tripoOAuthServer);
  const tripoBase = `http://127.0.0.1:${tripoPort}`;
  const tripoAuthFile = join(tempRoot, "tripo-studio-auth.json");
  const oauthLogFile = join(tempRoot, "agy-oauth.log");
  studioServer = await startStudio({
    STUDIO_MCP_PORT: String(mcpPort),
    STUDIO_ANTIGRAVITY_ACP: fakeAgy,
    FAKE_AGY_LOG: oauthLogFile,
    STUDIO_TRIPO_STUDIO_MCP_URL: `${tripoBase}/mcp`,
    STUDIO_TRIPO_STUDIO_RESOURCE_METADATA_URL: `${tripoBase}/.well-known/oauth-protected-resource/mcp`,
    STUDIO_TRIPO_STUDIO_AUTH_FILE: tripoAuthFile,
  });
  const initStatus = await (await fetch(`${studioServer.origin}/api/oauth/tripo-studio/status`)).json();
  assert.equal(initStatus.authorized, false);
  const startAuthRes = await fetch(`${studioServer.origin}/api/oauth/tripo-studio/start`, { redirect: "manual" });
  assert.equal(startAuthRes.status, 302);
  const authUrl = new URL(startAuthRes.headers.get("location"));
  assert.equal(authUrl.pathname, "/oauth2/auth");
  assert.equal(authUrl.searchParams.get("code_challenge_method"), "S256");
  assert.equal(authUrl.searchParams.get("client_id"), "dyn-tripo-client-1");
  expectedChallenge = authUrl.searchParams.get("code_challenge");
  const cbRes = await fetch(
    `${studioServer.origin}/api/oauth/tripo-studio/callback?code=mock-auth-code-123&state=${encodeURIComponent(authUrl.searchParams.get("state"))}`,
    { headers: { "Sec-Fetch-Site": "cross-site" } },
  );
  assert.equal(cbRes.status, 200);
  const cbHtml = await cbRes.text();
  assert.match(cbHtml, /Tripo Studio 授权成功/);
  assert.match(cbHtml, /unistudio:tripo-studio-auth/);
  const authedStatus = await (await fetch(`${studioServer.origin}/api/oauth/tripo-studio/status`)).json();
  assert.equal(authedStatus.authorized, true);
  assert.equal(authedStatus.hasRefreshToken, true);

  const tripoRun = await (await fetch(`${studioServer.origin}/api/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "网页会员测试", agentProvider: "antigravity", assetProvider: "tripo_studio", assets: [] }),
  })).json();
  createdRunIds.push(tripoRun.id);
  await fetch(`${studioServer.origin}/api/runs/${tripoRun.id}/action`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start" }),
  });
  await waitFor(async () => {
    const state = await (await fetch(`${studioServer.origin}/api/runs/${tripoRun.id}`)).json();
    return !state.busy && state.status === "idle" ? state : null;
  });
  const oauthEvents = (await readFile(oauthLogFile, "utf8")).trim().split("\n").map(JSON.parse);
  const tripoSessionNew = oauthEvents.find(item => item.event === "recv" && item.msg.method === "session/new").msg.params;
  assert.equal(tripoSessionNew.mcpServers.length, 2);
  assert.equal(tripoSessionNew.mcpServers[1].name, "tripo_studio");
  assert.equal(tripoSessionNew.mcpServers[1].url, `${studioServer.origin}/mcp-proxy/tripo-studio/${tripoRun.id}`);

  const proxyRes = await fetch(`${studioServer.origin}/mcp-proxy/tripo-studio/${tripoRun.id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 9, method: "tools/list", params: {} }),
  });
  assert.equal(proxyRes.status, 200);
  assert.equal(proxyRes.headers.get("mcp-session-id"), "tripo-sess-1");
  assert.equal((await proxyRes.json()).result.tools[0].name, "generate_3d_model");
  assert.equal(mcpAttempts, 2);

  await fetch(`${studioServer.origin}/api/oauth/tripo-studio/logout`, { method: "POST" });
  const loggedOut = await (await fetch(`${studioServer.origin}/api/oauth/tripo-studio/status`)).json();
  assert.equal(loggedOut.authorized, false);
  const unauthedProxy = await fetch(`${studioServer.origin}/mcp-proxy/tripo-studio/${tripoRun.id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 10, method: "tools/list", params: {} }),
  });
  assert.equal(unauthedProxy.status, 401);
  const runNeedingAuth = await (await fetch(`${studioServer.origin}/api/runs/${tripoRun.id}`)).json();
  assert.equal(runNeedingAuth.authRequired?.provider, "tripo_studio");
  studioServer.proc.kill("SIGTERM");
  await waitFor(() => studioServer.proc.exitCode !== null);

  // 5. Missing agy binary (ENOENT) shows clear install/env hint
  studioServer = await startStudio({
    STUDIO_MCP_PORT: String(mcpPort),
    STUDIO_ANTIGRAVITY_ACP: join(tempRoot, "missing-agy-binary"),
  });
  const missingRun = await (await fetch(`${studioServer.origin}/api/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "缺失命令测试", agentProvider: "antigravity", assets: [] }),
  })).json();
  createdRunIds.push(missingRun.id);
  await fetch(`${studioServer.origin}/api/runs/${missingRun.id}/action`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "start" }),
  });
  const missingState = await waitFor(async () => {
    const state = await (await fetch(`${studioServer.origin}/api/runs/${missingRun.id}`)).json();
    return state.status === "failed" ? state : null;
  });
  assert.match(missingState.error, /未找到 agy 命令/);
  assert.match(missingState.error, /STUDIO_ANTIGRAVITY_ACP/);

  console.log("Antigravity ACP 启动、session/new、权限审批、MCP 代理、未登录与缺失命令提示测试全部通过");
} finally {
  studioServer?.proc.kill("SIGTERM");
  mcpServer?.close();
  tripoOAuthServer?.close();
  await rm(tempRoot, { recursive: true, force: true });
  for (const id of createdRunIds) {
    await rm(join(process.cwd(), ".canova/runs/studio/projects", id), { recursive: true, force: true });
  }
  await rm(join(process.cwd(), ".canova/runs/studio/scene_11111111-1111-1111-1111-111111111111"), { recursive: true, force: true });
  await rm(join(process.cwd(), ".canova/runs/studio/scene_22222222-2222-2222-2222-222222222222"), { recursive: true, force: true });
}
