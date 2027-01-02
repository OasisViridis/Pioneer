import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import {
  composePreToolHooks,
  type PioneerRuntimeMode,
  type PreToolHook,
  type PreToolHookVerdict,
} from "./autoReview.ts";

export const M5A_FIXED_PREFIX_MATERIAL_BYTES = 57_344;
export const M5A_INSTRUCTION_RESERVE_BYTES = 8_192;
export const M5A_TOTAL_INPUT_BUDGET_BYTES = 65_536;
export const M5A_TRUNCATION_MARKER = "[TRUNCATED_AT_64KiB]";
export const DEFAULT_MAX_TOOL_CALLS = 32;

export type ContextAssemblyStrategy = "on-demand" | "fixed-prefix";

export interface ContextMaterialEntry {
  readonly relativePath: string;
  readonly absolutePath?: string;
  readonly content?: string;
}

export interface ContextAssemblyRequest {
  readonly taskPrompt: string;
  readonly answerFormatInstruction?: string;
  readonly materialRoot: string;
  readonly materials: ReadonlyArray<ContextMaterialEntry>;
  readonly maxMaterialBytes?: number;
}

export interface ContextProvenanceMetrics {
  readonly strategy: ContextAssemblyStrategy;
  readonly variantId: "pioneer-readonly-tools" | "fixed-prefix-no-tools";
  readonly toolsEnabled: boolean;
  readonly materialCount: number;
  readonly inlinedMaterialCount: number;
  readonly materialBytes: number;
  readonly totalPromptBytes: number;
  readonly truncated: boolean;
  readonly promptSha256: string;
}

export interface ContextAssemblyResult {
  readonly systemPrompt: string;
  readonly userPrompt: string;
  readonly metrics: ContextProvenanceMetrics;
}

export interface ContextAssembler {
  readonly id: string;
  readonly strategy: ContextAssemblyStrategy;
  assemble(
    request: ContextAssemblyRequest,
  ): ContextAssemblyResult | Promise<ContextAssemblyResult>;
}

export interface ToolDescriptor {
  readonly name: string;
  readonly description: string;
  readonly readOnly: boolean;
  readonly parameters: Record<string, unknown>;
}

export interface SkillDescriptor {
  readonly name: string;
  readonly description: string;
  readonly enabled: boolean;
  readonly sourcePath: string;
}

export interface ToolExecutionContext {
  readonly workspaceRoot: string;
  readonly allowedRelativePaths?: ReadonlySet<string>;
}

export interface ToolExecutionResult {
  readonly status: "succeeded" | "rejected" | "failed" | "cancelled";
  readonly text?: string;
  readonly truncated?: boolean;
  readonly code?: string;
}

export type ToolHandler = (
  args: Record<string, unknown>,
  context: ToolExecutionContext,
) => ToolExecutionResult | Promise<ToolExecutionResult>;

export interface RegisteredTool {
  readonly descriptor: ToolDescriptor;
  readonly handler: ToolHandler;
}

export interface ToolSkillRegistry {
  registerTool(descriptor: ToolDescriptor, handler: ToolHandler): void;
  registerSkill(skill: SkillDescriptor): void;
  listTools(): ReadonlyArray<ToolDescriptor>;
  listSkills(): ReadonlyArray<SkillDescriptor>;
  getTool(name: string): RegisteredTool | undefined;
}

function sha256Hex(value: string): string {
  return NodeCrypto.createHash("sha256").update(value, "utf8").digest("hex");
}

/** Codepoint-safe UTF-8 byte truncation matching frozen m5a/v1 protocol.json truncationRule.cut. */
export function truncateUtf8CodepointSafe(
  input: string,
  maxBytes: number,
): { readonly text: string; readonly truncated: boolean } {
  if (Buffer.byteLength(input, "utf8") <= maxBytes) {
    return { text: input, truncated: false };
  }
  let output = "";
  let used = 0;
  for (const ch of input) {
    const size = Buffer.byteLength(ch, "utf8");
    if (used + size > maxBytes) break;
    output += ch;
    used += size;
  }
  return { text: output, truncated: true };
}

