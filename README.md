# corbelo-revision-line

Lays out a part's revision history as a transit-style line diagram: one revision per table row, newest first, each line of work in a lane of its own.

It takes the revisions and the lines they are on, and returns the rows of the table as plain data, with a lane and a colour index for each line. Two functions draw from that result: the diagram cell for one row, and an overview strip of the whole history. Both return SVG as a string. You build the rest of the table yourself.

It is a port of the Corbelo design reference and is tested against it character for character. It has no runtime dependencies, ships no CSS and no colours, does not touch the DOM, and runs in Node 22 or later and in browsers.

## Install

The package is built from source. From a checkout:

```sh
npm install
npm run build
npm pack
```

`npm pack` writes `corbelo-revision-line-0.1.0.tgz`, which another project installs with `npm install ./corbelo-revision-line-0.1.0.tgz`.

## Use

```ts
import { cellSvg, layout, overviewSvg } from "corbelo-revision-line";

const result = layout({
  current: 3,
  lines: [
    { id: "main", name: "Main", parent: null, forkedFrom: null, ended: false },
    { id: "lid", name: "Snap lid", parent: "main", forkedFrom: 2, ended: false },
  ],
  revisions: [
    { number: 1, line: "main", parent: null, check: "pass", time: "2026-11-02T10:40:00Z" },
    { number: 2, line: "main", parent: 1, check: "warn", named: "Fits the rail" },
    { number: 3, line: "lid", parent: 2, check: "pass" },
  ],
});
const cells = result.rows.map((_, i) => cellSvg(result, i)); // one SVG string per table row
const strip = overviewSvg(result, { width: 640, windowFrom: 1 });
```

### Input

| Field | Meaning |
| --- | --- |
| `revisions[].number` | A whole number, unique in the history. A later revision has a higher number. Gaps are allowed, and the array may be in any order. |
| `revisions[].line` | The id of the line the revision is on. |
| `revisions[].parent` | The revision it was made from, or `null` for the first. It must exist. |
| `revisions[].named` | Optional. A name given to the revision. |
| `revisions[].check` | Optional. `"pass"`, `"warn"`, `"fail"` or `"not_measured"`. |
| `revisions[].time` | Optional. ISO 8601. Only the year and month are read, as written, for the month marks of the overview. |
| `lines[].parent` | The id of the line this one left. Exactly one line has `null`: the main line. |
| `lines[].forkedFrom` | The revision on the parent line where this line left it. `null` for the main line. |
| `lines[].ended` | `true` once no more revisions are expected on the line. |
| `current` | The number of the revision the person is on. |

### Result

`layout` returns plain data that can be turned into JSON and back.

| Field | Meaning |
| --- | --- |
| `rows` | The table rows, newest first. A row is `{ kind: "revision", revision, lane, mark, unresolved }` or `{ kind: "run", from, to, count, endedLines, undrawnLines, flagged, worst }`. |
| `lines` | Every line, the main line first, then in the order given. Each has `visible`, `lane` (a number, or `null` for a visible line drawn only as a stub), `color` (0 to 5 for a visible line), `onCurrentPath`, `first`, `last` and `overviewLane`. |
| `currentPath` | The ids of the current revision's line and of each line it came from. |
| `unresolved` | The numbers of the unresolved revisions. |
| `stats` | `total` revisions, `lines` and `open` lines not counting the main line, `rows`, `lanes` and `stubs`. |
| `months`, `named` | The first revision of each calendar month, and the named revisions. |
| `options` | The options used, defaults filled in. |

In a run row, `undrawnLines` holds the names of the open lines without a lane that have a revision inside the run, `endedLines` counts the ended ones, `flagged` counts warn and fail checks, and `worst` is the worst unresolved check or `null`.

`cellSvg(layout, rowIndex)` returns the diagram cell for `layout.rows[rowIndex]`. It is `rowHeight` tall and as wide as the lanes need: `pad * 2 + (lanes - 1) * pitch + 14`.

`overviewSvg(layout, { width, height, windowFrom })` returns the strip. `height` defaults to 74. `windowFrom` is the oldest revision the table shows; the strip marks the window from there to the newest revision, and draws none when it is left out.

### Options

