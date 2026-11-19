import {describe, expect, it} from 'vitest'

import type {ExtensionInstance} from '../../../../types/extensions.js'

import {renderUpdatedExtensionInstance} from './update.presenter.js'

const instance: ExtensionInstance = {
  cmsHub: {id: 'hub-123', label: 'My Hub', name: 'my-hub'},
  createdBy: {id: 'user-1'},
  createdDate: '2024-01-01T00:00:00Z',
  description: 'Updated instance',
  env: {key: 'value'},
  extension: {cmsHub: {id: 'hub-123', userPermissions: ['READ']}, id: 'ext-1', label: 'My Extension'},
  extensionRelease: {envSchema: {}, id: 'rel-1', label: 'v1.0.0'},
  id: 'inst-1',
  label: 'Updated label',
  organization: {id: 'org-1', label: 'My Org', name: 'my-org'},
  updatedDate: '2024-01-02T00:00:00Z',
}

describe('renderUpdatedExtensionInstance', () => {
  it('renders a key-value table for an updated extension instance', () => {
    const output = renderUpdatedExtensionInstance(instance)
    expect(output).toMatchInlineSnapshot(`
      "
        ┌────────────────────┬──────────────────────┐
        │ Extension Instance │                      │
        ├────────────────────┼──────────────────────┤
        │ ID                 │ inst-1               │
        ├────────────────────┼──────────────────────┤
        │ Extension          │ ext-1                │
        ├────────────────────┼──────────────────────┤
        │ Extension Release  │ rel-1                │
        ├────────────────────┼──────────────────────┤
        │ Label              │ Updated label        │
        ├────────────────────┼──────────────────────┤
        │ Description        │ Updated instance     │
        ├────────────────────┼──────────────────────┤
        │ Created By         │ user-1               │
        ├────────────────────┼──────────────────────┤
        │ Hub                │ hub-123              │
        ├────────────────────┼──────────────────────┤
        │ Organization       │ org-1                │
        ├────────────────────┼──────────────────────┤
        │ Created            │ 2024-01-01T00:00:00Z │
        ├────────────────────┼──────────────────────┤
        │ Updated            │ 2024-01-02T00:00:00Z │
        └────────────────────┴──────────────────────┘"
    `)
  })
})