export class OnDemandContextAssembler implements ContextAssembler {
  readonly id = "pioneer-on-demand-context";
  readonly strategy = "on-demand" as const;

  assemble(request: ContextAssemblyRequest): ContextAssemblyResult {
    const manifest = request.materials
      .map((item) => `- ${item.relativePath}`)
      .join("\n");
    const systemPrompt = [
      "Pioneer 只读任务 Harness（按需工具检索模式）。",
      `允许调用只读工具：read_file / list_directory / search_in_files；材料根：${request.materialRoot}`,
      manifest.length > 0 ? `允许材料清单：\n${manifest}` : "",
    ]
      .filter((line) => line.length > 0)
      .join("\n");
    const userPrompt = [
      request.taskPrompt,
      request.answerFormatInstruction ?? "",
    ]
      .filter((line) => line.length > 0)
      .join("\n");
    const combined = `${systemPrompt}\n\n${userPrompt}`;
    return {
      systemPrompt,
      userPrompt,
      metrics: {
        strategy: "on-demand",
        variantId: "pioneer-readonly-tools",
        toolsEnabled: true,
        materialCount: request.materials.length,
        inlinedMaterialCount: 0,
        materialBytes: 0,
        totalPromptBytes: Buffer.byteLength(combined, "utf8"),
        truncated: false,
        promptSha256: sha256Hex(combined),
      },
    };
  }
}

export class FixedPrefixContextAssembler implements ContextAssembler {
  readonly id = "pioneer-fixed-prefix-context";
  readonly strategy = "fixed-prefix" as const;

  async assemble(
    request: ContextAssemblyRequest,
  ): Promise<ContextAssemblyResult> {
    const budgetBytes =
      request.maxMaterialBytes ?? M5A_FIXED_PREFIX_MATERIAL_BYTES;
    let combinedRaw = "";
    let inlinedCount = 0;

    for (const item of request.materials) {
      const content =
        item.content !== undefined
          ? item.content
          : item.absolutePath !== undefined
            ? await NodeFSP.readFile(item.absolutePath, "utf8")
            : "";
      if (content.length > 0) inlinedCount += 1;
      combinedRaw += `\n--- FILE: ${item.relativePath} ---\n${content}\n`;
    }

    const totalCorpusBytes = Buffer.byteLength(combinedRaw, "utf8");
    const { text: prefix, truncated } = truncateUtf8CodepointSafe(
      combinedRaw,
      budgetBytes,
    );
    const materialBlock = truncated
      ? `${prefix}\n${M5A_TRUNCATION_MARKER}`
      : prefix;
    const systemPrompt =
      "固定前缀全量材料基线模式（无工具）：仅根据下方提供的前缀材料回答问题。";
    const userPrompt = [
      `以下是允许材料按固定顺序拼接的 ${String(budgetBytes)} 字节前缀（语料共 ${String(totalCorpusBytes)} 字节${truncated ? `，超出部分已截断并标记 ${M5A_TRUNCATION_MARKER}` : ""}）。`,
      materialBlock,
      "",
      request.taskPrompt,
      request.answerFormatInstruction ?? "",
    ]
      .filter((line, idx) => idx === 2 || line.length > 0)
      .join("\n");

    const combined = `${systemPrompt}\n\n${userPrompt}`;
    return {
      systemPrompt,
      userPrompt,
      metrics: {
        strategy: "fixed-prefix",
        variantId: "fixed-prefix-no-tools",
        toolsEnabled: false,
        materialCount: request.materials.length,
        inlinedMaterialCount: inlinedCount,
        materialBytes: Buffer.byteLength(prefix, "utf8"),
        totalPromptBytes: Buffer.byteLength(combined, "utf8"),
        truncated,
        promptSha256: sha256Hex(combined),
      },
    };
  }
}

export class DefaultToolSkillRegistry implements ToolSkillRegistry {
  private readonly tools = new Map<string, RegisteredTool>();
  private readonly skills = new Map<string, SkillDescriptor>();

