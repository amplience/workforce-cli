import {describe, expect, it} from 'vitest'

import type {Extension} from '../../../types/extensions.js'

import {renderCreatedExtension} from './create.presenter.js'

const extension: Extension = {
  cmsHub: {id: 'hub-123'},
  createdDate: '2024-01-01T00:00:00Z',
  description: 'Created description',
  icon: 'https://example.com/icon.png',
  id: 'ext-1',
  label: 'Created label',
  organization: {id: 'org-1'},
  updatedDate: '2024-01-02T00:00:00Z',
  url: 'https://example.com',
  visibility: 'PRIVATE',
}

describe('renderCreatedExtension', () => {
  it('renders a key-value table for a created extension', () => {
    const output = renderCreatedExtension(extension)
    expect(output).toMatchInlineSnapshot(`
      "
        ┌──────────────┬──────────────────────────────┐
        │  Extension   │                              │
        ├──────────────┼──────────────────────────────┤
        │ ID           │ ext-1                        │
        ├──────────────┼──────────────────────────────┤
        │ Label        │ Created label                │
        ├──────────────┼──────────────────────────────┤
        │ Description  │ Created description          │
        ├──────────────┼──────────────────────────────┤
        │ URL          │ https://example.com          │
        ├──────────────┼──────────────────────────────┤
        │ Icon         │ https://example.com/icon.png │
        ├──────────────┼──────────────────────────────┤
        │ Visibility   │ PRIVATE                      │
        ├──────────────┼──────────────────────────────┤
        │ Hub          │ hub-123                      │
        ├──────────────┼──────────────────────────────┤
        │ Organization │ org-1                        │
        ├──────────────┼──────────────────────────────┤
        │ Created      │ 2024-01-01T00:00:00Z         │
        ├──────────────┼──────────────────────────────┤
        │ Updated      │ 2024-01-02T00:00:00Z         │
        └──────────────┴──────────────────────────────┘"
    `)
  })
})
