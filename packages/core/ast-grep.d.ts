export interface AstGrepMatch {
  ruleId: string;
  file: string;
  range: { start: { line: number } };
}

export interface AstGrepScanOptions<M extends AstGrepMatch = AstGrepMatch> {
  root: string;
  /** Executable selected by the host. */
  bin: string;
  /** Serialized ast-grep YAML. Multidocument YAML is supported. */
  rules: string;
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
