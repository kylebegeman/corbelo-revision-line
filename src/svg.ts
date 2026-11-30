import { RevisionLineError } from "./errors.js";
import { escapeText, fixed1, float, whole } from "./format.js";
import type { Layout, LineLayout, OverviewOptions } from "./types.js";

/** Lookups worked out once for a layout and kept while the layout object lives. */
interface Lookups {
  /** The visible lines that have a lane, in line order. */
  laned: LineLayout[];
  byId: Map<string, LineLayout>;
  /** Per revision number, how many visible lines without a lane leave their parent there. */
  stubsAt: Map<number, number>;
}

const lookups = new WeakMap<Layout, Lookups>();

function lookupsOf(layout: Layout): Lookups {
  let found = lookups.get(layout);
  if (!found) {
    const laned: LineLayout[] = [];
    const byId = new Map(layout.lines.map((line) => [line.id, line]));
    const stubsAt = new Map<number, number>();
    for (const line of layout.lines) {
      if (!line.visible) continue;
      if (line.lane !== null) laned.push(line);
      else if (line.forkedFrom !== null) stubsAt.set(line.forkedFrom, (stubsAt.get(line.forkedFrom) ?? 0) + 1);
    }
    found = { laned, byId, stubsAt };
    lookups.set(layout, found);
  }
  return found;
}

/** The colour class of a line, with `cur` when it is on the current revision's path. */
function lineClass(line: LineLayout): string {
  return `c${line.color ?? 0}${line.onCurrentPath ? " cur" : ""}`;
}

/**
 * The diagram cell for one table row, as an SVG string. `rowIndex` is an index into `layout.rows`.
 * The cell is as wide as the lanes the layout needs and as tall as `rowHeight`.
 */
export function cellSvg(layout: Layout, rowIndex: number): string {
  const row = layout.rows[rowIndex];
  if (row === undefined) throw new RevisionLineError("unknown_row", `There is no row ${String(rowIndex)}. The layout has ${layout.rows.length} rows.`);
  const { laned, byId, stubsAt } = lookupsOf(layout);
  const { pitch, pad, rowHeight } = layout.options;
  const lanes = layout.stats.lanes;
  const width = pad * 2 + (lanes - 1) * pitch + 14;
  const mid = rowHeight / 2;
  const top = "0";
  const bottom = String(rowHeight);
  const middle = float(mid);
  const x = (lane: number): string => String(pad + lane * pitch);
  const open = `<svg class="gr" width="${width}" height="${rowHeight}" viewBox="0 0 ${width} ${rowHeight}">`;
  const elbows: string[] = [];
  const verticals: string[] = [];
  const marks: string[] = [];
  const vertical = (lane: number, y0: string, y1: string, cls: string, dashed: boolean): void => {
    const d = `d="M${x(lane)} ${y0}V${y1}"`;
    verticals.push(`<path class="halo" ${d}/><path class="ln ${cls}"${dashed ? ' stroke-dasharray="2 4"' : ""} ${d}/><path class="ln-in ${cls}" ${d}/>`);
  };

  if (row.kind === "run") {
    for (const line of laned) {
      if (line.lane === null) continue;
      const end = line.last + (line.parent === null && !line.ended ? 1 : 0);
      if ((line.forkedFrom ?? -Infinity) < row.from && row.to < end) vertical(line.lane, top, bottom, lineClass(line), true);
    }
    return `${open}${verticals.join("")}</svg>`;
  }

  const n = row.revision.number;
  const own = byId.get(row.revision.line);
  const lane = row.lane;
  const edge = pad + (lanes - 1) * pitch + 9;
  const stubs = stubsAt.get(n) ?? 0;
  if (stubs > 0 && lane !== null) {
    // One stub for every line without a lane that leaves here, with how many they are.
    elbows.push(`<path class="ln stub" d="M${x(lane)} ${middle}H${edge}"/>`);
    marks.push(`<text class="stubn" x="${edge + 3}" y="${float(mid + 3.5)}">+${stubs}</text>`);
  }
  for (const line of laned) {
    if (line === own || line.lane === null) continue;
    if ((line.forkedFrom ?? -Infinity) < n && n < line.last) {
      vertical(line.lane, top, bottom, lineClass(line), false);
    } else if (lane !== null && line.forkedFrom === n) {
      const at = pad + line.lane * pitch;
      const side = line.lane > lane ? 1 : -1;
      const d = `d="M${x(lane)} ${middle}H${at - 7 * side}Q${at} ${middle} ${at} ${float(mid - 7)}V0"`;
      elbows.push(`<path class="ln ${lineClass(line)}" ${d}/>`, `<path class="ln-in ${lineClass(line)}" ${d}/>`);
    }
  }
  // A revision whose line has no lane has its mark at the edge of the cell, off every line.
  let at = edge;
  let cls = "cx";
  if (own !== undefined && lane !== null) {
    const up = n < own.last;
    const down = n > own.first || own.forkedFrom !== null;
    at = pad + lane * pitch;
    cls = lineClass(own);
    if (up || down) vertical(lane, up ? top : middle, down ? bottom : middle, cls, false);
  }
  switch (row.mark) {
    case "roundel":
      marks.push(`<circle class="here-o" cx="${at}" cy="${middle}" r="7"/><circle class="here-i" cx="${at}" cy="${middle}" r="2.6"/>`);
      break;
    case "ring":
      marks.push(`<circle class="xch" cx="${at}" cy="${middle}" r="4.6"/>`);
      break;
    case "disc":
      marks.push(`<circle class="named" cx="${at}" cy="${middle}" r="4.6"/>`);
      break;
    case "crossbar":
      marks.push(`<rect class="term ${cls}" x="${float(at - 6.5)}" y="${float(mid - 1.7)}" width="13" height="3.4" rx="0.6"/>`);
      break;
    case "tick":
      marks.push(`<rect class="tick ${cls}" x="${at + 1}" y="${float(mid - 1.5)}" width="6" height="3" rx="0.5"/>`);
      break;
  }
  return `${open}${elbows.join("")}${verticals.join("")}${marks.join("")}</svg>`;
}

