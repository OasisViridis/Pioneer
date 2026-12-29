import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Option from "effect/Option";
import * as Path from "effect/Path";

import {
  type VcsError,
  type VcsListRemotesResult,
  type VcsListWorkspaceFilesResult,
  type VcsRepositoryIdentity,
  VcsUnsupportedOperationError,
} from "@t3tools/contracts/vcs";
import * as VcsDriver from "./VcsDriver.ts";
import * as VcsProcess from "./VcsProcess.ts";

interface RecordedJjCheckpoint {
  readonly opId: string;
  readonly commitId: string;
  readonly capturedAtEpochSec: string;
}

const JJ_COMMON_ARGS = ["--no-pager", "--color=never"] as const;

function makeLiveFreshness(now: DateTime.Utc) {
  return {
    source: "live-local" as const,
    observedAt: now,
    expiresAt: Option.none(),
  };
}

function checkpointKey(cwd: string, ref: string): string {
  return `${cwd}\0${ref}`;
}

/**
 * ADR-0005 Guarded Jujutsu (`jj`) VCS Driver.
 *
 * - Never initializes `.jj` or converts Git-only repositories.
 * - Only activates when a `.jj` directory exists on disk and `jj` CLI is executable.
 * - Restores ONLY operation IDs previously recorded by this adapter (fail-closed).
 */
