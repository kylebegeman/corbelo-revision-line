<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/lockup-dark.svg">
    <img src="docs/readme/lockup-light.svg" alt="Corbelo Revision Line" height="56">
  </picture>
</h1>

> [!NOTE]
> Archived on 2026-12-01. Corbelo no longer draws the revision line, and nothing uses this package. The code and the v0.1.0 release stay here as they were.

<p align="center">
  <strong>A part's revision history as a line diagram.</strong><br>
  No runtime dependencies, no CSS, no DOM. Runs in Node 22 or later and in browsers. MIT.
</p>

<p align="center">
  <a href="#install">Install</a> ·
  <a href="#use">Use</a> ·
  <a href="#styling-contract">Styling</a> ·
  <a href="#rules">Rules</a> ·
  <a href="#develop">Develop</a> ·
  <a href="#licence">Licence</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/history-dark.svg">
    <img src="docs/readme/history-light.svg" alt="A table of nine revisions, newest first. Three lines of work, Main, Snap lid and Vented, each run in a lane of their own beside it, and an overview strip of the whole history runs along the top." width="100%">
  </picture>
</p>

`corbelo-revision-line` lays out a part's revision history as a transit-style line diagram: one revision per table row, newest first, each line of work in a lane of its own.

It takes the revisions and the lines they are on, and returns the rows of the table as plain data, with a lane and a colour index for each line. Two functions draw from that result: the diagram cell for one row, and an overview strip of the whole history. Both return SVG as a string. You build the rest of the table yourself.

