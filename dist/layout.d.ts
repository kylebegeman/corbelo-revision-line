import type { History, Layout, Options } from "./types.js";
/** The option values used when none are given. */
export declare const DEFAULT_OPTIONS: Readonly<Required<Options>>;
/**
 * Lays a history out as table rows, newest first, with a lane for each line that is drawn.
 * Throws a `RevisionLineError` when the history or an option cannot be used.
 */
export declare function layout(history: History, options?: Options): Layout;
