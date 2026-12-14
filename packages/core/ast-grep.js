// @ts-check
import { spawn } from "node:child_process";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { createInterface } from "node:readline";

/** @type {typeof import("./ast-grep.d.ts").scanAstGrep} */
export const scanAstGrep = async ({ root, bin, rules, config, paths = ["."], globs = [], inspect, onMatch }) => {
  if (!isAbsolute(bin)) throw new Error("ast-grep requires an absolute executable path");
  // Generated rules can exceed the per-argument limit on Linux.
  const ruleDir = await mkdtemp(join(tmpdir(), "check-core-ast-grep-"));
  try {
    const rulePath = join(ruleDir, "rules.yml");
    const configPath = config ? resolve(config) : join(ruleDir, "sgconfig.yml");
    await writeFile(rulePath, rules);
    if (!config) await writeFile(configPath, "ruleDirs: []\n");
    const args = ["scan", "--config", configPath, "--custom-languages", "ignore",
      "--rule", rulePath, "--json=stream", ...(inspect ? ["--inspect", "summary"] : []),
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

/** @type {typeof import("./ast-grep.d.ts").createAstGrepPlugin} */
export const createAstGrepPlugin = ({ id, ...options }) => ({
  id,
  async run({ root }) {
    const checkout = await realpath(root);
    /** @type {import("./index.d.ts").Finding[]} */
    const findings = [];
    const { scannedFiles } = await scanAstGrep({
      ...options,
      root: checkout,
      inspect: true,
      onMatch(match) {
        const line = match?.range?.start?.line;
        if (typeof match?.file !== "string" || !match.file || typeof match.ruleId !== "string" ||
            !match.ruleId || !Number.isSafeInteger(line) || line < 0) {
          throw new Error("Invalid ast-grep match");
        }
        const file = relative(checkout, resolve(checkout, match.file));
        if (!file || file === ".." || file.startsWith(`..${sep}`) || isAbsolute(file)) {
          throw new Error("ast-grep match is outside the checkout");
        }
        findings.push({ rule: match.ruleId, file, line: line + 1 });
      },
    });
    return { findings, scannedFiles };
  },
});
