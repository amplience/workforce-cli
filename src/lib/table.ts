import ttyTable, {type Alignment, type Table} from 'tty-table'

// tty-table ships CJS-flavoured typings for its ESM entry, so under `nodenext` the
// default import is typed as the module namespace rather than the factory it is at runtime.
const createTable = ttyTable as unknown as typeof Table

type ColumnDef = {
  align?: Alignment
  autoWidth?: boolean
  label: string
  neverDrop?: boolean
  width?: number
}

type ActiveColumn = {col: ColumnDef; i: number; w: number}

function currentTerminalWidth(): number {
  return process.stdout.columns || Number(process.env.COLUMNS) || 80
}

// Temporarily widen the terminal view so tty-table renders at exactly `width`
// chars rather than scaling columns down to the physical terminal width.
function renderAtWidth(width: number, fn: () => string): string {
  const prev = process.stdout.columns
  process.stdout.columns = width
  try {
    return fn()
  } finally {
    process.stdout.columns = prev
  }
}

function fitColumns(
  columns: ColumnDef[],
  mappedRows: string[][],
  termWidth: number,
): {activeIndices: number[]; fittedDefs: Array<{align: Alignment; value: string; width: number}>; tableWidth: number} {
  const naturalWidth = (col: ColumnDef, i: number): number => {
    const lineWidth = (value: string): number => Math.max(...value.split('\n').map((line) => line.length))
    const widestValue = mappedRows.length > 0 ? Math.max(...mappedRows.map((row) => lineWidth(row[i] ?? ''))) : 0
    return Math.max(col.label.length, widestValue) + 2
  }

  let active: ActiveColumn[] = columns.map((col, i) => ({
    col,
    i,
    w: col.autoWidth ? naturalWidth(col, i) : (col.width ?? naturalWidth(col, i)),
  }))

  const renderedWidth = (): number => {
    let total = active.length + 3 // one border per column + trailing border + left margin
    for (const c of active) total += c.w
    return total
  }

  const dropRightmost = (): boolean => {
    for (let i = active.length - 1; i >= 0; i--) {
      if (!active[i].col.neverDrop && !active[i].col.autoWidth) {
        active = [...active.slice(0, i), ...active.slice(i + 1)]
        return true
      }
    }

    return false
  }

  // Prefer shrinking fixed-width columns before autoWidth ones
  const findShrinkTarget = (): ActiveColumn | undefined => {
    const shrinkable = active.filter((c) => c.w > 10)
    const fixedShrinkable = shrinkable.filter((c) => !c.col.autoWidth)
    const candidates = fixedShrinkable.length > 0 ? fixedShrinkable : shrinkable
    let best: ActiveColumn | undefined
    for (const c of candidates) {
      if (!best || c.w > best.w) best = c
    }

    return best
  }

  while (renderedWidth() > termWidth) {
    if (!dropRightmost()) break
  }

  while (renderedWidth() > termWidth) {
    const target = findShrinkTarget()
    if (!target) break
    const excess = renderedWidth() - termWidth
    active = active.map((c) => (c === target ? {...c, w: Math.max(10, c.w - excess)} : c))
  }

  return {
    activeIndices: active.map((c) => c.i),
    fittedDefs: active.map(({col, w}) => ({align: col.align ?? 'left', value: col.label, width: w})),
    tableWidth: renderedWidth(),
  }
}

export function renderTable<T>(columns: ColumnDef[], rows: T[], rowMapper: (item: T) => string[]): string {
  const mappedRows = rows.map((item) => rowMapper(item))
  const {activeIndices, fittedDefs, tableWidth} = fitColumns(columns, mappedRows, currentTerminalWidth())
  return renderAtWidth(tableWidth, () =>
    createTable(
      fittedDefs,
      mappedRows.map((row) => activeIndices.map((i) => ({align: columns[i]?.align ?? 'left', value: row[i] ?? ''}))),
    ).render(),
  )
}

export function renderKeyValueTable(title: string, rows: Array<[string, string]>): string {
  // tty-table fits the whole table to the terminal width, scaling every column
  // down proportionally when the content is too wide — which squashes the key
  // names when a value is long. To prevent that, pin the label (first) column to
  // the width of its widest key and cap the value column so the two always fit
  // within the terminal; long values then wrap instead of squashing the keys.
  const overhead = 6 // table margin, borders and column separators
  const terminalWidth = process.stdout.columns || Number(process.env.COLUMNS) || 80

  const labelWidth = Math.max(title.length, ...rows.map(([label]) => label.length)) + 2
  const longestValue = Math.max(1, ...rows.map(([, value]) => value.length))
  const cappedValueWidth = Math.max(20, terminalWidth - labelWidth - overhead)
  const valueWidth = Math.min(longestValue + 2, cappedValueWidth)

  const tableWidth = labelWidth + valueWidth + overhead
  return renderAtWidth(tableWidth, () =>
    createTable(
      [
        {align: 'left', value: title, width: labelWidth},
        {align: 'left', value: '', width: valueWidth},
      ],
      rows.map(([label, value]) => [
        {align: 'left', value: label},
        {align: 'left', value},
      ]),
    ).render(),
  )
}
