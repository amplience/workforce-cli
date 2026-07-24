import {beforeEach, describe, expect, it} from 'vitest'

import type {CustomTemplate} from '../../../types/custom-templates.js'

import {renderUpdatedCustomTemplate} from './update.presenter.js'

const updated: CustomTemplate = {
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
  description: 'An updated template',
  id: 'tmpl-1',
  imageUrl: 'https://example.com/img.png',
  inputSchema: {},
  label: 'Updated Template',
  outputSchema: {},
  roles: [],
  status: 'PUBLISHED',
}

describe('renderUpdatedCustomTemplate', () => {
  let originalColumns: string | undefined

  beforeEach(() => {
    originalColumns = process.env.COLUMNS
    process.env.COLUMNS = '200'
    return () => {
      process.env.COLUMNS = originalColumns
    }
  })

  it('renders an updated template', () => {
    expect(renderUpdatedCustomTemplate(updated)).toMatchInlineSnapshot(`
      "
        ┌─────────────────┬─────────────────────────────┐
        │ Custom template │                             │
        ├─────────────────┼─────────────────────────────┤
        │ ID              │ tmpl-1                      │
        ├─────────────────┼─────────────────────────────┤
        │ Label           │ Updated Template            │
        ├─────────────────┼─────────────────────────────┤
        │ Description     │ An updated template         │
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
