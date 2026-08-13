import {afterEach, beforeEach, describe, expect, it} from 'vitest'

import {renderKeyValueTable, renderTable} from './table.js'

// Representative base64 global ID (~64 chars, typical production length)
const LONG_ID = 'Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOmdlbmVyYWwtcHVycG9zZQ=='

describe('table', () => {
  const columns = [
    {autoWidth: true, label: 'ID', neverDrop: true},
    {autoWidth: true, label: 'Label', width: 20},
    {label: 'Status', width: 14},
    {label: 'Created', width: 26},
    {label: 'Updated', width: 26},
  ]

  const row = {
    created: '2026-01-01T00:00:00.000Z',
    id: LONG_ID,
    label: 'My Item',
    status: 'ACTIVE',
    updated: '2026-01-02T00:00:00.000Z',
  }
  const rowMapper = (r: typeof row) => [r.id, r.label, r.status, r.created, r.updated]

  describe('renderTable', () => {
    let savedColumns: string | undefined

    beforeEach(() => {
      savedColumns = process.env.COLUMNS
    })

    afterEach(() => {
      process.env.COLUMNS = savedColumns
    })

    it('shows all columns on a wide terminal', () => {
      process.env.COLUMNS = '200'
      expect(renderTable(columns, [row], rowMapper)).toMatchInlineSnapshot(`
        "
          ┌──────────────────────────────────────────────────────────────────┬─────────┬──────────────┬──────────────────────────┬──────────────────────────┐
          │                                ID                                │  Label  │    Status    │         Created          │         Updated          │
          ├──────────────────────────────────────────────────────────────────┼─────────┼──────────────┼──────────────────────────┼──────────────────────────┤
          │ Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOmdlbmVyYWwtcHVycG9zZQ== │ My Item │ ACTIVE       │ 2026-01-01T00:00:00.000Z │ 2026-01-02T00:00:00.000Z │
          └──────────────────────────────────────────────────────────────────┴─────────┴──────────────┴──────────────────────────┴──────────────────────────┘"
      `)
    })

    it('drops non-keep columns right-to-left on a medium terminal', () => {
      process.env.COLUMNS = '120'
      const output = renderTable(columns, [row], rowMapper)
      expect(output).toContain('Label')
      expect(output).toContain(LONG_ID)
      expect(output).toMatchInlineSnapshot(`
        "
          ┌──────────────────────────────────────────────────────────────────┬─────────┬──────────────┐
          │                                ID                                │  Label  │    Status    │
          ├──────────────────────────────────────────────────────────────────┼─────────┼──────────────┤
          │ Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOmdlbmVyYWwtcHVycG9zZQ== │ My Item │ ACTIVE       │
          └──────────────────────────────────────────────────────────────────┴─────────┴──────────────┘"
      `)
    })

    it('drops all droppable columns and shrinks Label on a narrow terminal', () => {
      process.env.COLUMNS = '80'
      const output = renderTable(columns, [row], rowMapper)
      expect(output).not.toContain('Status')
      expect(output).not.toContain('Created')
      expect(output).not.toContain('Updated')
      expect(output).toContain(LONG_ID)
    })

    it('shrinks ID column to fit on an extremely narrow terminal', () => {
      process.env.COLUMNS = '40'
      const output = renderTable(columns, [row], rowMapper)
      expect(output).toMatchInlineSnapshot(`
        "
          ┌──────────────────────────┬─────────┐
          │            ID            │  Label  │
          ├──────────────────────────┼─────────┤
          │ Q29udGVudEdlbmVyYXRpb25C │ My Item │
          │ cmllZlRlbXBsYXRlOmdlbmVy │         │
          │ YWwtcHVycG9zZQ==         │         │
          └──────────────────────────┴─────────┘"
      `)
    })

    it('renders an empty table when there are no rows', () => {
      process.env.COLUMNS = '200'
      expect(renderTable(columns, [], rowMapper)).toMatchInlineSnapshot(`
        "
          ┌────┬───────┬──────────────┬──────────────────────────┬──────────────────────────┐
          │ ID │ Label │    Status    │         Created          │         Updated          │
          ├────┼───────┼──────────────┼──────────────────────────┼──────────────────────────┤
          └────┴───────┴──────────────┴──────────────────────────┴──────────────────────────┘"
      `)
    })
  })

  describe('renderKeyValueTable', () => {
    let savedColumns: string | undefined

    beforeEach(() => {
      savedColumns = process.env.COLUMNS
    })

    afterEach(() => {
      process.env.COLUMNS = savedColumns
    })

    it('wraps ID to fit table within narrow terminal', () => {
      process.env.COLUMNS = '80'
      const rows: Array<[string, string]> = [
        ['ID', LONG_ID],
        ['Label', 'My Item'],
        ['Description', 'A short description'],
      ]
      const output = renderKeyValueTable('Resource', rows)
      expect(output).toMatchInlineSnapshot(`
        "
          ┌─────────────┬─────────────────────────────────────────────────────────────┐
          │  Resource   │                                                             │
          ├─────────────┼─────────────────────────────────────────────────────────────┤
          │ ID          │ Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOmdlbmVyYWwtcHVycG9 │
          │             │ zZQ==                                                       │
          ├─────────────┼─────────────────────────────────────────────────────────────┤
          │ Label       │ My Item                                                     │
          ├─────────────┼─────────────────────────────────────────────────────────────┤
          │ Description │ A short description                                         │
          └─────────────┴─────────────────────────────────────────────────────────────┘"
      `)
    })

    it('wraps both ID and long values to fit within narrow terminal', () => {
      process.env.COLUMNS = '80'
      const longDescription = 'A'.repeat(120)
      const rows: Array<[string, string]> = [
        ['ID', LONG_ID],
        ['Description', longDescription],
      ]
      const output = renderKeyValueTable('Resource', rows)
      expect(output).toMatchInlineSnapshot(`
        "
          ┌─────────────┬─────────────────────────────────────────────────────────────┐
          │  Resource   │                                                             │
          ├─────────────┼─────────────────────────────────────────────────────────────┤
          │ ID          │ Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOmdlbmVyYWwtcHVycG9 │
          │             │ zZQ==                                                       │
          ├─────────────┼─────────────────────────────────────────────────────────────┤
          │ Description │ AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA │
          │             │ AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA │
          │             │ AA                                                          │
          └─────────────┴─────────────────────────────────────────────────────────────┘"
      `)
    })

    it('wraps long values to fit within narrow terminal', () => {
      process.env.COLUMNS = '80'
      const rows: Array<[string, string]> = [
        ['ID', 'short-id'],
        ['Token', LONG_ID],
      ]
      const output = renderKeyValueTable('Resource', rows)
      expect(output).toMatchInlineSnapshot(`
        "
          ┌──────────┬────────────────────────────────────────────────────────────────┐
          │ Resource │                                                                │
          ├──────────┼────────────────────────────────────────────────────────────────┤
          │ ID       │ short-id                                                       │
          ├──────────┼────────────────────────────────────────────────────────────────┤
          │ Token    │ Q29udGVudEdlbmVyYXRpb25CcmllZlRlbXBsYXRlOmdlbmVyYWwtcHVycG9zZQ │
          │          │ ==                                                             │
          └──────────┴────────────────────────────────────────────────────────────────┘"
      `)
    })
  })
})
