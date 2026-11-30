import type { Check, History, Line, Revision } from "../src/index.js";

/** A small seeded generator, so a made-up history is the same on every run. */
function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A long history with many short lines. Up to three short lines are being worked on at once, up to three more
 * are never ended, and now and then a line leaves another line instead of the main line.
 */
export function longHistory(total: number, seed = 7): History {
  const next = random(seed);
  const pick = <T>(from: readonly T[]): T => from[Math.floor(next() * from.length)] as T;
  const main: Line = { id: "main", name: "Main", parent: null, forkedFrom: null, ended: false };
  const lines: Line[] = [main];
  const revisions: Revision[] = [];
  const tip = new Map<string, number>();
  /** How many revisions each short line still gets before it ends. */
  const left = new Map<Line, number>();
  /** The lines that still get revisions: the short ones and the ones that are never ended. */
  const short: Line[] = [];
  const kept: Line[] = [];
  let time = Date.UTC(2026, 1, 2, 9, 0);
  for (let n = 1; n <= total; n++) {
    time += Math.round(next() * 11 * 3_600_000);
    const roll = next();
    const check: Check = roll < 0.84 ? "pass" : roll < 0.91 ? "warn" : roll < 0.94 ? "fail" : "not_measured";
    let line = main;
    if (n > 10 && short.length < 3 && next() < 0.2) {
      const from = short.length > 0 && next() < 0.18 ? pick(short) : main;
      line = { id: `line-${lines.length}`, name: `Line ${lines.length}`, parent: from.id, forkedFrom: tip.get(from.id) as number, ended: false };
      lines.push(line);
      if (kept.length < 3 && next() < 0.01) {
        kept.push(line);
      } else {
        short.push(line);
        left.set(line, 3 + Math.floor(next() * 14));
      }
    } else if (short.length + kept.length > 0 && next() < 0.55) {
      line = pick([...short, ...kept]);
    }
    const revision: Revision = { number: n, line: line.id, parent: tip.get(line.id) ?? line.forkedFrom, check, time: new Date(time).toISOString() };
    if (line === main && n % 997 === 0) revision.named = `Release ${n / 997}`;
    revisions.push(revision);
    tip.set(line.id, n);
    const remaining = left.get(line);
    if (remaining !== undefined) {
      left.set(line, remaining - 1);
      if (remaining - 1 <= 0) {
        line.ended = true;
        short.splice(short.indexOf(line), 1);
      }
    }
  }
  return { revisions, lines, current: total };
}

/** A short history: a main line of four revisions and one line of two that leaves it at revision 3. */
export function shortHistory(): History {
  return {
    current: 6,
    lines: [
      { id: "main", name: "Main", parent: null, forkedFrom: null, ended: false },
      { id: "lid", name: "Snap lid", parent: "main", forkedFrom: 3, ended: false },
    ],
    revisions: [
      { number: 1, line: "main", parent: null, check: "pass" },
      { number: 2, line: "main", parent: 1, check: "pass" },
      { number: 3, line: "main", parent: 2, check: "warn" },
      { number: 4, line: "lid", parent: 3, check: "pass" },
      { number: 5, line: "main", parent: 3, check: "pass", named: "Fits the rail" },
      { number: 6, line: "lid", parent: 4, check: "fail" },
    ],
  };
}

/**
 * A history written as one step per revision, numbered from 1. A step is the id of the line the revision is on.
 * `"lid@3"` starts the line `lid` where it leaves its parent at revision 3. The first step must be `"main"`.
 */
export function sketch(steps: readonly string[], more: { current?: number; ended?: readonly string[]; named?: Readonly<Record<number, string>> } = {}): History {
  const lines: Line[] = [{ id: "main", name: "Main", parent: null, forkedFrom: null, ended: false }];
  const revisions: Revision[] = [];
  const tip = new Map<string, number>();
  steps.forEach((step, k) => {
    const number = k + 1;
    const [id, from] = step.split("@") as [string, string | undefined];
    if (from !== undefined) {
      const forkedFrom = Number(from);
      const parent = (revisions[forkedFrom - 1] as Revision).line;
      lines.push({ id, name: `${id.charAt(0).toUpperCase()}${id.slice(1)}`, parent, forkedFrom, ended: more.ended?.includes(id) ?? false });
      tip.set(id, forkedFrom);
    }
    const revision: Revision = { number, line: id, parent: tip.get(id) ?? null, check: "pass" };
    const name = more.named?.[number];
    if (name !== undefined) revision.named = name;
    revisions.push(revision);
    tip.set(id, number);
  });
  return { revisions, lines, current: more.current ?? steps.length };
}