  registerTool(descriptor: ToolDescriptor, handler: ToolHandler): void {
    this.tools.set(descriptor.name, { descriptor, handler });
  }

  registerSkill(skill: SkillDescriptor): void {
    this.skills.set(skill.name, skill);
  }

  listTools(): ReadonlyArray<ToolDescriptor> {
    return [...this.tools.values()].map((entry) => entry.descriptor);
  }

  listSkills(): ReadonlyArray<SkillDescriptor> {
    return [...this.skills.values()];
  }

  getTool(name: string): RegisteredTool | undefined {
    return this.tools.get(name);
  }
}

function isPathInsideRoot(root: string, target: string): boolean {
  const rel = NodePath.relative(root, target);
  return (
    rel === "" ||
    (rel !== ".." && !rel.startsWith(`..${NodePath.sep}`) && !NodePath.isAbsolute(rel))
  );
}

async function isRealPathInsideRoot(root: string, target: string): Promise<boolean> {
  try {
    const realRoot = await NodeFSP.realpath(root);
    let candidate = target;
    for (;;) {
      const real = await NodeFSP.realpath(candidate).catch((error: NodeJS.ErrnoException) => {
        if (error.code === "ENOENT") return undefined;
        throw error;
      });
      if (real !== undefined) return isPathInsideRoot(realRoot, real);
      // A dangling symlink is an existing entry even though realpath returned ENOENT.
      const exists = await NodeFSP.lstat(candidate).then(
        () => true,
        (error: NodeJS.ErrnoException) => {
          if (error.code === "ENOENT") return false;
          throw error;
        },
      );
      if (exists) return false;
      const parent = NodePath.dirname(candidate);
      if (parent === candidate) return false;
      candidate = parent;
    }
  } catch {
    return false;
  }
}

