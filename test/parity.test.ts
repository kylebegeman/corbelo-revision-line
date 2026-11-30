import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cellSvg, layout, overviewSvg } from "../src/index.js";
import type { History, Options, OverviewOptions } from "../src/index.js";

/** A history with the rows, lanes, colours, stats, cells and overview the Corbelo design reference gives for it. */
interface Fixture {
  name: string;
  options: Options;
  history: History;
  expected: {
    rows: unknown[];
    visible: { id: string; lane: number | null; color: number | null }[];
    currentPath: string[];
    unresolved: number[];
    stats: Record<string, number>;
    cells: string[];
    overview: { args: OverviewOptions; svg: string };
  };
}

const folder = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const fixtures = readdirSync(folder)
  .filter((file) => file.endsWith(".json"))
  .sort()
  .map((file) => JSON.parse(readFileSync(join(folder, file), "utf8")) as Fixture);

const REQUIRED = ["deep-path", "manual", "synth-120", "synth-1284", "synth-400", "synth-5000", "synth-5000-stress", "wild-300", "wild-300-tight"];

describe("parity with the Corbelo design reference", () => {
  it("has every required fixture", () => {
    expect(fixtures.map((f) => f.name)).toEqual(expect.arrayContaining(REQUIRED));
  });

  it("covers a row on a line without a lane, a path beyond the lane cap and a line left out of the overview", () => {
    const laid = fixtures.map((f) => layout(f.history, f.options));
    expect(laid.some((l) => l.rows.some((row) => row.kind === "revision" && row.lane === null))).toBe(true);
    expect(laid.some((l) => l.stats.lanes > l.options.maxLanes)).toBe(true);
    expect(laid.some((l) => l.lines.some((line) => line.overviewLane === null))).toBe(true);
  });

  describe.each(fixtures.map((f) => [f.name, f] as const))("%s", (_name, fixture) => {
    const result = layout(fixture.history, fixture.options);
    const { expected } = fixture;

    it("gives the same rows", () => {
      const rows = result.rows.map((row) => (row.kind === "revision" ? { kind: row.kind, number: row.revision.number, lane: row.lane } : row));
      expect(rows).toEqual(expected.rows);
    });

    it("gives the same lanes, stubs and colours to the same lines", () => {
      const visible = result.lines.filter((line) => line.visible).map((line) => ({ id: line.id, lane: line.lane, color: line.color }));
      expect(visible).toEqual(expected.visible);
    });

    it("gives the same current path, unresolved revisions and stats", () => {
      expect([...result.currentPath].sort()).toEqual(expected.currentPath);
      expect(result.unresolved).toEqual(expected.unresolved);
      expect(result.stats).toEqual(expected.stats);
    });

    it("draws every cell the same, character for character", () => {
      expect(expected.cells).toHaveLength(result.rows.length);
      result.rows.forEach((_, i) => {
        expect(cellSvg(result, i), `row ${i}`).toBe(expected.cells[i]);
      });
    });

    it("draws the overview the same, character for character", () => {
      expect(overviewSvg(result, expected.overview.args)).toBe(expected.overview.svg);
    });
  });
});
