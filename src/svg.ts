import { RevisionLineError } from "./errors.js";
import { escapeText, fixed1, float, whole } from "./format.js";
import type { Layout, LineLayout, OverviewOptions } from "./types.js";

/** Lookups worked out once for a layout and kept while the layout object lives. */
interface Lookups {
  visible: LineLayout[];
  byId: Map<string, LineLayout>;
  /** Per revision number, how many visible lines without a lane leave their parent there. */
  stubsAt: Map<number, number>;
}

const lookups = new WeakMap<Layout, Lookups>();

function lookupsOf(layout: Layout): Lookups {
  let found = lookups.get(layout);
  if (!found) {
    const visible = layout.lines.filter((line) => line.visible);
    const byId = new Map(layout.lines.map((line) => [line.id, line]));
    const stubsAt = new Map<number, number>();
    for (const line of visible) {
      if (line.lane === null && line.forkedFrom !== null) stubsAt.set(line.forkedFrom, (stubsAt.get(line.forkedFrom) ?? 0) + 1);
    }
    found = { visible, byId, stubsAt };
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
  const { visible, byId, stubsAt } = lookupsOf(layout);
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
    for (const line of visible) {
      if (line.lane === null) continue;
      const end = line.last + (line.parent === null && !line.ended ? 1 : 0);
      if ((line.forkedFrom ?? -Infinity) < row.from && row.to < end) vertical(line.lane, top, bottom, lineClass(line), true);
    }
    return `${open}${verticals.join("")}</svg>`;
  }

  const n = row.revision.number;
  const own = byId.get(row.revision.line);
  const lane = row.lane;
  for (const line of visible) {
    if (line === own) continue;
    if (line.lane === null) {
      if (lane !== null && line.forkedFrom === n) {
        const reach = pad + (lanes - 1) * pitch + 9;
        elbows.push(`<path class="ln stub ${lineClass(line)}" d="M${x(lane)} ${middle}H${reach}"/>`);
        marks.push(`<text class="stubn" x="${reach + 3}" y="${float(mid + 3.5)}">+${stubsAt.get(n) ?? 0}</text>`);
      }
      continue;
    }
    if ((line.forkedFrom ?? -Infinity) < n && n < line.last) {
      vertical(line.lane, top, bottom, lineClass(line), false);
    } else if (lane !== null && line.forkedFrom === n) {
      const at = pad + line.lane * pitch;
      const side = line.lane > lane ? 1 : -1;
      const d = `d="M${x(lane)} ${middle}H${at - 7 * side}Q${at} ${middle} ${at} ${float(mid - 7)}V0"`;
      elbows.push(`<path class="ln ${lineClass(line)}" ${d}/>`, `<path class="ln-in ${lineClass(line)}" ${d}/>`);
    }
  }
  // A revision whose line has no lane keeps its row, with the other lines passing, but gets no mark.
  if (own !== undefined && lane !== null) {
    const cls = lineClass(own);
    const up = n < own.last;
    const down = n > own.first || own.forkedFrom !== null;
    if (up || down) vertical(lane, up ? top : middle, down ? bottom : middle, cls, false);
    const at = pad + lane * pitch;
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
  }
  return `${open}${elbows.join("")}${verticals.join("")}${marks.join("")}</svg>`;
}

/**
 * The whole history on one strip, as an SVG string: revisions run left to right by number and every line is
 * drawn at its real length. Lines that are not in the diagram get the class `ov-old`.
 */
export function overviewSvg(layout: Layout, o: OverviewOptions): string {
  const height = o.height ?? 74;
  const width = o.width;
  if (typeof width !== "number" || !Number.isFinite(width) || width <= 0) throw new RevisionLineError("invalid_option", `The overview width must be a number above 0, not ${String(width)}.`);
  if (typeof height !== "number" || !Number.isFinite(height) || height <= 0) throw new RevisionLineError("invalid_option", `The overview height must be a number above 0, not ${String(height)}.`);
  const { oldest, newest } = layout;
  const span = newest - oldest;
  const x = (n: number): number => 10 + (span === 0 ? 0 : ((width - 20) * (n - oldest)) / span);
  const y = (lane: number): number => 30 + lane * 7;
  const { byId } = lookupsOf(layout);
  const out: string[] = [];

  for (const month of layout.months) {
    const at = x(month.number);
    out.push(`<path class="ov-grid" d="M${fixed1(at)} 18V${whole(height - 12)}"/><text class="ov-m" x="${fixed1(at + 4)}" y="${whole(height - 2)}">${month.label}</text>`);
  }
  if (o.windowFrom !== undefined) {
    const from = x(Math.min(Math.max(o.windowFrom, oldest), newest));
    out.push(`<rect class="ov-win" x="${fixed1(from)}" y="14" width="${fixed1(x(newest) - from + 6)}" height="${whole(height - 28)}" rx="3"/>`);
  }
  // Lines that are not in the diagram go first, so the lines that are sit on top of them.
  for (const shown of [false, true]) {
    for (const line of layout.lines) {
      if (line.parent === null || line.visible !== shown || line.forkedFrom === null) continue;
      const lane = line.overviewLane;
      const parentLane = byId.get(line.parent)?.overviewLane ?? null;
      if (lane === null || parentLane === null) continue;
      const cls = shown ? `ov-l ${lineClass(line)}` : "ov-l ov-old";
      const from = x(line.forkedFrom);
      const to = fixed1(Math.max(from + 4, x(line.last)));
      out.push(`<path class="${cls}" d="M${fixed1(from)} ${y(parentLane)}L${fixed1(from + 3)} ${y(lane)}H${to}"/>`);
      if (line.ended) out.push(`<path class="${cls} ov-end" d="M${to} ${whole(y(lane) - 3.5)}v7"/>`);
    }
  }
  const main = layout.lines[0];
  if (main !== undefined) out.push(`<path class="ov-l ov-main ${lineClass(main)}" d="M${fixed1(x(oldest))} ${y(0)}H${fixed1(x(main.last))}"/>`);
  for (const named of layout.named) {
    const at = x(named.number);
    const label = `${named.name.split(" ")[0] ?? ""} · r${named.number}`;
    out.push(`<circle class="named" cx="${fixed1(at)}" cy="${y(0)}" r="4"/><text class="ov-n" x="${fixed1(at - 4)}" y="12">${escapeText(label)}</text>`);
  }
  const currentLane = byId.get(layout.currentLine)?.overviewLane ?? null;
  if (currentLane !== null) {
    const at = fixed1(x(layout.current));
    out.push(`<circle class="here-o" cx="${at}" cy="${y(currentLane)}" r="5.5"/><circle class="here-i" cx="${at}" cy="${y(currentLane)}" r="2"/>`);
  }
  const w = whole(width);
  const h = whole(height);
  return `<svg class="ov" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${out.join("")}</svg>`;
}