export const makeVcsDriver = Effect.gen(function* () {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const vcsProcess = yield* VcsProcess.VcsProcess;
  const recordedCheckpoints = new Map<string, RecordedJjCheckpoint>();

  const hasJjDirectoryAbove = Effect.fn("GuardedJjVcsDriver.hasJjDirectoryAbove")(
    function* (cwd: string) {
      let folder = yield* fileSystem.realPath(cwd);
      while (!(yield* fileSystem.exists(path.join(folder, ".jj")))) {
        const parent = path.dirname(folder);
        if (parent === folder) return false;
        folder = parent;
      }
      return true;
    },
    Effect.orElseSucceed(() => false),
  );

  const execute: VcsDriver.VcsDriver["Service"]["execute"] = (input) =>
    vcsProcess.run({
      ...input,
      command: "jj",
      args: [...JJ_COMMON_ARGS, ...input.args],
    });

  const detectRepository: VcsDriver.VcsDriver["Service"]["detectRepository"] =
    Effect.fn("GuardedJjVcsDriver.detectRepository")(function* (cwd: string) {
      const hasJj = yield* hasJjDirectoryAbove(cwd);
      if (!hasJj) return null;

      const output = yield* execute({
        operation: "GuardedJjVcsDriver.detectRepository",
        cwd,
        args: ["root"],
        allowNonZeroExit: true,
      }).pipe(Effect.orElseSucceed(() => null));

      if (output === null || output.exitCode !== 0) return null;
      const rootPath = output.stdout.trim();
      if (rootPath.length === 0) return null;

      const now = yield* DateTime.now;
      return {
        kind: "jj",
        rootPath,
        metadataPath: path.join(rootPath, ".jj"),
        freshness: makeLiveFreshness(now),
      } satisfies VcsRepositoryIdentity;
    });

  const isInsideWorkTree: VcsDriver.VcsDriver["Service"]["isInsideWorkTree"] = (
    cwd,
  ) => detectRepository(cwd).pipe(Effect.map((repo) => repo !== null));

  const listWorkspaceFiles: VcsDriver.VcsDriver["Service"]["listWorkspaceFiles"] =
    Effect.fn("GuardedJjVcsDriver.listWorkspaceFiles")(function* (cwd: string) {
      const output = yield* execute({
        operation: "GuardedJjVcsDriver.listWorkspaceFiles",
        cwd,
        args: ["file", "list"],
      });
      const paths = output.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0);
      const now = yield* DateTime.now;
      return {
        paths,
        truncated: output.stdoutTruncated,
        freshness: makeLiveFreshness(now),
      } satisfies VcsListWorkspaceFilesResult;
    });

  const listRemotes: VcsDriver.VcsDriver["Service"]["listRemotes"] = Effect.fn(
    "GuardedJjVcsDriver.listRemotes",
  )(function* (cwd: string) {
    const output = yield* execute({
      operation: "GuardedJjVcsDriver.listRemotes",
      cwd,
      args: ["git", "remote", "list"],
      allowNonZeroExit: true,
    });
    const remotes: Array<{
      readonly name: string;
      readonly url: string;
      readonly pushUrl: Option.Option<string>;
      readonly isPrimary: boolean;
    }> = [];
    if (output.exitCode === 0) {
      for (const line of output.stdout.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed.length === 0) continue;
        const space = trimmed.indexOf(" ");
        if (space <= 0) continue;
        const name = trimmed.slice(0, space).trim();
        const url = trimmed.slice(space + 1).trim();
        if (name.length > 0 && url.length > 0) {
          remotes.push({
            name,
            url,
            pushUrl: Option.none(),
            isPrimary: name === "origin" || remotes.length === 0,
          });
        }
      }
    }
    const now = yield* DateTime.now;
    return {
      remotes,
      freshness: makeLiveFreshness(now),
    } satisfies VcsListRemotesResult;
  });

  const filterIgnoredPaths: VcsDriver.VcsDriver["Service"]["filterIgnoredPaths"] =
    Effect.fn("GuardedJjVcsDriver.filterIgnoredPaths")(function* (
      cwd: string,
      relativePaths: ReadonlyArray<string>,
    ) {
      if (relativePaths.length === 0) return [];
      const listed = yield* listWorkspaceFiles(cwd).pipe(
        Effect.map((result) => new Set(result.paths)),
        Effect.orElseSucceed(() => new Set<string>()),
      );
      return relativePaths.filter((candidate) => !listed.has(candidate));
    });

  const snapshotCurrentOp = Effect.fn("GuardedJjVcsDriver.snapshotCurrentOp")(
    function* (cwd: string) {
      const opOut = yield* execute({
        operation: "GuardedJjVcsDriver.checkpoints.readOpId",
        cwd,
        args: ["op", "log", "--limit", "1", "--no-graph", "-T", "id"],
      });
      const commitOut = yield* execute({
        operation: "GuardedJjVcsDriver.checkpoints.readCommitId",
        cwd,
        args: ["log", "-r", "@", "--no-graph", "-T", "commit_id"],
      });
      const opId = opOut.stdout.trim();
      const commitId = commitOut.stdout.trim();
      const now = yield* DateTime.now;
      const capturedAtEpochSec = String(Math.floor(DateTime.toEpochMillis(now) / 1000));
      return {
        opId,
        commitId,
        capturedAtEpochSec,
      } satisfies RecordedJjCheckpoint;
    },
  );

  const checkpoints: VcsDriver.VcsCheckpointOps = {
    captureCheckpoint: Effect.fn("GuardedJjVcsDriver.checkpoints.captureCheckpoint")(
      function* (input) {
        const snapshot = yield* snapshotCurrentOp(input.cwd);
        recordedCheckpoints.set(
          checkpointKey(input.cwd, input.checkpointRef),
          snapshot,
        );
        if (input.previousCheckpointRef === undefined) return null;
        const previous = recordedCheckpoints.get(
          checkpointKey(input.cwd, input.previousCheckpointRef),
        );
        if (previous === undefined) return null;
        return {
          from: previous.commitId,
          to: snapshot.commitId,
          fromCapturedAt: previous.capturedAtEpochSec,
          startHead: previous.commitId,
          endHead: snapshot.commitId,
          unchanged: previous.commitId === snapshot.commitId,
        };
      },
    ),

    resolveCleanHead: Effect.fn("GuardedJjVcsDriver.checkpoints.resolveCleanHead")(
      function* (cwd: string) {
        const diffOut = yield* execute({
          operation: "GuardedJjVcsDriver.checkpoints.resolveCleanHead",
          cwd,
          args: ["diff", "--summary"],
          allowNonZeroExit: true,
        });
        if (diffOut.exitCode !== 0 || diffOut.stdout.trim().length > 0) {
          return null;
        }
        const snapshot = yield* snapshotCurrentOp(cwd);
        return snapshot.commitId.length > 0 ? snapshot.commitId : null;
      },
    ),

    captureHeadCheckpoint: Effect.fn(
      "GuardedJjVcsDriver.checkpoints.captureHeadCheckpoint",
    )(function* (input) {
      const snapshot = yield* snapshotCurrentOp(input.cwd);
      recordedCheckpoints.set(checkpointKey(input.cwd, input.checkpointRef), {
        opId: snapshot.opId,
        commitId: input.head,
        capturedAtEpochSec:
          input.seenAt !== undefined
            ? String(input.seenAt)
            : snapshot.capturedAtEpochSec,
      });
    }),

    markCheckpointScope: (input) =>
      Effect.sync(() => {
        const existing = recordedCheckpoints.get(
          checkpointKey(input.cwd, input.checkpointRef),
        );
        if (existing !== undefined) {
          recordedCheckpoints.set(
            checkpointKey(input.cwd, input.markRef),
            existing,
          );
        }
      }),

    hasCheckpointRef: (input) =>
      Effect.sync(() =>
        recordedCheckpoints.has(checkpointKey(input.cwd, input.checkpointRef)),
      ),

    copyCheckpointRef: (input) =>
      Effect.sync(() => {
        const source = recordedCheckpoints.get(
          checkpointKey(input.cwd, input.fromCheckpointRef),
        );
        if (source === undefined) return false;
        const targetKey = checkpointKey(input.cwd, input.toCheckpointRef);
        if (recordedCheckpoints.has(targetKey)) return true;
        recordedCheckpoints.set(targetKey, source);
        return true;
      }),

    copyCheckpointRefIfUnchanged: Effect.fn(
      "GuardedJjVcsDriver.checkpoints.copyCheckpointRefIfUnchanged",
    )(function* (input) {
      const source = recordedCheckpoints.get(
        checkpointKey(input.cwd, input.fromCheckpointRef),
      );
      if (source === undefined) return false;
      const current = yield* snapshotCurrentOp(input.cwd);
      if (current.commitId !== source.commitId) return false;
      recordedCheckpoints.set(
        checkpointKey(input.cwd, input.toCheckpointRef),
        source,
      );
      return true;
    }),

    restoreCheckpoint: Effect.fn("GuardedJjVcsDriver.checkpoints.restoreCheckpoint")(
      function* (input) {
        const target = recordedCheckpoints.get(
          checkpointKey(input.cwd, input.checkpointRef),
        );
        // Guardrail: never restore an unrecorded or arbitrary operation id.
        if (target === undefined || target.opId.length === 0) {
          return false;
        }
        yield* execute({
          operation: "GuardedJjVcsDriver.checkpoints.restoreCheckpoint",
          cwd: input.cwd,
          args: ["op", "restore", target.opId],
        });
        return true;
      },
    ),

    saveIndex: () => Effect.succeed(Effect.void),

    diffCheckpoints: Effect.fn("GuardedJjVcsDriver.checkpoints.diffCheckpoints")(
      function* (input) {
        const from =
          input.range?.from ??
          recordedCheckpoints.get(
            checkpointKey(input.cwd, input.fromCheckpointRef),
          )?.commitId;
        const to =
          input.range?.to ??
          recordedCheckpoints.get(
            checkpointKey(input.cwd, input.toCheckpointRef),
          )?.commitId;
        if (from === undefined || to === undefined || from === to) return "";
        const formatFlag = input.format === "numstat" ? "--stat" : "--git";
        const output = yield* execute({
          operation: "GuardedJjVcsDriver.checkpoints.diffCheckpoints",
          cwd: input.cwd,
          args: ["diff", "--from", from, "--to", to, formatFlag],
          ...(input.maxOutputBytes !== undefined
            ? { maxOutputBytes: input.maxOutputBytes }
            : {}),
        });
        return output.stdout;
      },
    ),

    listAuthoredPaths: Effect.fn(
      "GuardedJjVcsDriver.checkpoints.listAuthoredPaths",
    )(function* (input) {
      const from =
        input.range?.from ??
        recordedCheckpoints.get(
          checkpointKey(input.cwd, input.fromCheckpointRef),
        )?.commitId;
      const to =
        input.range?.to ??
        recordedCheckpoints.get(
          checkpointKey(input.cwd, input.toCheckpointRef),
        )?.commitId;
      if (from === undefined || to === undefined) return null;
      if (from === to) return new Set<string>();
      const output = yield* execute({
        operation: "GuardedJjVcsDriver.checkpoints.listAuthoredPaths",
        cwd: input.cwd,
        args: ["diff", "--from", from, "--to", to, "--name-only"],
      });
      return new Set(
        output.stdout
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.length > 0),
      );
    }),

    deleteCheckpointRefs: (input) =>
      Effect.sync(() => {
        for (const ref of input.checkpointRefs) {
          recordedCheckpoints.delete(checkpointKey(input.cwd, ref));
        }
      }),
  };

  const initRepository: VcsDriver.VcsDriver["Service"]["initRepository"] = () =>
    Effect.fail(
      new VcsUnsupportedOperationError({
        operation: "GuardedJjVcsDriver.initRepository",
        kind: "jj",
        detail:
          "GuardedJjVcsDriver never auto-initializes or converts repositories to Jujutsu.",
      }),
    );

  return VcsDriver.VcsDriver.of({
    execute,
    checkpoints,
    detectRepository,
    isInsideWorkTree,
    listWorkspaceFiles,
    listRemotes,
    filterIgnoredPaths,
    initRepository,
  });
});

export type GuardedJjVcsDriverError = VcsError;
