import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { scanAstGrep } from "./ast-grep.js";

it("passes large rules by file, streams matches and removes the temporary rules", async () => {
  const root = await mkdtemp(join(tmpdir(), "check-core-ast-grep-"));
  try {
    const bin = join(root, "ast-grep");
    await writeFile(bin, `#!/usr/bin/env node
const { readFileSync, writeFileSync } = require("node:fs");
const args = process.argv.slice(2);
const rules = args[args.indexOf("--rule") + 1];
if (args[0] !== "scan" || readFileSync(rules).length < 200000 || args.at(-2) !== "--" || args.at(-1) !== "-target.js") process.exit(2);
writeFileSync("rule-path", rules);
console.log(JSON.stringify({ ruleId: "team", file: "-target.js", range: { start: { line: 0 } } }));
console.error("scannedFileCount=1");
process.exitCode = 1;
`, { mode: 0o755 });
    const matches = [];
    const result = await scanAstGrep({
      root, bin, rules: "# " + "x".repeat(200000),
      paths: ["-target.js"], inspect: true, onMatch: match => matches.push(match),
    });
    assert.deepEqual(result, { scannedFiles: 1 });
    assert.deepEqual(matches, [{ ruleId: "team", file: "-target.js", range: { start: { line: 0 } } }]);
    await assert.rejects(readFile(await readFile(join(root, "rule-path"), "utf8")), { code: "ENOENT" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it("reports scanner failures without passing through raw output", async () => {
  const root = await mkdtemp(join(tmpdir(), "check-core-ast-grep-"));
  try {
    const bin = join(root, "ast-grep");
    const options = { root, bin, rules: "# rules", onMatch: () => assert.fail("unexpected match") };
    await assert.rejects(scanAstGrep(options), { message: "Could not start ast-grep" });
    await writeFile(bin, '#!/usr/bin/env node\nconsole.error("fixture source text"); process.exitCode = 2;\n', { mode: 0o755 });
    await assert.rejects(scanAstGrep({ ...options, inspect: true }), { message: "ast-grep scan failed (exit 2)" });
    await writeFile(bin, '#!/usr/bin/env node\nconsole.log("fixture source text");\n', { mode: 0o755 });
    await assert.rejects(scanAstGrep(options), { message: "Invalid ast-grep JSON output" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
