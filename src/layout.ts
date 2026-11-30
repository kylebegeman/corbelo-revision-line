import { RevisionLineError } from "./errors.js";
import type { History, Layout, Line, LineLayout, Mark, Options, Revision, Row } from "./types.js";

/** The option values used when none are given. */
export const DEFAULT_OPTIONS: Readonly<Required<Options>> = Object.freeze({
  maxLanes: 4,
  foldRun: 4,
  fold: true,
  recentWindow: 45,
  recentOnPath: 5,
  pitch: 16,
  pad: 13,
  rowHeight: 28,
});

/** The overview strip gives every line a lane of its own while it has any left of this many. */
const OVERVIEW_LANES = 64;
const COLORS = 6;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const NO_LANE = -1;

function fail(code: RevisionLineError["code"], message: string): never {
  throw new RevisionLineError(code, message);
}

function resolveOptions(options: Options): Required<Options> {
  const o = { ...DEFAULT_OPTIONS };
  const whole = (key: "maxLanes" | "foldRun" | "recentOnPath", least: number): void => {
    const value = options[key];
    if (value === undefined) return;
    if (!Number.isSafeInteger(value) || value < least) fail("invalid_option", `Option ${key} must be a whole number of ${least} or more, not ${String(value)}.`);
    o[key] = value;
  };
  const size = (key: "recentWindow" | "pitch" | "pad" | "rowHeight", allowZero: boolean): void => {
    const value = options[key];
    if (value === undefined) return;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || (value === 0 && !allowZero)) {
      fail("invalid_option", `Option ${key} must be a number ${allowZero ? "of 0 or more" : "above 0"}, not ${String(value)}.`);
    }
    o[key] = value;
  };
  whole("maxLanes", 1);
  whole("foldRun", 1);
  whole("recentOnPath", 0);
  size("recentWindow", true);
  size("pitch", false);
  size("pad", true);
  size("rowHeight", false);
  if (options.fold !== undefined) {
    if (typeof options.fold !== "boolean") fail("invalid_option", `Option fold must be true or false, not ${String(options.fold)}.`);
    o.fold = options.fold;
  }
  return o;
}

/** The lines with the main line first, and each line's parent as an index into that order. */
function orderLines(input: readonly Line[]): { lines: Line[]; parent: Int32Array; index: Map<string, number> } {
  const mains = input.filter((line) => line.parent === null);
  if (mains.length === 0) fail("no_main_line", "The history has no main line. Exactly one line must have parent null.");
  if (mains.length > 1) {
    fail("multiple_main_lines", `The history has ${mains.length} lines with parent null (${mains.map((l) => JSON.stringify(l.id)).join(", ")}). Exactly one line, the main line, may have parent null.`);
  }
  const main = mains[0] as Line;
  const lines = [main, ...input.filter((line) => line !== main)];
  const index = new Map<string, number>();
  lines.forEach((line, i) => {
    if (index.has(line.id)) fail("duplicate_line", `Line id ${JSON.stringify(line.id)} is used by more than one line.`);
    index.set(line.id, i);
  });
  const parent = new Int32Array(lines.length).fill(-1);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i] as Line;
    const p = index.get(line.parent as string);
    if (p === undefined) fail("unknown_parent_line", `Line ${JSON.stringify(line.id)} has parent ${JSON.stringify(line.parent)}, which is not a line in the history.`);
    parent[i] = p;
  }
  // Every line must lead back to the main line. 1 marks a line on the walk in progress, 2 a line known to lead back.
  const state = new Uint8Array(lines.length);
  state[0] = 2;
  const walk: number[] = [];
  for (let i = 1; i < lines.length; i++) {
    let at = i;
    while (state[at] === 0) {
      state[at] = 1;
      walk.push(at);
      at = parent[at] as number;
    }
    if (state[at] === 1) fail("line_cycle", `Line ${JSON.stringify((lines[at] as Line).id)} is its own ancestor. Every line must lead back to the main line.`);
    for (const seen of walk) state[seen] = 2;
    walk.length = 0;
  }
  return { lines, parent, index };
}

/** The revisions in rising order of number, checked for whole and unique numbers. */
function orderRevisions(input: readonly Revision[]): readonly Revision[] {
  let rising = true;
  let before = -Infinity;
  for (const revision of input) {
    const n = revision.number;
    if (!Number.isSafeInteger(n)) fail("invalid_revision_number", `A revision has the number ${String(n)}. Revision numbers must be whole numbers.`);
    if (n <= before) rising = false;
    before = n;
  }
  if (rising) return input;
  const sorted = [...input].sort((a, b) => a.number - b.number);
  for (let i = 1; i < sorted.length; i++) {
    const n = (sorted[i] as Revision).number;
    if (n === (sorted[i - 1] as Revision).number) fail("duplicate_revision", `Revision number ${n} is used by more than one revision.`);
  }
  return sorted;
}

