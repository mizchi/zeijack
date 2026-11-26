import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { it } from "node:test";

it("loads an explicitly selected configuration from the caller and reports against a separate target", () => {
  const cli = fileURLToPath(new URL("./cli.js", import.meta.url));
  const root = mkdtempSync(join(tmpdir(), "check-core-cli-"));
  try {
    const target = join(root, "target");
    mkdirSync(target);
    writeFileSync(join(target, "checks.mjs"), 'throw new Error("target configuration was loaded");');
    writeFileSync(join(root, "rule.mjs"), `
      import { existsSync } from "node:fs";
      import { join } from "node:path";
      export const plugin = {
        id: "team/readme",
        run: ({ root }) => ({
          findings: existsSync(join(root, "README.md")) ? [] : [{ rule: "readme-required", file: ".", line: 1 }],
          errors: existsSync(join(root, ".scan-error")) ? 1 : 0,
        }),
      };
    `);
    writeFileSync(join(root, "checks.mjs"), 'import { plugin } from "./rule.mjs"; export default [plugin];');
    const run = (...args) => spawnSync(process.execPath, [cli, "--root", "target", ...args], { cwd: root, encoding: "utf8" });
    const missingConfig = run();
    assert.equal(missingConfig.status, 2);
    assert.ok(missingConfig.stderr.includes("--config"));
    assert.ok(!missingConfig.stderr.includes("target configuration was loaded"));

    const report = run("--config", "checks.mjs");
    assert.equal(report.status, 0);
    assert.deepEqual(JSON.parse(report.stdout), [
      { plugin: "team/readme", result: { findings: [{ rule: "readme-required", file: ".", line: 1 }], errors: 0 } },
    ]);
    assert.equal(run("--config", "checks.mjs", "--fail-on-findings").status, 1);
    writeFileSync(join(target, ".scan-error"), "");
    assert.equal(run("--config", "checks.mjs", "--fail-on-findings").status, 2);
    rmSync(join(target, ".scan-error"));
    writeFileSync(join(target, "README.md"), "# Ready");
    assert.equal(run("--config", "checks.mjs", "--fail-on-findings").status, 0);
    writeFileSync(join(root, "checks.mjs"), "export default [];");
    const invalidConfig = run("--config", "checks.mjs");
    assert.equal(invalidConfig.status, 2);
    assert.ok(invalidConfig.stderr.includes("non-empty array"));
    writeFileSync(join(root, "checks.mjs"), 'export default [{ id: "team/broken", run: () => ({}) }];');
    const invalidResult = run("--config", "checks.mjs");
    assert.equal(invalidResult.status, 2);
    assert.equal(invalidResult.stdout, "");
    assert.ok(invalidResult.stderr.includes("team/broken must return a findings array"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
