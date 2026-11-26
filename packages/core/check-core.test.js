import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import assert from "node:assert/strict";
import { it } from "node:test";
import { runChecks } from "./index.js";

it("runs explicitly selected plugins against a checkout and keeps results in order", async () => {
  const root = mkdtempSync(join(tmpdir(), "check-core-"));
  try {
    writeFileSync(join(root, "config.txt"), "mode=development\n");
    const developmentMode = {
      id: "team/config",
      run: ({ root }) => ({
        findings: readFileSync(join(root, "config.txt"), "utf8").startsWith("mode=development")
          ? [{ rule: "development-mode", file: "config.txt", line: 1 }]
          : [],
        scannedFiles: 1,
      }),
    };
    const inventory = {
      id: "team/inventory",
      async run() {
        return { findings: [], scannedFiles: 1, errors: 1 };
      },
    };
    assert.deepEqual(await runChecks(relative(process.cwd(), root), [developmentMode, inventory]), [
      { plugin: "team/config", result: { findings: [{ rule: "development-mode", file: "config.txt", line: 1 }], scannedFiles: 1 } },
      { plugin: "team/inventory", result: { findings: [], scannedFiles: 1, errors: 1 } },
    ]);
    writeFileSync(join(root, "config.txt"), "mode=production\n");
    assert.deepEqual(await runChecks(root, [developmentMode]), [
      { plugin: "team/config", result: { findings: [], scannedFiles: 1 } },
    ]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

it("rejects duplicate IDs before running plugins", async () => {
  const plugin = { id: "team/test", run: () => { throw new Error("plugin called"); } };
  await assert.rejects(runChecks(resolve("."), [plugin, plugin]), { message: "Duplicate check plugin ID: team/test" });
});

it("stops the run on plugin failure", async () => {
  const failure = new Error("could not read project configuration");
  const failing = { id: "team/failing", run: () => { throw failure; } };
  const later = { id: "team/later", run: () => { throw new Error("plugin called"); } };
  await assert.rejects(runChecks(".", [failing, later]), error => error === failure);
});
