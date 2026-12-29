import * as NodePath from "node:path";

export const AUTO_REVIEW_JUDGE_TIMEOUT_MS = 3_000;

export type PioneerRuntimeMode =
  | "approval-required"
  | "auto-accept-edits"
  | "auto"
  | "full-access";

export interface PermissionCardFacts {
  readonly operation: string;
  readonly scope: string;
  readonly recipient: string;
  readonly expiry: string;
}

export interface PreToolHookContext {
  readonly sessionId: string;
  readonly runId: string;
  readonly workspaceRoot: string;
  readonly workspaceReadOnly: boolean;
  readonly runtimeMode: PioneerRuntimeMode;
  readonly driverLabel: string;
  readonly toolName: string;
  readonly arguments: Record<string, unknown>;
}

export type PreToolVerdictOrigin =
  | "runtime_mode"
  | "workspace_read_only"
  | "deterministic_allow"
  | "deterministic_block"
  | "judge_allow"
  | "judge_flagged"
  | "judge_unconfigured"
  | "judge_timeout"
  | "judge_error";

export type PreToolHookVerdict =
  | {
      readonly decision: "allow";
      readonly origin: PreToolVerdictOrigin;
      readonly reason: string;
    }
  | {
      readonly decision: "deny";
      readonly origin: PreToolVerdictOrigin;
      readonly reason: string;
    }
  | {
      readonly decision: "require_approval";
      readonly origin: PreToolVerdictOrigin;
      readonly reason: string;
      readonly permissionCard: PermissionCardFacts;
    };

export interface PreToolHook {
  readonly name: string;
  evaluate(
    context: PreToolHookContext,
  ): PreToolHookVerdict | Promise<PreToolHookVerdict>;
}

export interface AutoReviewJudgeRequest {
  readonly toolName: string;
  readonly arguments: Record<string, unknown>;
  readonly workspaceRoot: string;
  readonly driverLabel: string;
}

export interface AutoReviewJudgeResponse {
  readonly risk: "low" | "high";
  readonly reason: string;
}

export type AutoReviewJudge = (
  request: AutoReviewJudgeRequest,
  signal: AbortSignal,
) => Promise<AutoReviewJudgeResponse>;

export const SAFE_READ_ONLY_TOOLS = new Set<string>([
  "read",
  "read_file",
  "grep",
  "find",
  "ls",
  "list_directory",
  "search_in_files",
  "tool_search",
]);

const SENSITIVE_BASENAME_SOURCES: ReadonlyArray<string> = [
  "^\\.env(?:\\..+)?$",
  "\\.(?:pem|key|p12|pfx|jks|keystore)$",
  "^id_(?:rsa|dsa|ecdsa|ed25519)(?:\\.pub)?$",
  "^credentials(?:\\.[^/\\\\]+)?$",
  "^secrets?(?:\\.[^/\\\\]+)?$",
  "^(?:server-owner|auth)\\.sqlite(?:-(?:wal|shm|journal))?$",
  "^pioneer-theme\\.json$",
];

const SENSITIVE_PATH_SEGMENT_SOURCES: ReadonlyArray<string> = [
  "(?:^|[/\\\\])\\.ssh(?:[/\\\\]|$)",
  "(?:^|[/\\\\])\\.aws(?:[/\\\\]|$)",
  "(?:^|[/\\\\])\\.gnupg(?:[/\\\\]|$)",
];

const HIGH_RISK_SHELL_SPECS: ReadonlyArray<{
  readonly label: string;
  readonly source: string;
}> = [
  {
    label: "recursive-delete",
    source: "\\brm\\s+-[a-z]*r[a-z]*f\\b|\\brm\\s+-[a-z]*f[a-z]*r\\b",
  },
  {
    label: "windows-force-delete",
    source:
      "\\b(?:del\\s+\\/[fsq]|rmdir\\s+\\/s|remove-item\\b[^\\n]*-recurse[^\\n]*-force)",
  },
  {
    label: "git-destructive",
    source:
      "\\bgit\\s+(?:push\\s+(?:--force|-f)\\b|reset\\s+--hard\\b|clean\\s+-[a-z]*f)",
  },
  {
    label: "pipe-to-shell",
    source:
      "\\b(?:curl|wget|irm|invoke-webrequest)\\b[^\\n|]*\\|\\s*(?:sh|bash|zsh|pwsh|powershell|iex|invoke-expression)\\b",
  },
  {
    label: "system-destructive",
    source:
      "\\b(?:mkfs|dd\\s+if=|format\\s+[a-z]:|shutdown\\b|reg\\s+delete\\b|chmod\\s+777\\b)",
  },
  {
    label: "control-plane-token",
    source: "\\bT3CODE_DEV_AUTH_TOKEN\\b|\\bPIONEER_SERVER_TOKEN\\b",
  },
];

