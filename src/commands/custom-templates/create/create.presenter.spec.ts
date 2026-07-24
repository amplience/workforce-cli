import {beforeEach, describe, expect, it} from 'vitest'

import type {CustomTemplate} from '../../../types/custom-templates.js'

import {renderCreatedCustomTemplate} from './create.presenter.js'

const created: CustomTemplate = {
  category: 'General Purpose',
  cmsHub: {id: 'hub-123', label: 'Hub label', name: 'hub-name'},
  configuration: {
    inputFields: [
      {
        __typename: 'ContentGenerationBriefTemplateTextField',
        format: 'SINGLE_LINE',
        label: 'Product ID',
        name: 'productId',
      },
    ],
    instructions: 'Do the thing',
  },
  createdDate: '2026-01-01T00:00:00.000Z',
  defaultModel: {id: 'model-1', label: 'GPT'},
  description: 'A created template',
  id: 'tmpl-new',
  imageUrl: 'https://example.com/img.png',
  inputSchema: {},
  label: 'Created Template',
  outputSchema: {},
  roles: [],
  status: 'PUBLISHED',
}

describe('renderCreatedCustomTemplate', () => {
  let originalColumns: string | undefined

  beforeEach(() => {
    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'
    return () => {
      process.env.COLUMNS = originalColumns
    }
  })

  it('renders a created template', () => {
    expect(renderCreatedCustomTemplate(created)).toMatchInlineSnapshot(`
      "
        ┌─────────────────┬─────────────────────────────┐
        │ Custom template │                             │
        ├─────────────────┼─────────────────────────────┤
        │ ID              │ tmpl-new                    │
        ├─────────────────┼─────────────────────────────┤
        │ Label           │ Created Template            │
        ├─────────────────┼─────────────────────────────┤
        │ Description     │ A created template          │
        ├─────────────────┼─────────────────────────────┤
        │ Category        │ General Purpose             │
        ├─────────────────┼─────────────────────────────┤
        │ Status          │ PUBLISHED                   │
        ├─────────────────┼─────────────────────────────┤
        │ Hub             │ hub-123                     │
        ├─────────────────┼─────────────────────────────┤
        │ Default model   │ GPT                         │
        ├─────────────────┼─────────────────────────────┤
        │ Image URL       │ https://example.com/img.png │
        ├─────────────────┼─────────────────────────────┤
        │ Input fields    │ productId                   │
        ├─────────────────┼─────────────────────────────┤
        │ Instructions    │ Do the thing                │
        ├─────────────────┼─────────────────────────────┤
        │ Created         │ 2026-01-01T00:00:00.000Z    │
        └─────────────────┴─────────────────────────────┘"
    `)
  })
})
