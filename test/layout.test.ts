import { describe, expect, it } from "vitest";
import { cellSvg, layout, overviewSvg } from "../src/index.js";
import type { History, Line, Revision } from "../src/index.js";
import { escapeText, fixed1, float } from "../src/format.js";
import { longHistory, shortHistory } from "./history.js";

/** Every cell and a strip of a layout, as one value to compare. */
function drawn(history: History): unknown {
  const result = layout(history);
  return { rows: result.rows, lines: result.lines, cells: result.rows.map((_, i) => cellSvg(result, i)), strip: overviewSvg(result, { width: 640, windowFrom: 1 }) };
}

describe("layout", () => {
  it("gives each revision of a short history a row, a lane and a mark", () => {
    const result = layout(shortHistory());
    expect(result.rows.map((row) => (row.kind === "revision" ? [row.revision.number, row.lane, row.mark, row.unresolved] : row))).toEqual([
      [6, 1, "roundel", true],
      [5, 0, "disc", false],
      [4, 1, "tick", false],
      [3, 0, "ring", false],
      [2, 0, "tick", false],
      [1, 0, "tick", false],
    ]);
    expect(result.lines.map((line) => [line.id, line.lane, line.color, line.onCurrentPath, line.first, line.last])).toEqual([
      ["main", 0, 0, true, 1, 5],
      ["lid", 1, 1, true, 4, 6],
    ]);
    expect(result.currentPath).toEqual(["lid", "main"]);
    expect(result.currentLine).toBe("lid");
    expect(result.unresolved).toEqual([6]);
    expect(result.named).toEqual([{ number: 5, name: "Fits the rail" }]);
    expect(result.stats).toEqual({ total: 6, lines: 1, open: 1, rows: 6, lanes: 2, stubs: 0 });
  });

  it("does not depend on the order of the revisions, and puts the main line first whatever the order of the lines", () => {
    const history = longHistory(600);
    const shuffled: History = {
      current: history.current,
      revisions: [...history.revisions].reverse(),
      lines: [...history.lines.slice(1), history.lines[0] as Line],
    };
    expect(drawn(shuffled)).toEqual(drawn(history));
    expect(layout(shuffled).lines[0]).toMatchObject({ id: "main", lane: 0, color: 0 });
  });

  it("takes revision numbers with gaps in them", () => {
    const history = longHistory(600);
    const spread = (n: number): number => n * 3 + 100;
    const gapped: History = {
      current: spread(history.current),
      revisions: history.revisions.map((r) => ({ ...r, number: spread(r.number), parent: r.parent === null ? null : spread(r.parent) })),
      lines: history.lines.map((l) => ({ ...l, forkedFrom: l.forkedFrom === null ? null : spread(l.forkedFrom) })),
    };
    // A recent window three times as wide covers the same revisions, so the rows are the same ones.
    const plain = layout(history);
    const wide = layout(gapped, { recentWindow: 45 * 3 });
    expect(wide.stats).toEqual(plain.stats);
    expect(wide.rows.map((row) => (row.kind === "revision" ? row.revision.number : [row.from, row.to]))).toEqual(
      plain.rows.map((row) => (row.kind === "revision" ? spread(row.revision.number) : [spread(row.from), spread(row.to)])),
    );
    expect(wide.rows.map((_, i) => cellSvg(wide, i))).toEqual(plain.rows.map((_, i) => cellSvg(plain, i)));
  });

  it("keeps the row of a revision whose line has no lane, and draws it without a mark", () => {
    const history = shortHistory();
    const result = layout(history, { maxLanes: 1 });
    expect(result.lines[1]).toMatchObject({ id: "lid", visible: true, lane: null });
    expect(result.stats).toMatchObject({ lanes: 1, stubs: 1 });
    const current = result.rows.findIndex((row) => row.kind === "revision" && row.revision.number === 6);
    expect(result.rows[current]).toMatchObject({ lane: null, mark: "roundel" });
    expect(cellSvg(result, current)).toBe('<svg class="gr" width="40" height="28" viewBox="0 0 40 28"></svg>');
    const fork = result.rows.findIndex((row) => row.kind === "revision" && row.revision.number === 3);
    expect(cellSvg(result, fork)).toContain('<path class="ln stub c1 cur" d="M13 14.0H22"/>');
    expect(cellSvg(result, fork)).toContain('<text class="stubn" x="25" y="17.5">+1</text>');
  });

  it("folds nothing when folding is off, and keeps every line", () => {
    const history = longHistory(600);
    const result = layout(history, { fold: false });
    expect(result.rows.every((row) => row.kind === "revision")).toBe(true);
    expect(result.lines.every((line) => line.visible || (line.lane === null && line.parent !== null))).toBe(true);
    const laned = new Set(result.lines.filter((line) => line.lane !== null).map((line) => line.id));
    const shown = new Set(result.rows.map((row) => (row.kind === "revision" ? row.revision.number : -1)));
    expect(history.revisions.filter((r: Revision) => laned.has(r.line)).every((r) => shown.has(r.number))).toBe(true);
    expect(shown.size).toBe(result.rows.length);
  });

  it("returns the revision objects it was given and leaves the history as it was", () => {
    const history = shortHistory();
    const before = structuredClone(history);
    const result = layout(history);
    expect(history).toEqual(before);
    expect(result.rows.every((row) => row.kind !== "revision" || history.revisions.includes(row.revision))).toBe(true);
    // The result is plain data: a copy made through JSON is equal to it and draws the same.
    const copy = JSON.parse(JSON.stringify(result)) as typeof result;
    expect(copy).toEqual(result);
    expect(copy.rows.map((_, i) => cellSvg(copy, i))).toEqual(result.rows.map((_, i) => cellSvg(result, i)));
    expect(overviewSvg(copy, { width: 300 })).toBe(overviewSvg(result, { width: 300 }));
  });
});

