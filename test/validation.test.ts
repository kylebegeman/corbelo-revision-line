import { describe, expect, it } from "vitest";
import { cellSvg, layout, overviewSvg, RevisionLineError } from "../src/index.js";
import type { History, Options, RevisionLineErrorCode } from "../src/index.js";
import { shortHistory } from "./history.js";

/** Runs the layout and returns the error it throws. */
function refusal(history: History, options?: Options): RevisionLineError {
  try {
    layout(history, options);
  } catch (error) {
    expect(error).toBeInstanceOf(RevisionLineError);
    return error as RevisionLineError;
  }
  throw new Error("The layout took a history it should have refused.");
}

/** A changed copy of the short history. */
function changed(change: (history: { revisions: History["revisions"][number][]; lines: History["lines"][number][]; current: number }) => void): History {
  const copy = structuredClone(shortHistory()) as { revisions: History["revisions"][number][]; lines: History["lines"][number][]; current: number };
  change(copy);
  return copy;
}

describe("input validation", () => {
  it("takes the short history as it is", () => {
    expect(() => layout(shortHistory())).not.toThrow();
  });

  const cases: [string, RevisionLineErrorCode, History, RegExp][] = [
    ["no main line", "no_main_line", changed((h) => void ((h.lines[0] as { parent: string | null }).parent = "lid")), /no main line/],
    ["two main lines", "multiple_main_lines", changed((h) => void ((h.lines[1] as { parent: string | null }).parent = null)), /2 lines with parent null \("main", "lid"\)/],
    ["a line id used twice", "duplicate_line", changed((h) => void h.lines.push({ ...h.lines[1]! })), /"lid" is used by more than one line/],
    ["a line with an unknown parent", "unknown_parent_line", changed((h) => void (h.lines[1]!.parent = "gone")), /Line "lid" has parent "gone"/],
    [
      "lines that are each other's parent",
      "line_cycle",
      changed((h) => {
        h.lines[1]!.parent = "tab";
        h.lines.push({ id: "tab", name: "Tab", parent: "lid", forkedFrom: 4, ended: false });
      }),
      /is its own ancestor/,
    ],
    ["a line with no revisions", "empty_line", changed((h) => void h.lines.push({ id: "tab", name: "Tab", parent: "main", forkedFrom: 5, ended: false })), /Line "tab" has no revisions/],
    ["a revision on an unknown line", "unknown_line", changed((h) => void (h.revisions[3]!.line = "gone")), /Revision 4 is on line "gone"/],
    ["a parent that does not exist", "unknown_parent", changed((h) => void (h.revisions[1]!.parent = 40)), /Revision 2 has parent 40/],
    ["a revision number used twice", "duplicate_revision", changed((h) => void (h.revisions[5]!.number = 5)), /Revision number 5 is used by more than one revision/],
    ["a revision number that is not whole", "invalid_revision_number", changed((h) => void (h.revisions[5]!.number = 5.5)), /must be whole numbers/],
    ["a current revision that does not exist", "unknown_current", changed((h) => void (h.current = 60)), /current revision 60 is not a revision/],
    ["a history with no revisions", "unknown_current", { revisions: [], lines: shortHistory().lines, current: 1 }, /current revision 1/],
    ["a line with no fork", "invalid_fork", changed((h) => void (h.lines[1]!.forkedFrom = null)), /Line "lid" has no forkedFrom/],
    ["a fork that is not a revision", "invalid_fork", changed((h) => void (h.lines[1]!.forkedFrom = 30)), /forked from revision 30, which is not a revision/],
    ["a fork that is not on the parent line", "invalid_fork", changed((h) => void (h.lines[1]!.forkedFrom = 4)), /revision 4, which is not on its parent line "main"/],
    ["a fork after the line's first revision", "invalid_fork", changed((h) => void (h.lines[1]!.forkedFrom = 5)), /revision 4, which is not after its fork at revision 5/],
    ["a main line with a fork", "invalid_fork", changed((h) => void (h.lines[0]!.forkedFrom = 1)), /main line "main" has forkedFrom 1/],
  ];

  it.each(cases)("refuses %s", (_what, code, history, message) => {
    const error = refusal(history);
    expect(error.code).toBe(code);
    expect(error.name).toBe("RevisionLineError");
    expect(error.message).toMatch(message);
  });

  it.each<[string, Options]>([
    ["maxLanes of 0", { maxLanes: 0 }],
    ["a foldRun that is not whole", { foldRun: 2.5 }],
    ["a negative recentOnPath", { recentOnPath: -1 }],
    ["a negative recentWindow", { recentWindow: -1 }],
    ["a pitch of 0", { pitch: 0 }],
    ["a rowHeight that is not a number", { rowHeight: Number.NaN }],
  ])("refuses %s", (_what, options) => {
    expect(refusal(shortHistory(), options).code).toBe("invalid_option");
  });

  it("refuses a row that is not in the layout and an overview with no width", () => {
    const result = layout(shortHistory());
    expect(() => cellSvg(result, result.rows.length)).toThrowError(expect.objectContaining({ code: "unknown_row" }));
    expect(() => cellSvg(result, -1)).toThrowError(expect.objectContaining({ code: "unknown_row" }));
    expect(() => overviewSvg(result, { width: 0 })).toThrowError(expect.objectContaining({ code: "invalid_option" }));
  });
});
