import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { osvSnapshot } from "./examples/osv-snapshot.js";

it("yields snapshot records with stable source IDs", async () => {
  const directory = await mkdtemp(join(tmpdir(), "zeijack-osv-"));
  try {
    const first = { id: "x_EXAMPLE-1", modified: "2026-01-01T00:00:00Z", summary: "Example record" };
    const second = { id: "x_EXAMPLE-2", modified: "2026-02-01T00:00:00Z" };
    await writeFile(join(directory, "2.json"), JSON.stringify(second));
    await writeFile(join(directory, "1.json"), JSON.stringify(first));
    await writeFile(join(directory, "README.txt"), "Ignored input");
    await mkdir(join(directory, "subdirectory.json"));

    const loader = osvSnapshot({ directory });
    assert.equal(loader.id, "osv/snapshot");
    assert.deepEqual(await Array.fromAsync(loader.load()), [
      { id: first.id, value: first },
      { id: second.id, value: second },
    ]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

it("fails on malformed records without reporting the raw content", async () => {
  const directory = await mkdtemp(join(tmpdir(), "zeijack-osv-"));
  try {
    const file = join(directory, "invalid.json");
    const loader = osvSnapshot({ directory });
    await writeFile(file, "invalid fixture text");
    await assert.rejects(Array.fromAsync(loader.load()), { message: "Invalid OSV JSON in invalid.json" });
    await writeFile(file, JSON.stringify({ summary: "Missing identity" }));
    await assert.rejects(Array.fromAsync(loader.load()), { message: "OSV record invalid.json requires id and modified" });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