describe("overview", () => {
  it("draws no window when none is asked for, and no month marks without times", () => {
    const strip = overviewSvg(layout(shortHistory()), { width: 300 });
    expect(strip).not.toContain("ov-win");
    expect(strip).not.toContain("ov-grid");
    expect(strip).toContain('<text class="ov-n" x="230.0" y="12">Fits · r5</text>');
  });

  it("reads the month from the time as written and writes a name as text, not as markup", () => {
    const history = shortHistory() as { revisions: Revision[]; lines: Line[]; current: number };
    history.revisions[0]!.time = "2026-01-31T23:30:00-08:00";
    history.revisions[1]!.time = "2026-02-01T00:10:00Z";
    history.revisions[2]!.time = "not a time";
    history.revisions[4]!.named = "<b>&</b> rail";
    const result = layout(history);
    expect(result.months).toEqual([
      { number: 1, label: "Jan" },
      { number: 2, label: "Feb" },
    ]);
    expect(overviewSvg(result, { width: 300 })).toContain(">&lt;b&gt;&amp;&lt;/b&gt; · r5</text>");
  });

  it("draws a history of one revision", () => {
    const result = layout({ current: 1, lines: [{ id: "main", name: "Main", parent: null, forkedFrom: null, ended: false }], revisions: [{ number: 1, line: "main", parent: null }] });
    expect(result.rows).toHaveLength(1);
    expect(cellSvg(result, 0)).toBe('<svg class="gr" width="40" height="28" viewBox="0 0 40 28"><circle class="here-o" cx="13" cy="14.0" r="7"/><circle class="here-i" cx="13" cy="14.0" r="2.6"/></svg>');
    expect(overviewSvg(result, { width: 200, windowFrom: 1 })).toContain('<circle class="here-o" cx="10.0" cy="30" r="5.5"/>');
  });
});

describe("number formatting", () => {
  it("writes numbers the way the reference does", () => {
    expect(float(14)).toBe("14.0");
    expect(float(12.3)).toBe("12.3");
    expect(fixed1(10)).toBe("10.0");
    expect(fixed1(0.25)).toBe("0.2");
    expect(fixed1(0.75)).toBe("0.8");
    expect(fixed1(-0.25)).toBe("-0.2");
    expect(fixed1(1234.25)).toBe("1234.2");
    expect(fixed1(0.35)).toBe("0.3");
    expect(fixed1(0.05)).toBe("0.1");
    expect(fixed1(99.96)).toBe("100.0");
    expect(escapeText("a < b & c > d")).toBe("a &lt; b &amp; c &gt; d");
  });
});
