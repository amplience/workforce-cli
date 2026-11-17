import {describe, expect, it} from 'vitest'

import type {ExtensionInstance} from '../../../../types/extensions.js'

import {renderExtensionInstances} from './list.presenter.js'

const instance: ExtensionInstance = {
  cmsHub: {id: 'hub-123', label: 'My Hub', name: 'my-hub'},
  createdBy: {id: 'user-1'},
  createdDate: '2026-01-01T00:00:00.000Z',
  description: 'An example instance',
  env: {},
  extension: {cmsHub: {id: 'hub-123', userPermissions: ['READ']}, id: 'ext-id-001', label: 'My Extension'},
  extensionRelease: {envSchema: {}, id: 'rel-id-001', label: 'v1.0.0'},
  id: 'inst-id-001',
  label: 'My Instance',
  organization: {id: 'org-1', label: 'My Org', name: 'my-org'},
  updatedDate: '2026-01-02T00:00:00.000Z',
}

describe('renderExtensionInstances', () => {
  it('renders a table of extension instances', () => {
    expect(renderExtensionInstances([instance])).toMatchInlineSnapshot(`
      "
        ┌─────────────┬────────────────────┬────────────────────────────┐
        │     ID      │       Label        │         Extension          │
        ├─────────────┼────────────────────┼────────────────────────────┤
        │ inst-id-001 │ My Instance        │ ext-id-001                 │
        └─────────────┴────────────────────┴────────────────────────────┘"
    `)
  })

  it('returns a message when there are no instances', () => {
    expect(renderExtensionInstances([])).toEqual('No extension instances found.')
  })
})
