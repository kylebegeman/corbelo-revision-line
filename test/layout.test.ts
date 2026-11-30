import { describe, expect, it } from "vitest";
import { cellSvg, layout, overviewSvg } from "../src/index.js";
import type { History, Layout, Line, Revision } from "../src/index.js";
import { escapeText, fixed1, float } from "../src/format.js";
import { longHistory, shortHistory, sketch } from "./history.js";

/** The lane of each line, by its id. */
function lanesOf(result: Layout): Record<string, number | null> {
  return Object.fromEntries(result.lines.map((line) => [line.id, line.lane]));
}

/** The colour of each line, by its id. */
function colorsOf(result: Layout): Record<string, number | null> {
  return Object.fromEntries(result.lines.map((line) => [line.id, line.color]));
}

/** The index of the row of a revision, or -1 when the revision has no row of its own. */
function rowOf(result: Layout, number: number): number {
  return result.rows.findIndex((row) => row.kind === "revision" && row.revision.number === number);
}

/** Every cell of a layout. */
function cellsOf(result: Layout): string[] {
  return result.rows.map((_, i) => cellSvg(result, i));
}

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
    expect(result.named).toEqual([{ number: 5, name: "Fits the rail", line: "main" }]);
    expect(result.stats).toEqual({ total: 6, lines: 1, open: 1, rows: 6, lanes: 2, drawn: 2, stubs: 0 });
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

describe("the current path", () => {
  it("has a lane when the lane cap leaves none", () => {
    const result = layout(shortHistory(), { maxLanes: 1 });
    expect(result.lines[1]).toMatchObject({ id: "lid", visible: true, lane: 1, color: 1 });
    expect(result.stats).toMatchObject({ lanes: 2, drawn: 2, stubs: 0 });
    const current = rowOf(result, 6);
    expect(result.rows[current]).toMatchObject({ lane: 1, mark: "roundel" });
    expect(cellSvg(result, current)).toContain('<circle class="here-o" cx="29" cy="14.0" r="7"/>');
  });

  it("takes one more lane for each level it is nested deeper than the lane cap", () => {
    // Five lines, each leaving the one before, and a sixth that leaves the main line. Everything is open.
    const history = sketch(["main", "main", "a@2", "a", "b@4", "b", "c@6", "c", "d@8", "d", "e@10", "e", "main", "x@13", "x"], { current: 12 });
    const result = layout(history, { maxLanes: 3 });
    expect(result.currentPath).toEqual(["e", "d", "c", "b", "a", "main"]);
    expect(lanesOf(result)).toEqual({ main: 0, a: 1, b: 2, c: 3, d: 4, e: 5, x: null });
    expect(result.stats).toMatchObject({ lanes: 6, drawn: 6, stubs: 1 });
    expect(result.rows[rowOf(result, 12)]).toMatchObject({ lane: 5, mark: "roundel" });
    // The cell is as wide as the six lanes, and the roundel sits on the last of them.
    const cell = cellSvg(result, rowOf(result, 12));
    expect(cell.startsWith('<svg class="gr" width="120" ')).toBe(true);
    expect(cell).toContain('<circle class="here-o" cx="93" cy="14.0" r="7"/>');
    // A line off the path gets no lane beyond the cap: it is a stub where it leaves the main line.
    expect(result.lines.find((line) => line.id === "x")).toMatchObject({ visible: true, lane: null, color: null });
    expect(cellSvg(result, rowOf(result, 13))).toContain('<text class="stubn" x="105" y="17.5">+1</text>');
  });

  it("has a lane wherever the current revision is", () => {
    const history = longHistory(600);
    for (const maxLanes of [1, 2, 4]) {
      for (let current = 1; current <= 600; current += 7) {
        const result = layout({ ...history, current }, { maxLanes });
        const lanes = lanesOf(result);
        expect(result.currentPath.every((id) => lanes[id] !== null), `revision ${current}, ${maxLanes} lanes`).toBe(true);
        expect(result.rows[rowOf(result, current)]).toMatchObject({ mark: "roundel" });
        expect(cellSvg(result, rowOf(result, current))).toContain('class="here-o"');
      }
    }
  });
});

