/** What was wrong with the input. */
export type RevisionLineErrorCode =
  | "no_main_line"
  | "multiple_main_lines"
  | "duplicate_line"
  | "unknown_parent_line"
  | "line_cycle"
  | "empty_line"
  | "invalid_fork"
  | "invalid_revision_number"
  | "duplicate_revision"
  | "unknown_line"
  | "unknown_parent"
  | "unknown_current"
  | "invalid_option"
  | "unknown_row";

/** Thrown when a history, an option or a row index cannot be used. `code` says which rule was broken. */
export class RevisionLineError extends Error {
  readonly code: RevisionLineErrorCode;

  constructor(code: RevisionLineErrorCode, message: string) {
    super(message);
    this.name = "RevisionLineError";
    this.code = code;
  }
}