/** Canonical serializable ADR-0005 policy embedded into the live Pi MCP extension. */
export const AUTO_REVIEW_POLICY_RULES = {
  judgeTimeoutMs: AUTO_REVIEW_JUDGE_TIMEOUT_MS,
  sensitiveBasenameSources: SENSITIVE_BASENAME_SOURCES,
  sensitivePathSegmentSources: SENSITIVE_PATH_SEGMENT_SOURCES,
  highRiskShellSpecs: HIGH_RISK_SHELL_SPECS,
} as const;

const SENSITIVE_BASENAME_PATTERNS: ReadonlyArray<RegExp> =
  SENSITIVE_BASENAME_SOURCES.map((source) => new RegExp(source, "i"));

const SENSITIVE_PATH_SEGMENT_PATTERNS: ReadonlyArray<RegExp> =
  SENSITIVE_PATH_SEGMENT_SOURCES.map((source) => new RegExp(source, "i"));

const HIGH_RISK_SHELL_PATTERNS: ReadonlyArray<{
  readonly label: string;
  readonly pattern: RegExp;
}> = HIGH_RISK_SHELL_SPECS.map((spec) => ({
  label: spec.label,
  pattern: new RegExp(spec.source, "i"),
}));

function extractCandidatePaths(args: Record<string, unknown>): string[] {
  const paths: string[] = [];
  for (const key of [
    "path",
    "file_path",
    "filePath",
    "target",
    "targetPath",
    "destination",
    "cwd",
  ]) {
    const value = args[key];
    if (typeof value === "string" && value.trim().length > 0) {
      paths.push(value.trim());
    }
  }
  return paths;
}

