import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

import {
  AuthAccessTokenType,
  AuthEnvironmentBootstrapTokenType,
  AuthTokenExchangeGrantType,
} from "@t3tools/contracts/auth";
import {
  CommandId,
  ProjectId,
  ThreadId,
  TrimmedNonEmptyString,
} from "@t3tools/contracts/baseSchemas";
import {
  ORCHESTRATION_PROTOCOL_HEADER,
  ORCHESTRATION_PROTOCOL_QUERY_PARAM,
  ORCHESTRATION_PROTOCOL_VERSION,
  ORCHESTRATION_PROTOCOL_VERSION_TEXT,
} from "@t3tools/contracts/environment";
import { ORCHESTRATION_V2_WS_METHODS } from "@t3tools/contracts/orchestrationV2";
import { ProviderInstanceId } from "@t3tools/contracts/providerInstance";
import { WS_METHODS, WsRpcGroup } from "@t3tools/contracts/rpc";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as RpcClient from "effect/rpc/RpcClient";
import * as RpcSerialization from "effect/rpc/RpcSerialization";
import * as Socket from "effect/socket/Socket";

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr === "string") {
        srv.close(() => reject(new Error("No port")));
        return;
      }
      srv.close(() => resolve(addr.port));
    });
    srv.on("error", reject);
  });
}

const serverEntry = path.resolve(import.meta.dirname, "src/bin.ts");
const port = await getFreePort();
const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), "pioneer-t3-server-smoke-"));
const repoDir = fs.mkdtempSync(path.join(os.tmpdir(), "pioneer-t3-git-smoke-"));
const bootstrapToken = crypto.randomBytes(32).toString("hex");
const baseUrl = `http://127.0.0.1:${port}`;

execFileSync("git", ["init", "-b", "main"], { cwd: repoDir, stdio: "ignore" });
execFileSync("git", ["config", "user.email", "smoke@pioneer.local"], {
  cwd: repoDir,
  stdio: "ignore",
});
execFileSync("git", ["config", "user.name", "Pioneer Smoke"], { cwd: repoDir, stdio: "ignore" });
fs.writeFileSync(path.join(repoDir, "README.md"), "# Pioneer Smoke Repo\n", "utf8");
execFileSync("git", ["add", "README.md"], { cwd: repoDir, stdio: "ignore" });
execFileSync("git", ["commit", "-m", "initial commit"], { cwd: repoDir, stdio: "ignore" });

console.log(`Booting @pioneer/server on ${baseUrl}`);
const logs: string[] = [];
const child = spawn(
  process.execPath,
  [
    serverEntry,
    "serve",
    "--host",
    "127.0.0.1",
    "--port",
    String(port),
    "--base-dir",
    baseDir,
    "--no-browser",
    "--mode",
    "web",
    "--dev-url",
    "http://127.0.0.1:5173",
  ],
  {
    cwd: path.resolve(import.meta.dirname, "../.."),
    env: {
      ...process.env,
      T3CODE_DEV_AUTH_TOKEN: bootstrapToken,
      T3CODE_LOG_LEVEL: "info",
    },
    stdio: ["ignore", "pipe", "pipe"],
  },
);

child.stdout.on("data", (d: Buffer) => logs.push(`[out] ${d.toString()}`));
child.stderr.on("data", (d: Buffer) => logs.push(`[err] ${d.toString()}`));

let exitCode: number | null = null;
child.on("exit", (code) => {
  exitCode = code;
});

