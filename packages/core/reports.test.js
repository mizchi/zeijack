import assert from "node:assert/strict";
import { it } from "node:test";
import { compareReports, runChecks } from "./index.js";

const site = (file, line, fingerprint) => ({
  rule: "example-rule", file, line, ...(fingerprint ? { fingerprint } : {}),
});
const report = (plugin, findings, options = {}) => ({ plugin, result: { findings, ...options } });
const finding = (plugin, finding) => ({ plugin, finding });

it("compares by plugin, rule and fingerprint and accounts for repeated sites", () => {
  const baseline = [
    report("guard", [site("old.js", 1, "stable"), site("legacy.js", 2), site("duplicate.js", 1)]),
    report("another", [site("app.js", 8, "stable")]),
  ];
  const current = [
    report("guard", [
      site("app.js", 8, "stable"), site("duplicate.js", 1), site("duplicate.js", 1), site("new.js", 5),
      { ...site("app.js", 8, "stable"), rule: "another-rule" },
    ]),
    report("another", []),
  ];
  const result = compareReports(baseline, current);
  assert.deepEqual(result.known, [
    { ...finding("guard", current[0].result.findings[0]), previous: site("old.js", 1, "stable") },
    { ...finding("guard", site("duplicate.js", 1)), previous: site("duplicate.js", 1) },
  ]);
  assert.deepEqual(result.new, current[0].result.findings.slice(2).map(value => finding("guard", value)));
  assert.deepEqual(result.resolved, [finding("guard", site("legacy.js", 2)), finding("another", site("app.js", 8, "stable"))]);
  assert.equal(result.incomplete, false);
});

it("preserves uncertainty for missing plugins, skipped paths and unscoped errors", () => {
  const baseline = [
    report("guard", [site("unread/a.js", 1), site("read.js", 1), site(".", 1), site("moved.js", 2, "movable")],
      { coverage: { skipped: [{ path: "new", reason: "input missing" }] } }),
    report("disabled", [site("check.js", 2)]),
    report("failed", [site("either.js", 1)]),
  ];
  const current = [
    report("guard", [site("new/a.js", 1), site("new-file.js", 1)], { coverage: { skipped: [{ path: "unread", reason: "parse failed" }] } }),
    report("failed", [], { errors: 1 }),
    report("added", [site("added.js", 2)]),
  ];
  const result = compareReports(baseline, current);
  assert.equal(result.incomplete, true);
  assert.deepEqual(result.coverage.missingFromCurrent, ["disabled"]);
  assert.deepEqual(result.coverage.baseline, [{ plugin: "guard", errors: 0, skipped: [{ path: "new", reason: "input missing" }] }]);
  assert.deepEqual(result.new, [finding("guard", site("new-file.js", 1)), finding("added", site("added.js", 2))]);
  assert.deepEqual(result.resolved, [finding("guard", site("read.js", 1))]);
  assert.deepEqual(result.unverified, [
    { ...finding("guard", site("new/a.js", 1)), side: "current", reason: "incomplete-coverage" },
    { ...finding("guard", site("unread/a.js", 1)), side: "baseline", reason: "incomplete-coverage" },
    { ...finding("guard", site(".", 1)), side: "baseline", reason: "incomplete-coverage" },
    { ...finding("guard", site("moved.js", 2, "movable")), side: "baseline", reason: "incomplete-coverage" },
    { ...finding("disabled", site("check.js", 2)), side: "baseline", reason: "plugin-not-run" },
    { ...finding("failed", site("either.js", 1)), side: "baseline", reason: "incomplete-coverage" },
  ]);
});

it("can choose a comparable prior observation when a fingerprint is shared", () => {
  const previous = [
    { ...site("app.js", 1, "repeat"), severity: "info" },
    { ...site("app.js", 3, "repeat"), severity: "high" },
  ];
  const current = previous.map(entry => ({ ...entry, line: entry.line + 5 }));
  const result = compareReports([report("guard", previous)], [report("guard", current)], {
    preferPrevious: (before, after) => before.severity === after.severity,
  });
  assert.deepEqual(result.known.map(entry => entry.previous), previous);
});

it("rejects ambiguous report structure and malformed coverage", async () => {
  const entry = report("guard", []);
  assert.throws(() => compareReports([entry, entry], []), /Duplicate plugin ID in baseline report: guard/);
  assert.throws(() => compareReports([report("guard", [{ rule: "rule" }])], []), /invalid finding location/i);
  await assert.rejects(runChecks(".", [{
    id: "broken", run: () => ({ findings: [], coverage: { skipped: [{ reason: "" }] } }),
  }]), /broken.*invalid coverage gap/i);
});
