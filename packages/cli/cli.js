#!/usr/bin/env node
// @ts-check
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { runChecks } from "zeijack-core";

try {
  const { values } = parseArgs({
    options: {
      config: { type: "string" },
      root: { type: "string", default: "." },
      "fail-on-findings": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });
  if (values.help) {
    console.log("Usage: zeijack --config <module> [--root <checkout>] [--fail-on-findings]");
  } else {
    if (!values.config) throw new Error("--config <module> is required");
    const root = resolve(values.root);
    if (!(await stat(root)).isDirectory()) throw new Error("--root must point to a directory");

    const { default: plugins } = await import(pathToFileURL(resolve(values.config)).href);
    if (!Array.isArray(plugins) || plugins.length === 0) {
      throw new Error("The config module must default-export a non-empty array of plugins");
    }
    const results = await runChecks(root, plugins);
    console.log(JSON.stringify(results, null, 2));
    if (results.some(({ result }) => result.errors)) process.exitCode = 2;
    else if (values["fail-on-findings"] && results.some(({ result }) => result.findings.length)) process.exitCode = 1;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
}
