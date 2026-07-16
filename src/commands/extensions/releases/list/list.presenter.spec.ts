import {describe, expect, it} from 'vitest'

import type {ExtensionRelease} from '../../../../types/extensions.js'

import {renderExtensionReleases} from './list.presenter.js'

const release: ExtensionRelease = {
  actions: [],
  createdDate: '2026-01-01T00:00:00.000Z',
  deprecated: false,
  draft: true,
  envSchema: {},
  extension: {id: 'ext-id-001'},
  id: 'rel-id-001',
  label: 'My Release',
  latest: false,
  releaseNotes: null,
  sourceFiles: [],
  updatedDate: '2026-01-02T00:00:00.000Z',
}

describe('renderExtensionReleases', () => {
  it('renders a table of extension releases', () => {
    expect(renderExtensionReleases([release])).toMatchInlineSnapshot(`
      "
        ┌───────────────┬──────────┬────┬──────┬────┬──────────────┬──────────────┐
        │      ID       │  Label   │ Dr │ Depr │ La │   Created    │   Updated    │
        │               │          │ af │ ecat │ te │              │              │
        │               │          │ t  │  ed  │ st │              │              │
        ├───────────────┼──────────┼────┼──────┼────┼──────────────┼──────────────┤
        │ rel-id-001    │ My       │ tr │ fals │ fa │ 2026-01-01T0 │ 2026-01-02T0 │
        │               │ Release  │ ue │ e    │ ls │ 0:00:00.000Z │ 0:00:00.000Z │
        │               │          │    │      │ e  │              │              │
        └───────────────┴──────────┴────┴──────┴────┴──────────────┴──────────────┘"
    `)
  })

  it('returns a message when there are no releases', () => {
    expect(renderExtensionReleases([])).toEqual('No extension releases found.')
  })
})
