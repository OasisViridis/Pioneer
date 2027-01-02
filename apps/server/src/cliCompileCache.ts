import * as NodeFS from "node:fs";
import * as NodeModule from "node:module";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

export function enableCliCompileCache(): void {
  try {
    const xdgCacheHome = process.env.XDG_CACHE_HOME;
    const cacheRoot =
      xdgCacheHome && NodePath.isAbsolute(xdgCacheHome)
        ? xdgCacheHome
        : process.platform === "linux"
          ? NodePath.join(NodeOS.homedir(), ".cache")
          : NodeOS.tmpdir();
    const directory = NodePath.join(cacheRoot, "pioneer", "compile-cache");
    if (process.env.APPIMAGE) {
      for (const entry of NodeFS.readdirSync(directory, { withFileTypes: true })) {
        if (entry.isDirectory() && /^v\d/.test(entry.name)) {
          NodeFS.rmSync(NodePath.join(directory, entry.name), { recursive: true, force: true });
        }
      }
      return;
    }
    NodeModule.enableCompileCache(directory);
  } catch {}
}
