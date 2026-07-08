import {describe, expect, it} from 'vitest'

import type {Extension} from '../../../types/extensions.js'

import {renderUpdatedExtension} from './update.presenter.js'

const extension: Extension = {
  cmsHub: {id: 'hub-123'},
  createdDate: '2024-01-01T00:00:00Z',
  description: 'Updated description',
  icon: 'https://example.com/icon.png',
  id: 'ext-1',
  label: 'Updated label',
  organization: {id: 'org-1'},
  updatedDate: '2024-01-02T00:00:00Z',
  url: 'https://example.com',
  visibility: 'PUBLIC',
}

describe('renderUpdatedExtension', () => {
  it('renders a key-value table for an updated extension', () => {
    const output = renderUpdatedExtension(extension)
    expect(output).toMatchInlineSnapshot(`
      "
        ┌──────────────┬──────────────────────────────┐
        │  Extension   │                              │
        ├──────────────┼──────────────────────────────┤
        │ ID           │ ext-1                        │
        ├──────────────┼──────────────────────────────┤
        │ Label        │ Updated label                │
        ├──────────────┼──────────────────────────────┤
        │ Description  │ Updated description          │
        ├──────────────┼──────────────────────────────┤
        │ URL          │ https://example.com          │
        ├──────────────┼──────────────────────────────┤
        │ Icon         │ https://example.com/icon.png │
        ├──────────────┼──────────────────────────────┤
        │ Visibility   │ PUBLIC                       │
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