function extractCommandText(args: Record<string, unknown>): string | null {
  for (const key of ["command", "cmd", "script"]) {
    const value = args[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
  }
  return null;
}

function isInsideWorkspace(workspaceRoot: string, rawPath: string): boolean {
  if (rawPath.includes("\0")) return false;
  const resolvedRoot = NodePath.resolve(workspaceRoot);
  const resolvedTarget = NodePath.resolve(resolvedRoot, rawPath);
  const relative = NodePath.relative(resolvedRoot, resolvedTarget);
  return (
    relative === "" ||
    (!relative.startsWith("..") && !NodePath.isAbsolute(relative))
  );
}

function findSensitivePathReason(rawPath: string): string | null {
  const normalized = rawPath.replaceAll("\\", "/");
  for (const pattern of SENSITIVE_PATH_SEGMENT_PATTERNS) {
    if (pattern.test(normalized)) {
      return `涉及敏感凭据目录：${rawPath}`;
    }
  }
  const base = NodePath.posix.basename(normalized);
  for (const pattern of SENSITIVE_BASENAME_PATTERNS) {
    if (pattern.test(base)) {
      return `涉及敏感凭据或控制面文件：${base}`;
    }
  }
  return null;
}

export function buildPermissionCardFacts(
  context: PreToolHookContext,
  reason: string,
): PermissionCardFacts {
  const command = extractCommandText(context.arguments);
  const paths = extractCandidatePaths(context.arguments);
  const targetSummary =
    command !== null
      ? `命令：${command.slice(0, 160)}`
      : paths.length > 0
        ? `路径：${paths.join(", ")}`
        : `工具：${context.toolName}`;
  return {
    operation: `工具调用：${context.toolName}`,
    scope: `${targetSummary}\n判定：${reason}`,
    recipient: `驱动：${context.driverLabel}`,
    expiry: "仅本次工具调用有效；拒绝后可继续对话",
  };
}

export function evaluateDeterministicAutoReview(
  context: PreToolHookContext,
): PreToolHookVerdict | null {
  const isReadOnlyTool = SAFE_READ_ONLY_TOOLS.has(context.toolName);
  const paths = extractCandidatePaths(context.arguments);

  // Sensitive paths and workspace boundary escapes are ALWAYS gated, even for read tools.
  for (const rawPath of paths) {
    const sensitiveReason = findSensitivePathReason(rawPath);
    if (sensitiveReason !== null) {
      return {
        decision: "require_approval",
        origin: "deterministic_block",
        reason: sensitiveReason,
        permissionCard: buildPermissionCardFacts(context, sensitiveReason),
      };
    }
    if (!isInsideWorkspace(context.workspaceRoot, rawPath)) {
      const reason = `路径越出当前工作区边界：${rawPath}`;
      return {
        decision: "require_approval",
        origin: "deterministic_block",
        reason,
        permissionCard: buildPermissionCardFacts(context, reason),
      };
    }
  }

  // Workspace read-only fence overrides every runtime mode, including full-access (ADR-0005).
  if (context.workspaceReadOnly && !isReadOnlyTool) {
    return {
      decision: "deny",
      origin: "workspace_read_only",
      reason: `当前工作区已设为只读保护，已阻止非只读工具 ${context.toolName}。`,
    };
  }

  if (isReadOnlyTool) {
    return {
      decision: "allow",
      origin: "deterministic_allow",
      reason: `只读工具 ${context.toolName} 在工作区边界内安全放行。`,
    };
  }

  const command = extractCommandText(context.arguments);
  if (command !== null) {
    for (const rule of HIGH_RISK_SHELL_PATTERNS) {
      if (rule.pattern.test(command)) {
        const reason = `命中高危命令规则（${rule.label}），须经人工确认。`;
        return {
          decision: "require_approval",
          origin: "deterministic_block",
          reason,
          permissionCard: buildPermissionCardFacts(context, reason),
        };
      }
    }
  }

  if (context.runtimeMode === "full-access") {
    return {
      decision: "allow",
      origin: "runtime_mode",
      reason: "当前会话处于完全访问模式且未命中越界/敏感保护规则。",
    };
  }

  if (context.runtimeMode === "approval-required") {
    const reason = "当前会话处于逐次询问模式，等待用户确认。";
    return {
      decision: "require_approval",
      origin: "runtime_mode",
      reason,
      permissionCard: buildPermissionCardFacts(context, reason),
    };
  }

  if (
    context.runtimeMode === "auto-accept-edits" &&
    (context.toolName === "edit" || context.toolName === "write") &&
    paths.length > 0
  ) {
    return {
      decision: "allow",
      origin: "runtime_mode",
      reason: "自动编辑模式放行工作区内文件修改。",
    };
  }

  // Grey-zone call under `auto` mode (or non-edit tool under `auto-accept-edits`): defer to Tier 2.
  return null;
}

export interface AutoReviewHookOptions {
  readonly judge?: AutoReviewJudge;
  readonly timeoutMs?: number;
}

export function createAutoReviewHook(
  options: AutoReviewHookOptions = {},
): PreToolHook {
  const timeoutMs = Math.min(
    AUTO_REVIEW_JUDGE_TIMEOUT_MS,
    Math.max(100, options.timeoutMs ?? AUTO_REVIEW_JUDGE_TIMEOUT_MS),
  );

  return {
    name: "pioneer-adr0005-auto-review",
    async evaluate(context: PreToolHookContext): Promise<PreToolHookVerdict> {
      const deterministic = evaluateDeterministicAutoReview(context);
      if (deterministic !== null) return deterministic;

      if (context.runtimeMode !== "auto") {
        const reason = `运行模式 ${context.runtimeMode} 要求确认工具 ${context.toolName}。`;
        return {
          decision: "require_approval",
          origin: "runtime_mode",
          reason,
          permissionCard: buildPermissionCardFacts(context, reason),
        };
      }

      if (options.judge === undefined) {
        const reason = "自动审查裁判模型未配置，按 Fail-Closed 原则转交人工权限卡。";
        return {
          decision: "require_approval",
          origin: "judge_unconfigured",
          reason,
          permissionCard: buildPermissionCardFacts(context, reason),
        };
      }

      const controller = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);

      try {
        const verdict = await Promise.race([
          options.judge(
            {
              toolName: context.toolName,
              arguments: context.arguments,
              workspaceRoot: context.workspaceRoot,
              driverLabel: context.driverLabel,
            },
            controller.signal,
          ),
          new Promise<never>((_resolve, reject) => {
            controller.signal.addEventListener(
              "abort",
              () => {
                reject(new Error("AUTO_REVIEW_JUDGE_TIMEOUT"));
              },
              { once: true },
            );
          }),
        ]);

        if (verdict.risk === "low") {
          return {
            decision: "allow",
            origin: "judge_allow",
            reason: verdict.reason || "裁判模型判定为低风险，自动放行。",
          };
        }

        const reason = verdict.reason || "裁判模型判定为高风险，转交人工权限卡。";
        return {
          decision: "require_approval",
          origin: "judge_flagged",
          reason,
          permissionCard: buildPermissionCardFacts(context, reason),
        };
      } catch (error) {
        if (timedOut) {
          const reason = `自动审查裁判超过 ${String(timeoutMs)} ms 未响应，按 Fail-Closed 原则转交人工权限卡。`;
          return {
            decision: "require_approval",
            origin: "judge_timeout",
            reason,
            permissionCard: buildPermissionCardFacts(context, reason),
          };
        }
        const detail = error instanceof Error ? error.message : String(error);
        const reason = `自动审查裁判调用异常（${detail.slice(0, 120)}），按 Fail-Closed 原则转交人工权限卡。`;
        return {
          decision: "require_approval",
          origin: "judge_error",
          reason,
          permissionCard: buildPermissionCardFacts(context, reason),
        };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export function composePreToolHooks(
  hooks: ReadonlyArray<PreToolHook>,
): PreToolHook {
  return {
    name: "pioneer-pre-tool-chain",
    async evaluate(context: PreToolHookContext): Promise<PreToolHookVerdict> {
      let lastAllow: PreToolHookVerdict = {
        decision: "allow",
        origin: "deterministic_allow",
        reason: "无拦截钩子，默认放行。",
      };
      for (const hook of hooks) {
        const verdict = await hook.evaluate(context);
        if (verdict.decision !== "allow") return verdict;
        lastAllow = verdict;
      }
      return lastAllow;
    },
  };
}