describe("which lines get a lane", () => {
  // Four lines leave the main line at revision 2 and are alive together. With two lanes, one of them is drawn.
  const steps = ["main", "main", "old@2", "old", "open@2", "open", "named@2", "named", "recent@2", "recent", "main", "main"];
  const ended = ["old", "named", "recent"];
  const two = { maxLanes: 2 };

  it("draws the current path first", () => {
    const result = layout(sketch(steps, { ended, named: { 8: "Printed" }, current: 4 }), two);
    expect(lanesOf(result)).toEqual({ main: 0, old: 1, open: null, named: null, recent: null });
  });

  it("then a line that holds a named revision", () => {
    const result = layout(sketch(steps, { ended, named: { 8: "Printed" } }), two);
    expect(lanesOf(result)).toEqual({ main: 0, old: null, open: null, named: 1, recent: null });
    expect(result.stats).toMatchObject({ lanes: 2, drawn: 2, stubs: 3 });
  });

  it("then an open line", () => {
    const result = layout(sketch(steps, { ended }), two);
    expect(lanesOf(result)).toEqual({ main: 0, old: null, open: 1, named: null, recent: null });
  });

  it("then the ended line that changed last", () => {
    const result = layout(sketch(steps, { ended: [...ended, "open"] }), two);
    expect(lanesOf(result)).toEqual({ main: 0, old: null, open: null, named: null, recent: 1 });
  });

  it("keeps a line that holds a named revision in the diagram however old it is", () => {
    const old = [...steps, ...Array.from({ length: 80 }, () => "main")];
    const plain = layout(sketch(old, { ended: [...ended, "open"] }));
    expect(plain.lines.filter((line) => line.visible).map((line) => line.id)).toEqual(["main"]);
    const result = layout(sketch(old, { ended: [...ended, "open"], named: { 8: "Printed" } }));
    expect(result.lines.filter((line) => line.visible).map((line) => line.id)).toEqual(["main", "named"]);
    expect(lanesOf(result)).toMatchObject({ named: 1 });
  });

  it("draws a line only with its parent", () => {
    // `first` holds the one side lane until revision 4. `parent` is alive beside it, so it gets none, and
    // neither does `child`, though nothing else is alive by the time it leaves `parent`.
    const history = sketch(["main", "main", "first@2", "first", "parent@2", "parent", "child@6", "child", "main"], { ended: ["first", "parent"], named: { 4: "Printed" } });
    const result = layout(history, two);
    expect(lanesOf(result)).toEqual({ main: 0, first: 1, parent: null, child: null });
    expect(result.lines.map((line) => line.visible)).toEqual([true, true, true, false]);
    // With a lane to spare, all three are drawn.
    expect(lanesOf(layout(history, { maxLanes: 3 }))).toEqual({ main: 0, first: 1, parent: 2, child: 2 });
  });
});

describe("colours", () => {
  it("gives the main line 0 and lines side by side the next colours in turn", () => {
    const result = layout(sketch(["main", "main", "a@2", "b@2", "c@2", "main"]));
    expect(colorsOf(result)).toEqual({ main: 0, a: 1, b: 2, c: 3 });
  });

  it("does not give a line the colour of the line before it in its lane", () => {
    const result = layout(sketch(["main", "main", "a@2", "a", "main", "b@5", "b", "main", "c@8", "c", "main"], { ended: ["a", "b", "c"] }));
    expect(lanesOf(result)).toEqual({ main: 0, a: 1, b: 1, c: 1 });
    expect(colorsOf(result)).toEqual({ main: 0, a: 1, b: 2, c: 1 });
  });

  it("gives a line without a lane no colour", () => {
    const result = layout(sketch(["main", "main", "a@2", "b@2", "main"]), { maxLanes: 2 });
    expect(colorsOf(result)).toEqual({ main: 0, a: null, b: 1 });
    expect(cellsOf(result).join("")).not.toMatch(/c[2-5]/);
  });

  it("never repeats a colour side by side or in sequence in a lane, over long histories", () => {
    let pairs = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      for (const options of [{ fold: false }, { fold: false, maxLanes: 5 }, {}]) {
        const result = layout(longHistory(1500, seed), options);
        const drawn = result.lines.filter((line) => line.lane !== null && line.parent !== null).sort((a, b) => a.first - b.first);
        const before = new Map<number, number | null>();
        drawn.forEach((line, k) => {
          expect(line.color).toBeGreaterThanOrEqual(1);
          expect(line.color).toBeLessThanOrEqual(5);
          // In sequence: the line that held this lane before.
          expect(line.color, `${line.id} after another in lane ${String(line.lane)}`).not.toBe(before.get(line.lane as number));
          before.set(line.lane as number, line.color);
          // Side by side: every earlier line still alive after this one leaves its parent.
          for (const other of drawn.slice(0, k)) {
            const alive = other.ended ? other.last : Infinity;
            const until = line.ended ? line.last : Infinity;
            if ((other.forkedFrom as number) < until && alive > (line.forkedFrom as number)) {
              expect(line.color, `${line.id} beside ${other.id}`).not.toBe(other.color);
              pairs++;
            }
          }
        });
      }
    }
    expect(pairs).toBeGreaterThan(500);
  });
});

