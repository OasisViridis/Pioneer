import * as NodeFS from "node:fs";
import * as NodeHTTP from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import t3McpExtension from "./mcpExtension.ts";
import {
  PI_T3_MCP_EXTENSION_SOURCE,
  T3_PI_RUNTIME_MODE_ENV,
} from "./mcpExtensionSource.ts";
import { buildPiRpcLaunch } from "./mcpInjection.ts";

type ToolCallHandler = (
  event: { readonly toolName: string; readonly input: unknown },
  ctx: {
    readonly cwd: string;
    readonly signal?: AbortSignal;
    readonly ui: {
      confirm(
        title: string,
        message: string,
        opts?: { readonly signal?: AbortSignal },
      ): Promise<boolean>;
      notify(message: string, kind?: string): void;
    };
  },
) => Promise<{ readonly block?: boolean; readonly reason?: string } | undefined>;

async function main(): Promise<void> {
  // 1. Verify buildPiRpcLaunch preserves `runtimeMode: "auto"` instead of coercing it.
  const launch = buildPiRpcLaunch({
    launchArgs: [],
    environment: {},
    mcpSession: undefined,
    extensionPath: "/tmp/pi-t3-mcp-extension.ts",
    runtimeMode: "auto",
  });
  const preservedAutoMode = launch.env[T3_PI_RUNTIME_MODE_ENV] === "auto";

  // 2. Verify standalone extension source embeds AUTO_REVIEW_POLICY without source imports.
  const embeddedPolicyOk =
    PI_T3_MCP_EXTENSION_SOURCE.includes("AUTO_REVIEW_POLICY") &&
    !PI_T3_MCP_EXTENSION_SOURCE.includes('import { piMcpConfig } from "./mcpExtensionSource.ts"');

  // 3. Register live t3McpExtension and capture its real `tool_call` hook.
  let toolCallHandler: ToolCallHandler | undefined;
  const fakePi = {
    on(event: string, handler: unknown) {
      if (event === "tool_call") {
        toolCallHandler = handler as ToolCallHandler;
      }
    },
    registerCommand() {},
    registerTool() {},
    getActiveTools() {
      return ["read", "edit", "write", "bash", "grep", "find", "ls"];
    },
    getAllTools() {
      return [
        { name: "read" },
        { name: "edit" },
        { name: "write" },
        { name: "bash" },
      ];
    },
    setActiveTools() {},
  } as unknown as ExtensionAPI;

  delete process.env.T3_MCP_URL;
  delete process.env.T3_MCP_BEARER_TOKEN;
  await t3McpExtension(fakePi);
  if (toolCallHandler === undefined) {
    throw new Error("t3McpExtension did not register a tool_call handler");
  }

  const workspaceRoot = NodePath.resolve(process.cwd());
  let confirmCalls: Array<{ title: string; message: string }> = [];
  let nextConfirmAnswer = false;
  const makeCtx = (cwd: string = workspaceRoot) => ({
    cwd,
    ui: {
      confirm(title: string, message: string) {
        confirmCalls.push({ title, message });
        return Promise.resolve(nextConfirmAnswer);
      },
      notify() {},
    },
  });

  // Case A: full-access reading `.env` MUST still trigger ADR-0005 deterministic confirmation.
  process.env[T3_PI_RUNTIME_MODE_ENV] = "full-access";
  confirmCalls = [];
  nextConfirmAnswer = false;
  const envInFullAccess = await toolCallHandler(
    { toolName: "read", input: { path: ".env" } },
    makeCtx(),
  );
  const fullAccessBlockedEnv =
    envInFullAccess?.block === true &&
    confirmCalls.length === 1 &&
    (confirmCalls[0]?.message.includes("[Auto-Review]") ?? false);

  // Case B: auto-accept-edits editing `keys/prod.pem` MUST NOT auto-allow.
  process.env[T3_PI_RUNTIME_MODE_ENV] = "auto-accept-edits";
  confirmCalls = [];
  nextConfirmAnswer = false;
  const pemInAutoEdits = await toolCallHandler(
    { toolName: "edit", input: { path: "keys/prod.pem" } },
    makeCtx(),
  );
  const autoEditsBlockedPem =
    pemInAutoEdits?.block === true && confirmCalls.length === 1;

  // Case C: full-access escaping workspace root MUST still require confirmation.
  process.env[T3_PI_RUNTIME_MODE_ENV] = "full-access";
  confirmCalls = [];
  nextConfirmAnswer = false;
  const escapeInFullAccess = await toolCallHandler(
    { toolName: "read", input: { path: "../outside-secret.txt" } },
    makeCtx(),
  );
  const fullAccessBlockedEscape =
    escapeInFullAccess?.block === true && confirmCalls.length === 1;

  // Case C2: full-access through a directory junction/symlink escaping workspace root MUST require confirmation.
  const linkRoot = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "pioneer-autoreview-"));
  const linkWorkspace = NodePath.join(linkRoot, "workspace");
  const linkOutside = NodePath.join(linkRoot, "outside");
  let fullAccessBlockedSymlinkEscape = false;
  try {
    NodeFS.mkdirSync(linkWorkspace);
    NodeFS.mkdirSync(linkOutside);
    NodeFS.writeFileSync(NodePath.join(linkOutside, "outside-data.txt"), "outside data\n");
    NodeFS.symlinkSync(
      linkOutside,
      NodePath.join(linkWorkspace, "escape"),
      process.platform === "win32" ? "junction" : "dir",
    );
    process.env[T3_PI_RUNTIME_MODE_ENV] = "full-access";
    confirmCalls = [];
    nextConfirmAnswer = false;
    const symlinkEscape = await toolCallHandler(
      { toolName: "read", input: { path: "escape/outside-data.txt" } },
      makeCtx(linkWorkspace),
    );
    const symlinkEscapeMissingTarget = await toolCallHandler(
      { toolName: "read", input: { path: "escape/missing.txt" } },
      makeCtx(linkWorkspace),
    );
    fullAccessBlockedSymlinkEscape =
      symlinkEscape?.block === true &&
      symlinkEscapeMissingTarget?.block === true &&
      confirmCalls.length === 2 &&
      confirmCalls.every((call) => call.message.includes("path outside workspace"));
  } finally {
    try {
      NodeFS.rmSync(NodePath.join(linkWorkspace, "escape"), { force: true });
    } catch {
      // ignore cleanup errors
    }
    NodeFS.rmSync(linkRoot, { recursive: true, force: true });
  }

  // Case D: `auto` mode with unconfigured judge MUST fail closed to confirmation.
  process.env[T3_PI_RUNTIME_MODE_ENV] = "auto";
  delete process.env.PIONEER_AUTO_REVIEW_JUDGE_URL;
  confirmCalls = [];
  nextConfirmAnswer = false;
  const unconfiguredJudge = await toolCallHandler(
    { toolName: "bash", input: { command: "echo hello" } },
    makeCtx(),
  );
  const autoUnconfiguredFailedClosed =
    unconfiguredJudge?.block === true &&
    confirmCalls.length === 1 &&
    (confirmCalls[0]?.message.includes("unconfigured") ?? false);

  // Case D2: missing or invalid runtime mode env fails closed to approval-required.
  delete process.env[T3_PI_RUNTIME_MODE_ENV];
  confirmCalls = [];
  nextConfirmAnswer = false;
  const missingMode = await toolCallHandler(
    { toolName: "bash", input: { command: "echo missing-mode" } },
    makeCtx(),
  );
  const missingModeBlocked = missingMode?.block === true && confirmCalls.length === 1;
  process.env[T3_PI_RUNTIME_MODE_ENV] = "not-a-mode";
  confirmCalls = [];
  nextConfirmAnswer = false;
  const invalidMode = await toolCallHandler(
    { toolName: "bash", input: { command: "echo invalid-mode" } },
    makeCtx(),
  );
  const invalidModeBlocked = invalidMode?.block === true && confirmCalls.length === 1;
  const defaultModeFailsClosed = missingModeBlocked && invalidModeBlocked;

  // Case D3: explicit full-access still allows a non-risky shell command.
  process.env[T3_PI_RUNTIME_MODE_ENV] = "full-access";
  confirmCalls = [];
  nextConfirmAnswer = false;
  const safeBashInFullAccess = await toolCallHandler(
    { toolName: "bash", input: { command: "echo allowed" } },
    makeCtx(),
  );
  const fullAccessAllowsSafeBash =
    safeBashInFullAccess === undefined && confirmCalls.length === 0;

  // Case E & F: Live local HTTP judge returning low-risk vs high-risk.
  let judgeRisk: "low" | "high" = "low";
  const server = NodeHTTP.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(
      JSON.stringify({
        risk: judgeRisk,
        reason:
          judgeRisk === "low" ? "benign echo command" : "flagged by mock judge",
      }),
    );
  });

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("Mock judge server did not bind to TCP port");
  }

  try {
    process.env[T3_PI_RUNTIME_MODE_ENV] = "auto";
    process.env.PIONEER_AUTO_REVIEW_JUDGE_URL = `http://127.0.0.1:${String(address.port)}/judge`;

    judgeRisk = "low";
    confirmCalls = [];
    const lowVerdict = await toolCallHandler(
      { toolName: "bash", input: { command: "echo hello" } },
      makeCtx(),
    );
    const judgeLowAllowed = lowVerdict === undefined && confirmCalls.length === 0;

    judgeRisk = "high";
    confirmCalls = [];
    nextConfirmAnswer = false;
    const highVerdict = await toolCallHandler(
      { toolName: "bash", input: { command: "npm publish" } },
      makeCtx(),
    );
    const judgeHighBlocked =
      highVerdict?.block === true &&
      confirmCalls.length === 1 &&
      (confirmCalls[0]?.message.includes("flagged by mock judge") ?? false);

    process.stdout.write(
      `${JSON.stringify({
        preservedAutoMode,
        embeddedPolicyOk,
        fullAccessBlockedEnv,
        autoEditsBlockedPem,
        fullAccessBlockedEscape,
        fullAccessBlockedSymlinkEscape,
        autoUnconfiguredFailedClosed,
        defaultModeFailsClosed,
        fullAccessAllowsSafeBash,
        judgeLowAllowed,
        judgeHighBlocked,
      })}\n`,
    );
  } finally {
    delete process.env.PIONEER_AUTO_REVIEW_JUDGE_URL;
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