/**
 * Lanes for the given lines, which must be in rising order of their first revision. A line takes the free lane
 * nearest its parent's and keeps it; a lane is free again once the fork of a later line is at or past the end of
 * the line that held it. A line gets no lane when none is free or when its parent has none.
 */
function assignLanes(order: readonly number[], cap: number, count: number, parent: Int32Array, fork: Float64Array, last: Float64Array, ended: Uint8Array): Int32Array {
  const lane = new Int32Array(count).fill(NO_LANE);
  lane[0] = 0;
  // Per lane, the revision after which it is free again. -Infinity is a free lane, Infinity one held by an open line.
  const busyUntil = new Float64Array(Math.max(cap, 1)).fill(-Infinity);
  for (const i of order) {
    const forkedAt = fork[i] as number;
    for (let l = 1; l < cap; l++) if ((busyUntil[l] as number) <= forkedAt) busyUntil[l] = -Infinity;
    const parentLane = lane[parent[i] as number] as number;
    if (parentLane === NO_LANE) continue;
    let best = NO_LANE;
    let bestDistance = Infinity;
    for (let l = 1; l < cap; l++) {
      if (busyUntil[l] !== -Infinity) continue;
      const distance = Math.abs(l - parentLane);
      if (distance < bestDistance) {
        best = l;
        bestDistance = distance;
      }
    }
    if (best === NO_LANE) continue;
    lane[i] = best;
    busyUntil[best] = ended[i] === 1 ? (last[i] as number) : Infinity;
  }
  return lane;
}

/**
 * Lays a history out as table rows, newest first, with a lane for each line that is drawn.
 * Throws a `RevisionLineError` when the history or an option cannot be used.
 */
