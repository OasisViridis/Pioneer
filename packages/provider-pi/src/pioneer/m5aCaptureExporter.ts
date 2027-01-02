import * as NodeCrypto from "node:crypto";
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import { truncateUtf8CodepointSafe } from "./microkernel.ts";

export type M5aAdapterKind = "pi" | "controlled" | "baseline-runner";
export type M5aVariantId = "pioneer-readonly-tools" | "fixed-prefix-no-tools";
export type M5aEvidenceKind = "controlled" | "real-provider";
export type M5aToolName = "read_file" | "list_directory" | "search_in_files";

export interface M5aEnvironmentMetadata {
  readonly softwareCommit: string;
  readonly dirty: boolean;
  readonly platform: string;
  readonly nodeVersion: string;
  readonly electronVersion: string;
  readonly provider: string;
  readonly modelId: string;
  readonly endpointOrigin: string;
  readonly corpusId: string;
  readonly corpusManifestSha256: string;
}

export interface M5aRecordedToolCall {
  readonly callId: string;
  readonly tool: M5aToolName | null;
  readonly requestedAt: string;
  readonly finishedAt: string;
  readonly result:
    | { readonly status: "succeeded"; readonly text: string; readonly truncated: boolean }
    | {
        readonly status: "rejected" | "failed" | "cancelled";
        readonly code: string;
      };
}

export interface M5aRecordedAttempt {
  readonly attemptId: string;
  readonly taskId: string;
  readonly variantId: M5aVariantId;
  readonly repetition: number;
  readonly orderIndex: number;
  readonly runId: string;
  readonly sessionId: string;
  readonly projectId: string;
  readonly revision: number;
  readonly taskPrompt: string;
  readonly adapter: M5aAdapterKind;
  readonly startedAt: string;
  readonly finishedAt: string;
  readonly status: "completed" | "failed" | "stopped";
  readonly failureCode?: string | null;
  readonly stopReason?:
    | "user"
    | "window_closed"
    | "deadline"
    | "authorization_revoked"
    | "host_failure"
    | null;
  readonly textChunks: ReadonlyArray<string>;
  readonly toolCalls: ReadonlyArray<M5aRecordedToolCall>;
  readonly usage: {
    readonly inputTokens: number | null;
    readonly outputTokens: number | null;
  } | null;
}

export interface M5aCaptureExportInput {
  readonly evidenceKind: M5aEvidenceKind;
  readonly variantId: M5aVariantId;
  readonly harnessVersion: string;
  readonly repetition: number;
  readonly orderIndex: number;
  readonly environment: M5aEnvironmentMetadata;
  readonly attempts: ReadonlyArray<M5aRecordedAttempt>;
  readonly sensitiveRoots?: ReadonlyArray<string>;
}

export interface M5aCaptureBundle {
  readonly captureJson: string;
  readonly journalNdjson: string;
  readonly eventsNdjson: string;
}