async function waitReady(timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (exitCode !== null) {
      throw new Error(`Server exited early (${exitCode}):\n${logs.join("")}`);
    }
    try {
      const res = await fetch(`${baseUrl}/.well-known/t3/environment`);
      if (res.ok) return (await res.json()) as Record<string, unknown>;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Server timed out:\n${logs.join("")}`);
}

try {
  const desc = await waitReady(30_000);
  console.log("1. Environment descriptor OK:", {
    environmentId: desc.environmentId,
    voiceTranscription: (desc.capabilities as Record<string, unknown>).voiceTranscription,
  });

  const unauthShell = await fetch(`${baseUrl}/api/orchestration/shell`);
  if (unauthShell.status !== 401) {
    throw new Error(`Expected 401 unauthenticated, got ${unauthShell.status}`);
  }
  console.log("2. Unauthenticated request rejected (401) OK");

  const tokenForm = new URLSearchParams({
    grant_type: AuthTokenExchangeGrantType,
    subject_token: bootstrapToken,
    subject_token_type: AuthEnvironmentBootstrapTokenType,
    requested_token_type: AuthAccessTokenType,
    client_label: "Pioneer Live Smoke",
    client_device_type: "desktop",
  });
  const tokenRes = await fetch(`${baseUrl}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: tokenForm.toString(),
  });
  const tokenJson = (await tokenRes.json()) as { access_token?: string };
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(`Token exchange failed: ${tokenRes.status} ${JSON.stringify(tokenJson)}`);
  }
  const authHeaders = { Authorization: `Bearer ${tokenJson.access_token}` };
  console.log("3. RFC 8693 Bearer token exchange OK");

  const sessionRes = await fetch(`${baseUrl}/api/auth/session`, { headers: authHeaders });
  const sessionJson = (await sessionRes.json()) as { authenticated?: boolean };
  if (!sessionRes.ok || !sessionJson.authenticated) {
    throw new Error(`Session check failed: ${JSON.stringify(sessionJson)}`);
  }
  console.log("4. Authenticated session OK");

  const ticketRes = await fetch(`${baseUrl}/api/auth/websocket-ticket`, {
    method: "POST",
    headers: { ...authHeaders, "Content-Type": "application/json" },
    body: "{}",
  });
  const ticketJson = (await ticketRes.json()) as { ticket?: string };
  if (!ticketRes.ok || !ticketJson.ticket) {
    throw new Error(`WS ticket failed: ${ticketRes.status} ${JSON.stringify(ticketJson)}`);
  }
  console.log("5. WebSocket auth ticket minted OK");

  const wsUrl = `ws://127.0.0.1:${port}/ws?${ORCHESTRATION_PROTOCOL_QUERY_PARAM}=${ORCHESTRATION_PROTOCOL_VERSION}&wsTicket=${encodeURIComponent(ticketJson.ticket)}`;
  const protocolLayer = RpcClient.layerProtocolSocket().pipe(
    Layer.provide(
      Socket.layerWebSocket(wsUrl).pipe(Layer.provide(Socket.layerWebSocketConstructorGlobal)),
    ),
    Layer.provide(RpcSerialization.layerJson),
  );

  const rpcResult = await Effect.runPromise(
    Effect.scoped(
      Effect.gen(function* () {
        const client = yield* RpcClient.make(WsRpcGroup);
        const cfg = yield* client[WS_METHODS.serverGetConfig]({});
        const driverKinds: string[] = [...new Set(cfg.providers.map((p) => String(p.driver)))].sort();

        const projectId = ProjectId.make(`proj-${crypto.randomUUID().slice(0, 8)}`);
        const threadId = ThreadId.make(`thr-${crypto.randomUUID().slice(0, 8)}`);
        const firstProvider = cfg.providers[0];
        const instanceId = firstProvider?.instanceId ?? ProviderInstanceId.make("pi");
        const model = firstProvider?.models[0]?.slug ?? "default";

        yield* client[WS_METHODS.projectsMutate]({
          type: "project.create",
          commandId: CommandId.make(`cmd-${crypto.randomUUID()}`),
          projectId,
          title: TrimmedNonEmptyString.make("Smoke Project"),
          workspaceRoot: TrimmedNonEmptyString.make(repoDir),
        });

        yield* client[ORCHESTRATION_V2_WS_METHODS.dispatchCommand]({
          type: "thread.create",
          commandId: CommandId.make(`cmd-${crypto.randomUUID()}`),
          threadId,
          projectId,
          title: TrimmedNonEmptyString.make("Smoke Thread"),
          modelSelection: {
            instanceId,
            model,
          },
          runtimeMode: "full-access",
          interactionMode: "default",
          branch: null,
          worktreePath: null,
          createdBy: "user",
          creationSource: "web",
        });

        const vcsStatus = yield* client[WS_METHODS.vcsRefreshStatus]({
          cwd: repoDir,
          localOnly: true,
        });
        const terminalId = "term-smoke";
        const term = yield* client[WS_METHODS.terminalOpen]({
          threadId,
          terminalId,
          cwd: repoDir,
          cols: 80,
          rows: 24,
        });
        yield* client[WS_METHODS.terminalClose]({ threadId, terminalId: term.terminalId });

        return {
          driverKinds,
          vcsBranch: "refName" in vcsStatus ? vcsStatus.refName : null,
          vcsIsRepo: "isRepo" in vcsStatus ? vcsStatus.isRepo : false,
          terminalId: term.terminalId,
          terminalStatus: term.status,
        };
      }),
    ).pipe(Effect.provide(protocolLayer)),
  );

  const shellRes = await fetch(`${baseUrl}/api/orchestration/shell`, {
    headers: {
      ...authHeaders,
      [ORCHESTRATION_PROTOCOL_HEADER]: ORCHESTRATION_PROTOCOL_VERSION_TEXT,
    },
  });
  const shellText = await shellRes.text();
  if (!shellRes.ok) {
    throw new Error(`Shell snapshot failed (${shellRes.status}): ${shellText}`);
  }
  const shellJson = JSON.parse(shellText) as {
    projects?: unknown[];
    threads?: unknown[];
  };
  const summary = {
    ...rpcResult,
    projectCount: shellJson.projects?.length ?? 0,
    threadCount: shellJson.threads?.length ?? 0,
  };
  console.log("6. Live WS RPC + HTTP Shell Snapshot end-to-end OK:", JSON.stringify(summary));

  for (const expected of ["claudeAgent", "codex", "pi"]) {
    if (!summary.driverKinds.includes(expected)) {
      throw new Error(`Missing expected driver ${expected} in ${JSON.stringify(summary.driverKinds)}`);
    }
  }
  for (const forbidden of ["copilot", "cursor", "fx", "kiro", "muse", "opencode"]) {
    if (summary.driverKinds.includes(forbidden)) {
      throw new Error(`Pruned driver ${forbidden} leaked into live server!`);
    }
  }
  if (summary.projectCount !== 1 || summary.threadCount !== 1) {
    throw new Error(`Expected 1 project and 1 thread, got ${JSON.stringify(summary)}`);
  }
  if (summary.vcsBranch !== "main") {
    throw new Error(`GitVcsDriver probe failed: ${JSON.stringify(summary)}`);
  }

  const dbPath = path.join(baseDir, "userdata", "statev2.sqlite");
  const dbSize = fs.statSync(dbPath).size;
  console.log("7. SQLite database persisted OK:", { dbPath, dbSize });
  console.log("ALL_LIVE_T3_SERVER_CHECKS_PASSED");
} finally {
  child.kill();
  await new Promise((r) => setTimeout(r, 800));
  fs.rmSync(baseDir, { recursive: true, force: true });
  fs.rmSync(repoDir, { recursive: true, force: true });
}
