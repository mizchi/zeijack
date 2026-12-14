import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import assert from "node:assert/strict";
import { it } from "node:test";
import { assertCheckFixtures, compareFixtureLocations, createPipeline, runChecks } from "./index.js";

it("composes plugin groups and enabled checks in execution order", async () => {
  const calls = [];
  const check = id => ({
    id,
    run() {
      calls.push(id);
      return { findings: [] };
    },
  });
  const preset = Object.freeze([check("team/static"), check("team/config")]);
  const pipeline = createPipeline(preset, false, [], check("team/review"), undefined);

  assert.deepEqual(calls, []);
  const results = await runChecks(".", pipeline);
  assert.deepEqual(calls, ["team/static", "team/config", "team/review"]);
  assert.deepEqual(results.map(result => result.plugin), calls);
});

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

it("checks exact positive and negative fixture results and reports incomplete fixture runs", async () => {
  const root = mkdtempSync(join(tmpdir(), "check-core-fixture-"));
  const plugin = {
    id: "team/config",
    run({ root }) {
      const mode = readFileSync(join(root, "config.txt"), "utf8");
      return {
        findings: mode === "development" ? [{ rule: "development-mode", file: "config.txt", line: 1, fingerprint: "mode" }] : [],
        ...(mode === "" ? { coverage: { skipped: [{ path: "config.txt", reason: "empty configuration" }] } } : {}),
      };
    },
  };
  try {
    const dev = mkdtempSync(join(root, "development-"));
    const prod = mkdtempSync(join(root, "production-"));
    writeFileSync(join(dev, "config.txt"), "development");
    writeFileSync(join(prod, "config.txt"), "production");
    const positive = { root: dev, findings: [{ rule: "development-mode", file: "config.txt", line: 1 }] };
    const negative = { root: prod, findings: [] };
    await assertCheckFixtures(plugin, [positive, negative]);
    assert.deepEqual(compareFixtureLocations(positive.findings, [...positive.findings, ...positive.findings]), {
      missing: [], unexpected: positive.findings,
    });
    await assert.rejects(assertCheckFixtures(plugin, [{ ...positive, findings: [] }]), /team\/config.*development-/);
    writeFileSync(join(prod, "config.txt"), "");
    await assert.rejects(assertCheckFixtures(plugin, [negative]), /team\/config.*incomplete coverage/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
