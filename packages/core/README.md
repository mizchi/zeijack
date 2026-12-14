# zeijack-core

Node.js 24+ library for running local checks. Import `runChecks` and the
`CheckPlugin` type from `zeijack-core`. Each plugin receives an absolute
checkout path and returns its findings. Use `createAstGrepPlugin()` from
`zeijack-core/ast-grep` to turn your YAML rules into a check with an
ast-grep executable that you supply.

Use `createPipeline()` to combine checks and presets in execution order.
Pass `false` or `undefined` to omit an optional check.

Use `compareReports(baseline, current)` to compare two runs and
`assertCheckFixtures(plugin, fixtures)` to assert finding locations on
positive and clean checkouts.

Use the `LoaderPlugin` type for an explicit source that yields records as
an async iterable.

Use `zeijack` for the `zeijack` command.
