import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const tempRoot = await mkdtemp(join(tmpdir(), "unistudio-watchdog-test-"));
const fakePluginRoot = join(tempRoot, "plugin");
await mkdir(join(fakePluginRoot, "scripts"), { recursive: true });
await mkdir(join(fakePluginRoot, "node_modules", "tsx"), { recursive: true });
await writeFile(join(fakePluginRoot, "node_modules", "tsx", "package.json"), JSON.stringify({ name: "tsx", type: "module", main: "index.mjs" }));
await writeFile(join(fakePluginRoot, "node_modules", "tsx", "index.mjs"), "");
await writeFile(join(fakePluginRoot, "scripts", "start-local.ts"), "process.exit(0);\n");

const fakeAgy = join(tempRoot, "fake-wedged-agent.mjs");
await writeFile(fakeAgy, `#!/usr/bin/env node
import { createInterface } from "node:readline";
const send = msg => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\\n");
createInterface({ input: process.stdin }).on("line", line => {
  const msg = JSON.parse(line);
  if (msg.method === "initialize") {
    return send({ id: msg.id, result: { protocolVersion: 1, agentCapabilities: { mcpCapabilities: { http: true } } } });
  }
  if (msg.method === "session/new") {
    return send({ id: msg.id, result: { sessionId: "wedged-session-1" } });
  }
  // Intentionally ignore session/prompt and session/cancel to simulate a wedged ACP process!
});
`);
await chmod(fakeAgy, 0o755);

const mcpServer = createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ ok: true }));
});
await new Promise(resolve => mcpServer.listen(0, "127.0.0.1", resolve));
const mcpPort = mcpServer.address().port;
const studioPort = mcpPort + 101;

const studio = spawn(process.execPath, ["server.mjs"], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    STUDIO_PORT: String(studioPort),
    STUDIO_MCP_PORT: String(mcpPort),
    UNIBLENDER_ROOT: fakePluginRoot,
    STUDIO_ANTIGRAVITY_ACP: fakeAgy,
    STUDIO_PROMPT_IDLE_TIMEOUT_MS: "1200",
    STUDIO_CANCEL_GRACE_MS: "400",
  },
  stdio: ["ignore", "pipe", "pipe"],
});

const origin = `http://127.0.0.1:${studioPort}`;
try {
  // Wait for UniStudio startup
  const startDeadline = Date.now() + 8000;
  while (Date.now() < startDeadline) {
    const ok = await fetch(origin).then(r => r.ok).catch(() => false);
    if (ok) break;
    await new Promise(r => setTimeout(r, 80));
  }

  // Test 1: Force-cancel unblocks a completely wedged ACP agent within cancelGraceMs (400ms)
  const run1 = await fetch(`${origin}/api/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "测试强制停止卡死会话", agentProvider: "antigravity", assetProvider: "meshy", assets: [] }),
  }).then(r => r.json());
  assert.ok(run1.id);
  await fetch(`${origin}/api/runs/${run1.id}/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "start" }),
  });
  const readyDeadline = Date.now() + 3000;
  while (Date.now() < readyDeadline) {
    const cur = await fetch(`${origin}/api/runs/${run1.id}`).then(r => r.json());
    if (cur.status === "running") break;
    await new Promise(r => setTimeout(r, 50));
  }
  await fetch(`${origin}/api/runs/${run1.id}/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "cancel" }),
  });
  let state1;
  const cancelDeadline = Date.now() + 3000;
  while (Date.now() < cancelDeadline) {
    state1 = await fetch(`${origin}/api/runs/${run1.id}`).then(r => r.json());
    if (!state1.busy) break;
    await new Promise(r => setTimeout(r, 80));
  }
  assert.equal(state1.busy, false, "force-cancel must release busy on wedged ACP process");
  assert.equal(state1.status, "stopped", "force-cancel must cleanly transition status to stopped");
  assert.equal(state1.connected, false, "wedged ACP process must be recycled");

  // Test 2: Idle watchdog automatically recovers a silently hung ACP prompt without user intervention
  const run2 = await fetch(`${origin}/api/runs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: "测试无响应超时自动解除卡死", agentProvider: "antigravity", assetProvider: "meshy", assets: [] }),
  }).then(r => r.json());
  assert.ok(run2.id);
  await fetch(`${origin}/api/runs/${run2.id}/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "start" }),
  });
  let state2;
  const idleDeadline = Date.now() + 5000;
  while (Date.now() < idleDeadline) {
    state2 = await fetch(`${origin}/api/runs/${run2.id}`).then(r => r.json());
    if (!state2.busy) break;
    await new Promise(r => setTimeout(r, 100));
  }
  assert.equal(state2.busy, false, "idle watchdog must release busy on hung session/prompt");
  assert.equal(state2.status, "failed", "idle watchdog without sceneId must transition to failed with actionable error");
  assert.match(state2.error, /长时间无响应/);
  assert.equal(state2.connected, false, "wedged ACP process must be closed after idle timeout");

  // Clean up test runs
  await fetch(`${origin}/api/runs/${run1.id}`, { method: "DELETE" }).catch(() => {});
  await fetch(`${origin}/api/runs/${run2.id}`, { method: "DELETE" }).catch(() => {});

  console.log("ACP 无响应看门狗与强制停止卡死进程恢复测试全部通过！");
} finally {
  studio.kill("SIGTERM");
  mcpServer.close();
  await rm(tempRoot, { recursive: true, force: true }).catch(() => {});
}
