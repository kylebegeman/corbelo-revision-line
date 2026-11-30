import { describe, expect, it } from "vitest";
import { cellSvg, layout, overviewSvg } from "../src/index.js";
import { longHistory } from "./history.js";

/** The fastest of several runs, in milliseconds, so one slow moment on a busy machine does not decide it. */
function fastest(runs: number, work: () => void): number {
  let best = Infinity;
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    work();
    best = Math.min(best, performance.now() - start);
  }
  return best;
}

describe("performance", () => {
  const history = longHistory(20_000);

  it("lays out 20,000 revisions well inside 250 ms", () => {
    expect(history.revisions).toHaveLength(20_000);
    expect(history.lines.length).toBeGreaterThan(500);
    layout(history);
    const ms = fastest(7, () => layout(history));
    console.log(`layout of 20,000 revisions on ${history.lines.length} lines: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(250);
  });

  it("lays out 20,000 revisions without folding, and given newest first, inside 250 ms", () => {
    const reversed = { ...history, revisions: [...history.revisions].reverse() };
    layout(reversed, { fold: false });
    const ms = fastest(7, () => layout(reversed, { fold: false }));
    console.log(`the same, not folded and given newest first: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(250);
  });

  it("draws the rows of a folded 20,000-revision history and its overview inside 250 ms", () => {
    const result = layout(history);
    const ms = fastest(5, () => {
      for (let i = 0; i < result.rows.length; i++) cellSvg(result, i);
      overviewSvg(result, { width: 1150, windowFrom: 19_000 });
    });
    console.log(`${result.rows.length} cells and the overview: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(250);
  });
});
