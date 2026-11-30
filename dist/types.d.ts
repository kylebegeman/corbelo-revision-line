/** The result of the checks on one revision. */
export type Check = "pass" | "warn" | "fail" | "not_measured";
/** One saved state of the part. */
export interface Revision {
    /** A whole number, unique in the history. A later revision has a higher number. */
    number: number;
    /** The id of the line this revision is on. */
    line: string;
    /** The revision this one was made from, or null for the first. */
    parent: number | null;
    /** A name given to this revision, if it has one. */
    named?: string | null;
    check?: Check;
    /** ISO 8601. Only the year and month, as written, are read, for the month marks of the overview. */
    time?: string;
}
/** A line of work: the main line, or one that left another line at a revision. */
export interface Line {
    id: string;
    name: string;
    /** The line this one left, or null for the main line. Exactly one line has null. */
    parent: string | null;
    /** The revision on the parent line where this line left it. Null for the main line. */
    forkedFrom: number | null;
    /** True once no more revisions are expected on this line. */
    ended: boolean;
}
export interface History {
    revisions: readonly Revision[];
    lines: readonly Line[];
    /** The number of the revision the person is on. */
    current: number;
}
export interface Options {
    /** Most lanes drawn side by side, the main line included. Only the current path may take more. Default 4. */
    maxLanes?: number;
    /** A run of this many plain revisions or more folds into one row. Default 4. */
    foldRun?: number;
    /** Fold runs and hide old ended lines. Default true. */
    fold?: boolean;
    /**
     * How long something old stays in a folded diagram, in revision numbers back from the newest: an ended line stays
     * visible while its last revision is within this many, and a stub keeps the row it leaves from while that row is.
     * Default 45.
     */
    recentWindow?: number;
    /** The latest revisions always shown on the current line and on each line it came from. Default 5. */
    recentOnPath?: number;
    /** Distance between two lanes. Default 16. */
    pitch?: number;
    /** Distance from the left edge to the main line. Default 13. */
    pad?: number;
    /** Height of one table row. Default 28. */
    rowHeight?: number;
}
/**
 * The mark drawn at a revision: a tick (plain), a ring (a visible line starts here), a disc (named),
 * a crossbar (the last revision of its line) or the roundel (the current revision).
 */
export type Mark = "tick" | "ring" | "disc" | "crossbar" | "roundel";
export interface RevisionRow {
    kind: "revision";
    /** The revision object that was passed in. */
    revision: Revision;
    /** The lane of the revision's line, or null when that line has no lane. The mark of such a row sits at the edge of the cell. */
    lane: number | null;
    mark: Mark;
    /** True when this revision is a warn or fail on an open line with no later pass on that line. */
    unresolved: boolean;
}
/** A folded run of plain revisions. */
export interface RunRow {
    kind: "run";
    /** The lowest revision number in the run. */
    from: number;
    /** The highest revision number in the run. */
    to: number;
    count: number;
    /** Ended lines without a lane that have a revision inside the run. */
    endedLines: number;
    /** Names of the open lines without a lane that have a revision inside the run, in line order. */
    undrawnLines: string[];
    /** Revisions in the run whose check is warn or fail. */
    flagged: number;
    /** The worst check among the unresolved revisions in the run, or null when there are none. */
    worst: "warn" | "fail" | null;
}
export type Row = RevisionRow | RunRow;
/** A line of the history with what the layout worked out for it. */
export interface LineLayout {
    id: string;
    name: string;
    parent: string | null;
    forkedFrom: number | null;
    ended: boolean;
    /** The lowest revision number on the line. */
    first: number;
    /** The highest revision number on the line. */
    last: number;
    /** True when the line is part of the diagram, as a lane or as a stub. */
    visible: boolean;
    /** The lane, 0 for the main line. Null for a visible line means it is drawn only as a stub. */
    lane: number | null;
    /** The colour index of a line with a lane: 0 for the main line, 1 to 5 for the others. Null for a line without a lane. */
    color: number | null;
    /** True when the line is the current revision's line or one it came from. */
    onCurrentPath: boolean;
    /** The lane in the overview strip, or null when the strip has no lane left for the line. */
    overviewLane: number | null;
}
export interface Stats {
    /** Revisions in the history. */
    total: number;
    /** Lines other than the main line. */
    lines: number;
    /** Lines other than the main line that have not ended. */
    open: number;
    rows: number;
    /** Lanes the diagram column needs, the main line included. More than `maxLanes` when the current path is nested deeper. */
    lanes: number;
    /** Lines that have a lane, the main line included. */
    drawn: number;
    /** Visible lines drawn only as a stub. */
    stubs: number;
}
export interface Layout {
    /** The table rows, newest first. */
    rows: Row[];
    /** Every line, the main line first, then in the order given. */
    lines: LineLayout[];
    /** The ids of the current revision's line and of each line it came from, ending at the main line. */
    currentPath: string[];
    /** The numbers of the unresolved revisions, lowest first. */
    unresolved: number[];
    stats: Stats;
    current: number;
    /** The id of the line the current revision is on. */
    currentLine: string;
    /** The lowest revision number in the history. */
    oldest: number;
    /** The highest revision number in the history. */
    newest: number;
    /** The first revision of each calendar month, lowest first, with the month's short English name. */
    months: {
        number: number;
        label: string;
    }[];
    /** The named revisions, lowest first, each with the id of its line. */
    named: {
        number: number;
        name: string;
        line: string;
    }[];
    /** The options the layout was made with, defaults filled in. */
    options: Required<Options>;
}
export interface OverviewOptions {
    width: number;
    /** Default 74. */
    height?: number;
    /** The oldest revision the table shows. The strip marks the window from there to the newest. Left out, no window is drawn. */
    windowFrom?: number;
}
