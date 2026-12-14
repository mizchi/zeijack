// @ts-check
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";

/** @typedef {{ id: string, modified: string } & Record<string, unknown>} OsvRecord */

/**
 * Read individual OSV JSON records from an extracted, local snapshot.
 * @param {{ directory: string }} options
 * @returns {import("zeijack-core").LoaderPlugin<OsvRecord>}
 */
export function osvSnapshot({ directory }) {
  const source = resolve(directory);
  return {
    id: "osv/snapshot",
    async *load() {
      const entries = await readdir(source, { withFileTypes: true });
      const files = entries.filter(entry => entry.isFile() && entry.name.endsWith(".json"))
        .map(entry => entry.name).sort();
      for (const file of files) {
        const text = await readFile(join(source, file), "utf8");
        let value;
        try {
          value = JSON.parse(text);
        } catch {
          throw new Error(`Invalid OSV JSON in ${file}`);
        }
        if (typeof value?.id !== "string" || !/^[A-Za-z0-9:_.-]+$/.test(value.id) ||
            typeof value.modified !== "string" || !value.modified.trim()) {
          throw new Error(`OSV record ${file} requires id and modified`);
        }
        yield { id: value.id, value };
      }
    },
  };
}
