import createTable from 'tty-table'

type ColumnDef = {
  align?: 'center' | 'left' | 'right'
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
): {activeIndices: number[]; fittedDefs: Array<{align: string; value: string; width: number}>; tableWidth: number} {
  const naturalWidth = (col: ColumnDef, i: number): number => {
    const widestValue = mappedRows.length > 0 ? Math.max(...mappedRows.map((row) => (row[i] ?? '').length)) : 0
    return Math.max(col.label.length, widestValue) + 2
  }

  let active: ActiveColumn[] = columns.map((col, i) => ({
    col,
    i,
    w: col.autoWidth ? naturalWidth(col, i) : (col.width ?? naturalWidth(col, i)),
  }))

  const renderedWidth = (): number => {
    const columnWidths = active.reduce((sum, c) => sum + c.w, 0)
    const columnBorders = active.length
    const trailingBorder = 1
    const leftMargin = 2
    return columnWidths + columnBorders + trailingBorder + leftMargin
  }

  const dropRightmostDroppableColumn = (): boolean => {
    const indexFromRight = [...active].reverse().findIndex((c) => !c.col.neverDrop && !c.col.autoWidth)
    if (indexFromRight === -1) return false
    const dropIndex = active.length - 1 - indexFromRight
    active = [...active.slice(0, dropIndex), ...active.slice(dropIndex + 1)]
    return true
  }

  const shrinkLabelColumn = (excess: number): void => {
    const labelIndex = active.findIndex((c) => c.col.label === 'Label' && !c.col.autoWidth)
    if (labelIndex !== -1) {
      active = active.map((c, i) => (i === labelIndex ? {...c, w: Math.max(10, c.w - excess)} : c))
    }
  }

  while (renderedWidth() > termWidth) {
    if (!dropRightmostDroppableColumn()) break
  }

  const overflow = renderedWidth() - termWidth
  if (overflow > 0) {
    shrinkLabelColumn(overflow)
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

export function renderKeyValueTable(
  title: string,
  rows: Array<[string, string]>,
  options?: {noWrapLabels?: string[]},
): string {
  const noWrapLabels = options?.noWrapLabels ?? ['ID']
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

  // Ensure rows whose labels are in noWrapLabels (e.g. 'ID') are never wrapped
  const longestNoWrapValue = Math.max(
    0,
    ...rows.filter(([label]) => noWrapLabels.includes(label)).map(([, value]) => value.length + 2),
  )

  const valueWidth = Math.max(longestNoWrapValue, Math.min(longestValue + 2, cappedValueWidth))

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
