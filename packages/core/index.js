// @ts-check
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { isCheckComplete, validateCheckResult } from "./reports.js";

export { compareReports, isCheckComplete } from "./reports.js";

/** @type {typeof import("./index.d.ts").createPipeline} */
export const createPipeline = (...parts) => parts
  .filter(part => part !== false && part !== undefined)
  .flat();

/** @type {typeof import("./index.d.ts").runChecks} */
export const runChecks = async (root, plugins) => {
  const ids = new Set();
  const checks = plugins.map((plugin, index) => {
    const id = plugin?.id;
    if (typeof id !== "string" || !id.trim()) {
      throw new Error(`Check plugin ID is required at position ${index + 1}`);
    }
    if (typeof plugin.run !== "function") throw new Error(`Check plugin ${id} must provide a run function`);
    if (ids.has(id)) throw new Error(`Duplicate check plugin ID: ${id}`);
    ids.add(id);
    return { id, plugin };
  });
  const context = Object.freeze({ root: resolve(root) });
  const results = [];
  for (const { id, plugin } of checks) {
    const result = await plugin.run(context);
    validateCheckResult(result, `Check plugin ${id}`);
    results.push({ plugin: id, result });
  }
  return results;
};

/** @type {typeof import("./index.d.ts").compareFixtureLocations} */
export function compareFixtureLocations(expected, observed) {
  /** @param {import("./index.d.ts").FindingLocation} site */
  const location = ({ rule, file, line }) => ({ rule, file, line });
  /** @param {import("./index.d.ts").FindingLocation} site */
  const key = ({ rule, file, line }) => JSON.stringify([rule, file, line]);
  const byLocation = Map.groupBy(observed.map(location), key);
  const missing = expected.map(location).filter(site => !byLocation.get(key(site))?.pop());
  return { missing, unexpected: [...byLocation.values()].flat() };
}

/** @type {typeof import("./index.d.ts").assertCheckFixtures} */
export async function assertCheckFixtures(plugin, fixtures) {
  for (const fixture of fixtures) {
    const [{ result }] = await runChecks(fixture.root, [plugin]);
    const label = `Check plugin ${plugin.id} at ${fixture.root}`;
    assert.ok(isCheckComplete(result), `${label} returned incomplete coverage`);
    assert.deepEqual(compareFixtureLocations(fixture.findings, result.findings), { missing: [], unexpected: [] },
      `${label} returned different finding locations`);
  }
}