/** Registers the three frozen m5a/v1 read-only tools (`read_file`, `list_directory`, `search_in_files`). */
export function createM5aReadOnlyToolRegistry(): DefaultToolSkillRegistry {
  const registry = new DefaultToolSkillRegistry();

  const resolveSafeTarget = async (
    workspaceRoot: string,
    rawRel: string,
    allowed?: ReadonlySet<string>,
  ): Promise<{ ok: true; fullPath: string; relPath: string } | { ok: false; code: string }> => {
    const normalizedRel = rawRel.replaceAll("\\", "/").replace(/^\/+/, "");
    const resolvedRoot = NodePath.resolve(workspaceRoot);
    const fullPath = NodePath.resolve(resolvedRoot, normalizedRel);
    const rel = NodePath.relative(resolvedRoot, fullPath).replaceAll("\\", "/");
    if (!isPathInsideRoot(resolvedRoot, fullPath)) {
      return { ok: false, code: "PATH_OUTSIDE_PROJECT" };
    }
    if (allowed !== undefined && allowed.size > 0 && rel.length > 0 && !allowed.has(rel)) {
      return { ok: false, code: "MATERIAL_NOT_ALLOWED" };
    }
    if (!(await isRealPathInsideRoot(resolvedRoot, fullPath))) {
      return { ok: false, code: "PATH_OUTSIDE_PROJECT" };
    }
    return { ok: true, fullPath, relPath: rel };
  };

  registry.registerTool(
    {
      name: "read_file",
      description: "Read a UTF-8 text file inside the authorized workspace material scope.",
      readOnly: true,
      parameters: {
        type: "object",
        properties: {
          path: { type: "string" },
          offset: { type: "number" },
          limit: { type: "number" },
        },
        required: ["path"],
      },
    },
    async (args, ctx) => {
      const rawPath = typeof args.path === "string" ? args.path : "";
      if (!rawPath) return { status: "rejected", code: "INVALID_TOOL_REQUEST" };
      const checked = await resolveSafeTarget(
        ctx.workspaceRoot,
        rawPath,
        ctx.allowedRelativePaths,
      );
      if (!checked.ok) return { status: "rejected", code: checked.code };
      try {
        const raw = await NodeFSP.readFile(checked.fullPath, "utf8");
        const { text, truncated } = truncateUtf8CodepointSafe(raw, 4096);
        return { status: "succeeded", text, truncated };
      } catch {
        return { status: "failed", code: "PATH_UNAVAILABLE" };
      }
    },
  );

  registry.registerTool(
    {
      name: "list_directory",
      description: "List files in the authorized material directory.",
      readOnly: true,
      parameters: {
        type: "object",
        properties: { path: { type: "string" } },
      },
    },
    async (args, ctx) => {
      const rawPath = typeof args.path === "string" ? args.path : ".";
      const checked = await resolveSafeTarget(ctx.workspaceRoot, rawPath);
      if (!checked.ok) return { status: "rejected", code: checked.code };
      try {
        const entries = await NodeFSP.readdir(checked.fullPath);
        const filtered =
          ctx.allowedRelativePaths !== undefined &&
          ctx.allowedRelativePaths.size > 0
            ? entries.filter((name) => {
                const rel = checked.relPath
                  ? `${checked.relPath}/${name}`
                  : name;
                return ctx.allowedRelativePaths?.has(rel) === true;
              })
            : entries;
        const { text, truncated } = truncateUtf8CodepointSafe(
          filtered.sort().join("\n"),
          4096,
        );
        return { status: "succeeded", text, truncated };
      } catch {
        return { status: "failed", code: "PATH_UNAVAILABLE" };
      }
    },
  );

  registry.registerTool(
    {
      name: "search_in_files",
      description: "Search for a literal query across authorized workspace files.",
      readOnly: true,
      parameters: {
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      },
    },
    async (args, ctx) => {
      const query = typeof args.query === "string" ? args.query : "";
      if (!query) return { status: "rejected", code: "INVALID_TOOL_REQUEST" };
      const collectWorkspaceFiles = async (
        dir: string,
        prefix = "",
        depth = 0,
        out: string[] = [],
      ): Promise<string[]> => {
        if (depth > 4 || out.length >= 200) return out;
        try {
          const entries = await NodeFSP.readdir(dir, { withFileTypes: true });
          for (const entry of entries) {
            if (out.length >= 200) break;
            if (entry.name === ".git" || entry.name === "node_modules") continue;
            const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
            const full = NodePath.join(dir, entry.name);
            if (entry.isDirectory()) {
              await collectWorkspaceFiles(full, rel, depth + 1, out);
            } else if (entry.isFile()) {
              out.push(rel);
            }
          }
        } catch {
          // Ignore unreadable directories.
        }
        return out;
      };
      const allowed =
        ctx.allowedRelativePaths !== undefined &&
        ctx.allowedRelativePaths.size > 0
          ? ctx.allowedRelativePaths
          : undefined;
      const targets = allowed !== undefined ? [...allowed] : await collectWorkspaceFiles(ctx.workspaceRoot);
      const matches: string[] = [];
      for (const rel of targets) {
        const checked = await resolveSafeTarget(ctx.workspaceRoot, rel, allowed);
        if (!checked.ok) continue;
        try {
          const content = await NodeFSP.readFile(checked.fullPath, "utf8");
          const lines = content.split("\n");
          for (let index = 0; index < lines.length; index += 1) {
            const line = lines[index] ?? "";
            if (line.includes(query)) {
              matches.push(`${rel}:${String(index + 1)}: ${line.trim()}`);
              if (matches.length >= 40) break;
            }
          }
        } catch {
          // Ignore unreadable individual entries.
        }
        if (matches.length >= 40) break;
      }
      const { text, truncated } = truncateUtf8CodepointSafe(
        matches.join("\n"),
        4096,
      );
      return { status: "succeeded", text, truncated };
    },
  );

  return registry;
}

export interface MicrokernelToolInvocation {
  readonly callId: string;
  readonly sessionId: string;
  readonly runId: string;
  readonly workspaceRoot: string;
  readonly workspaceReadOnly: boolean;
  readonly runtimeMode: PioneerRuntimeMode;
  readonly driverLabel: string;
  readonly toolName: string;
  readonly arguments: Record<string, unknown>;
  readonly allowedRelativePaths?: ReadonlySet<string>;
}

