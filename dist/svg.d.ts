import type { Layout, OverviewOptions } from "./types.js";
/**
 * The diagram cell for one table row, as an SVG string. `rowIndex` is an index into `layout.rows`.
 * The cell is as wide as the lanes the layout needs and as tall as `rowHeight`.
 */
export declare function cellSvg(layout: Layout, rowIndex: number): string;
/**
 * The whole history on one strip, as an SVG string: revisions run left to right by number and every line is
 * drawn at its real length. Lines that have no lane in the diagram get the class `ov-old`. The lanes move
 * closer together when the strip is not tall enough for all of them.
 */
export declare function overviewSvg(layout: Layout, o: OverviewOptions): string;
