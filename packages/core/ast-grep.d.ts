import type { CheckPlugin } from "./index.js";

export interface AstGrepMatch {
  ruleId: string;
  file: string;
  range: { start: { line: number } };
}

export interface AstGrepScanOptions<M extends AstGrepMatch = AstGrepMatch> {
  root: string;
  /** Absolute path to a trusted ast-grep executable (0.50.0 or later). */
  bin: string;
  /** Serialized ast-grep YAML. Multidocument YAML is supported. */
  rules: string;
  /** Trusted ast-grep project config. Relative paths resolve from the caller's working directory. */
  config?: string;
  paths?: readonly string[];
  globs?: readonly string[];
  inspect?: boolean;
  /** Called for each match, in stream order. Match text may contain source code. */
  onMatch(match: M): void;
}

export function scanAstGrep<M extends AstGrepMatch = AstGrepMatch>(
  options: AstGrepScanOptions<M>,
): Promise<{ scannedFiles: number }>;

export interface AstGrepPluginOptions extends Omit<AstGrepScanOptions, "root" | "inspect" | "onMatch"> {
  /** Stable ID for the check plugin. */
  id: string;
}

/** Run supplied ast-grep rules as a Zeijack check. */
export function createAstGrepPlugin(options: AstGrepPluginOptions): CheckPlugin;
