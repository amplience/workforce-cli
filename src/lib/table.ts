import createTable from 'tty-table'

type ColumnDef = {
  align?: 'center' | 'left' | 'right'
  label: string
  width?: number
}

export function renderTable<T>(columns: ColumnDef[], rows: T[], rowMapper: (item: T) => string[]): string {
  const table = createTable(
    columns.map(({align = 'left', label, width}) => ({align, value: label, ...(width !== undefined && {width})})),
    rows.map((item) => rowMapper(item).map((value, i) => ({align: columns[i]?.align ?? 'left', value}))),
  )
  return table.render()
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
  const valueWidth = Math.min(longestValue + 2, Math.max(20, terminalWidth - labelWidth - overhead))

  const table = createTable(
    [
      {align: 'left', value: title, width: labelWidth},
      {align: 'left', value: '', width: valueWidth},
    ],
    rows.map(([label, value]) => [
      {align: 'left', value: label},
      {align: 'left', value},
    ]),
  )
  return table.render()
}