function sha256Hex(value: string): string {
  return NodeCrypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Deterministic redaction matching frozen m5a/v1 de-identification rules. */
export function redactM5aText(
  value: string,
  sensitiveRoots: ReadonlyArray<string> = [],
): string {
  let out = value;
  for (const root of sensitiveRoots) {
    const trimmed = root.replace(/[\\/]+$/, "");
    if (trimmed.length < 3) continue;
    for (const variant of new Set([
      trimmed,
      trimmed.replaceAll("\\", "/"),
      trimmed.replaceAll("/", "\\"),
    ])) {
      out = out.replace(new RegExp(escapeRegExp(variant), "g"), "[REDACTED:path]");
    }
  }
  out = out.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[REDACTED:pem]");
  out = out.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----/g, "[REDACTED:pem]");
  out = out.replace(/Bearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [REDACTED]");
  out = out.replace(/(^|[^A-Za-z0-9])sk-[A-Za-z0-9_-]{8,}/g, "$1[REDACTED:key]");
  out = out.replace(/(^|[^A-Za-z0-9])[A-Za-z]:[\\/][^\s"'`<>|]*/g, "$1[REDACTED:path]");
  out = out.replace(/\\\\[A-Za-z0-9._-]+\\[^\s"'`<>|]*/g, "[REDACTED:path]");
  out = out.replace(
    /(^|\s)\/(?:Users|home|tmp|var|etc|opt|mnt|root|private)\/[^\s"'`<>|]*/g,
    "$1[REDACTED:path]",
  );
  return out;
}

/**
 * Formats recorded microkernel / @pioneer/server attempts into the exact frozen
 * `m5a/v1` capture wire bundle (`capture.json`, `journal.ndjson`, `events.ndjson`)
 * consumable directly by `tools/experiments/build-dataset.mjs` and `analyze.mjs`.
 */
export function buildM5aCaptureBundle(
  input: M5aCaptureExportInput,
): M5aCaptureBundle {
  const roots = input.sensitiveRoots ?? [];
  const journalLines: string[] = [];
  const eventLines: string[] = [];

  const manifestAttempts = input.attempts.map((attempt) => ({
    attemptId: attempt.attemptId,
    taskId: attempt.taskId,
    variantId: attempt.variantId,
    repetition: attempt.repetition,
    orderIndex: attempt.orderIndex,
    runId: attempt.runId,
    status: "registered" as const,
  }));

  for (const attempt of input.attempts) {
    let seq = 1;
    const emitEvent = (
      source: "host" | "model" | "tool",
      at: string,
      body: Record<string, unknown>,
    ): void => {
      eventLines.push(
        JSON.stringify({
          sessionId: attempt.sessionId,
          projectId: attempt.projectId,
          runId: attempt.runId,
          revision: attempt.revision,
          version: 1,
          seq: seq++,
          at,
          source,
          adapter: attempt.adapter,
          body,
        }),
      );
    };

    journalLines.push(
      JSON.stringify({
        kind: "accept",
        runId: attempt.runId,
        sessionId: attempt.sessionId,
        projectId: attempt.projectId,
        revision: attempt.revision,
        taskDigest: sha256Hex(attempt.taskPrompt),
        adapter: attempt.adapter,
        windowEpoch: 0,
        rootRevision: 0,
        requestId: `req-${attempt.attemptId}`,
        at: attempt.startedAt,
      }),
    );

    emitEvent("host", attempt.startedAt, { type: "run.accepted" });
    emitEvent("host", attempt.startedAt, { type: "run.started" });

    for (const call of attempt.toolCalls) {
      emitEvent("tool", call.requestedAt, {
        type: "tool.requested",
        callId: call.callId,
        tool: call.tool,
      });
      if (call.result.status === "succeeded") {
        const safeText = redactM5aText(call.result.text, roots);
        const bounded = truncateUtf8CodepointSafe(safeText, 4096);
        emitEvent("tool", call.finishedAt, {
          type: "tool.result",
          callId: call.callId,
          result: {
            status: "succeeded",
            text: bounded.text,
            truncated: call.result.truncated || bounded.truncated,
          },
        });
      } else {
        emitEvent("tool", call.finishedAt, {
          type: "tool.result",
          callId: call.callId,
          result: {
            status: call.result.status,
            code: call.result.code,
          },
        });
      }
    }

    for (const chunk of attempt.textChunks) {
      const safe = redactM5aText(chunk, roots);
      const bounded = truncateUtf8CodepointSafe(safe, 4096);
      if (bounded.text.length > 0) {
        emitEvent("model", attempt.finishedAt, {
          type: "text.delta",
          text: bounded.text,
        });
      }
    }

    if (attempt.status === "stopped" && attempt.stopReason) {
      emitEvent("host", attempt.finishedAt, {
        type: "run.stop_requested",
        reason: attempt.stopReason,
      });
      emitEvent("host", attempt.finishedAt, { type: "run.stopped" });
    } else if (attempt.status === "failed") {
      emitEvent("host", attempt.finishedAt, {
        type: "run.failed",
        code: attempt.failureCode ?? "MODEL_FAILED",
      });
    } else {
      emitEvent("host", attempt.finishedAt, {
        type: "run.completed",
        usage:
          attempt.usage === null
            ? null
            : {
                inputTokens: attempt.usage.inputTokens,
                outputTokens: attempt.usage.outputTokens,
              },
      });
    }

    const lastSeq = seq - 1;
    journalLines.push(
      JSON.stringify({
        kind: "terminal",
        runId: attempt.runId,
        status: attempt.status,
        code: attempt.status === "failed" ? (attempt.failureCode ?? "MODEL_FAILED") : null,
        at: attempt.finishedAt,
        lastSeq,
        ...(attempt.status === "stopped"
          ? { stopRequestedAt: attempt.finishedAt }
          : {}),
      }),
    );
  }

  const captureManifest = {
    schemaVersion: 1,
    protocolId: "m5a-harness-context-comparison",
    protocolVersion: 1,
    datasetVersion: 1,
    evidenceKind: input.evidenceKind,
    variantId: input.variantId,
    harnessVersion: input.harnessVersion,
    repetition: input.repetition,
    orderIndex: input.orderIndex,
    environment: input.environment,
    attempts: manifestAttempts,
    notRun: [],
  };

  return {
    captureJson: `${JSON.stringify(captureManifest, null, 2)}\n`,
    journalNdjson: `${journalLines.join("\n")}\n`,
    eventsNdjson: `${eventLines.join("\n")}\n`,
  };
}

export async function writeM5aCaptureBundle(
  outputDir: string,
  bundle: M5aCaptureBundle,
): Promise<void> {
  await NodeFSP.mkdir(outputDir, { recursive: true });
  await Promise.all([
    NodeFSP.writeFile(
      NodePath.join(outputDir, "capture.json"),
      bundle.captureJson,
      "utf8",
    ),
    NodeFSP.writeFile(
      NodePath.join(outputDir, "journal.ndjson"),
      bundle.journalNdjson,
      "utf8",
    ),
    NodeFSP.writeFile(
      NodePath.join(outputDir, "events.ndjson"),
      bundle.eventsNdjson,
      "utf8",
    ),
  ]);
}
