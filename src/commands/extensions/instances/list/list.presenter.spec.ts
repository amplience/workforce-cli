import {describe, expect, it} from 'vitest'

import type {ExtensionInstance} from '../../../../types/extensions.js'

import {renderExtensionInstances} from './list.presenter.js'

const instance: ExtensionInstance = {
  cmsHub: {id: 'hub-123'},
  createdBy: {id: 'user-1'},
  createdDate: '2026-01-01T00:00:00.000Z',
  description: 'An example instance',
  env: {},
  extension: {id: 'ext-id-001'},
  extensionRelease: {id: 'rel-id-001'},
  id: 'inst-id-001',
  label: 'My Instance',
  organization: {id: 'org-1'},
  updatedDate: '2026-01-02T00:00:00.000Z',
}

describe('renderExtensionInstances', () => {
  it('renders a table of extension instances', () => {
    expect(renderExtensionInstances([instance])).toMatchInlineSnapshot(`
      "
        ┌────────────┬────────┬────────────┬────────────┬───────────┬───────────┐
        │     ID     │ Label  │ Extension  │  Release   │  Created  │  Updated  │
        ├────────────┼────────┼────────────┼────────────┼───────────┼───────────┤
        │ inst-id-00 │ My     │ ext-id-001 │ rel-id-001 │ 2026-01-0 │ 2026-01-0 │
        │ 1          │ Instan │            │            │ 1T00:00:0 │ 2T00:00:0 │
        │            │ ce     │            │            │ 0.000Z    │ 0.000Z    │
        └────────────┴────────┴────────────┴────────────┴───────────┴───────────┘"
    `)
  })

  it('returns a message when there are no instances', () => {
    expect(renderExtensionInstances([])).toEqual('No extension instances found.')
  })
})
