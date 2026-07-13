import {describe, expect, it} from 'vitest'

import type {ExtensionRelease} from '../../../../types/extensions.js'

import {renderCreatedExtensionRelease} from './create.presenter.js'

const release: ExtensionRelease = {
  actions: [],
  createdDate: '2024-01-01T00:00:00Z',
  deprecated: false,
  draft: true,
  envSchema: {},
  extension: {id: 'ext-1'},
  id: 'rel-1',
  label: '1.0.0',
  latest: false,
  releaseNotes: 'Initial release',
  sourceFiles: [{content: 'export default {}', path: 'index.js'}],
  updatedDate: '2024-01-02T00:00:00Z',
}

describe('renderCreatedExtensionRelease', () => {
  it('renders a key-value table for a created extension release', () => {
    const output = renderCreatedExtensionRelease(release)
    expect(output).toMatchInlineSnapshot(`
      "
        ┌───────────────────┬──────────────────────┐
        │ Extension Release │                      │
        ├───────────────────┼──────────────────────┤
        │ ID                │ rel-1                │
        ├───────────────────┼──────────────────────┤
        │ Extension         │ ext-1                │
        ├───────────────────┼──────────────────────┤
        │ Label             │ 1.0.0                │
        ├───────────────────┼──────────────────────┤
        │ Release Notes     │ Initial release      │
        ├───────────────────┼──────────────────────┤
        │ Draft             │ true                 │
        ├───────────────────┼──────────────────────┤
        │ Deprecated        │ false                │
        ├───────────────────┼──────────────────────┤
        │ Latest            │ false                │
        ├───────────────────┼──────────────────────┤
        │ Created           │ 2024-01-01T00:00:00Z │
        ├───────────────────┼──────────────────────┤
        │ Updated           │ 2024-01-02T00:00:00Z │
        └───────────────────┴──────────────────────┘"
    `)
  })
})
