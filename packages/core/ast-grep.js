// @ts-check
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

/** @type {typeof import("./ast-grep.d.ts").scanAstGrep} */
export const scanAstGrep = async ({ root, bin, rules, config, paths = ["."], globs = [], inspect, onMatch }) => {
  // Generated rules can exceed the per-argument limit on Linux.
  const ruleDir = await mkdtemp(join(tmpdir(), "check-core-ast-grep-"));
  try {
    const rulePath = join(ruleDir, "rules.yml");
    await writeFile(rulePath, rules);
    const args = ["scan", "--rule", rulePath, "--json=stream",
      ...(config ? ["--config", config] : []), ...(inspect ? ["--inspect", "summary"] : []),
      ...globs.flatMap(glob => ["--globs", glob]), "--", ...paths];
    const child = spawn(bin, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
    const closed = new Promise(resolve => child.once("close", resolve));
    let launchFailed = false;
    child.once("error", () => { launchFailed = true; });

    const readMatches = async () => {
      for await (const line of createInterface({ input: child.stdout })) {
        if (!line) continue;
        let match;
        try {
          match = JSON.parse(line);
        } catch {
          throw new Error("Invalid ast-grep JSON output");
        }
        onMatch(match);
      }
    };
    const readSummary = async () => {
      if (!inspect) {
        child.stderr.resume();
        return 0;
      }
      let scannedFiles = 0;
      for await (const line of createInterface({ input: child.stderr })) {
        const count = /scannedFileCount=(\d+)/.exec(line)?.[1];
        if (count !== undefined) scannedFiles = Number(count);
      }
      return scannedFiles;
    };
    try {
      const [code, , scannedFiles] = await Promise.all([closed, readMatches(), readSummary()]);
      if (launchFailed) throw new Error("Could not start ast-grep");
      if (code !== 0 && code !== 1) throw new Error(`ast-grep scan failed (exit ${code})`);
      return { scannedFiles };
    } catch (error) {
      if (child.exitCode === null && child.signalCode === null) child.kill();
      await closed;
      throw error;
    }
  } finally {
    await rm(ruleDir, { recursive: true, force: true });
  }
};