export function layout(history: History, options: Options = {}): Layout {
  const opt = resolveOptions(options);
  const { lines, parent, index: lineIndex } = orderLines(history.lines);
  const revs = orderRevisions(history.revisions);
  const lineCount = lines.length;
  const total = revs.length;

  // Per revision: the index of its line. Per line: its first and last revision number.
  const lineOf = new Int32Array(total);
  const first = new Float64Array(lineCount).fill(NaN);
  const last = new Float64Array(lineCount).fill(NaN);
  let knownId: string | undefined;
  let knownIndex = -1;
  for (let k = 0; k < total; k++) {
    const revision = revs[k] as Revision;
    if (revision.line !== knownId) {
      const found = lineIndex.get(revision.line);
      if (found === undefined) fail("unknown_line", `Revision ${revision.number} is on line ${JSON.stringify(revision.line)}, which is not a line in the history.`);
      knownId = revision.line;
      knownIndex = found;
    }
    lineOf[k] = knownIndex;
    if (Number.isNaN(first[knownIndex] as number)) first[knownIndex] = revision.number;
    last[knownIndex] = revision.number;
  }

  const oldest = total > 0 ? (revs[0] as Revision).number : 0;
  const newest = total > 0 ? (revs[total - 1] as Revision).number : 0;
  const contiguous = newest - oldest === total - 1;
  /** The position of a revision number in `revs`, or -1 when no revision has it. */
  const indexOf = (n: number): number => {
    if (contiguous) return Number.isInteger(n) && n >= oldest && n <= newest ? n - oldest : -1;
    let lo = 0;
    let hi = total - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const at = (revs[mid] as Revision).number;
      if (at === n) return mid;
      if (at < n) lo = mid + 1;
      else hi = mid - 1;
    }
    return -1;
  };

  for (let k = 0; k < total; k++) {
    const revision = revs[k] as Revision;
    if (revision.parent !== null && indexOf(revision.parent) === -1) {
      fail("unknown_parent", `Revision ${revision.number} has parent ${String(revision.parent)}, which is not a revision in the history.`);
    }
  }
  const currentIndex = indexOf(history.current);
  if (currentIndex === -1) fail("unknown_current", `The current revision ${String(history.current)} is not a revision in the history.`);

  const fork = new Float64Array(lineCount).fill(-Infinity);
  const ended = new Uint8Array(lineCount);
  for (let i = 0; i < lineCount; i++) {
    const line = lines[i] as Line;
    const id = JSON.stringify(line.id);
    ended[i] = line.ended ? 1 : 0;
    if (Number.isNaN(first[i] as number)) fail("empty_line", `Line ${id} has no revisions.`);
    if (i === 0) {
      if (line.forkedFrom !== null) fail("invalid_fork", `The main line ${id} has forkedFrom ${String(line.forkedFrom)}. The main line must have forkedFrom null.`);
      continue;
    }
    if (line.forkedFrom === null) fail("invalid_fork", `Line ${id} has no forkedFrom. Every line but the main line must name the revision it left its parent at.`);
    const at = indexOf(line.forkedFrom);
    if (at === -1) fail("invalid_fork", `Line ${id} is forked from revision ${String(line.forkedFrom)}, which is not a revision in the history.`);
    if (lineOf[at] !== parent[i]) fail("invalid_fork", `Line ${id} is forked from revision ${line.forkedFrom}, which is not on its parent line ${JSON.stringify(line.parent)}.`);
    if ((first[i] as number) <= line.forkedFrom) fail("invalid_fork", `Line ${id} has revision ${first[i]}, which is not after its fork at revision ${line.forkedFrom}.`);
    fork[i] = line.forkedFrom;
  }

  // The current revision's line and each line it came from.
  const currentLineIndex = lineOf[currentIndex] as number;
  const onPath = new Uint8Array(lineCount);
  const currentPath: string[] = [];
  for (let i = currentLineIndex; i !== -1; i = parent[i] as number) {
    onPath[i] = 1;
    currentPath.push((lines[i] as Line).id);
  }

  // Which lines are part of the diagram, and their lanes.
  const byFirst: number[] = [];
  for (let i = 1; i < lineCount; i++) byFirst.push(i);
  byFirst.sort((a, b) => (first[a] as number) - (first[b] as number));
  const candidate = new Uint8Array(lineCount);
  for (let i = 0; i < lineCount; i++) {
    if (!opt.fold || i === 0 || ended[i] === 0 || (last[i] as number) >= newest - opt.recentWindow || onPath[i] === 1) candidate[i] = 1;
  }
  const lane = assignLanes(byFirst.filter((i) => candidate[i] === 1), opt.maxLanes, lineCount, parent, fork, last, ended);
  const overviewLane = assignLanes(byFirst, OVERVIEW_LANES, lineCount, parent, fork, last, ended);
  const visible = new Uint8Array(lineCount);
  const color = new Int32Array(lineCount).fill(-1);
  let visibleCount = 0;
  let stubs = 0;
  let lanes = 1;
  for (let i = 0; i < lineCount; i++) {
    if (candidate[i] === 0) continue;
    const own = lane[i] as number;
    if (own === NO_LANE && (i === 0 || lane[parent[i] as number] === NO_LANE)) continue;
    visible[i] = 1;
    color[i] = visibleCount++ % COLORS;
    if (own === NO_LANE) stubs++;
    else if (own + 1 > lanes) lanes = own + 1;
  }

  // Unresolved: a warn or fail on an open line with no later pass on that line.
  const lastPass = new Float64Array(lineCount).fill(-Infinity);
  for (let k = 0; k < total; k++) if ((revs[k] as Revision).check === "pass") lastPass[lineOf[k] as number] = (revs[k] as Revision).number;
  const isUnresolved = new Uint8Array(total);
  const unresolved: number[] = [];
  for (let k = 0; k < total; k++) {
    const revision = revs[k] as Revision;
    const i = lineOf[k] as number;
    if ((revision.check === "warn" || revision.check === "fail") && ended[i] === 0 && revision.number > (lastPass[i] as number)) {
      isUnresolved[k] = 1;
      unresolved.push(revision.number);
    }
  }

  // The revisions that are never folded.
  const keep = new Uint8Array(total);
  /** Revision numbers where a visible line leaves its parent. */
  const forkPoints = new Set<number>();
  for (let i = 1; i < lineCount; i++) {
    if (visible[i] === 0) continue;
    forkPoints.add(fork[i] as number);
    keep[indexOf(fork[i] as number)] = 1;
    if (lane[i] === NO_LANE) continue;
    keep[indexOf(first[i] as number)] = 1;
    keep[indexOf(last[i] as number)] = 1;
  }
  keep[indexOf(first[0] as number)] = 1;
  keep[indexOf(last[0] as number)] = 1;
  keep[currentIndex] = 1;
  for (let k = currentIndex - 1; k >= 0; k--) {
    if (lineOf[k] === currentLineIndex) {
      keep[k] = 1;
      break;
    }
  }
  for (let k = currentIndex + 1; k < total; k++) {
    if (lineOf[k] === currentLineIndex) {
      keep[k] = 1;
      break;
    }
  }
  const named: { number: number; name: string }[] = [];
  const recentLeft = new Int32Array(lineCount);
  for (let i = 0; i < lineCount; i++) if (onPath[i] === 1) recentLeft[i] = opt.recentOnPath;
  for (let k = total - 1; k >= 0; k--) {
    const revision = revs[k] as Revision;
    const i = lineOf[k] as number;
    if (revision.named) {
      keep[k] = 1;
      named.push({ number: revision.number, name: revision.named });
    }
    if (isUnresolved[k] === 1 && lane[i] !== NO_LANE) keep[k] = 1;
    if ((recentLeft[i] as number) > 0) {
      keep[k] = 1;
      recentLeft[i] = (recentLeft[i] as number) - 1;
    }
  }
  named.reverse();

  // Rows, newest first. A gap is a stretch of revisions that may be folded.
  const rows: Row[] = [];
  const gap: number[] = [];
  const lastSeenInRun = new Int32Array(lineCount).fill(-1);
  const revisionRow = (k: number): Row => {
    const revision = revs[k] as Revision;
    const i = lineOf[k] as number;
    let mark: Mark = "tick";
    if (k === currentIndex) mark = "roundel";
    else if (forkPoints.has(revision.number)) mark = "ring";
    else if (revision.named) mark = "disc";
    else if (revision.number === last[i]) mark = "crossbar";
    return { kind: "revision", revision, lane: lane[i] === NO_LANE ? null : (lane[i] as number), mark, unresolved: isUnresolved[k] === 1 };
  };
  const flush = (): void => {
    if (gap.length === 0) return;
    if (opt.fold && gap.length >= opt.foldRun) {
      const run = rows.length;
      const hidden: number[] = [];
      let flagged = 0;
      let worst: "warn" | "fail" | null = null;
      for (const k of gap) {
        const i = lineOf[k] as number;
        const check = (revs[k] as Revision).check;
        if (lane[i] === NO_LANE && lastSeenInRun[i] !== run) {
          lastSeenInRun[i] = run;
          hidden.push(i);
        }
        if (check === "warn" || check === "fail") {
          flagged++;
          if (isUnresolved[k] === 1 && worst !== "fail") worst = check;
        }
      }
      hidden.sort((a, b) => a - b);
      let endedLines = 0;
      const undrawnLines: string[] = [];
      for (const i of hidden) {
        if (ended[i] === 1) endedLines++;
        else undrawnLines.push((lines[i] as Line).name);
      }
      rows.push({
        kind: "run",
        from: (revs[gap[gap.length - 1] as number] as Revision).number,
        to: (revs[gap[0] as number] as Revision).number,
        count: gap.length,
        endedLines,
        undrawnLines,
        flagged,
        worst,
      });
    } else {
      for (const k of gap) if (lane[lineOf[k] as number] !== NO_LANE) rows.push(revisionRow(k));
    }
    gap.length = 0;
  };
  for (let k = total - 1; k >= 0; k--) {
    if (keep[k] === 1) {
      flush();
      rows.push(revisionRow(k));
    } else {
      gap.push(k);
    }
  }
  flush();

  // The first revision of each calendar month, read from the timestamps as written.
  const months: { number: number; label: string }[] = [];
  const seenMonths = new Set<string>();
  let lastKey = "";
  for (let k = 0; k < total; k++) {
    const time = (revs[k] as Revision).time;
    if (typeof time !== "string" || time.length < 7) continue;
    const key = time.slice(0, 7);
    if (key === lastKey) continue;
    lastKey = key;
    if (seenMonths.has(key)) continue;
    seenMonths.add(key);
    const month = /^\d{4}-(\d{2})$/.exec(key);
    const label = month ? MONTHS[Number(month[1]) - 1] : undefined;
    if (label !== undefined) months.push({ number: (revs[k] as Revision).number, label });
  }

  let open = 0;
  for (let i = 1; i < lineCount; i++) if (ended[i] === 0) open++;
  const lineLayouts: LineLayout[] = lines.map((line, i) => ({
    id: line.id,
    name: line.name,
    parent: line.parent,
    forkedFrom: line.forkedFrom,
    ended: line.ended,
    first: first[i] as number,
    last: last[i] as number,
    visible: visible[i] === 1,
    lane: lane[i] === NO_LANE ? null : (lane[i] as number),
    color: visible[i] === 1 ? (color[i] as number) : null,
    onCurrentPath: onPath[i] === 1,
    overviewLane: overviewLane[i] === NO_LANE ? null : (overviewLane[i] as number),
  }));

  return {
    rows,
    lines: lineLayouts,
    currentPath,
    unresolved,
    stats: { total, lines: lineCount - 1, open, rows: rows.length, lanes, stubs },
    current: history.current,
    currentLine: (lines[currentLineIndex] as Line).id,
    oldest,
    newest,
    months,
    named,
    options: opt,
  };
}
