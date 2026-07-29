import {describe, expect, it} from 'vitest'

import {formatExport} from './export.js'

describe('formatExport', () => {
  const items = [
    {id: 'a', label: 'First'},
    {id: 'b', label: 'Second'},
  ]

  it('produces a pretty-printed JSON array for the json format', () => {
    expect(formatExport(items, 'json')).toMatchInlineSnapshot(`
      "[
        {
          "id": "a",
          "label": "First"
        },
        {
          "id": "b",
          "label": "Second"
        }
      ]"
    `)
  })

  it('produces newline-delimited JSON for the ndjson format', () => {
    expect(formatExport(items, 'ndjson')).toEqual(`{"id":"a","label":"First"}\n{"id":"b","label":"Second"}`)
  })

  it('produces an empty string for an empty ndjson export', () => {
    expect(formatExport([], 'ndjson')).toEqual('')
  })

  it('produces an empty array for an empty json export', () => {
    expect(formatExport([], 'json')).toEqual('[]')
  })
})
