// @ts-check
import { posix } from "node:path";

/** @typedef {import("./index.d.ts").Finding} Finding */
/** @typedef {import("./index.d.ts").CheckResult} CheckResult */
/** @template {Finding} F @typedef {{ finding: F, key: string }} IndexedFinding */

/** @param {unknown} value @returns {value is string} */
const nonempty = value => typeof value === "string" && !!value.trim();

/** @param {unknown} value */
function checkoutPath(value) {
  if (!nonempty(value) || value.includes("\0")) return undefined;
  const path = posix.normalize(value.replaceAll("\\", "/")).replace(/\/$/, "");
  if (!path || path === ".." || path.startsWith("../") || /^[A-Za-z]:|^\//.test(path)) return undefined;
  return path;
}

/** @param {CheckResult} result @param {string} label */
export function validateCheckResult(result, label) {
  if (!Array.isArray(result?.findings)) throw new Error(`${label} must return a findings array`);
  if (result.errors !== undefined && (!Number.isSafeInteger(result.errors) || result.errors < 0))
    throw new Error(`${label} has an invalid error count`);
  if (result.coverage !== undefined) {
    if (!Array.isArray(result.coverage?.skipped)) throw new Error(`${label} coverage must include a skipped array`);
    for (const gap of result.coverage.skipped) {
      if (!nonempty(gap?.reason) || (gap.path !== undefined && !checkoutPath(gap.path)))
        throw new Error(`${label} has an invalid coverage gap`);
    }
  }
}

/** @type {typeof import("./index.d.ts").isCheckComplete} */
export function isCheckComplete(result) {
  return !result.errors && !result.coverage?.skipped.length;
}

/**
 * @template {Finding} F
 * @param {readonly import("./index.d.ts").PluginResult<F>[]} report
 * @param {"baseline" | "current"} side
 */
function indexReport(report, side) {
  if (!Array.isArray(report)) throw new Error(`Expected an array in the ${side} report`);
  /** @type {Map<string, { result: CheckResult, findings: IndexedFinding<F>[] }>} */
  const entries = new Map();
  for (const entry of /** @type {readonly import("./index.d.ts").PluginResult<F>[]} */ (report)) {
    if (!nonempty(entry?.plugin)) throw new Error(`Missing plugin ID in the ${side} report`);
    const { plugin, result } = entry;
    if (entries.has(plugin)) throw new Error(`Duplicate plugin ID in ${side} report: ${plugin}`);
    const label = `Plugin ${plugin} in ${side} report`;
    validateCheckResult(result, label);
    const findings = result.findings.map(finding => {
      const path = checkoutPath(finding?.file);
      if (!path || !nonempty(finding.rule) || !Number.isSafeInteger(finding.line) || finding.line < 1)
        throw new Error(`${label} has an invalid finding location`);
      if (finding.fingerprint !== undefined && !nonempty(finding.fingerprint))
        throw new Error(`${label} has an invalid finding fingerprint`);
      const key = JSON.stringify(finding.fingerprint === undefined
        ? [finding.rule, path, finding.line]
        : [finding.rule, finding.fingerprint]);
      return { finding, key };
    });
    entries.set(plugin, { result, findings });
  }
  return entries;
}

/** @param {CheckResult} result @param {Finding} finding */
function couldHaveMissed(result, finding) {
  if (result.errors) return true;
  const file = checkoutPath(finding.file);
  return (result.coverage?.skipped ?? []).some(gap => {
    const path = checkoutPath(gap.path);
    return finding.fingerprint !== undefined || file === "." || !path || path === "." ||
      file === path || file?.startsWith(`${path}/`);
  });
}

/**
 * @template {Finding} F
 * @param {readonly import("./index.d.ts").PluginResult<F>[]} baseline
 * @param {readonly import("./index.d.ts").PluginResult<F>[]} current
 * @param {{ preferPrevious?: (previous: F, finding: F) => boolean }} [options]
 */
export function compareReports(baseline, current, { preferPrevious } = {}) {
  const before = indexReport(baseline, "baseline");
  const after = indexReport(current, "current");
  /** @type {import("./index.d.ts").ReportComparison<F>} */
  const result = {
    new: [], known: [], resolved: [], unverified: [],
    incomplete: false,
    coverage: { baseline: [], current: [], missingFromCurrent: [] },
  };
  /** @type {Set<IndexedFinding<F>>} */
  const matched = new Set();
  for (const [plugin, present] of after) {
    const previous = before.get(plugin);
    const byKey = Map.groupBy(previous?.findings ?? [], entry => entry.key);
    if (preferPrevious) for (const candidates of byKey.values()) candidates.reverse();
    for (const { finding, key } of present.findings) {
      const candidates = byKey.get(key);
      const preferred = preferPrevious ? candidates?.findLastIndex(prior => preferPrevious(prior.finding, finding)) : undefined;
      const prior = candidates && preferred !== undefined && preferred >= 0
        ? candidates.splice(preferred, 1)[0]
        : candidates?.pop();
      if (prior) {
        matched.add(prior);
        result.known.push({ plugin, finding, previous: prior.finding });
      } else if (previous && couldHaveMissed(previous.result, finding)) {
        result.unverified.push({ plugin, finding, side: "current", reason: "incomplete-coverage" });
      } else {
        result.new.push({ plugin, finding });
      }
    }
  }
  for (const [plugin, previous] of before) {
    const present = after.get(plugin);
    if (!present) result.coverage.missingFromCurrent.push(plugin);
    for (const entry of previous.findings) {
      if (matched.has(entry)) continue;
      const { finding } = entry;
      if (!present || couldHaveMissed(present.result, finding)) {
        result.unverified.push({ plugin, finding, side: "baseline", reason: present ? "incomplete-coverage" : "plugin-not-run" });
      } else {
        result.resolved.push({ plugin, finding });
      }
    }
  }
  for (const [side, entries] of /** @type {const} */ ([["baseline", before], ["current", after]])) {
    for (const [plugin, entry] of entries) {
      if (!isCheckComplete(entry.result)) {
        result.coverage[side].push({ plugin, errors: entry.result.errors ?? 0, skipped: entry.result.coverage?.skipped ?? [] });
      }
    }
  }
  result.incomplete = !!(result.coverage.baseline.length || result.coverage.current.length || result.coverage.missingFromCurrent.length);
  return result;
}