describe("colours when all five are taken", () => {
  it("lets a line repeat the colour of the line before it in its lane, never one beside it", () => {
    // Four open lines hold colours 1 to 4. `e` ends, and `f` takes its lane with those four alive beside it.
    const result = layout(sketch(["main", "main", "a@2", "b@2", "c@2", "d@2", "e@2", "main", "f@8"], { ended: ["e"], current: 8 }), { maxLanes: 6 });
    expect(lanesOf(result)).toEqual({ main: 0, a: 1, b: 2, c: 3, d: 4, e: 5, f: 5 });
    expect(colorsOf(result)).toEqual({ main: 0, a: 1, b: 2, c: 3, d: 4, e: 5, f: 5 });
  });
});

describe("stubs", () => {
  /** Two open lines and one side lane. `keep` changed last, so it holds the lane and `side` gets none. */
  const crowded = (more: number): History => sketch(["main", "main", "keep@2", "main", "side@4", "side", ...Array.from({ length: more }, (_, k) => (k % 9 === 4 ? "side" : "main")), "keep", "main"]);

  it("keeps the row a stub leaves from while that row is recent", () => {
    const result = layout(crowded(30), { maxLanes: 2 });
    expect(lanesOf(result)).toEqual({ main: 0, keep: 1, side: null });
    expect(result.stats.stubs).toBe(1);
    const fork = rowOf(result, 4);
    expect(result.rows[fork]).toMatchObject({ lane: 0, mark: "ring" });
    expect(cellSvg(result, fork)).toContain('<path class="ln stub" d="M13 14.0H38"/>');
    expect(cellSvg(result, fork)).toContain('<text class="stubn" x="41" y="17.5">+1</text>');
  });

  it("folds an old stub into its run row", () => {
    const history = crowded(70);
    const result = layout(history, { maxLanes: 2 });
    expect(result.lines[2]).toMatchObject({ id: "side", visible: true, lane: null });
    expect(result.stats.stubs).toBe(1);
    // Revision 4 has no row of its own any more. The run that holds it names the line that has no lane.
    expect(rowOf(result, 4)).toBe(-1);
    const run = result.rows.find((row) => row.kind === "run" && row.from <= 4 && 4 <= row.to);
    expect(run).toMatchObject({ kind: "run", undrawnLines: ["Side"], endedLines: 0 });
    expect(cellsOf(result).join("")).not.toContain("stub");
    // A wider recent window keeps the row, and so does a diagram that is not folded.
    for (const options of [{ maxLanes: 2, recentWindow: 80 }, { maxLanes: 2, fold: false }]) {
      const kept = layout(history, options);
      expect(cellSvg(kept, rowOf(kept, 4))).toContain('<text class="stubn" x="41" y="17.5">+1</text>');
    }
  });

  it("draws one stub mark for several lines that leave the same revision", () => {
    const result = layout(sketch(["main", "main", "keep@2", "main", "x@4", "y@4", "z@4", "keep", "main"]), { maxLanes: 2 });
    expect(lanesOf(result)).toEqual({ main: 0, keep: 1, x: null, y: null, z: null });
    const cell = cellSvg(result, rowOf(result, 4));
    expect(cell.match(/class="ln stub"/g)).toHaveLength(1);
    expect(cell.match(/class="stubn"/g)).toHaveLength(1);
    expect(cell).toBe(
      '<svg class="gr" width="56" height="28" viewBox="0 0 56 28"><path class="ln stub" d="M13 14.0H38"/>' +
        '<path class="halo" d="M29 0V28"/><path class="ln c1" d="M29 0V28"/><path class="ln-in c1" d="M29 0V28"/>' +
        '<path class="halo" d="M13 0V28"/><path class="ln c0 cur" d="M13 0V28"/><path class="ln-in c0 cur" d="M13 0V28"/>' +
        '<text class="stubn" x="41" y="17.5">+3</text><circle class="xch" cx="13" cy="14.0" r="4.6"/></svg>',
    );
  });

  it("puts the mark of a kept revision on a line without a lane at the edge of the cell", () => {
    // The current revision is on `keep`, so `x` gets no lane though it holds a named revision.
    const result = layout(sketch(["main", "main", "keep@2", "main", "x@4", "x", "x", "keep", "main"], { named: { 6: "Printed" }, current: 8 }), { maxLanes: 2 });
    expect(lanesOf(result)).toEqual({ main: 0, keep: 1, x: null });
    const row = rowOf(result, 6);
    expect(result.rows[row]).toMatchObject({ lane: null, mark: "disc" });
    expect(cellSvg(result, row)).toBe(
      '<svg class="gr" width="56" height="28" viewBox="0 0 56 28"><path class="halo" d="M13 0V28"/><path class="ln c0 cur" d="M13 0V28"/><path class="ln-in c0 cur" d="M13 0V28"/>' +
        '<path class="halo" d="M29 0V28"/><path class="ln c1 cur" d="M29 0V28"/><path class="ln-in c1 cur" d="M29 0V28"/>' +
        '<circle class="named" cx="38" cy="14.0" r="4.6"/></svg>',
    );
    // A tick there has the class `cx` where a line's colour would be.
    const plain = structuredClone(result);
    (plain.rows[row] as { mark: string }).mark = "tick";
    expect(cellSvg(plain, row)).toContain('<rect class="tick cx" x="39" y="12.5" width="6" height="3" rx="0.5"/>');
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
    expect(overviewSvg(result, { width: 200, windowFrom: 1 })).toContain('<circle class="here-o" cx="10.0" cy="30.0" r="5.5"/>');
  });

  it("puts a named revision and the current revision at the height of their own line", () => {
    const result = layout(sketch(["main", "main", "a@2", "a", "b@4", "b", "main"], { named: { 4: "Printed" }, current: 6 }));
    expect(result.lines.map((line) => line.overviewLane)).toEqual([0, 1, 2]);
    const strip = overviewSvg(result, { width: 320 });
    expect(strip).toContain('<circle class="named" cx="160.0" cy="37.0" r="4"/>');
    expect(strip).toContain('<circle class="here-o" cx="260.0" cy="44.0" r="5.5"/><circle class="here-i" cx="260.0" cy="44.0" r="2"/>');
  });

  it("moves the lanes closer together when the strip is not tall enough for all of them", () => {
    const history = sketch(["main", "main", "a@2", "a", "b@4", "b", "c@6", "c", "d@8", "d", "e@10", "e", "main"], { current: 12 });
    const result = layout(history);
    expect(result.lines.map((line) => line.overviewLane)).toEqual([0, 1, 2, 3, 4, 5]);
    // Five lanes below the main line in a strip 74 tall: 5.6 apart instead of 7.
    const strip = overviewSvg(result, { width: 260 });
    expect(strip).toContain('<path class="ov-l c1 cur" d="M30.0 30.0L33.0 35.6H70.0"/>');
    expect(strip).toContain('<circle class="here-o" cx="230.0" cy="58.0" r="5.5"/>');
    // A taller strip has room for all of them at the usual distance.
    expect(overviewSvg(result, { width: 260, height: 100 })).toContain('<circle class="here-o" cx="230.0" cy="65.0" r="5.5"/>');
  });

  it("draws the lines that have a lane in the diagram over the ones that have none", () => {
    const result = layout(sketch(["main", "main", "a@2", "b@2", "main"]), { maxLanes: 2 });
    const strip = overviewSvg(result, { width: 260 });
    const old = strip.indexOf('class="ov-l ov-old"');
    expect(old).toBeGreaterThan(-1);
    expect(old).toBeLessThan(strip.indexOf('class="ov-l c1"'));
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
