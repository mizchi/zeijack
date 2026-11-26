export interface CheckContext {
  /** Absolute path to the checkout. */
  readonly root: string;
}

export interface Finding {
  /** Stable rule ID within the plugin. */
  rule: string;
  /** Path relative to the checkout. */
  file: string;
  /** One-based line number. */
  line: number;
}

export interface CheckResult<F extends Finding = Finding> {
  findings: readonly F[];
  scannedFiles?: number;
  /** Recoverable scanner errors. Throw when the scan cannot complete. */
  errors?: number;
}

export interface CheckPlugin<F extends Finding = Finding> {
  /** Stable ID unique within the host's plugin list. */
  readonly id: string;
  run(context: CheckContext): CheckResult<F> | Promise<CheckResult<F>>;
}

export interface PluginResult<F extends Finding = Finding> {
  plugin: string;
  result: CheckResult<F>;
}

export function runChecks<F extends Finding>(
  root: string,
  plugins: readonly CheckPlugin<F>[],
): Promise<PluginResult<F>[]>;