| Option | Default | Meaning |
| --- | --- | --- |
| `maxLanes` | 4 | Most lanes drawn side by side, the main line included. |
| `foldRun` | 4 | A run of this many plain revisions or more folds into one row. |
| `fold` | `true` | Fold runs and hide old ended lines. With `false` every line takes part and nothing folds. |
| `recentWindow` | 45 | An ended line stays visible while its last revision is within this many of the newest. |
| `recentOnPath` | 5 | The latest revisions always shown on the current line and on each line it came from. |
| `pitch` | 16 | Distance between two lanes. |
| `pad` | 13 | Distance from the left edge to the main line. |
| `rowHeight` | 28 | Height of one table row. |

### Errors

`layout` throws a `RevisionLineError` with a `code` and a message that names the line or revision at fault: `no_main_line`, `multiple_main_lines`, `duplicate_line`, `unknown_parent_line`, `line_cycle`, `empty_line`, `invalid_fork`, `invalid_revision_number`, `duplicate_revision`, `unknown_line`, `unknown_parent`, `unknown_current`, `invalid_option`. `cellSvg` throws `unknown_row` for an index that is not a row.

## Styling contract

The SVG carries class names and geometry only. Your CSS gives it stroke, fill and type. The one presentation attribute it sets is `stroke-dasharray="2 4"` on the lines that pass through a folded run.

In a cell:

| Class | On | Meaning |
| --- | --- | --- |
| `gr` | `svg` | A diagram cell. |
| `ln` | `path` | The stroke of a line: a vertical run, or the bend where a line leaves its parent. |
| `ln-in` | `path` | The same path again, for an inner stroke drawn over `ln`. |
| `halo` | `path` | The same vertical run, drawn first, for a wider stroke in the background colour. |
| `c0` to `c5` | lines and marks | The colour index of the line. |
| `cur` | lines and marks | Added beside the colour class when the line is on the current revision's path. |
| `tick` | `rect` | A plain revision. |
| `term` | `rect` | The crossbar: the last revision of a line. |
| `xch` | `circle` | The ring: a visible line starts at this revision. |
| `named` | `circle` | The disc: a named revision. |
| `here-o`, `here-i` | `circle` | The outer and inner circle of the roundel: the current revision. |
| `stub` | `path` | Beside `ln`: the stub of a line that has no lane. Dash it in CSS. |
| `stubn` | `text` | The count beside a stub, such as `+2`. |

In the overview:

| Class | On | Meaning |
| --- | --- | --- |
| `ov` | `svg` | The overview strip. |
| `ov-l` | `path` | A line, with `c0` to `c5` and `cur` when it is in the diagram. |
| `ov-old` | `path` | Beside `ov-l`: a line that is not in the diagram. |
| `ov-main` | `path` | Beside `ov-l`: the main line. |
| `ov-end` | `path` | The end mark of an ended line. |
| `ov-grid` | `path` | The grid line at the first revision of a month. |
| `ov-m` | `text` | The month's short English name. |
| `ov-n` | `text` | The label of a named revision: the first word of the name and the number. |
| `ov-win` | `rect` | The window the table shows. |

The overview also uses `named`, `here-o` and `here-i` for its marks.

## Rules

- Lane 0 is the main line. It never moves.
- A new line takes the free lane nearest its parent's and keeps it for life. A lane is free again after the line that held it has ended.
- A line bends once, where it leaves its parent. It never rejoins: there are no merges.
- At most `maxLanes` lanes are drawn. A line that would need another is a dashed stub with a count at the row where it leaves its parent. A line whose parent has no lane is not drawn at all.
- Visible lines are the main line, open lines, lines whose last revision is within `recentWindow` of the newest, and the current revision's line with each line it came from.
- With `fold` on, a run of `foldRun` or more plain revisions becomes one run row. A shorter run shows its revisions that are on a lane.
- Never folded: the revision a visible line leaves its parent at, the first and last revision of each line on a lane, named revisions, the current revision and its neighbours on its own line, unresolved checks on lines with a lane, and the latest `recentOnPath` revisions on the current line and on each line it came from.
- Unresolved means a warn or fail on an open line with no later pass on that line.
- Marks, in order of precedence: roundel (current), ring (a visible line starts here), disc (named), crossbar (last revision of its line), tick (plain).
- A revision that is never folded keeps its row even when its line has no lane. That row has `lane: null`, and its cell shows the other lines passing but no mark.
- Colour indexes go to the visible lines in order, the main line first, and repeat after six.
- In the overview every line gets a lane of its own while any of 63 is free. A line that gets none is left out of the strip.

## Develop

```sh
npm run typecheck
npm test
npm run build
```

The fixtures in `test/fixtures` hold histories with the rows, lanes, colours, stats and SVG that the Corbelo design reference gives for them.

## Licence

MIT. See [LICENSE](LICENSE).
