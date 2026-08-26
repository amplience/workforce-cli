import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import type {CustomTemplate} from '../../../types/custom-templates.js'

import {renderCustomTemplate} from './get.presenter.js'

const sampleTemplate: CustomTemplate = {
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
      {
        __typename: 'ContentGenerationBriefTemplateTextField',
        format: 'SINGLE_LINE',
        label: 'Product Title',
        name: 'productTitle',
      },
    ],
    instructions: 'Write concise copy.',
  },
  createdDate: '2026-01-01T00:00:00.000Z',
  defaultModel: {id: 'model-1', label: 'GPT'},
  description: 'An example template',
  id: 'tmpl-1',
  imageUrl: 'https://example.com/image.png',
  inputSchema: {},
  label: 'My Template',
  outputSchema: {},
  roles: [],
  status: 'PUBLISHED',
}

describe('renderCustomTemplate', () => {
  beforeEach(() => {
    vi.stubEnv('COLUMNS', '200')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('renders a hub-specific template', () => {
    expect(renderCustomTemplate(sampleTemplate)).toMatchInlineSnapshot(`
      "
        ┌─────────────────┬───────────────────────────────┐
        │ Custom template │                               │
        ├─────────────────┼───────────────────────────────┤
        │ ID              │ tmpl-1                        │
        ├─────────────────┼───────────────────────────────┤
        │ Label           │ My Template                   │
        ├─────────────────┼───────────────────────────────┤
        │ Description     │ An example template           │
        ├─────────────────┼───────────────────────────────┤
        │ Category        │ General Purpose               │
        ├─────────────────┼───────────────────────────────┤
        │ Status          │ PUBLISHED                     │
        ├─────────────────┼───────────────────────────────┤
        │ Scope           │ Hub                           │
        ├─────────────────┼───────────────────────────────┤
        │ Hub             │ hub-123                       │
        ├─────────────────┼───────────────────────────────┤
        │ Default model   │ GPT                           │
        ├─────────────────┼───────────────────────────────┤
        │ Image URL       │ https://example.com/image.png │
        ├─────────────────┼───────────────────────────────┤
        │ Input fields    │ productId, productTitle       │
        ├─────────────────┼───────────────────────────────┤
        │ Instructions    │ Write concise copy.           │
        ├─────────────────┼───────────────────────────────┤
        │ Created         │ 2026-01-01T00:00:00.000Z      │
        └─────────────────┴───────────────────────────────┘"
    `)
  })

  it('renders a global template as Global scope', () => {
    const globalTemplate: CustomTemplate = {...sampleTemplate, cmsHub: null, defaultModel: null}
    expect(renderCustomTemplate(globalTemplate)).toMatchInlineSnapshot(`
      "
        ┌─────────────────┬───────────────────────────────┐
        │ Custom template │                               │
        ├─────────────────┼───────────────────────────────┤
        │ ID              │ tmpl-1                        │
        ├─────────────────┼───────────────────────────────┤
        │ Label           │ My Template                   │
        ├─────────────────┼───────────────────────────────┤
        │ Description     │ An example template           │
        ├─────────────────┼───────────────────────────────┤
        │ Category        │ General Purpose               │
        ├─────────────────┼───────────────────────────────┤
        │ Status          │ PUBLISHED                     │
        ├─────────────────┼───────────────────────────────┤
        │ Scope           │ Global                        │
        ├─────────────────┼───────────────────────────────┤
        │ Hub             │                               │
        ├─────────────────┼───────────────────────────────┤
        │ Default model   │                               │
        ├─────────────────┼───────────────────────────────┤
        │ Image URL       │ https://example.com/image.png │
        ├─────────────────┼───────────────────────────────┤
        │ Input fields    │ productId, productTitle       │
        ├─────────────────┼───────────────────────────────┤
        │ Instructions    │ Write concise copy.           │
        ├─────────────────┼───────────────────────────────┤
        │ Created         │ 2026-01-01T00:00:00.000Z      │
        └─────────────────┴───────────────────────────────┘"
    `)
  })
})