/**
 * The whole history on one strip, as an SVG string: revisions run left to right by number and every line is
 * drawn at its real length. Lines that have no lane in the diagram get the class `ov-old`. The lanes move
 * closer together when the strip is not tall enough for all of them.
 */
export function overviewSvg(layout: Layout, o: OverviewOptions): string {
  const height = o.height ?? 74;
  const width = o.width;
  if (typeof width !== "number" || !Number.isFinite(width) || width <= 0) throw new RevisionLineError("invalid_option", `The overview width must be a number above 0, not ${String(width)}.`);
  if (typeof height !== "number" || !Number.isFinite(height) || height <= 0) throw new RevisionLineError("invalid_option", `The overview height must be a number above 0, not ${String(height)}.`);
  const { oldest, newest } = layout;
  const span = newest - oldest;
  const x = (n: number): number => 10 + (span === 0 ? 0 : ((width - 20) * (n - oldest)) / span);
  const { byId } = lookupsOf(layout);
  let deepest = 0;
  for (const line of layout.lines) if (line.overviewLane !== null && line.overviewLane > deepest) deepest = line.overviewLane;
  const step = Math.min(7, (height - 16 - 30) / (deepest === 0 ? 1 : deepest));
  const y = (lane: number): number => 30 + lane * step;
  const out: string[] = [];

  for (const month of layout.months) {
    const at = x(month.number);
    out.push(`<path class="ov-grid" d="M${fixed1(at)} 18V${whole(height - 12)}"/><text class="ov-m" x="${fixed1(at + 4)}" y="${whole(height - 2)}">${month.label}</text>`);
  }
  if (o.windowFrom !== undefined) {
    const from = x(Math.min(Math.max(o.windowFrom, oldest), newest));
    out.push(`<rect class="ov-win" x="${fixed1(from)}" y="14" width="${fixed1(x(newest) - from + 6)}" height="${whole(height - 28)}" rx="3"/>`);
  }
  // Lines without a lane in the diagram go first, so the lines that have one sit on top of them.
  for (const shown of [false, true]) {
    for (const line of layout.lines) {
      if (line.parent === null || (line.color !== null) !== shown || line.forkedFrom === null) continue;
      const lane = line.overviewLane;
      const parentLane = byId.get(line.parent)?.overviewLane ?? null;
      if (lane === null || parentLane === null) continue;
      const cls = shown ? `ov-l ${lineClass(line)}` : "ov-l ov-old";
      const from = x(line.forkedFrom);
      const to = fixed1(Math.max(from + 4, x(line.last)));
      out.push(`<path class="${cls}" d="M${fixed1(from)} ${fixed1(y(parentLane))}L${fixed1(from + 3)} ${fixed1(y(lane))}H${to}"/>`);
      if (line.ended) out.push(`<path class="${cls} ov-end" d="M${to} ${fixed1(y(lane) - 3.5)}v7"/>`);
    }
  }
  const main = layout.lines[0];
  if (main !== undefined) out.push(`<path class="ov-l ov-main ${lineClass(main)}" d="M${fixed1(x(oldest))} ${fixed1(y(0))}H${fixed1(x(main.last))}"/>`);
  for (const named of layout.named) {
    const at = x(named.number);
    const label = `${named.name.split(" ")[0] ?? ""} · r${named.number}`;
    const cy = fixed1(y(byId.get(named.line)?.overviewLane ?? 0));
    out.push(`<circle class="named" cx="${fixed1(at)}" cy="${cy}" r="4"/><text class="ov-n" x="${fixed1(at - 4)}" y="12">${escapeText(label)}</text>`);
  }
  const at = fixed1(x(layout.current));
  const cy = fixed1(y(byId.get(layout.currentLine)?.overviewLane ?? 0));
  out.push(`<circle class="here-o" cx="${at}" cy="${cy}" r="5.5"/><circle class="here-i" cx="${at}" cy="${cy}" r="2"/>`);
  const w = whole(width);
  const h = whole(height);
  return `<svg class="ov" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${out.join("")}</svg>`;
}
