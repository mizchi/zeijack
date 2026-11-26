# zeijack-core

Node.js 24+ library for running local checks. Import `runChecks` and the
`CheckPlugin` type from `zeijack-core`. Each plugin receives an absolute
checkout path and returns its findings. Use `zeijack-core/ast-grep`
to run your own ast-grep rules with an executable that you supply.

Use `zeijack` for the `zeijack` command.
