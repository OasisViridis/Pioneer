import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import { NodeServices } from "@effect/platform-node";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";

import { CheckpointRef } from "@t3tools/contracts/baseSchemas";
import { ServerConfig } from "../config.ts";
import * as VcsDriverRegistry from "./VcsDriverRegistry.ts";
import * as VcsProcess from "./VcsProcess.ts";
import * as GitVcsDriver from "./GitVcsDriver.ts";

const runProgram = Effect.gen(function* () {
  const registry = yield* VcsDriverRegistry.VcsDriverRegistry;
  const jjDriver = yield* registry.get("jj");
  const gitDriver = yield* registry.get("git");

  // 1. Guardrail: initRepository must fail with VcsUnsupportedOperationError.
  const initExit = yield* jjDriver
    .initRepository({ cwd: NodeOS.tmpdir() })
    .pipe(Effect.flip);

  // 2. Git-only temp repo must NOT be detected as jj.
  const gitOnlyDir = NodeFS.mkdtempSync(
    NodePath.join(NodeOS.tmpdir(), "pioneer-git-only-"),
  );
  const jjDir = NodeFS.mkdtempSync(
    NodePath.join(NodeOS.tmpdir(), "pioneer-jj-live-"),
  );

  try {
    NodeChildProcess.execFileSync("git", ["init", "-q"], { cwd: gitOnlyDir });
    const gitOnlyJjDetect = yield* jjDriver.detectRepository(gitOnlyDir);
    const gitOnlyAutoDetect = yield* registry.detect({ cwd: gitOnlyDir });

    // 3. Real jj repo lifecycle (guarded capture -> diff -> unrecorded guard -> real restore).
    const jjAvailable = (() => {
      try {
        NodeChildProcess.execFileSync("jj", ["--version"], { stdio: "ignore" });
        return true;
      } catch {
        return false;
      }
    })();

    let jjLive = {
      available: jjAvailable,
      detectedKind: null as string | null,
      unrecordedRestoreReturned: null as boolean | null,
      diffContainsEdit: false,
      restoredOriginalContent: false,
    };

    if (jjAvailable) {
      NodeChildProcess.execFileSync("jj", ["git", "init"], {
        cwd: jjDir,
        stdio: "ignore",
      });
      const sampleFile = NodePath.join(jjDir, "hello.txt");
      NodeFS.writeFileSync(sampleFile, "v1-original\n", "utf8");

      const detected = yield* registry.detect({
        cwd: jjDir,
        requestedKind: "jj",
      });
      jjLive.detectedKind = detected?.kind ?? null;

      const ref1 = CheckpointRef.make("refs/t3/orchestration-v2/checkpoints/cp-1");
      const ref2 = CheckpointRef.make("refs/t3/orchestration-v2/checkpoints/cp-2");
      const unrecordedRef = CheckpointRef.make(
        "refs/t3/orchestration-v2/checkpoints/unrecorded",
      );

      yield* jjDriver.checkpoints.captureCheckpoint({
        cwd: jjDir,
        checkpointRef: ref1,
      });

      NodeFS.writeFileSync(sampleFile, "v2-modified\n", "utf8");
      const range = yield* jjDriver.checkpoints.captureCheckpoint({
        cwd: jjDir,
        checkpointRef: ref2,
        previousCheckpointRef: ref1,
      });

      const diffText = yield* jjDriver.checkpoints.diffCheckpoints({
        cwd: jjDir,
        fromCheckpointRef: ref1,
        toCheckpointRef: ref2,
        ignoreWhitespace: false,
        ...(range !== null ? { range } : {}),
      });
      jjLive.diffContainsEdit =
        diffText.includes("v1-original") && diffText.includes("v2-modified");

      // Fail-closed: restoring an unrecorded ref returns false without touching disk.
      jjLive.unrecordedRestoreReturned =
        yield* jjDriver.checkpoints.restoreCheckpoint({
          cwd: jjDir,
          checkpointRef: unrecordedRef,
        });

      // Real rollback via `jj op restore <opId>` restores hello.txt to v1-original.
      const restored = yield* jjDriver.checkpoints.restoreCheckpoint({
        cwd: jjDir,
        checkpointRef: ref1,
      });
      const afterRestore = NodeFS.readFileSync(sampleFile, "utf8");
      jjLive.restoredOriginalContent =
        restored && afterRestore.trim() === "v1-original";
    }

    const summary = {
      hasGitDriver: gitDriver !== undefined,
      hasJjDriver: jjDriver !== undefined,
      initErrorTag: initExit._tag,
      gitOnlyJjDetect,
      gitOnlyAutoKind: gitOnlyAutoDetect?.kind ?? null,
      jjLive,
    };
    process.stdout.write(`${JSON.stringify(summary)}\n`);
  } finally {
    NodeFS.rmSync(gitOnlyDir, { recursive: true, force: true });
    NodeFS.rmSync(jjDir, { recursive: true, force: true });
  }
});

const BaseLayer = Layer.mergeAll(
  NodeServices.layer,
  NodeCrypto.layer,
  ServerConfig.layerTest(process.cwd(), {
    prefix: "pioneer-jj-smoke-config-",
  }).pipe(Layer.provide(NodeServices.layer)),
);
const VcsLayer = VcsDriverRegistry.layer.pipe(
  Layer.provide(GitVcsDriver.layer),
  Layer.provide(VcsProcess.layer),
  Layer.provide(BaseLayer),
);

Effect.runPromise(
  runProgram.pipe(Effect.provide(Layer.mergeAll(BaseLayer, VcsLayer))),
).catch((error) => {
  console.error(error);
  process.exit(1);
});
