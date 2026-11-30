import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { cellSvg, layout, overviewSvg } from "../src/index.js";
import type { History, Options, OverviewOptions } from "../src/index.js";

/**
 * A history laid out by the Corbelo design reference. A cell or an overview is null where the reference
 * cannot draw it: a kept row on a line without a lane, and a strip with more lines at once than it has lanes.
 */
interface Fixture {
  name: string;
  options: Options;
  history: History;
  expected: {
    rows: unknown[];
    visible: { id: string; lane: number | null; color: number }[];
    currentPath: string[];
    unresolved: number[];
    stats: Record<string, number>;
    cells: (string | null)[];
    overview: { args: OverviewOptions; svg: string | null };
  };
}

const folder = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const fixtures = readdirSync(folder)
  .filter((file) => file.endsWith(".json"))
  .sort()
  .map((file) => JSON.parse(readFileSync(join(folder, file), "utf8")) as Fixture);

const REQUIRED = ["manual", "synth-120", "synth-1284", "synth-400", "synth-5000", "synth-5000-stress"];

describe("parity with the Corbelo design reference", () => {
  it("has every required fixture", () => {
    expect(fixtures.map((f) => f.name)).toEqual(expect.arrayContaining(REQUIRED));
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
      let compared = 0;
      result.rows.forEach((row, i) => {
        const cell = cellSvg(result, i);
        const want = expected.cells[i];
        if (want === null) {
          // The reference stops here. The row must be one on a line without a lane, drawn without a mark.
          expect(row.kind === "revision" && row.lane === null, `row ${i}`).toBe(true);
          expect(cell).toMatch(/^<svg class="gr" [^>]*>(<path [^>]*\/>)*<\/svg>$/);
          expect(cell).not.toMatch(/class="(tick|term|xch|named|here-o|here-i|stub)/);
          return;
        }
        expect(row.kind === "run" || row.lane !== null, `row ${i}`).toBe(true);
        expect(cell, `row ${i}`).toBe(want);
        compared++;
      });
      expect(compared).toBeGreaterThan(0);
    });

    it("draws the overview the same, character for character", () => {
      const svg = overviewSvg(result, expected.overview.args);
      if (expected.overview.svg === null) {
        // The reference stops when a line gets no overview lane. Such lines are left out of the strip.
        const left = result.lines.filter((line) => line.overviewLane === null);
        expect(left.length).toBeGreaterThan(0);
        expect(svg.startsWith('<svg class="ov" ')).toBe(true);
        const drawn = svg.match(/<path class="ov-l (?!ov-main)[^"]*" d="M[^"]*L/g) ?? [];
        expect(drawn).toHaveLength(result.lines.length - 1 - left.length);
        return;
      }
      expect(result.lines.every((line) => line.overviewLane !== null)).toBe(true);
      expect(svg).toBe(expected.overview.svg);
    });
  });
});
