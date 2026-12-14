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
  /** Stable occurrence ID within the rule. Keep it stable when the finding moves. */
  fingerprint?: string;
}

export interface CoverageGap {
  /** Checkout-relative file or directory. Omit for the entire check. */
  path?: string;
  reason: string;
}

export interface CheckResult<F extends Finding = Finding> {
  findings: readonly F[];
  scannedFiles?: number;
  /** Recoverable scanner errors. Throw when the scan cannot complete. */
  errors?: number;
  /** Relevant inputs the check could not inspect. */
  coverage?: { skipped: readonly CoverageGap[] };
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

/** Combine checks and presets in order. Use false or undefined to omit a check. */
export function createPipeline(
  ...parts: (CheckPlugin | readonly CheckPlugin[] | false | undefined)[]
): CheckPlugin[];

export function runChecks<F extends Finding>(
  root: string,
  plugins: readonly CheckPlugin<F>[],
): Promise<PluginResult<F>[]>;

/** Whether a check accounted for all its relevant inputs. */
export function isCheckComplete(result: CheckResult): boolean;

export interface ReportFinding<F extends Finding = Finding> {
  plugin: string;
  finding: F;
}

export interface ReportCoverageGap {
  plugin: string;
  errors: number;
  skipped: readonly CoverageGap[];
}

export interface ReportComparison<F extends Finding = Finding> {
  new: ReportFinding<F>[];
  known: (ReportFinding<F> & { previous: F })[];
  resolved: ReportFinding<F>[];
  unverified: (ReportFinding<F> & {
    /** The report that contained the unmatched finding. */
    side: "baseline" | "current";
    reason: "plugin-not-run" | "incomplete-coverage";
  })[];
  incomplete: boolean;
  coverage: {
    baseline: ReportCoverageGap[];
    current: ReportCoverageGap[];
    missingFromCurrent: string[];
  };
}

/** Compare two report arrays produced by runChecks. */
export function compareReports<F extends Finding>(
  baseline: readonly PluginResult<F>[],
  current: readonly PluginResult<F>[],
  options?: {
    /** Prefer a prior observation among occurrences with the same identity. */
    preferPrevious?: (previous: F, finding: F) => boolean;
  },
): ReportComparison<F>;

export type FindingLocation = Pick<Finding, "rule" | "file" | "line">;

export interface CheckFixture {
  root: string;
  findings: readonly FindingLocation[];
}

/** Compare exact locations for fixture reports, including repeated locations. */
export function compareFixtureLocations(
  expected: readonly FindingLocation[],
  observed: readonly FindingLocation[],
): { missing: FindingLocation[]; unexpected: FindingLocation[] };

/** Assert exact finding locations for each fixture and fail on incomplete coverage. */
export function assertCheckFixtures(plugin: CheckPlugin, fixtures: readonly CheckFixture[]): Promise<void>;

export interface LoaderRecord<T> {
  /** Stable record ID within this loader's source. */
  readonly id: string;
  readonly value: T;
}

export interface LoaderPlugin<T> {
  /** Stable ID of the source and format. */
  readonly id: string;
  /** Open the configured source and stream its records on demand. */
  load(): AsyncIterable<LoaderRecord<T>>;
}
