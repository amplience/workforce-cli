import {describe, expect, it} from 'vitest'

import type {ExtensionRelease} from '../../../../types/extensions.js'

import {renderUpdatedExtensionRelease} from './update.presenter.js'

const release: ExtensionRelease = {
  actions: [],
  createdDate: '2024-01-01T00:00:00Z',
  deprecated: true,
  draft: false,
  envSchema: {},
  extension: {id: 'ext-1'},
  id: 'rel-1',
  label: '1.0.1',
  latest: true,
  releaseNotes: 'Updated release',
  sourceFiles: [{content: 'export default {}', path: 'index.js'}],
  updatedDate: '2024-01-02T00:00:00Z',
}

describe('renderUpdatedExtensionRelease', () => {
  it('renders a key-value table for an updated extension release', () => {
    const output = renderUpdatedExtensionRelease(release)
    expect(output).toMatchInlineSnapshot(`
      "
        ┌───────────────────┬──────────────────────┐
        │ Extension Release │                      │
        ├───────────────────┼──────────────────────┤
        │ ID                │ rel-1                │
        ├───────────────────┼──────────────────────┤
        │ Extension         │ ext-1                │
        ├───────────────────┼──────────────────────┤
        │ Label             │ 1.0.1                │
        ├───────────────────┼──────────────────────┤
        │ Release Notes     │ Updated release      │
        ├───────────────────┼──────────────────────┤
        │ Draft             │ false                │
        ├───────────────────┼──────────────────────┤
        │ Deprecated        │ true                 │
        ├───────────────────┼──────────────────────┤
        │ Latest            │ true                 │
        ├───────────────────┼──────────────────────┤
        │ Created           │ 2024-01-01T00:00:00Z │
        ├───────────────────┼──────────────────────┤
        │ Updated           │ 2024-01-02T00:00:00Z │
        └───────────────────┴──────────────────────┘"
    `)
  })
})
