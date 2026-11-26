# Zeijack

A Node.js 24+ library and command for running checks on a local checkout.
The operator chooses which plugins to run and when to run them. Plugins
are ordinary JavaScript modules and run with the host process's permissions.

This checkout is a standalone pnpm workspace with two packages.

| Package | Responsibility |
| --- | --- |
| [`zeijack-core`](packages/core/) | Plugin types, `runChecks`, and the ast-grep adapter. |
| [`zeijack`](packages/cli/) | The `zeijack` command, configuration loading, JSON output, and exit codes. It requires a compatible core in the same project. |

Run `pnpm install --frozen-lockfile` and `pnpm test` from this checkout to
verify both packages. The workspace is licensed under the [Apache License
2.0](LICENSE).

## Use it in a separate checkout

Pack both packages from the `zeijack` workspace when using the CLI. Each
archive includes the Apache License 2.0.

```sh
cd /path/to/zeijack
mkdir -p dist
pnpm --filter zeijack-core pack --pack-destination "$PWD/dist"
pnpm --filter zeijack pack --pack-destination "$PWD/dist"
cd /path/to/your-project
pnpm add -D /path/to/zeijack/dist/zeijack-core-0.3.1.tgz \
  /path/to/zeijack/dist/zeijack-0.3.1.tgz
```

For an application that calls `runChecks` directly, install the core archive alone.

To check packaging without publishing, run these commands from the workspace
root after packing.

```sh
npm publish ./dist/zeijack-core-0.3.1.tgz --dry-run --ignore-scripts --access public
npm publish ./dist/zeijack-0.3.1.tgz --dry-run --ignore-scripts --access public
```

Put your first plugin in `checks/project-readme.mjs`.

```js
import { statSync } from "node:fs";
import { join } from "node:path";

/** @returns {import("zeijack-core").CheckPlugin} */
export function projectReadme() {
  return {
    id: "team/project-readme",
    run({ root }) {
      const readme = statSync(join(root, "README.md"), { throwIfNoEntry: false });
      return {
        findings: readme?.isFile() ? [] : [
          { rule: "project-readme-required", file: ".", line: 1 },
        ],
      };
    },
  };
}
```

Select it in your project's `checks.mjs` configuration.

```js
import { projectReadme } from "./checks/project-readme.mjs";

export default [projectReadme()];
```

Run the same command locally and in CI.

```sh
pnpm exec zeijack --config ./checks.mjs --root . --fail-on-findings
```

The command prints one JSON result per plugin. It exits with status 2 for
configuration and scanner errors (including recoverable errors) and status 1
for findings when `--fail-on-findings` is set. A completed scan otherwise
exits with status 0. Both paths resolve from the caller's working directory.
`--config` is required so the operator chooses which code to execute, even
when inspecting a different checkout with `--root`.

For a custom output format or CI policy, use the library directly.

```js
import { runChecks } from "zeijack-core";
import plugins from "./checks.mjs";

const results = await runChecks(".", plugins);
```

## Plugin conventions

List the plugins you want to run in your configuration file, as you
would with Vite. Start with an inline object if the check is small. When
it needs options or reuse, export a factory such as `projectReadme()` and
register the object it returns. [Vite Plugin API](https://vite.dev/guide/api-plugin.html#authoring-a-plugin)

### Naming and registration

- Use a stable plugin `id`. For new plugins, prefer `team/project-readme`.
  If you distribute a separate package, use a name such as
  `zeijack-plugin-project-readme`.
- Use a stable `rule` ID for each condition a plugin detects. Track
  findings by the pair of plugin ID and rule ID.
- Default-export a flat array from `checks.mjs`. Use `...preset()` to
  expand a group and `...(enabled ? [plugin()] : [])` to enable a check
  conditionally. The CLI requires at least one plugin.
- The core validates IDs and `run` functions before starting and runs
  plugins sequentially in list order. Each plugin should also work alone.

### Inputs and results

| Item | Convention |
| --- | --- |
| Input | `run({ root })` receives the absolute path to the target checkout. It can be synchronous or asynchronous. |
| Finding | Return a `findings` array with `rule`, `file`, and `line` on every item. Use paths relative to the checkout and one-based line numbers. For a project-level finding, use `file: "."` and `line: 1`. |
| Clean scan | Return `{ findings: [] }` when the scan completes without findings. |
| Partial scan | Set `errors` to the count of recoverable failures and return the findings collected so far. |
| Failed scan | Throw a short, actionable error if a required input or tool prevents the scan from completing. The core stops the run. |
| Counts and metadata | `scannedFiles` is optional and reported per plugin. Use JSON-serializable metadata for fields such as category and evidence. Keep secret values and raw scanner output out of findings and errors. |

Read the checkout through `root` and return results to the caller. The CLI
uses stdout for JSON, so write progress messages to stderr. The caller
chooses the schedule, report storage, and CI policy.

### Adding a check

Document the plugin and rule IDs, target files, detection conditions,
when and where to run the check, required tools, and side effects.
Include a matching fixture and a control that should pass. Assert the
rule ID and location. For advisory-specific checks, include the CVE or
GHSA ID in the fixture path.

## ast-grep adapter

Import `scanAstGrep` from `zeijack-core/ast-grep` to run serialized
ast-grep YAML from a plugin. Supply the executable path, checkout root,
and an `onMatch` callback. The adapter reads matches as a stream and
removes its temporary rules file at the end of the scan. With
`inspect: true`, it also returns ast-grep's scanned file count.

The plugin owns the executable version, rule YAML, target paths, and how a
match becomes a finding. Each match keeps ast-grep's zero-based coordinates
and may include source text. Convert to one-based lines when reporting
locations, and retain only the fields your report needs.
