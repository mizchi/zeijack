# zeijack

Install this package and a compatible `zeijack-core` in the same
project. The configuration file default-exports an array of check plugins.

```sh
pnpm exec zeijack --config ./checks.mjs --root . --fail-on-findings
```

The command prints a JSON report. It exits with status 1 on findings when
`--fail-on-findings` is enabled, and with status 2 on configuration or
scanner errors.