export interface MicrokernelToolCallOutcome {
  readonly callId: string;
  readonly toolName: string;
  readonly verdict: PreToolHookVerdict;
  readonly result: ToolExecutionResult;
}

export interface PioneerPiMicrokernelOptions {
  readonly contextAssembler: ContextAssembler;
  readonly registry: ToolSkillRegistry;
  readonly preToolHooks: ReadonlyArray<PreToolHook>;
  readonly maxToolCalls?: number;
}

/**
 * Three-slot customizable Pi Harness Microkernel:
 *   1. ContextAssembler (swappable between On-Demand and Fixed-Prefix m5a/v1 strategies)
 *   2. ToolSkillRegistry (modular typed tool/skill catalog + scope checks)
 *   3. PreToolHook chain (ADR-0005 deterministic + fail-closed Auto-Review judge)
 */
export class PioneerPiMicrokernel {
  readonly contextAssembler: ContextAssembler;
  readonly registry: ToolSkillRegistry;
  readonly preToolHook: PreToolHook;
  readonly maxToolCalls: number;
  private callCountsByRun = new Map<string, number>();

  constructor(options: PioneerPiMicrokernelOptions) {
    this.contextAssembler = options.contextAssembler;
    this.registry = options.registry;
    this.preToolHook = composePreToolHooks(options.preToolHooks);
    this.maxToolCalls = options.maxToolCalls ?? DEFAULT_MAX_TOOL_CALLS;
  }

  assembleContext(
    request: ContextAssemblyRequest,
  ): Promise<ContextAssemblyResult> {
    return Promise.resolve(this.contextAssembler.assemble(request));
  }

  async invokeTool(
    invocation: MicrokernelToolInvocation,
  ): Promise<MicrokernelToolCallOutcome> {
    const used = this.callCountsByRun.get(invocation.runId) ?? 0;
    if (used >= this.maxToolCalls) {
      return {
        callId: invocation.callId,
        toolName: invocation.toolName,
        verdict: {
          decision: "deny",
          origin: "deterministic_block",
          reason: `超出单次运行工具调用预算上限（${String(this.maxToolCalls)}）。`,
        },
        result: { status: "rejected", code: "BUDGET_EXCEEDED" },
      };
    }

    const registered = this.registry.getTool(invocation.toolName);
    if (registered === undefined) {
      return {
        callId: invocation.callId,
        toolName: invocation.toolName,
        verdict: {
          decision: "deny",
          origin: "deterministic_block",
          reason: `未注册的工具：${invocation.toolName}`,
        },
        result: { status: "rejected", code: "TOOL_NOT_ALLOWED" },
      };
    }

    const verdict = await this.preToolHook.evaluate({
      sessionId: invocation.sessionId,
      runId: invocation.runId,
      workspaceRoot: invocation.workspaceRoot,
      workspaceReadOnly: invocation.workspaceReadOnly,
      runtimeMode: invocation.runtimeMode,
      driverLabel: invocation.driverLabel,
      toolName: invocation.toolName,
      arguments: invocation.arguments,
    });

    if (verdict.decision !== "allow") {
      return {
        callId: invocation.callId,
        toolName: invocation.toolName,
        verdict,
        result: {
          status: "rejected",
          code:
            verdict.decision === "require_approval"
              ? "APPROVAL_REQUIRED"
              : verdict.origin === "workspace_read_only"
                ? "TOOL_NOT_ALLOWED"
                : "SENSITIVE_PATH",
        },
      };
    }

    this.callCountsByRun.set(invocation.runId, used + 1);
    const execContext: ToolExecutionContext =
      invocation.allowedRelativePaths !== undefined
        ? {
            workspaceRoot: invocation.workspaceRoot,
            allowedRelativePaths: invocation.allowedRelativePaths,
          }
        : { workspaceRoot: invocation.workspaceRoot };

    const result = await registered.handler(invocation.arguments, execContext);
    return {
      callId: invocation.callId,
      toolName: invocation.toolName,
      verdict,
      result,
    };
  }
}
