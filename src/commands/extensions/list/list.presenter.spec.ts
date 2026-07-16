import {describe, expect, it} from 'vitest'

import type {Extension} from '../../../types/extensions.js'

import {renderExtensions} from './list.presenter.js'

const extension: Extension = {
  cmsHub: {id: 'hub-123'},
  createdDate: '2026-01-01T00:00:00.000Z',
  description: 'An example extension',
  icon: 'https://example.com/icon.png',
  id: 'ext-id-001',
  label: 'My Extension',
  organization: {id: 'org-1'},
  updatedDate: '2026-01-02T00:00:00.000Z',
  url: 'https://example.com',
  visibility: 'PRIVATE',
}

describe('renderExtensions', () => {
  it('renders a table of extensions', () => {
    expect(renderExtensions([extension])).toMatchInlineSnapshot(`
      "
        ┌─────────────┬───────────┬─────┬──────────────┬────────────┬────────────┐
        │     ID      │   Label   │ Vis │     URL      │  Created   │  Updated   │
        │             │           │ ibi │              │            │            │
        │             │           │ lit │              │            │            │
        │             │           │  y  │              │            │            │
        ├─────────────┼───────────┼─────┼──────────────┼────────────┼────────────┤
        │ ext-id-001  │ My        │ PRI │ https://exam │ 2026-01-01 │ 2026-01-02 │
        │             │ Extension │ VAT │ ple.com      │ T00:00:00. │ T00:00:00. │
        │             │           │ E   │              │ 000Z       │ 000Z       │
        └─────────────┴───────────┴─────┴──────────────┴────────────┴────────────┘"
    `)
  })

  it('returns a message when there are no extensions', () => {
    expect(renderExtensions([])).toEqual('No extensions found.')
  })
})
