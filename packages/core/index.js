// @ts-check
import { resolve } from "node:path";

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
    if (!Array.isArray(result?.findings)) throw new Error(`Check plugin ${id} must return a findings array`);
    results.push({ plugin: id, result });
  }
  return results;
};
