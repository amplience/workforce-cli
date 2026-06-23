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
  const table = createTable(
    [
      {align: 'left', value: title},
      {align: 'left', value: ''},
    ],
    rows.map(([label, value]) => [
      {align: 'left', value: label},
      {align: 'left', value},
    ]),
  )
  return table.render()
}