It is a port of the Corbelo design reference and is tested against it character for character. Where it knowingly differs is listed under [Differences from the reference](#differences-from-the-reference). It has no runtime dependencies, ships no CSS and no colours, does not touch the DOM, and runs in Node 22 or later and in browsers.

## Install

The built `dist/` folder is committed, so the package installs straight from a git tag with no build step:

```sh
npm install github:kylebegeman/corbelo-revision-line#v0.1.0
```

Where the build machine has no `git` program, install the tag's tarball instead. The lock file then holds a plain HTTPS address and a checksum:

```sh
npm install https://github.com/kylebegeman/corbelo-revision-line/archive/refs/tags/v0.1.0.tar.gz
```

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
| `lines` | Every line, the main line first, then in the order given. Each has `visible`, `lane` (a number, or `null` for a visible line drawn only as a stub), `color` (0 for the main line, 1 to 5 for another line with a lane, `null` for a line without one), `onCurrentPath`, `first`, `last` and `overviewLane`. |
| `currentPath` | The ids of the current revision's line and of each line it came from. |
| `unresolved` | The numbers of the unresolved revisions. |
| `stats` | `total` revisions, `lines` and `open` lines not counting the main line, `rows`, `lanes` the diagram needs, `drawn` lines that have a lane (the main line included) and `stubs`. |
| `months`, `named` | The first revision of each calendar month, and the named revisions, each with the id of its line. |
| `options` | The options used, defaults filled in. |

In a run row, `undrawnLines` holds the names of the open lines without a lane that have a revision inside the run, `endedLines` counts the ended ones, `flagged` counts warn and fail checks, and `worst` is the worst unresolved check or `null`.

`cellSvg(layout, rowIndex)` returns the diagram cell for `layout.rows[rowIndex]`. It is `rowHeight` tall and as wide as the lanes need: `pad * 2 + (lanes - 1) * pitch + 14`.

`stats.lanes` is at most `maxLanes`, except when the current revision's line is nested deeper than that. Then the diagram is one lane wider for each level, so size the column from `stats.lanes`.

`overviewSvg(layout, { width, height, windowFrom })` returns the strip. `height` defaults to 74. `windowFrom` is the oldest revision the table shows; the strip marks the window from there to the newest revision, and draws none when it is left out.

### Options

| Option | Default | Meaning |
| --- | --- | --- |
| `maxLanes` | 4 | Most lanes drawn side by side, the main line included. Only the current revision's line and the lines it came from may take more. |
| `foldRun` | 4 | A run of this many plain revisions or more folds into one row. |
| `fold` | `true` | Fold runs and hide old ended lines. With `false` every line takes part and nothing folds. |
| `recentWindow` | 45 | How long something old stays in a folded diagram, in revision numbers back from the newest. An ended line stays visible while its last revision is within this many, and a stub keeps the row it leaves from while that row is. |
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
| `c0` to `c5` | lines and marks | The colour index of the line. The main line has `c0`. |
| `cur` | lines and marks | Added beside the colour class when the line is on the current revision's path. |
| `tick` | `rect` | A plain revision. |
| `term` | `rect` | The crossbar: the last revision of a line. |
| `xch` | `circle` | The ring: a visible line starts at this revision. |
| `named` | `circle` | The disc: a named revision. |
| `here-o`, `here-i` | `circle` | The outer and inner circle of the roundel: the current revision. |
| `stub` | `path` | Beside `ln`: the stub for the lines without a lane that leave this revision. One for the row, with no colour class. Dash it in CSS. |
| `stubn` | `text` | The count beside the stub, such as `+2`. |
| `cx` | marks | In place of a colour class on the mark of a revision whose line has no lane. That mark sits at the right edge of the cell, off every line. |

In the overview:

| Class | On | Meaning |
| --- | --- | --- |
| `ov` | `svg` | The overview strip. |
| `ov-l` | `path` | A line, with `c0` to `c5` and `cur` when it has a lane in the diagram. |
| `ov-old` | `path` | Beside `ov-l`: a line that has no lane in the diagram. |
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
- Visible lines are the main line, open lines, lines whose last revision is within `recentWindow` of the newest, lines that hold a named revision, and the current revision's line with each line it came from. With `fold` off, every line is.
- At most `maxLanes` lanes are drawn. When more lines are alive at once than that, the current path gets its lanes first: the current revision's line and each line it came from. Then come lines that hold a named revision, then open lines, then ended lines, and in each group the line that changed last comes first. A line gets a lane only if its parent has one, and only if at no moment of its life more than `maxLanes - 1` lines beside the main line would be alive.
- The current path is never refused. Nested deeper than `maxLanes`, it takes one more lane for each level, and `stats.lanes` says how many the diagram needs.
- A visible line without a lane is a stub: a dashed mark with a count at the row where it leaves its parent. Several lines that leave the same revision share one mark. A line whose parent has no lane is not drawn at all.
- A stub keeps the row it leaves from while that row is within `recentWindow` of the newest revision. An older stub has no row of its own: its revisions are counted in the run rows they fall in, which name the line in `undrawnLines` or count it in `endedLines`.
- With `fold` on, a run of `foldRun` or more plain revisions becomes one run row. A shorter run shows its revisions that are on a lane.
- Never folded: the revision a line with a lane leaves its parent at, the first and last revision of each line with a lane, named revisions, the current revision and its neighbours on its own line, unresolved checks on lines with a lane, and the latest `recentOnPath` revisions on the current line and on each line it came from.
- Unresolved means a warn or fail on an open line with no later pass on that line.
- Marks, in order of precedence: roundel (current), ring (a visible line starts here), disc (named), crossbar (last revision of its line), tick (plain).
- A named revision keeps its row even when its line has no lane. That row has `lane: null`, and its mark sits at the right edge of the cell with the other lines passing.
- Colour follows the lane. The main line has colour 0. Another line with a lane takes the first of colours 1 to 5 that no line alive beside it has and that the line before it in its lane did not have, so two lines side by side, or one after another in a lane, do not match. Lines without a lane have no colour.
- There are five colours beside the main line's, and a line counts as beside another when it was alive at any time since the revision the other left its parent at. With four such lines, the one colour left may be the one the line before it in its lane had, and the new line takes that. With five or more, it shares a colour with one of them. So a repeat is possible: with six lanes or more, with a current path nested deeper than `maxLanes`, or with a line that leaves a revision much older than its own first.
- In the overview every line gets a lane of its own while any of 63 is free, and the current path always gets one. A line that gets none is left out of the strip. The lanes are 7 apart, or closer when the strip is not tall enough for the deepest of them. A named revision and the current revision sit at the height of their own line.

## Differences from the reference

The rows, lanes, colours, stats, cells and overview are the reference's, character for character, for every history the reference can lay out. The port takes more kinds of input, and differs in these places:

- **Revision numbers.** The reference numbers revisions from 1 without gaps. The port takes any whole numbers in any order. `recentWindow` counts back from the newest number, and a revision's place along the overview is by its number.
- **Bad input.** The reference trusts its input. The port checks it and throws a `RevisionLineError`.
- **Order of `undrawnLines`.** The reference lists the names in no fixed order. The port lists them in line order.
- **The overview window.** The reference always draws it. The port draws it only when `windowFrom` is given, and keeps it inside the history.
- **Months.** The reference reads a date. The port reads the year and month from the `time` string as written, and gives a revision without a readable time no month mark.
- **Names in the overview.** The port writes `&`, `<` and `>` in a name as text. The reference writes the name as it is.
- **Sizes that are not whole numbers.** With a `pitch`, `pad` or `rowHeight` that is not a whole number, the reference drops the fraction from positions across the cell and from the cell's size. The port keeps it.
- **A very deep current path.** The reference stops when the current path needs more than 64 lanes beyond `maxLanes`. The port keeps giving it lanes.

## Develop

```sh
npm run typecheck
npm test
npm run build
npm run check:dist
```

`dist/` is committed so that the package installs from a tag. After a change to `src/`, run `npm run build` and commit the result. `npm run check:dist` fails when `dist/` is not what `src/` builds to, and CI runs it.

The fixtures in `test/fixtures` hold histories with the rows, lanes, colours, stats and SVG that the Corbelo design reference gives for them. They are exported from the reference by a script that is not part of this repository.

## Licence

MIT. See [LICENSE](LICENSE).
